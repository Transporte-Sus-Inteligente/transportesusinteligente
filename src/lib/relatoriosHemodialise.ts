import { carregarPDF } from "@/lib/carregarPDF";
/**
 * Etapa M.6 — Relatórios exclusivos do Transporte de Hemodiálise.
 *
 * Não altera exporters existentes nem relatórios de municipal/intermunicipal.
 * Todas as entradas devem ter `tipo_transporte = 'hemodialise'`.
 */

import { getAcompanhantes, type Agendamento } from "./agendamentos";

export type FiltrosHemodialise = {
  inicio: string;
  fim: string;
  municipio?: string;
  clinica?: string;
  paciente?: string;
  cpf?: string;
  veiculo?: string;
  motorista?: string;
  status?: string;
  dia_semana?: string;
  usuario_emissao?: string;
};

export function dataBR(iso: string) {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

function filtrosResumo(f: FiltrosHemodialise): string[] {
  const out: string[] = [];
  if (f.municipio) out.push(`Município: ${f.municipio}`);
  if (f.clinica) out.push(`Clínica: ${f.clinica}`);
  if (f.paciente) out.push(`Paciente: ${f.paciente}`);
  if (f.cpf) out.push(`CPF: ${f.cpf}`);
  if (f.veiculo) out.push(`Veículo: ${f.veiculo}`);
  if (f.motorista) out.push(`Motorista: ${f.motorista}`);
  if (f.status) out.push(`Status: ${f.status}`);
  if (f.dia_semana) out.push(`Dia: ${f.dia_semana}`);
  return out;
}

export type KPIsHemodialise = {
  transportesGerados: number;
  realizados: number;
  confirmados: number;
  faltas: number;
  cancelados: number;
  semContato: number;
  aguardandoLogistica: number;
  semVeiculo: number;
  comAcompanhante: number;
  totalAcompanhantes: number;
  municipios: number;
  clinicas: number;
};

export async function exportarExcelHemodialise(
  rows: Agendamento[],
  filtros: FiltrosHemodialise,
  kpis: KPIsHemodialise,
  nome = "relatorio-hemodialise",
) {
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new();

  // Aba 1: Filtros
  const resumo = [
    ["RELATÓRIO DE TRANSPORTE PARA HEMODIÁLISE"],
    [`Período: ${dataBR(filtros.inicio)} a ${dataBR(filtros.fim)}`],
    [`Emitido em: ${new Date().toLocaleString("pt-BR")}`],
    filtros.usuario_emissao ? [`Emitido por: ${filtros.usuario_emissao}`] : [""],
    [""],
    ["Filtros aplicados:"],
    ...filtrosResumo(filtros).map((f) => [f]),
  ];
  const wsFiltros = XLSX.utils.aoa_to_sheet(resumo);
  XLSX.utils.book_append_sheet(wb, wsFiltros, "Filtros");

  // Aba 2: KPIs
  const wsKpis = XLSX.utils.json_to_sheet([
    { Indicador: "Transportes gerados", Valor: kpis.transportesGerados },
    { Indicador: "Realizados", Valor: kpis.realizados },
    { Indicador: "Confirmados", Valor: kpis.confirmados },
    { Indicador: "Faltas", Valor: kpis.faltas },
    { Indicador: "Cancelados", Valor: kpis.cancelados },
    { Indicador: "Sem contato", Valor: kpis.semContato },
    { Indicador: "Aguardando logística", Valor: kpis.aguardandoLogistica },
    { Indicador: "Sem veículo", Valor: kpis.semVeiculo },
    { Indicador: "Com acompanhante", Valor: kpis.comAcompanhante },
    { Indicador: "Total acompanhantes", Valor: kpis.totalAcompanhantes },
    { Indicador: "Municípios atendidos", Valor: kpis.municipios },
    { Indicador: "Clínicas atendidas", Valor: kpis.clinicas },
  ]);
  XLSX.utils.book_append_sheet(wb, wsKpis, "KPIs");

  // Aba 3: Transportes
  const tabela = rows.map((r) => {
    const acomp = getAcompanhantes(r);
    return {
      "Data": dataBR(r.data_viagem),
      "Paciente": r.nome_paciente,
      "CPF": r.cpf,
      "Município": r.municipio_destino,
      "Clínica": r.unidade_destino,
      "Horário hemodiálise": r.horario_procedimento.slice(0, 5),
      "Horário saída": r.horario_saida?.slice(0, 5) ?? "",
      "Horário retorno": r.horario_retorno_previsto?.slice(0, 5) ?? "",
      "Veículo": r.veiculo ?? "",
      "Placa": r.veiculo_placa ?? "",
      "Motorista": r.motorista_nome ?? "",
      "Acompanhantes": acomp.length,
      "Status": r.status,
      "Observações": r.observacoes ?? "",
    };
  });
  const wsTab = XLSX.utils.json_to_sheet(tabela);
  XLSX.utils.book_append_sheet(wb, wsTab, "Transportes");

  XLSX.writeFile(wb, `${nome}-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export async function gerarPDFHemodialise(
  rows: Agendamento[],
  filtros: FiltrosHemodialise,
  kpis: KPIsHemodialise,
) {
  const { jsPDF, autoTable } = await carregarPDF();
  const doc = new jsPDF({ orientation: "landscape" });
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("RELATÓRIO DE TRANSPORTE PARA HEMODIÁLISE", pageWidth / 2, 14, { align: "center" });
  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  doc.text("Secretaria Municipal de Saúde · Barra do Piraí", pageWidth / 2, 20, { align: "center" });

  const periodo =
    filtros.inicio === filtros.fim
      ? dataBR(filtros.inicio)
      : `${dataBR(filtros.inicio)} a ${dataBR(filtros.fim)}`;

  doc.setFontSize(9);
  let y = 28;
  doc.text(`Período: ${periodo}`, 14, y);
  doc.text(`Emitido em: ${new Date().toLocaleString("pt-BR")}`, pageWidth - 14, y, { align: "right" });
  y += 5;
  if (filtros.usuario_emissao) {
    doc.text(`Emitido por: ${filtros.usuario_emissao}`, 14, y);
    y += 5;
  }
  const aplicados = filtrosResumo(filtros);
  if (aplicados.length) {
    doc.text(`Filtros: ${aplicados.join(" · ")}`, 14, y);
    y += 5;
  }

  // KPIs em blocos
  doc.setFont("helvetica", "bold");
  doc.text("Indicadores", 14, y + 2);
  y += 5;
  doc.setFont("helvetica", "normal");
  const kpiEntries: [string, number][] = [
    ["Gerados", kpis.transportesGerados],
    ["Realizados", kpis.realizados],
    ["Confirmados", kpis.confirmados],
    ["Faltas", kpis.faltas],
    ["Cancelados", kpis.cancelados],
    ["Sem contato", kpis.semContato],
    ["Aguard. logística", kpis.aguardandoLogistica],
    ["Sem veículo", kpis.semVeiculo],
    ["C/ acompanhante", kpis.comAcompanhante],
    ["Acompanhantes", kpis.totalAcompanhantes],
    ["Municípios", kpis.municipios],
    ["Clínicas", kpis.clinicas],
  ];
  autoTable(doc, {
    startY: y,
    styles: { fontSize: 8, cellPadding: 1.4 },
    headStyles: { fillColor: [40, 100, 130] },
    head: [kpiEntries.map(([k]) => k)],
    body: [kpiEntries.map(([, v]) => String(v))],
  });

  const afterKpi = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 4;

  autoTable(doc, {
    startY: afterKpi,
    styles: { fontSize: 7.2, cellPadding: 1.4 },
    headStyles: { fillColor: [40, 100, 130] },
    head: [[
      "Data", "Paciente", "CPF", "Município", "Clínica",
      "Hemo.", "Saída", "Retorno", "Veículo", "Motorista", "Acomp.", "Status",
    ]],
    body: rows.map((r) => [
      dataBR(r.data_viagem),
      r.nome_paciente,
      r.cpf,
      r.municipio_destino,
      r.unidade_destino,
      r.horario_procedimento.slice(0, 5),
      r.horario_saida?.slice(0, 5) ?? "—",
      r.horario_retorno_previsto?.slice(0, 5) ?? "—",
      [r.veiculo, r.veiculo_placa].filter(Boolean).join(" · ") || "—",
      r.motorista_nome ?? "—",
      String(getAcompanhantes(r).length),
      r.status,
    ]),
  });

  const tag = filtros.inicio === filtros.fim ? filtros.inicio : `${filtros.inicio}_a_${filtros.fim}`;
  doc.save(`relatorio-hemodialise-${tag}.pdf`);
}
