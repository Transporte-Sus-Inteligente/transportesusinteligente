import * as XLSX from "xlsx";
import { getAcompanhantes, type Agendamento } from "./agendamentos";

/**
 * Modalidade 1 — "Marcações antes da logística".
 * Exportação SOMENTE-LEITURA: nenhuma alteração de dados é feita aqui.
 * Não inclui veículo, placa nem motorista (marcações ainda sem organização de frota).
 */

/** Monta "logradouro, número - complemento" ignorando partes vazias. */
function enderecoCompleto(r: Agendamento): string {
  const logradouro = (r.logradouro ?? "").trim();
  const numero = (r.numero ?? "").trim();
  const complemento = (r.complemento ?? "").trim();
  const base = [logradouro, numero].filter(Boolean).join(", ");
  return [base, complemento].filter(Boolean).join(" - ");
}

/** Retorna HH:MM ou vazio — nunca inventa horário. */
function hora(v?: string | null): string {
  const t = (v ?? "").trim();
  return t ? t.slice(0, 5) : "";
}

function nomeArquivo(dataISO: string): string {
  const [y, m, d] = dataISO.split("-");
  const tag = y && m && d ? `${d}-${m}-${y}` : dataISO;
  return `Marcacoes_Antes_Logistica_${tag}.xlsx`;
}

export function exportarMarcacoesAntesLogistica(rows: Agendamento[], dataISO: string) {
  // Uma linha por agendamento.id — sem agrupamento.
  const linhas = rows.map((r) => {
    const acomp = getAcompanhantes(r).length;
    return {
      "NOME DO PACIENTE": r.nome_paciente ?? "",
      "ACOMP.": acomp,
      "QTDE PASS.": 1 + acomp,
      "ENDEREÇO": enderecoCompleto(r),
      "BAIRRO": r.bairro ?? "",
      "HORA ATDTO": hora(r.horario_procedimento),
      "HORA SAÍDA": hora(r.horario_saida),
      "TIPO ATDTO": r.procedimento ?? "",
      "TELEFONE": r.telefone ?? "",
      "HOSPITAL / OUTROS": r.unidade_destino ?? "",
      "CIDADE": r.municipio_destino ?? "",
    };
  });

  const ws = XLSX.utils.json_to_sheet(linhas);
  ws["!cols"] = [
    { wch: 34 }, { wch: 8 }, { wch: 11 }, { wch: 40 }, { wch: 22 },
    { wch: 11 }, { wch: 11 }, { wch: 28 }, { wch: 16 }, { wch: 32 }, { wch: 20 },
  ];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Marcações");
  XLSX.writeFile(wb, nomeArquivo(dataISO));
}
