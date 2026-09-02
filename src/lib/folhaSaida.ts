import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { formatarDataBR } from "./exporters";
import { getAcompanhantes } from "./agendamentos";
import { type Viagem } from "./viagens";
import { motoristaEhObrigatorio } from "./veiculos";
import { temAtencaoOperacional } from "./alertasOperacionais";

/**
 * Folha de Saída do Motorista (PDF) — SMS Barra do Piraí
 * Layout institucional A4 paisagem com grade de larguras fixas (sem auto-layout).
 */

// ---------------------------------------------------------------------------
// Constantes de layout (mm) — grade intencional, nunca automática
// ---------------------------------------------------------------------------
const PAGE_W = 297;
const PAGE_H = 210;
const MARGIN = 8;
const USABLE_W = PAGE_W - MARGIN * 2; // 281 mm
const ROWS_PER_PAGE = 15;
const ROW_H = 8.2;
const HEAD_H = 9;

/** Larguras fixas por coluna — soma exata = 281 mm */
const COLS = [
  8, // Nº
  40, // Nome do paciente
  7, // AC
  8, // QTD
  48, // Endereço
  25, // Bairro
  15, // Atend.
  15, // H. Saída
  24, // Proc.
  25, // Telefone
  45, // Local de atendimento
  21, // Cidade
] as const;

/** Proporções do bloco de dados da viagem (Motorista/Placa/Veículo/Saída/Data) */
const BLOCO_PROPS = [0.3, 0.15, 0.25, 0.12, 0.18] as const;

