import { carregarPDF } from "@/lib/carregarPDF";
import type jsPDF from "jspdf";
import type { Agendamento } from "@/lib/agendamentos";
import type { Motorista } from "@/lib/motoristas";
import type { Veiculo } from "@/lib/veiculos";
import { formatarDataBR } from "@/lib/formatarData";

export type DiariaMotorista = {
  chave: string;
  motoristaId: string;
  motoristaNome: string;
  matricula: string;
  veiculoId: string;
  veiculoNome: string;
  placa: string;
  data: string;
  destinos: string[];
  valor: number | null;
};

function moeda(valor: number) {
  return valor.toLocaleString("pt-BR", {
    style: "currency",
    currency: "BRL",
  });
}

export function agruparDiariasMotoristas(
  agendamentos: Agendamento[],
  motoristas: Motorista[],
  veiculos: Veiculo[],
  data: string,
): DiariaMotorista[] {
  const motoristasMap = new Map(motoristas.map((m) => [m.id, m]));
  const veiculosMap = new Map(veiculos.map((v) => [v.id, v]));
  const grupos = new Map<string, DiariaMotorista>();

  for (const agendamento of agendamentos) {
    if (
      agendamento.data_viagem !== data ||
      agendamento.status === "Cancelado" ||
      !agendamento.motorista_id ||
      !agendamento.veiculo_id
    ) {
      continue;
    }

    const motorista = motoristasMap.get(agendamento.motorista_id);
    const veiculo = veiculosMap.get(agendamento.veiculo_id);
    if (!motorista || !veiculo) continue;

    const chave = `${motorista.id}|${data}|${veiculo.id}`;
    const destino = `${agendamento.municipio_destino} — ${agendamento.unidade_destino}`;

    const existente = grupos.get(chave);
    if (existente) {
      if (!existente.destinos.includes(destino)) existente.destinos.push(destino);
      continue;
    }

    grupos.set(chave, {
      chave,
      motoristaId: motorista.id,
      motoristaNome: motorista.nome,
      matricula: motorista.matricula ?? "",
      veiculoId: veiculo.id,
      veiculoNome: veiculo.nome,
      placa: veiculo.placa,
      data,
      destinos: [destino],
      valor: null,
    });
  }

  return [...grupos.values()].sort(
    (a, b) =>
      a.motoristaNome.localeCompare(b.motoristaNome, "pt-BR") ||
      a.veiculoNome.localeCompare(b.veiculoNome, "pt-BR"),
  );
}

