import { supabase } from "@/integrations/supabase/client";

/**
 * Contagens agregadas de agendamentos por data.
 * Somente as colunas `data_viagem` e `status` são lidas — nada de pacientes,
 * endereços, unidades ou acompanhantes — para manter o calendário leve.
 */
export type ContagensPorData = Record<string, number>;

const PAGE = 1000;

export async function contarAgendamentosPorData(
  inicio: string,
  fim: string,
): Promise<ContagensPorData> {
  const contagens: ContagensPorData = {};
  let from = 0;

  // Paginação defensiva: o Data API limita o retorno por requisição.
  for (;;) {
    const { data, error } = await supabase
      .from("agendamentos")
      .select("data_viagem, status")
      .gte("data_viagem", inicio)
      .lte("data_viagem", fim)
      .range(from, from + PAGE - 1);

    if (error) throw error;
    const lote = data ?? [];
    for (const r of lote) {
      if (r.status === "Cancelado") continue;
      const d = r.data_viagem;
      if (!d) continue;
      contagens[d] = (contagens[d] ?? 0) + 1;
    }
    if (lote.length < PAGE) break;
    from += PAGE;
  }

  return contagens;
}

/** Primeiro e último dia (ISO) do mês de uma data ISO. */
export function limitesDoMes(iso: string): { inicio: string; fim: string } {
  const [y, m] = iso.split("-").map(Number);
  const first = new Date(Date.UTC(y, (m ?? 1) - 1, 1));
  const last = new Date(Date.UTC(y, m ?? 1, 0));
  return { inicio: first.toISOString().slice(0, 10), fim: last.toISOString().slice(0, 10) };
}

export function hojeISO(): string {
  return new Date().toISOString().slice(0, 10);
}

export function somarDiasISO(iso: string, dias: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const base = new Date(Date.UTC(y, (m ?? 1) - 1, d ?? 1));
  base.setUTCDate(base.getUTCDate() + dias);
  return base.toISOString().slice(0, 10);
}
