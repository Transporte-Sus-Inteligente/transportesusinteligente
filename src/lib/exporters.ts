import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { getAcompanhantes, type Agendamento } from "./agendamentos";
import type { Veiculo } from "./veiculos";

export function formatarDataBR(iso: string) {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

function acompString(r: Agendamento) {
  const list = getAcompanhantes(r);
  if (list.length === 0) return "";
  return list.map((a, i) => {
    const nome = (a.nome ?? "").trim() || "(a preencher)";
    return `${i + 1}) ${nome}${a.vinculo ? ` (${a.vinculo})` : ""}${a.cpf ? ` CPF ${a.cpf}` : ""}`;
  }).join(" | ");
}

export function exportarExcel(rows: Agendamento[], nome = "agendamentos", veiculos: Veiculo[] = []) {
  const vMap = new Map(veiculos.map((v) => [v.id, v]));
  // Calcula ocupação por veículo + data
  const ocup = new Map<string, { ocupados: number; capacidade: number }>();
  for (const r of rows) {
    if (!r.veiculo_id) continue;
    const key = `${r.veiculo_id}|${r.data_viagem}`;
    const cap = vMap.get(r.veiculo_id)?.capacidade ?? 0;
    const cur = ocup.get(key) ?? { ocupados: 0, capacidade: cap };
    cur.ocupados += 1 + getAcompanhantes(r).length;
    cur.capacidade = cap;
    ocup.set(key, cur);
  }

  const data = rows.map((r) => {
    const acomp = getAcompanhantes(r);
    const key = r.veiculo_id ? `${r.veiculo_id}|${r.data_viagem}` : "";
    const oc = key ? ocup.get(key) : undefined;
    return {
      "Data da viagem": formatarDataBR(r.data_viagem),
      "Horário": r.horario_procedimento.slice(0, 5),
      "Município de destino": r.municipio_destino,
      "Unidade SUS de destino": r.unidade_destino,
      "Paciente": r.nome_paciente,
      "CPF": r.cpf,
      "Idade": r.idade ?? "",
      "Data de nascimento": r.data_nascimento ? formatarDataBR(r.data_nascimento) : "",
      "CEP": r.cep ?? "",
      "CNS": r.cns ?? "",
      "Raça/Cor": r.raca_cor ?? "",
      "Telefone": r.telefone,
      "Procedimento": r.procedimento,
      "Unidade solicitante": r.unidade_solicitante,
      "Horário de saída": r.horario_saida ? r.horario_saida.slice(0, 5) : "",
      "Local de saída": r.local_saida ?? "",
      "Acompanhantes": acompString(r),
      "Nº acompanhantes": acomp.length,
      "Total de passageiros (pac+acomp)": 1 + acomp.length,
      "Veículo": r.veiculo ?? "",
      "Placa": r.veiculo_placa ?? "",
      "Motorista": r.motorista_nome ?? "",
      "Telefone do motorista": r.motorista_telefone ?? "",
      "Capacidade do veículo": oc ? oc.capacidade || "" : "",
      "Ocupação do veículo (data)": oc ? `${oc.ocupados}` : "",
      "Vagas restantes": oc && oc.capacidade ? Math.max(0, oc.capacidade - oc.ocupados) : "",
      "Observação da viagem": r.observacao_viagem ?? "",
      "Observações": r.observacoes ?? "",
      "Status": r.status,
    };
  });

  const totalPacientes = rows.length;
  const totalAcomp = rows.reduce((s, r) => s + getAcompanhantes(r).length, 0);
  data.push({} as never);
  data.push({
    "Data da viagem": "TOTAIS",
    "Paciente": `${totalPacientes} pacientes`,
    "Nº acompanhantes": totalAcomp,
    "Status": `${totalPacientes + totalAcomp} passageiros`,
  } as never);

  const ws = XLSX.utils.json_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Agendamentos");
  XLSX.writeFile(wb, `${nome}-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

/** Planilha de Viagem: uma aba por veículo, com pacientes, acompanhantes e bloco de assinatura. */
export function exportarPlanilhaViagem(rows: Agendamento[], veiculos: Veiculo[], dataISO: string) {
  const wb = XLSX.utils.book_new();
  const vMap = new Map(veiculos.map((v) => [v.id, v]));
  const porVeiculo = new Map<string, Agendamento[]>();
  for (const r of rows) {
    if (r.data_viagem !== dataISO) continue;
    const key = r.veiculo_id ?? "__sem__";
    if (!porVeiculo.has(key)) porVeiculo.set(key, []);
    porVeiculo.get(key)!.push(r);
  }
  if (porVeiculo.size === 0) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["Sem agendamentos na data"]]), "Vazio");
  }
  for (const [vid, lista] of porVeiculo) {
    const v = vid === "__sem__" ? null : vMap.get(vid) ?? null;
    const titulo = v ? `${v.nome} · ${v.placa}` : "Sem veículo atribuído";
    const aoa: (string | number)[][] = [];
    aoa.push(["PLANILHA DE VIAGEM"]);
    aoa.push([`Data: ${formatarDataBR(dataISO)}`]);
    aoa.push([`Veículo: ${titulo}`]);
    aoa.push([`Motorista: ${v?.motorista_nome ?? "—"}  ·  Tel.: ${v?.motorista_telefone ?? "—"}`]);
    aoa.push([`Capacidade: ${v?.capacidade ?? "—"} lugares`]);
    aoa.push([]);
    aoa.push(["#", "Paciente", "CPF", "Endereço", "Bairro", "Cidade", "Telefone", "Procedimento", "Destino", "Acompanhante(s)", "Comorbidades"]);
    lista.forEach((r, i) => {
      const endereco = [r.logradouro, r.numero, r.complemento].filter(Boolean).join(", ");
      aoa.push([
        i + 1,
        r.nome_paciente,
        r.cpf,
        endereco,
        r.bairro ?? "",
        r.cidade ?? "",
        r.telefone,
        r.procedimento,
        `${r.municipio_destino} - ${r.unidade_destino}`,
        acompString(r) || "—",
        r.comorbidades ?? "",
      ]);
    });
    aoa.push([]);
    aoa.push(["ACOMPANHANTES ADICIONAIS (preenchimento manual)"]);
    aoa.push(["#", "Nome", "CPF", "Vínculo com paciente"]);
    aoa.push([1, "", "", ""]);
    aoa.push([2, "", "", ""]);
    aoa.push([3, "", "", ""]);
    aoa.push([]);
    aoa.push([]);
    aoa.push(["Motorista"]);
    aoa.push(["Assinatura: _______________________________________"]);
    aoa.push([]);
    aoa.push(["Responsável pela Divisão de Veículos"]);
    aoa.push(["Assinatura: _______________________________________"]);
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = [{ wch: 4 }, { wch: 28 }, { wch: 14 }, { wch: 30 }, { wch: 18 }, { wch: 16 }, { wch: 14 }, { wch: 24 }, { wch: 28 }, { wch: 30 }, { wch: 24 }];
    const safe = (titulo || "Veiculo").replace(/[^A-Za-z0-9 _-]/g, "").slice(0, 28) || "Veiculo";
    XLSX.utils.book_append_sheet(wb, ws, safe);
  }
  XLSX.writeFile(wb, `planilha-viagem-${dataISO}.xlsx`);
}

export function gerarRelatorioPDF(rows: Agendamento[], inicio: string, fim?: string) {
  const dataRef = inicio;
  const periodoLabel = !fim || fim === inicio ? formatarDataBR(inicio) : `${formatarDataBR(inicio)} a ${formatarDataBR(fim)}`;
  const doc = new jsPDF({ orientation: "landscape" });
  doc.setFontSize(14);
  doc.text("Secretaria Municipal de Saúde · Barra do Piraí", 14, 15);
  doc.setFontSize(11);
  doc.text(`Relatório de Transporte de Pacientes — ${periodoLabel}`, 14, 22);

  const totalPacientes = rows.length;
  const totalAcomp = rows.reduce((s, r) => s + getAcompanhantes(r).length, 0);
  doc.setFontSize(9);
  doc.text(
    `Pacientes: ${totalPacientes}  ·  Acompanhantes: ${totalAcomp}  ·  Total de passageiros: ${totalPacientes + totalAcomp}`,
    14, 28,
  );

  // Agrupar por data > município > unidade
  const grupos = new Map<string, Map<string, Map<string, Agendamento[]>>>();
  for (const r of rows) {
    if (!grupos.has(r.data_viagem)) grupos.set(r.data_viagem, new Map());
    const dia = grupos.get(r.data_viagem)!;
    if (!dia.has(r.municipio_destino)) dia.set(r.municipio_destino, new Map());
    const m = dia.get(r.municipio_destino)!;
    if (!m.has(r.unidade_destino)) m.set(r.unidade_destino, []);
    m.get(r.unidade_destino)!.push(r);
  }

  let y = 34;
  for (const [dia, municipios] of grupos) {
    doc.setFontSize(12);
    doc.setTextColor(0);
    doc.text(`Data: ${formatarDataBR(dia)}`, 14, y);
    y += 5;
    for (const [mun, unidades] of municipios) {
      doc.setFontSize(11);
      doc.setTextColor(40, 80, 130);
      doc.text(`Município: ${mun}`, 18, y);
      y += 5;
      for (const [unidade, lista] of unidades) {
        doc.setFontSize(9);
        doc.setTextColor(20);
        doc.text(`Unidade: ${unidade}`, 22, y);
        y += 2;
      autoTable(doc, {
        startY: y,
        styles: { fontSize: 7, cellPadding: 1.5 },
        headStyles: { fillColor: [40, 80, 130] },
        head: [["Hora", "Paciente", "CPF", "Idade", "CEP", "CNS", "Raça/Cor", "Procedimento", "Acomp.", "Veículo / Motorista"]],
        body: lista.map((r) => [
          r.horario_procedimento.slice(0, 5),
          r.nome_paciente,
          r.cpf,
          r.idade ?? "",
          r.cep ?? "",
          r.cns ?? "",
          r.raca_cor ?? "",
          r.procedimento,
          acompString(r) || "—",
          [r.veiculo, r.veiculo_placa, r.motorista_nome].filter(Boolean).join(" · ") || "—",
        ]),
      });
      // @ts-expect-error lastAutoTable is added by autotable plugin
      y = (doc.lastAutoTable?.finalY ?? y) + 6;
      if (y > 190) { doc.addPage(); y = 15; }
      }
    }
  }

  doc.setFontSize(8);
  doc.setTextColor(100);
  doc.text(`Emitido em ${new Date().toLocaleString("pt-BR")}`, 14, 200);

  const fileTag = !fim || fim === inicio ? dataRef : `${inicio}_a_${fim}`;
  doc.save(`relatorio-transporte-${fileTag}.pdf`);
}