export async function gerarFolhaSaidaPDF(viagem: Viagem, docExistente?: jsPDF) {
  const doc = docExistente || new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });

  const pacientes = viagem.pacientes ?? [];
  const numPaginas = Math.max(1, Math.ceil(pacientes.length / ROWS_PER_PAGE));

  const motorista = !motoristaEhObrigatorio(viagem.veiculo?.tipo)
    ? "MOTORISTA EXTERNO"
    : viagem.modo_motorista === "plantao"
      ? "PLANTÃO"
      : (viagem.motorista_nome || "—").toUpperCase();

  const placa = (viagem.veiculo_placa || "—").toUpperCase();
  const veiculo = (viagem.veiculo_nome || "—").toUpperCase();
  const dataViagem = formatarDataBR(viagem.data_viagem);
  const horaSaida = (viagem.horario_saida || "").slice(0, 5);

  const totalPassageiros = pacientes.reduce((s, r) => s + 1 + getAcompanhantes(r).length, 0);
  const temEspecial = pacientes.some(temAtencaoOperacional);

  for (let p = 0; p < numPaginas; p++) {
    if (p > 0) doc.addPage();

    // ---------------- BLOCO 1 — Cabeçalho institucional ----------------
    doc.setTextColor(0);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.text("ESTADO DO RIO DE JANEIRO", MARGIN, MARGIN + 3);
    doc.text("PREFEITURA MUNICIPAL DE BARRA DO PIRAÍ", MARGIN, MARGIN + 7);
    doc.text("SECRETARIA MUNICIPAL DE SAÚDE", MARGIN, MARGIN + 11);
    doc.text("DEPARTAMENTO DE TRANSPORTE", MARGIN, MARGIN + 15);

    doc.setFontSize(14);
    doc.text("FOLHA DE SAÍDA DO MOTORISTA", PAGE_W / 2, MARGIN + 7, { align: "center" });

    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.5);
    const legX = PAGE_W - MARGIN;
    doc.text("AC - Acompanhante", legX, MARGIN + 2, { align: "right" });
    doc.text("QTD - Quantidade", legX, MARGIN + 5.2, { align: "right" });
    doc.text("H. - Hora", legX, MARGIN + 8.4, { align: "right" });
    doc.text("PROC. - Procedimento", legX, MARGIN + 11.6, { align: "right" });


    // ---------------- BLOCO 2 — Dados da viagem ----------------
    const blocoY = MARGIN + 15;
    const blocoH = 13;
    doc.setDrawColor(0);
    doc.setLineWidth(0.3);
    doc.rect(MARGIN, blocoY, USABLE_W, blocoH);
    doc.setLineWidth(0.2);

    const larguras = BLOCO_PROPS.map((f) => USABLE_W * f);
    const titulos = ["MOTORISTA", "PLACA", "VEÍCULO", "H. SAÍDA", "DATA DA VIAGEM"];
    const valores = [motorista, placa, veiculo, horaSaida, dataViagem];

    let x = MARGIN;
    for (let i = 0; i < larguras.length; i++) {
      if (i > 0) doc.line(x, blocoY, x, blocoY + blocoH);
      const w = larguras[i]!;

      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.8);
      doc.text(titulos[i]!, x + 2, blocoY + 4);

      doc.setFontSize(10);
      const linhas = doc.splitTextToSize(valores[i]!, w - 4) as string[];
      if (linhas.length > 1) doc.setFontSize(8);
      const usadas = (doc.splitTextToSize(valores[i]!, w - 4) as string[]).slice(0, 2);
      usadas.forEach((ln, k) => {
        doc.text(ln, x + 2, blocoY + (usadas.length > 1 ? 8 + k * 3.6 : 10));
      });

      x += w;
    }

    // ---------------- BLOCO 3 — Tabela de pacientes ----------------
    const startIndex = p * ROWS_PER_PAGE;
    const body: string[][] = [];
    for (let i = 0; i < ROWS_PER_PAGE; i++) {
      const idx = startIndex + i;
      const r = pacientes[idx];
      if (!r) {
        body.push([String(idx + 1).padStart(2, "0"), "", "", "", "", "", "", "", "", "", "", ""]);
        continue;
      }
      const acomp = getAcompanhantes(r);
      const endereco = [r.logradouro, r.numero, r.complemento].filter(Boolean).join(", ");
      const especial = temAtencaoOperacional(r) ? " *" : "";
      body.push([
        String(idx + 1).padStart(2, "0"),
        `${(r.nome_paciente || "").toUpperCase()}${especial}`,
        acomp.length > 0 ? "S" : "N",
        String(1 + acomp.length),
        endereco,
        (r.bairro || "").toUpperCase(),
        (r.horario_procedimento || "").slice(0, 5),
        (r.horario_saida || "").slice(0, 5),
        (r.procedimento || "").toUpperCase(),
        formatarTelefone((r.telefone || "").replace(/\D/g, "")),
        (r.unidade_destino || "").toUpperCase(),
        (r.municipio_destino || "").toUpperCase(),
      ]);
    }

    autoTable(doc, {
      startY: blocoY + blocoH + 3,
      head: [
        [
          "Nº",
          "NOME DO PACIENTE",
          "AC",
          "QTD",
          "ENDEREÇO DO PACIENTE",
          "BAIRRO",
          "ATEND.",
          "H. SAÍDA",
          "PROC.",
          "TELEFONE",
          "LOCAL DE ATENDIMENTO",
          "CIDADE",
        ],
      ],
      body,
      theme: "grid",
      margin: { left: MARGIN, right: MARGIN },
      tableWidth: USABLE_W,
      styles: {
        font: "helvetica",
        fontSize: 7.5,
        cellPadding: { top: 1.5, right: 1.5, bottom: 1.5, left: 1.5 },
        valign: "middle",
        textColor: 0,
        lineColor: 0,
        lineWidth: 0.15,
        minCellHeight: ROW_H,
        overflow: "linebreak",
      },
      headStyles: {
        fillColor: [235, 235, 235],
        textColor: 0,
        fontStyle: "bold",
        fontSize: 6.6,
        halign: "center",
        valign: "middle",
        minCellHeight: HEAD_H,
        cellPadding: { top: 1, right: 0.8, bottom: 1, left: 0.8 },
      },
      columnStyles: {
        0: { cellWidth: COLS[0], halign: "center", fontSize: 7.5 },
        1: { cellWidth: COLS[1], fontStyle: "bold", fontSize: 7.8, overflow: "linebreak" },
        2: { cellWidth: COLS[2], halign: "center" },
        3: { cellWidth: COLS[3], halign: "center" },
        4: { cellWidth: COLS[4], fontSize: 7.8, overflow: "linebreak" },
        5: { cellWidth: COLS[5], fontSize: 7.5, overflow: "linebreak" },
        6: { cellWidth: COLS[6], halign: "center" },
        7: { cellWidth: COLS[7], halign: "center" },
        8: { cellWidth: COLS[8], fontSize: 7, overflow: "linebreak" },
        9: { cellWidth: COLS[9], halign: "center", fontSize: 7.5 },
        10: { cellWidth: COLS[10], fontSize: 7, overflow: "linebreak" },
        11: { cellWidth: COLS[11], halign: "center", fontSize: 7, overflow: "linebreak" },
      },
      // Ajuste pontual: reduz a fonte SOMENTE da célula muito longa (mínimo 6.5pt)
      didParseCell: (data) => {
        if (data.section !== "body") return;
        const texto = Array.isArray(data.cell.raw) ? data.cell.raw.join(" ") : String(data.cell.raw ?? "");
        const limites: Record<number, number> = { 1: 34, 4: 46, 5: 22, 8: 24, 10: 42 };
        const limite = limites[data.column.index];
        if (limite && texto.length > limite * 1.6) {
          data.cell.styles.fontSize = 6.5;
        }
      },
    });

    // ---------------- BLOCO 4 / 5 — Total e assinatura ----------------
    // @ts-expect-error lastAutoTable é adicionado pelo plugin autotable
    const finalY: number = doc.lastAutoTable?.finalY ?? PAGE_H - 30;

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.text(`TOTAL DE PASSAGEIROS: ${totalPassageiros}`, MARGIN, finalY + 5);

    if (temEspecial) {
      doc.setFont("helvetica", "italic");
      doc.setFontSize(6.8);
      doc.text(
        "* Paciente com orientação especial de transporte. Consultar equipe responsável.",
        MARGIN,
        finalY + 9.5,
      );
    }

    const assinaturaW = 70;
    const assinaturaX = PAGE_W - MARGIN - assinaturaW;
    const assinaturaY = Math.min(finalY + 14, PAGE_H - 14);
    doc.setLineWidth(0.3);
    doc.line(assinaturaX, assinaturaY, PAGE_W - MARGIN, assinaturaY);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.text("RESPONSÁVEL P/ DIVISÃO DE VEÍCULOS", assinaturaX + assinaturaW / 2, assinaturaY + 4, {
      align: "center",
    });

    doc.setFont("helvetica", "normal");
    doc.setFontSize(6);
    doc.text(`Página ${p + 1} de ${numPaginas}`, PAGE_W / 2, PAGE_H - 4, { align: "center" });
    doc.text(`Emitido em: ${new Date().toLocaleString("pt-BR")}`, MARGIN, PAGE_H - 4);
  }

  if (!docExistente) {
    const dataFmt = viagem.data_viagem.split("-").reverse().join("-");
    const placaFmt = placa.replace(/-/g, "");
    const motFmt = motorista.replace(/\s+/g, "_");
    doc.save(`Folha_Saida_${dataFmt}_${placaFmt}_${motFmt}.pdf`);
  }
  
  return doc;
}

/**
 * Gera UM ÚNICO PDF contendo a Folha de Saída de várias viagens.
 * Cada viagem inicia em uma nova página; o layout individual é preservado.
 * Ordena por horário de saída crescente.
 */
export async function gerarFolhasSaidaConjuntoPDF(viagens: Viagem[], dataRef?: string) {
  const lista = [...viagens].sort((a, b) =>
    (a.horario_saida || "").localeCompare(b.horario_saida || ""),
  );
  if (lista.length === 0) throw new Error("Nenhuma viagem para gerar.");

  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });

  for (let i = 0; i < lista.length; i++) {
    if (i > 0) doc.addPage();
    await gerarFolhaSaidaPDF(lista[i], doc);
  }

  const dataFmt = (dataRef || lista[0].data_viagem).split("-").reverse().join("-");
  doc.save(`Folhas_Saida_${dataFmt}.pdf`);
  return doc;
}



function formatarTelefone(v: string) {
  if (!v) return "";
  if (v.length === 11) return `(${v.slice(0, 2)}) ${v.slice(2, 7)}-${v.slice(7)}`;
  if (v.length === 10) return `(${v.slice(0, 2)}) ${v.slice(2, 6)}-${v.slice(6)}`;
  return v;
}
