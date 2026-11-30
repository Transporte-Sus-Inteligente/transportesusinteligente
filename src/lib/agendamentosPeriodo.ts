import { supabase } from "@/integrations/supabase/client";
import type { Agendamento } from "./agendamentos";

export type TipoTransportePeriodo = "intermunicipal" | "municipal" | "hemodialise" | "todos";

export function chaveAgendamentosPeriodo(
  tela: "dashboard" | "diarias" | "base",
  inicio: string,
  fim: string,
  tipo: TipoTransportePeriodo,
) {
  // O prefixo mantém as invalidações operacionais já existentes.
  return ["agendamentos", tela, tipo, inicio, fim] as const;
}

/** Consulta dedicada: mesmas relações e apresentação da listagem legada, só no período solicitado. */
export async function listarAgendamentosNoPeriodo(
  inicio: string,
  fim: string,
  tipo: TipoTransportePeriodo,
) {
  if (!inicio || !fim || inicio > fim) return [];
  const PAGE = 1000;

  async function buscarPagina(from: number) {
    let q = supabase
      .from("agendamentos")
      .select(`
        *,
        pacientes!paciente_id (
          id, nome, cpf, cns, telefone, data_nascimento,
          cep, logradouro, numero, complemento, bairro, cidade, estado,
          comorbidades
        ),
        veiculos:veiculo_id (
          tipo, oficial
        ),
        motoristas:motorista_id (
          matricula
        )
      `)
      .gte("data_viagem", inicio)
      .lte("data_viagem", fim)
      .order("data_viagem", { ascending: true })
      .order("horario_procedimento", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);
    if (tipo !== "todos") q = q.eq("tipo_transporte", tipo);
    const { data, error } = await q;
    if (error) throw error;
    return data ?? [];
  }

  const data: Awaited<ReturnType<typeof buscarPagina>> = [];
  for (let from = 0; ; from += PAGE) {
    const lote = await buscarPagina(from);
    data.push(...lote);
    if (lote.length < PAGE) break;
  }

  // Preserva o fallback de bairro da listagem anterior sem gravar endereços.
  const cepsParaBuscar = Array.from(new Set(
    data.flatMap((r) => {
      const cep = r.cep?.replace(/\D/g, "") ?? "";
      return !r.bairro && cep.length === 8 ? [cep] : [];
    }),
  ));
  let refMap = new Map<string, string>();
  if (cepsParaBuscar.length > 0) {
    const { data: refs } = await supabase
      .from("ceps_referencia")
      .select("cep, bairro")
      .in("cep", cepsParaBuscar);
    if (refs) refMap = new Map(refs.map((r) => [r.cep, r.bairro || ""]));
  }

  return data.map((r) => {
    const p = r.pacientes;
    const bairroOficial = p?.bairro || r.bairro || refMap.get(r.cep?.replace(/\D/g, "") || "") || null;
    return {
      ...r,
      nome_paciente: p?.nome || r.nome_paciente,
      cpf: p?.cpf || r.cpf,
      telefone: p?.telefone || r.telefone,
      bairro: bairroOficial,
      logradouro: p?.logradouro || r.logradouro,
      numero: p?.numero || r.numero,
      complemento: p?.complemento || r.complemento,
      cidade: p?.cidade || r.cidade,
      veiculo_tipo: r.veiculos?.tipo || null,
      bairro_base: bairroOficial,
    } satisfies Agendamento & { veiculo_tipo: string | null; bairro_base: string | null };
  });
}