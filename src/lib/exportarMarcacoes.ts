import * as XLSX from "xlsx";
import { getAcompanhantes, type Agendamento } from "./agendamentos";

/**
 * Modalidade 1 — "Marcações antes da logística".
 * Exportação SOMENTE-LEITURA: nenhuma alteração de dados é feita aqui.
 * Não inclui veículo, placa nem motorista (marcações ainda sem organização de frota).
 *
 * Regra de seleção: TODOS os agendamentos com data >= hoje (sem depender da data
 * selecionada na /base). Um único arquivo Excel com uma única aba, ordenado por
 * DATA DO AGENDAMENTO crescente e HORA ATDTO crescente, com AutoFilter habilitado.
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

/** Hoje em ISO (YYYY-MM-DD) no fuso local — base para "data >= hoje". */
function hojeISO(): string {
  const d = new Date();
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Converte "YYYY-MM-DD" no número de série de data do Excel (base 1899-12-30).
 * Trata a data como DATA DE CALENDÁRIO: nenhum fuso horário é aplicado, por isso
 * 2026-09-03 nunca vira 02/09/2026 em fusos negativos como o do Brasil.
 */
function serialExcel(iso?: string | null): number | null {
  const [y, m, d] = (iso ?? "").split("-");
  if (!y || !m || !d) return null;
  const ms = Date.UTC(Number(y), Number(m) - 1, Number(d));
  if (isNaN(ms)) return null;
  return ms / 86400000 + 25569;
}

/** Converte "HH:MM" em minutos para ordenação; vazio = infinito (vai para o fim). */
function horaMin(v?: string | null): number {
  const t = (v ?? "").trim();
  if (!t) return Number.MAX_SAFE_INTEGER;
  const [h, m] = t.split(":");
  return (Number(h) || 0) * 60 + (Number(m) || 0);
}

export function exportarMarcacoesAntesLogistica(rows: Agendamento[]) {
  const hoje = hojeISO();

  // Seleciona somente agendamentos de hoje em diante (sem limite final),
  // ordenados por data crescente e, dentro da mesma data, por HORA ATDTO crescente.
  const selecionados = rows
    .filter((r) => (r.data_viagem ?? "") >= hoje)
    .sort((a, b) => {
      const da = a.data_viagem ?? "";
      const db = b.data_viagem ?? "";
      if (da !== db) return da < db ? -1 : da > db ? 1 : 0;
      return horaMin(a.horario_procedimento) - horaMin(b.horario_procedimento);
    });

  const linhas = selecionados.map((r) => {
    const acomp = getAcompanhantes(r).length;
    return {
      "DATA DO AGENDAMENTO": parseData(r.data_viagem) ?? (r.data_viagem ?? ""),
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

  // cellDates:true => a coluna de data vira célula de tipo "d" (data real do Excel),
  // permitindo filtro, ordenação e filtro por intervalo — não é texto.
  const ws = XLSX.utils.json_to_sheet(linhas, { cellDates: true });

  // Garante o formato DD/MM/AAAA em todas as células da coluna DATA DO AGENDAMENTO.
  for (let i = 0; i < linhas.length; i++) {
    const addr = XLSX.utils.encode_cell({ r: i + 1, c: 0 });
    const cell = ws[addr];
    if (cell && linhas[i]["DATA DO AGENDAMENTO"] instanceof Date) {
      cell.t = "d";
      cell.v = linhas[i]["DATA DO AGENDAMENTO"] as Date;
      cell.z = "dd/mm/yyyy";
    }
  }

  ws["!cols"] = [
    { wch: 18 }, { wch: 34 }, { wch: 8 }, { wch: 11 }, { wch: 40 }, { wch: 22 },
    { wch: 11 }, { wch: 11 }, { wch: 28 }, { wch: 16 }, { wch: 32 }, { wch: 20 },
  ];

  // AutoFilter na linha de cabeçalho para todas as colunas.
  if (ws["!ref"]) ws["!autofilter"] = { ref: ws["!ref"] };

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Marcações");
  XLSX.writeFile(wb, `Marcacoes_Antes_Logistica_${hoje.split("-").reverse().join("-")}.xlsx`);
}
