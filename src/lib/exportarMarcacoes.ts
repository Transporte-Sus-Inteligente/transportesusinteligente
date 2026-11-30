import { getAcompanhantes, listarAgendamentosPorTipo, type Agendamento } from "./agendamentos";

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

/** Formata uma data de calendário sem passar por Date/timezone. */
function dataBR(iso?: string | null): string {
  const match = (iso ?? "").match(/^(\d{4})-(\d{2})-(\d{2})$/);
  return match ? `${match[3]}/${match[2]}/${match[1]}` : "";
}

/** Converte "HH:MM" em minutos para ordenação; vazio = infinito (vai para o fim). */
function horaMin(v?: string | null): number {
  const t = (v ?? "").trim();
  if (!t) return Number.MAX_SAFE_INTEGER;
  const [h, m] = t.split(":");
  return (Number(h) || 0) * 60 + (Number(m) || 0);
}

export async function exportarMarcacoesAntesLogistica() {
  const XLSX = await import("xlsx");
  const hoje = hojeISO();

  // Busca diretamente no banco, sem depender da página, filtros ou cache da /base.
  // listarAgendamentosPorTipo pagina internamente até carregar todos os registros.
  const rows = await listarAgendamentosPorTipo("todos");

  // Cada agendamento.id gera exatamente uma linha. Não há agrupamento por paciente.
  // A cópia evita ordenar/mutar o array armazenado no cache da aplicação.
  const selecionados = rows
    .filter((r) => (r.data_viagem ?? "") >= hoje)
    .slice()
    .sort((a, b) => {
      const da = a.data_viagem ?? "";
      const db = b.data_viagem ?? "";
      if (da !== db) return da < db ? -1 : da > db ? 1 : 0;
      return horaMin(a.horario_procedimento) - horaMin(b.horario_procedimento);
    });

  const linhas = selecionados.map((r) => {
    const acomp = getAcompanhantes(r).length;
    return {
      "DATA DO AGENDAMENTO": dataBR(r.data_viagem),
      "NOME DO PACIENTE": r.nome_paciente ?? "",
      "STATUS": r.status === "Cancelado" ? "CANCELADO" : "ATIVO",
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

  // A data é formatada diretamente do campo YYYY-MM-DD.
  // Não passa por Date, UTC ou conversão de fuso.
  const ws = XLSX.utils.json_to_sheet(linhas);

  ws["!cols"] = [
    { wch: 18 }, { wch: 34 }, { wch: 12 }, { wch: 8 }, { wch: 11 }, { wch: 40 }, { wch: 22 },
    { wch: 11 }, { wch: 11 }, { wch: 28 }, { wch: 16 }, { wch: 32 }, { wch: 20 },
  ];

  // AutoFilter na linha de cabeçalho para todas as colunas.
  if (ws["!ref"]) ws["!autofilter"] = { ref: ws["!ref"] };

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Marcações");
  const agora = new Date();
  const horaArquivo = `${String(agora.getHours()).padStart(2, "0")}-${String(agora.getMinutes()).padStart(2, "0")}`;
  XLSX.writeFile(
    wb,
    `Marcacoes_Atualizadas_${hoje.split("-").reverse().join("-")}_${horaArquivo}.xlsx`,
  );
}