function desenharFolha(doc: jsPDF, diaria: DiariaMotorista, valor: number, autoTable: typeof import("jspdf-autotable").default) {
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 15;
  const width = pageWidth - margin * 2;
  let y = 15;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(13);
  doc.text("PREFEITURA DE BARRA DO PIRAÍ", pageWidth / 2, y, { align: "center" });
  y += 6;
  doc.setFontSize(11);
  doc.text("SECRETARIA MUNICIPAL DE SAÚDE", pageWidth / 2, y, { align: "center" });
  y += 6;
  doc.setFontSize(10);
  doc.text("DEPARTAMENTO DE TRANSPORTES", pageWidth / 2, y, { align: "center" });

  y += 10;
  doc.setFontSize(14);
  doc.text("FOLHA DE DIÁRIA", pageWidth / 2, y, { align: "center" });
  y += 8;
  doc.setLineWidth(0.4);
  doc.line(margin, y, pageWidth - margin, y);
  y += 8;

  const dados: [string, string][] = [
    ["NOME DO MOTORISTA", diaria.motoristaNome.toLocaleUpperCase("pt-BR")],
    ["MATRÍCULA", diaria.matricula || "—"],
    ["VEÍCULO", diaria.veiculoNome],
    ["PLACA", diaria.placa],
    ["DATA DA VIAGEM", formatarDataBR(diaria.data)],
    ["DESTINO", diaria.destinos.join(" / ")],
  ];

  doc.setFontSize(9);
  for (const [label, value] of dados) {
    doc.setFont("helvetica", "bold");
    doc.text(`${label}:`, margin, y);
    doc.setFont("helvetica", "normal");
    const linhas = doc.splitTextToSize(value, width - 38);
    doc.text(linhas, margin + 38, y);
    y += Math.max(6, linhas.length * 4.5);
  }

  y += 3;
  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: "grid",
    styles: { fontSize: 9, cellPadding: 3, lineColor: [80, 80, 80], lineWidth: 0.2 },
    headStyles: { fillColor: [230, 230, 230], textColor: [0, 0, 0], fontStyle: "bold" },
    head: [["DESCRIÇÃO", "QUANTIDADE", "VALOR UNITÁRIO", "VALOR TOTAL"]],
    body: [["DIÁRIA", "1", moeda(valor), moeda(valor)]],
    columnStyles: {
      0: { cellWidth: 65 },
      1: { cellWidth: 28, halign: "center" },
      2: { cellWidth: 42, halign: "right" },
      3: { cellWidth: 42, halign: "right" },
    },
  });

  // @ts-expect-error lastAutoTable é adicionado pelo jspdf-autotable
  y = (doc.lastAutoTable?.finalY ?? y + 18) + 9;

  const columnGap = 10;
  const columnWidth = (width - columnGap) / 2;
  const rightColumnX = margin + columnWidth + columnGap;
  const fieldRows: Array<[
    [label: string, value: string],
    [label: string, value: string],
  ]> = [
    [
      ["VELOCÍMETRO - SAÍDA", ""],
      ["VELOCÍMETRO - CHEGADA", ""],
    ],
    [
      ["DATA DE SAÍDA", formatarDataBR(diaria.data)],
      ["HORÁRIO DE SAÍDA", ""],
    ],
    [
      ["DATA DA CHEGADA", ""],
      ["HORÁRIO DA CHEGADA", ""],
    ],
  ];

  const desenharCampo = (x: number, fieldWidth: number, label: string, value: string) => {
    doc.setFontSize(8);
    doc.setFont("helvetica", "bold");
    const labelText = `${label}:`;
    doc.text(labelText, x, y);
    const valueX = x + doc.getTextWidth(labelText) + 2;
    const lineY = y + 0.8;
    doc.setFont("helvetica", "normal");
    if (value) doc.text(value, valueX, y);
    doc.line(valueX, lineY, x + fieldWidth, lineY);
  };

  for (const [leftField, rightField] of fieldRows) {
    desenharCampo(margin, columnWidth, leftField[0], leftField[1]);
    desenharCampo(rightColumnX, columnWidth, rightField[0], rightField[1]);
    y += 8;
  }

  y += 2;
  doc.setFontSize(9);
  doc.setFont("helvetica", "bold");
  doc.text("MOTIVO DA VIAGEM", margin, y);
  y += 4;
  const motivoHeight = 34;
  doc.setDrawColor(100);
  doc.rect(margin, y, width, motivoHeight);
  doc.setLineWidth(0.2);
  const motivoPadding = 4;
  const motivoLineGap = 9;
  for (let index = 1; index <= 3; index += 1) {
    const lineY = y + motivoPadding + motivoLineGap * index;
    doc.line(margin + motivoPadding, lineY, pageWidth - margin - motivoPadding, lineY);
  }
  y += motivoHeight;

  const assinatura = (label: string, x: number, w: number, lineY: number) => {
    doc.setLineWidth(0.4);
    doc.line(x, lineY, x + w, lineY);
    doc.setFontSize(8);
    doc.setFont("helvetica", "normal");
    doc.text(label, x + w / 2, lineY + 5, { align: "center" });
  };

  const signatureWidth = 80;
  const leftSignatureX = margin;
  const rightSignatureX = pageWidth - margin - signatureWidth;

  y += 18;
  assinatura("AUTORIZADA POR", leftSignatureX, signatureWidth, y);
  assinatura("ASSINATURA DO SERVIDOR", rightSignatureX, signatureWidth, y);

  y += 31;
  assinatura("ASSINATURA DO CHEFE IMEDIATO", leftSignatureX, signatureWidth, y);
  assinatura("ASSINATURA DO PACIENTE / PASSAGEIRO", rightSignatureX, signatureWidth, y);

  y += 31;
  assinatura("SECRETÁRIO MUNICIPAL DE SAÚDE", pageWidth / 2 - signatureWidth / 2, signatureWidth, y);

  doc.setFontSize(7);
  doc.setTextColor(110);
  doc.text(`Documento gerado pelo sistema em ${new Date().toLocaleString("pt-BR")}`, margin, 287);
  doc.setTextColor(0);
}

export async function gerarFolhaDiariaMotorista(diaria: DiariaMotorista, valor: number) {
  const { jsPDF, autoTable } = await carregarPDF();
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  desenharFolha(doc, diaria, valor, autoTable);
  doc.save(`folha-diaria-${diaria.data}-${diaria.placa}.pdf`);
}

export async function gerarFolhasDiariasMotoristas(
  diarias: Array<{ diaria: DiariaMotorista; valor: number }>,
) {
  if (diarias.length === 0) return;
  const { jsPDF, autoTable } = await carregarPDF();

  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  diarias.forEach(({ diaria, valor }, index) => {
    if (index > 0) doc.addPage("a4", "portrait");
    desenharFolha(doc, diaria, valor, autoTable);
  });

  const data = diarias[0].diaria.data;
  doc.save(`folhas-diarias-${data}.pdf`);
}