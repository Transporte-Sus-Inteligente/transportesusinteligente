import { carregarPDF } from "@/lib/carregarPDF";
import { listarAgendamentosPorTipo } from "@/lib/agendamentos";
import { listarVeiculos } from "@/lib/veiculos";
import { listarMotoristas } from "@/lib/motoristas";
import { agruparViagens } from "@/lib/viagens";
import { listarUtilizacoesExtras, hhmm } from "@/lib/utilizacoesExtras";
import { formatarDataBR } from "@/lib/formatarData";

/**
 * Histórico operacional de utilização de veículos e motoristas.
 * Somente leitura: reutiliza viagens já registradas (agendamentos agrupados)
 * e as utilizações extras de veículo. Nenhum dado clínico ou pessoal de
 * paciente é lido ou exposto aqui.
 */
export type LinhaHistorico = {
  id: string;
  data: string; // ISO yyyy-mm-dd
  horario: string; // HH:mm
  local: string;
  veiculo: string;
  veiculo_id: string | null;
  motorista: string;
  motorista_id: string | null;
  origem: "Viagem" | "Utilização extra";
};

export type FiltrosHistorico = {
  inicio: string;
  fim: string;
  veiculoId?: string | null;
  motoristaId?: string | null;
};

/** Resume o destino: "Município — N unidades" ou "Município A / Município B". */
function resumirLocal(municipios: string[], unidades: string[]): string {
  const muns = municipios.filter(Boolean);
  if (muns.length === 0) return unidades[0] ?? "—";
  if (muns.length > 1) return muns.slice(0, 3).join(" / ") + (muns.length > 3 ? ` +${muns.length - 3}` : "");
  const uniq = Array.from(new Set(unidades.filter(Boolean)));
  return uniq.length > 1 ? `${muns[0]} — ${uniq.length} unidades` : muns[0];
}

export async function consultarHistoricoUtilizacao(f: FiltrosHistorico): Promise<LinhaHistorico[]> {
  if (!f.inicio || !f.fim) return [];

  const [rows, veiculos, extras] = await Promise.all([
    listarAgendamentosPorTipo("todos"),
    listarVeiculos(),
    listarUtilizacoesExtras({ inicio: f.inicio, fim: f.fim, veiculoId: f.veiculoId ?? undefined }),
  ]);

  const viagens = await agruparViagens(
    rows.filter((r) => r.data_viagem >= f.inicio && r.data_viagem <= f.fim),
    veiculos,
  );

  const linhas: LinhaHistorico[] = [];

  for (const v of viagens) {
    if (f.veiculoId && v.veiculo_id !== f.veiculoId) continue;
    if (f.motoristaId && v.motorista_id !== f.motoristaId) continue;
    linhas.push({
      id: `viagem:${v.id}`,
      data: v.data_viagem,
      horario: hhmm(v.horario_saida),
      local: resumirLocal(v.municipios_destino, v.pacientes.map((p) => p.unidade_destino)),
      veiculo: [v.veiculo_nome, v.veiculo_placa].filter((x) => x && x !== "—").join(" "),
      veiculo_id: v.veiculo_id,
      motorista: v.motorista_label || "—",
      motorista_id: v.motorista_id,
      origem: "Viagem",
    });
  }

  // Utilização extra entra no histórico do VEÍCULO. Quando há filtro de motorista,
  // só entra se houver motorista nominal vinculado que corresponda ao filtro.
  const vMap = new Map(veiculos.map((v) => [v.id, v]));
  for (const u of extras) {
    if (f.motoristaId && u.motorista_id !== f.motoristaId) continue;
    const veic = vMap.get(u.veiculo_id);
    linhas.push({
      id: `extra:${u.id}`,
      data: u.data_utilizacao,
      horario: hhmm(u.hora_saida),
      local: u.destino || u.municipio || u.tipo_utilizacao,
      veiculo: veic ? [veic.nome, veic.placa].filter(Boolean).join(" ") : "—",
      veiculo_id: u.veiculo_id,
      motorista: (u.motorista_nome ?? "").trim() || (u.modo_motorista === "plantao" ? "PLANTÃO" : "—"),
      motorista_id: u.motorista_id,
      origem: "Utilização extra",
    });
  }

  linhas.sort((a, b) => a.data.localeCompare(b.data) || a.horario.localeCompare(b.horario));
  return linhas;
}

export async function opcoesHistorico() {
  const [veiculos, motoristas] = await Promise.all([listarVeiculos(), listarMotoristas()]);
  return { veiculos, motoristas };
}

function dataExcel(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(y, (m ?? 1) - 1, d ?? 1);
}

export async function exportarHistoricoExcel(linhas: LinhaHistorico[], f: FiltrosHistorico) {
  const XLSX = await import("xlsx");
  const header = ["DATA", "HORÁRIO", "LOCAL / DESTINO", "VEÍCULO", "MOTORISTA"];
  const aoa: (string | Date)[][] = [
    header,
    ...linhas.map((l) => [dataExcel(l.data), l.horario, l.local, l.veiculo, l.motorista]),
  ];
  const ws = XLSX.utils.aoa_to_sheet(aoa, { cellDates: true });
  for (let i = 0; i < linhas.length; i++) {
    const ref = XLSX.utils.encode_cell({ r: i + 1, c: 0 });
    const cell = ws[ref];
    if (cell) cell.z = "dd/mm/yyyy";
  }
  ws["!cols"] = [{ wch: 12 }, { wch: 10 }, { wch: 38 }, { wch: 26 }, { wch: 26 }];
  ws["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: linhas.length, c: 4 } }) };
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Histórico");
  XLSX.writeFile(wb, `historico-utilizacao-${f.inicio}_a_${f.fim}.xlsx`);
}

export async function exportarHistoricoPDF(
  linhas: LinhaHistorico[],
  f: FiltrosHistorico,
  rotulos?: { veiculo?: string | null; motorista?: string | null },
) {
  const { jsPDF, autoTable } = await carregarPDF();
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  doc.setFontSize(14);
  doc.text("HISTÓRICO DE UTILIZAÇÃO", 14, 14);
  doc.setFontSize(10);
  doc.text(`Período: ${formatarDataBR(f.inicio)} a ${formatarDataBR(f.fim)}`, 14, 21);
  let y = 27;
  if (rotulos?.veiculo) { doc.text(`Veículo: ${rotulos.veiculo}`, 14, y); y += 6; }
  if (rotulos?.motorista) { doc.text(`Motorista: ${rotulos.motorista}`, 14, y); y += 6; }

  autoTable(doc, {
    startY: y,
    head: [["DATA", "HORÁRIO", "LOCAL / DESTINO", "VEÍCULO", "MOTORISTA"]],
    body: linhas.map((l) => [formatarDataBR(l.data), l.horario, l.local, l.veiculo, l.motorista]),
    styles: { fontSize: 9, cellPadding: 2 },
    headStyles: { fillColor: [30, 64, 124] },
  });

  doc.save(`historico-utilizacao-${f.inicio}_a_${f.fim}.pdf`);
}
