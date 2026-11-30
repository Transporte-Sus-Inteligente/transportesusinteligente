import { carregarPDF } from "@/lib/carregarPDF";
/**
 * Etapa L.3 — Relatórios exclusivos do Transporte Municipal.
 *
 * Funções de exportação dedicadas para o módulo municipal. Não altera
 * `src/lib/exporters.ts` (que segue cuidando do PDF/Excel intermunicipal).
 * Todas as entradas devem ter `tipo_transporte = 'municipal'`.
 */

import { getAcompanhantes, type Agendamento } from "./agendamentos";
import {
  TIPO_ATENDIMENTO_MUNICIPAL_LABEL,
  isTipoAtendimentoMunicipal,
} from "./transporte-municipal";

function dataBR(iso: string) {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

function tipoLabel(r: Agendamento): string {
  return isTipoAtendimentoMunicipal(r.tipo_atendimento_municipal)
    ? TIPO_ATENDIMENTO_MUNICIPAL_LABEL[r.tipo_atendimento_municipal]
    : "—";
}

export type FiltrosMunicipais = {
  inicio: string;
  fim: string;
  tipo?: string;
  status?: string;
  unidade?: string;
  bairro?: string;
  veiculo?: string;
  motorista?: string;
  paciente?: string;
  cpf?: string;
};

export async function exportarExcelMunicipal(rows: Agendamento[], nome = "relatorio-municipal") {
  const XLSX = await import("xlsx");
  const data = rows.map((r) => {
    const acomp = getAcompanhantes(r);
    return {
      "Data": dataBR(r.data_viagem),
      "Horário": r.horario_procedimento.slice(0, 5),
      "Tipo de atendimento": tipoLabel(r),
      "Paciente": r.nome_paciente,
      "CPF": r.cpf,
      "Telefone": r.telefone,
      "Unidade": r.unidade_destino,
      "Bairro": r.bairro ?? "",
      "Município": r.municipio_destino,
      "Veículo": r.veiculo ?? "",
      "Placa": r.veiculo_placa ?? "",
      "Motorista": r.motorista_nome ?? "",
      "Acompanhantes": acomp.length,
      "Status": r.status,
      "Observações": r.observacoes ?? "",
    };
  });
  const ws = XLSX.utils.json_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Municipal");
  XLSX.writeFile(wb, `${nome}-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

export async function gerarPDFMunicipal(rows: Agendamento[], filtros: FiltrosMunicipais) {
  const { jsPDF, autoTable } = await carregarPDF();
  const doc = new jsPDF({ orientation: "landscape" });
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("Relatório de Transporte Municipal", pageWidth / 2, 14, { align: "center" });
  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  doc.text("Secretaria Municipal de Saúde · Barra do Piraí", pageWidth / 2, 20, { align: "center" });

  const periodo =
    filtros.inicio === filtros.fim
      ? dataBR(filtros.inicio)
      : `${dataBR(filtros.inicio)} a ${dataBR(filtros.fim)}`;

  doc.setFontSize(9);
  doc.text(`Período: ${periodo}`, 14, 28);

  const aplicados: string[] = [];
  if (filtros.tipo) aplicados.push(`Tipo: ${filtros.tipo}`);
  if (filtros.status) aplicados.push(`Status: ${filtros.status}`);
  if (filtros.unidade) aplicados.push(`Unidade: ${filtros.unidade}`);
  if (filtros.bairro) aplicados.push(`Bairro: ${filtros.bairro}`);
  if (filtros.veiculo) aplicados.push(`Veículo: ${filtros.veiculo}`);
  if (filtros.motorista) aplicados.push(`Motorista: ${filtros.motorista}`);
  if (filtros.paciente) aplicados.push(`Paciente: ${filtros.paciente}`);
  if (filtros.cpf) aplicados.push(`CPF: ${filtros.cpf}`);
  if (aplicados.length) {
    doc.text(`Filtros: ${aplicados.join(" · ")}`, 14, 33);
  }
  doc.text(`Emitido em ${new Date().toLocaleString("pt-BR")}`, 14, aplicados.length ? 38 : 33);
  doc.text(`Total de atendimentos: ${rows.length}`, pageWidth - 14, 28, { align: "right" });

  autoTable(doc, {
    startY: aplicados.length ? 42 : 37,
    styles: { fontSize: 7.5, cellPadding: 1.6 },
    headStyles: { fillColor: [40, 80, 130] },
    head: [["Data", "Hora", "Paciente", "CPF", "Tipo", "Unidade", "Bairro", "Veículo / Placa", "Motorista", "Status"]],
    body: rows.map((r) => [
      dataBR(r.data_viagem),
      r.horario_procedimento.slice(0, 5),
      r.nome_paciente,
      r.cpf,
      tipoLabel(r),
      r.unidade_destino,
      r.bairro ?? "—",
      [r.veiculo, r.veiculo_placa].filter(Boolean).join(" · ") || "—",
      r.motorista_nome ?? "—",
      r.status,
    ]),
  });

  const tag = filtros.inicio === filtros.fim ? filtros.inicio : `${filtros.inicio}_a_${filtros.fim}`;
  doc.save(`relatorio-municipal-${tag}.pdf`);
}
