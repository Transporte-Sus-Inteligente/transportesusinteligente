import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import type { Agendamento } from "./agendamentos";

export function exportarExcel(rows: Agendamento[], nome = "agendamentos") {
  const data = rows.map((r) => ({
    ID: r.id,
    Paciente: r.nome_paciente,
    CNS: r.cns,
    CPF: r.cpf,
    Telefone: r.telefone,
    Data: r.data_viagem,
    Horário: r.horario_procedimento,
    "Município destino": r.municipio_destino,
    "Unidade destino": r.unidade_destino,
    Procedimento: r.procedimento,
    "Unidade solicitante": r.unidade_solicitante,
    Acompanhante: r.necessita_acompanhante ? "Sim" : "Não",
    "Nome acompanhante": r.nome_acompanhante ?? "",
    Observações: r.observacoes ?? "",
    Status: r.status,
    "Criado por": r.criado_por ?? "",
    "Criado em": new Date(r.created_at).toLocaleString("pt-BR"),
  }));
  const ws = XLSX.utils.json_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Agendamentos");
  XLSX.writeFile(wb, `${nome}-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export function gerarRelatorioPDF(rows: Agendamento[], dataRef: string) {
  const doc = new jsPDF({ orientation: "landscape" });
  doc.setFontSize(14);
  doc.text("Secretaria Municipal de Saúde · Barra do Piraí", 14, 15);
  doc.setFontSize(11);
  doc.text(`Relatório de Transporte de Pacientes — ${formatarDataBR(dataRef)}`, 14, 22);

  // Agrupar por município > unidade
  const grupos = new Map<string, Map<string, Agendamento[]>>();
  for (const r of rows) {
    if (!grupos.has(r.municipio_destino)) grupos.set(r.municipio_destino, new Map());
    const m = grupos.get(r.municipio_destino)!;
    if (!m.has(r.unidade_destino)) m.set(r.unidade_destino, []);
    m.get(r.unidade_destino)!.push(r);
  }

  let y = 30;
  for (const [mun, unidades] of grupos) {
    doc.setFontSize(12);
    doc.setTextColor(40, 80, 130);
    doc.text(`Município: ${mun}`, 14, y);
    y += 5;
    for (const [unidade, lista] of unidades) {
      doc.setFontSize(10);
      doc.setTextColor(20);
      doc.text(`Unidade: ${unidade}`, 18, y);
      y += 2;
      autoTable(doc, {
        startY: y,
        head: [["Horário", "Paciente", "CNS", "Procedimento", "Acomp.", "Status"]],
        body: lista.map((r) => [
          r.horario_procedimento.slice(0, 5),
          r.nome_paciente,
          r.cns,
          r.procedimento,
          r.necessita_acompanhante ? `Sim — ${r.nome_acompanhante ?? ""}` : "Não",
          r.status,
        ]),
        styles: { fontSize: 9 },
        headStyles: { fillColor: [60, 110, 170] },
        margin: { left: 18, right: 14 },
      });
      // @ts-expect-error lastAutoTable
      y = (doc.lastAutoTable?.finalY ?? y) + 6;
      if (y > 180) { doc.addPage(); y = 20; }
    }
  }
  doc.save(`relatorio-transporte-${dataRef}.pdf`);
}

export function formatarDataBR(iso: string) {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}
