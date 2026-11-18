import { normNome } from "@/lib/unidades";
import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

export type Agendamento = Database["public"]["Tables"]["agendamentos"]["Row"];
export type AgendamentoInsert = Database["public"]["Tables"]["agendamentos"]["Insert"];
export type AgendamentoUpdate = Database["public"]["Tables"]["agendamentos"]["Update"];
export type StatusAgendamento = Database["public"]["Enums"]["agendamento_status"];

export type Acompanhante = {
  nome: string;
  cpf?: string;
  telefone?: string;
  vinculo?: string;
  observacao?: string;
};

export type ContatoEmergencia = {
  nome: string;
  telefone: string;
  vinculo?: string;
};

export const STATUS_LIST: StatusAgendamento[] = [
  "Agendado", "Confirmado", "Realizado", "Faltou", "Cancelado", "Sem contato",
];

export const RACA_COR_LIST = ["BRANCA", "PRETA", "PARDA", "AMARELA", "CAUCASIANO"] as const;
export type RacaCor = typeof RACA_COR_LIST[number];

export function calcularIdade(dataNasc?: string | null): number | null {
  if (!dataNasc) return null;
  const nasc = new Date(dataNasc);
  if (isNaN(nasc.getTime())) return null;
  const hoje = new Date();
  let idade = hoje.getFullYear() - nasc.getFullYear();
  const m = hoje.getMonth() - nasc.getMonth();
  if (m < 0 || (m === 0 && hoje.getDate() < nasc.getDate())) idade--;
  return idade >= 0 ? idade : null;
}

export function getAcompanhantes(r: Pick<Agendamento, "acompanhantes">): Acompanhante[] {
  const arr = (r.acompanhantes as unknown) as Acompanhante[] | null;
  return Array.isArray(arr) ? arr.filter((a) => a && typeof a === "object") : [];
}

export function getAcompanhantesPreenchidos(r: Pick<Agendamento, "acompanhantes">): Acompanhante[] {
  return getAcompanhantes(r).filter((a) => (a.nome ?? "").trim());
}

/** Quantidade total prevista de acompanhantes (identificados + pendentes). */
export function getQuantidadeAcompanhantes(r: Pick<Agendamento, "acompanhantes">): number {
  return getAcompanhantes(r).length;
}

/** Situação da identificação dos acompanhantes previstos. */
export function getStatusIdentificacaoAcompanhantes(r: Pick<Agendamento, "acompanhantes">): {
  total: number;
  identificados: number;
  pendentes: number;
  label: string;
} {
  const total = getQuantidadeAcompanhantes(r);
  const identificados = getAcompanhantesPreenchidos(r).length;
  const pendentes = total - identificados;
  let label: string;
  if (total === 0) label = "Sem acompanhante";
  else if (identificados === total) label = `Acompanhantes identificados (${total}/${total})`;
  else if (identificados === 0) label = `${total} acompanhante(s) pendente(s) de identificação`;
  else label = `${identificados} de ${total} acompanhante(s) identificado(s)`;
  return { total, identificados, pendentes, label };
}

/** Redimensiona a lista de acompanhantes preservando entradas já identificadas.
 *  - Aumentar: acrescenta placeholders vazios ao final.
 *  - Reduzir: remove primeiro placeholders vazios; depois, se ainda faltar,
 *    remove do fim (o chamador deve ter pedido confirmação antes).
 */
export function ajustarQuantidadeAcompanhantes(
  atual: Acompanhante[],
  novaQtd: number,
): Acompanhante[] {
  const qtd = Math.max(0, Math.floor(novaQtd));
  const lista = [...atual];
  if (qtd === lista.length) return lista;
  if (qtd > lista.length) {
    while (lista.length < qtd) lista.push({ nome: "", cpf: "" });
    return lista;
  }
  const remover = lista.length - qtd;
  let removidos = 0;
  for (let i = lista.length - 1; i >= 0 && removidos < remover; i--) {
    if (!(lista[i].nome ?? "").trim() && !(lista[i].cpf ?? "").trim()) {
      lista.splice(i, 1);
      removidos++;
    }
  }
  while (lista.length > qtd) lista.pop();
  return lista;
}

export function getContatoEmergencia(r: Pick<Agendamento, "contato_emergencia">): ContatoEmergencia | null {
  const c = r.contato_emergencia as unknown as ContatoEmergencia | null;
  return c && c.nome ? c : null;
}

export async function getUsuarioAtual(): Promise<string> {
  const { data: userData } = await supabase.auth.getUser();
  const user = userData.user;
  if (!user) return "Sistema";
  const { data: profile } = await supabase
    .from("profiles")
    .select("nome")
    .eq("user_id", user.id)
    .maybeSingle();
  return profile?.nome?.trim() || user.email || "Sistema";
}

/** @deprecated Atribuição via localStorage é insegura. Use getUsuarioAtual(). */
export function getUsuario(): string {
  return "Sistema";
}

/** @deprecated No-op preservado por compatibilidade. */
export function setUsuario(_nome: string) {
  // Identidade vem da sessão autenticada; este método não persiste mais nada.
}

/**
 * Lista agendamentos do fluxo INTERMUNICIPAL (transporte longo já existente).
 *
 * Etapa L.1: o filtro `tipo_transporte = 'intermunicipal'` garante que as
 * telas atuais (/novo, /viagens, /relatorio, /agenda, /base, /index,
 * /atendimento, /veiculos) sigam mostrando exatamente o que mostravam antes
 * do módulo municipal existir. O fluxo municipal (futuro) deve chamar
 * `listarAgendamentosPorTipo('municipal')`.
 */
export async function listarAgendamentos() {
  return listarAgendamentosPorTipo("intermunicipal");
}

export async function listarAgendamentosPorTipo(
  tipo: "intermunicipal" | "municipal" | "hemodialise" | "todos",
) {
  // O Data API limita cada requisição a 1.000 linhas. Sem paginação, os
  // agendamentos das datas mais distantes (ordenação ascendente) eram
  // silenciosamente truncados. Paginamos até esgotar os registros.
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



  // Pegar referências de CEP para preencher bairros vazios via Base de CEP (Fonte Oficial)
  const cepsParaBuscar = Array.from(new Set(
    (data ?? [])
      .filter(r => !r.bairro && r.cep && r.cep.replace(/\D/g, "").length === 8)
      .map(r => r.cep!.replace(/\D/g, ""))
  ));

  let refMap = new Map<string, string>();
  if (cepsParaBuscar.length > 0) {
    const { data: refs } = await supabase
      .from("ceps_referencia")
      .select("cep, bairro")
      .in("cep", cepsParaBuscar);
    if (refs) refMap = new Map(refs.map(r => [r.cep, r.bairro || ""]));
  }
  
  return (data ?? []).map(r => {
    const p = (r as any).pacientes;
    const bairroOficial = p?.bairro || r.bairro || refMap.get(r.cep?.replace(/\D/g, "") || "") || null;
    
    return {
      ...r,
      // Dados do paciente sempre da fonte oficial
      nome_paciente: p?.nome || r.nome_paciente,
      cpf: p?.cpf || r.cpf,
      telefone: p?.telefone || r.telefone,
      bairro: bairroOficial,
      logradouro: p?.logradouro || r.logradouro,
      numero: p?.numero || r.numero,
      complemento: p?.complemento || r.complemento,
      cidade: p?.cidade || r.cidade,
      // Metadados
      veiculo_tipo: (r as any).veiculos?.tipo || null,
      bairro_base: bairroOficial
    };
  });
}

export async function criarAgendamento(input: AgendamentoInsert) {
  const usuario = await getUsuarioAtual();
  const idade = calcularIdade(input.data_nascimento);
  const { data: userData } = await supabase.auth.getUser();
  const userId = userData.user?.id ?? null;
  const payload = {
    ...input,
    idade: idade ?? input.idade ?? null,
    criado_por: usuario,
    atualizado_por: usuario,
    criado_por_user_id: userId,
  };

  // dedup por CPF + data + unidade + horário (comparação em JS: filtro ilike
  // sobre coluna `time` falha no PostgREST e o erro era silenciosamente ignorado)
  const norm = (v: string) => (v.length >= 5 ? v.slice(0, 5) : v);
  const { data: dup } = await supabase
    .from("agendamentos")
    .select("id, unidade_destino, procedimento, horario_procedimento")
    .eq("cpf", payload.cpf!)
    .eq("data_viagem", payload.data_viagem!)
    .neq("status", "Cancelado");

  const mesmaHora = (dup ?? []).filter(
    (r) => norm(String((r as any).horario_procedimento ?? "")) === norm(payload.horario_procedimento!),
  );

  if (mesmaHora.length > 0) {
    const coincidencia = mesmaHora.some(r => 
      normNome((r as any).unidade_destino) === normNome(payload.unidade_destino!) ||
      normNome((r as any).procedimento) === normNome(payload.procedimento!)
    );


    if (coincidencia) {
      throw new Error("Já existe um agendamento ativo para este paciente nesse horário e unidade/procedimento.");
    }
  }



  const { data, error } = await supabase
    .from("agendamentos")
    .insert(payload)
    .select()
    .single();
  if (error) {
    // PostgrestError não é instância de Error — sem isto a tela mostrava só "Erro ao salvar".
    if (error.code === "23505") {
      throw new Error("Já existe um agendamento ativo para este paciente nessa data, unidade e horário.");
    }
    throw new Error(error.message || "Não foi possível salvar o agendamento.");
  }

  await supabase.from("historico_alteracoes").insert({
    agendamento_id: data.id,
    usuario_responsavel: usuario,
    acao: "Criação",
    dados_novos: data as never,
  });

  return data;
}

export async function atualizarAgendamento(id: string, patch: AgendamentoUpdate) {
  const usuario = await getUsuarioAtual();
  const { data: anterior } = await supabase
    .from("agendamentos").select("*").eq("id", id).single();

  // Campos válidos para UPDATE na tabela 'agendamentos' conforme schema
  // (Removemos campos computados/aliados como bairro_base, veiculo_tipo, etc)
  const allowedKeys: (keyof AgendamentoUpdate)[] = [
    "status", "acompanhantes", "observacoes", "data_viagem", "horario_procedimento",
    "municipio_destino", "unidade_destino", "procedimento", "necessidade_especial",
    "necessita_acompanhante", "necessita_maqueiro", "restricao_veiculo",
    "observacoes_comorbidades_transporte", "nome_paciente", "cpf", "telefone",
    "data_nascimento", "cns", "idade", "cep", "logradouro", "numero",
    "bairro", "cidade", "estado", "complemento", "raca_cor", "unidade_solicitante",
    "veiculo_id", "veiculo", "veiculo_placa", "motorista_id", "motorista_nome",
    "motorista_telefone", "modo_motorista", "horario_saida", "horario_retorno_previsto",
    "local_saida", "local_embarque", "observacao_viagem", "nome_acompanhante", "atualizado_por",
    "possui_diaria", "valor_diaria", "km_inicial", "km_final"
  ];

  const finalPatch: AgendamentoUpdate = { atualizado_por: usuario };
  for (const key of allowedKeys) {
    if (patch[key] !== undefined) {
      (finalPatch as any)[key] = patch[key];
    }
  }

  if (patch.data_nascimento !== undefined) {
    finalPatch.idade = calcularIdade(patch.data_nascimento);
  }

  const query = supabase
    .from("agendamentos")
    .update(finalPatch)
    .eq("id", id);

  // Garantia de atomicidade: se estiver tentando alocar um veículo,
  // só permite se o campo 'veiculo_id' ainda estiver nulo.
  if (finalPatch.veiculo_id !== undefined && finalPatch.veiculo_id !== null) {
    query.is("veiculo_id", null);
  }

  const { error } = await query.select().single();

  if (error) {
    if (finalPatch.veiculo_id !== undefined && finalPatch.veiculo_id !== null && error.code === "PGRST116") {
      throw new Error("Este agendamento já foi incluído em outra viagem por outro operador.");
    }
    throw error;
  }

  // Verificação de persistência: relê o registro e compara os campos enviados.
  // Só consideramos "salvo" se o banco realmente devolver os novos valores.
  const { data: verificado, error: erroVerificacao } = await supabase
    .from("agendamentos").select("*").eq("id", id).single();
  if (erroVerificacao || !verificado) {
    throw new Error("Não foi possível confirmar a gravação no banco. Tente novamente.");
  }

  const normalizar = (v: unknown): string => {
    if (v === null || v === undefined) return "";
    if (typeof v === "object") return JSON.stringify(v);
    const s = String(v).trim();
    // Horários: comparar sempre em HH:MM
    if (/^\d{2}:\d{2}(:\d{2})?$/.test(s)) return s.slice(0, 5);
    return s;
  };

  const divergentes = (Object.keys(finalPatch) as (keyof AgendamentoUpdate)[]).filter(
    (k) => k !== "atualizado_por" && normalizar((verificado as never)[k]) !== normalizar(finalPatch[k]),
  );
  if (divergentes.length > 0) {
    throw new Error(
      `A alteração não foi gravada no banco (campos: ${divergentes.join(", ")}). Verifique suas permissões e tente novamente.`,
    );
  }

  await supabase.from("historico_alteracoes").insert({
    agendamento_id: id,
    usuario_responsavel: usuario,
    acao: patch.status === "Cancelado" ? "Cancelamento" : "Edição",
    dados_anteriores: anterior as never,
    dados_novos: verificado as never,
  });
  return verificado;
}


// ============================================================
// Desassociação logística: retira o paciente do veículo/viagem
// SEM excluir ou cancelar o agendamento.
//
// Não altera: data, horário, procedimento, unidade, acompanhantes,
// dados cadastrais ou status de cancelamento. Somente desfaz a
// alocação de transporte (veículo, motorista e janela da viagem).
// ============================================================

export type ResultadoRetirada = {
  ok: string[];
  erros: { id: string; nome: string; mensagem: string }[];
};

export async function retirarDaViagem(id: string): Promise<Agendamento> {
  const usuario = await getUsuarioAtual();
  const { data: anterior, error: errAnterior } = await supabase
    .from("agendamentos").select("*").eq("id", id).single();
  if (errAnterior) throw errAnterior;
  if (!anterior) throw new Error("Agendamento não encontrado.");

  const { data, error } = await supabase
    .from("agendamentos")
    .update({
      veiculo_id: null,
      veiculo: null,
      veiculo_placa: null,
      motorista_id: null,
      motorista_nome: null,
      motorista_telefone: null,
      modo_motorista: "motorista_definido",
      horario_saida: null,
      horario_retorno_previsto: null,
      local_saida: null,
      atualizado_por: usuario,
      // Status volta ao fluxo logístico apenas quando estava marcado como
      // "Veiculo definido"; qualquer outro status é preservado.
      ...(anterior.status === "Veiculo definido"
        ? { status: "Aguardando logistica" as StatusAgendamento }
        : {}),
    })
    .eq("id", id)
    .select()
    .single();
  if (error) throw error;

  await supabase.from("historico_alteracoes").insert({
    agendamento_id: id,
    usuario_responsavel: usuario,
    acao: "Paciente retirado da viagem",
    dados_anteriores: {
      paciente_id: anterior.paciente_id,
      nome_paciente: anterior.nome_paciente,
      data_viagem: anterior.data_viagem,
      veiculo_id: anterior.veiculo_id,
      veiculo: anterior.veiculo,
      veiculo_placa: anterior.veiculo_placa,
      motorista_id: anterior.motorista_id,
      motorista_nome: anterior.motorista_nome,
      horario_saida: anterior.horario_saida,
      horario_retorno_previsto: anterior.horario_retorno_previsto,
    } as never,
    dados_novos: { veiculo_id: null, motorista_id: null } as never,
  });

  return data;
}

export async function retirarDaViagemEmLote(
  itens: { id: string; nome_paciente: string }[],
): Promise<ResultadoRetirada> {
  const resultado: ResultadoRetirada = { ok: [], erros: [] };
  for (const it of itens) {
    try {
      await retirarDaViagem(it.id);
      resultado.ok.push(it.id);
    } catch (e) {
      resultado.erros.push({ id: it.id, nome: it.nome_paciente, mensagem: (e as Error).message });
    }
  }
  return resultado;
}

/** Dados logísticos de uma viagem existente (nenhum dado clínico/cadastral é alterado). */
export type DadosViagemAssociacao = {
  veiculo_id: string;
  veiculo: string | null;
  veiculo_placa: string | null;
  motorista_id: string | null;
  motorista_nome: string | null;
  motorista_telefone: string | null;
  motorista_matricula?: string | null;
  /** motorista_definido | plantao | motorista_externo */
  modo_motorista?: string | null;
  horario_saida: string;
  horario_retorno_previsto: string | null;
  local_saida: string | null;
  observacao_viagem?: string | null;
};

/**
 * Associa agendamentos JÁ EXISTENTES a uma viagem existente.
 * Faz apenas UPDATE dos campos logísticos — nunca INSERT em agendamentos/pacientes,
 * e nunca altera paciente, data, horário, procedimento, município, unidade,
 * acompanhantes ou endereço.
 */
export async function associarAgendamentosAViagem(
  ids: string[],
  viagem: DadosViagemAssociacao,
): Promise<ResultadoRetirada> {
  const usuario = await getUsuarioAtual();
  const resultado: ResultadoRetirada = { ok: [], erros: [] };

  for (const id of ids) {
    try {
      // 1. UPDATE condicional atômico no banco (WHERE veiculo_id IS NULL)
      // Isso impede que dois operadores aloquem o mesmo agendamento simultaneamente.
      const { data: updatedRows, error: updateError } = await supabase
        .from("agendamentos")
        .update({
          veiculo_id: viagem.veiculo_id,
          veiculo: viagem.veiculo,
          veiculo_placa: viagem.veiculo_placa,
          motorista_id: viagem.motorista_id,
          motorista_nome: viagem.motorista_nome,
          motorista_telefone: viagem.motorista_telefone,
          modo_motorista: viagem.modo_motorista ?? "motorista_definido",
          horario_saida: viagem.horario_saida,
          horario_retorno_previsto: viagem.horario_retorno_previsto,
          local_saida: viagem.local_saida,
          status: "Veiculo definido" as StatusAgendamento,
          atualizado_por: usuario,
          ...(viagem.observacao_viagem ? { observacao_viagem: viagem.observacao_viagem } : {})
        })
        .eq("id", id)
        .is("veiculo_id", null) // Garantia de atomicidade: só atualiza se ainda estiver livre
        .select("id, nome_paciente, status");

      if (updateError) throw updateError;
      
      // Se nenhuma linha foi afetada, significa que o WHERE falhou (já alocado)
      if (!updatedRows || updatedRows.length === 0) {
        throw new Error(`Este agendamento já foi incluído em outra viagem por outro operador.`);
      }

      const atual = updatedRows[0];

      await supabase.from("historico_alteracoes").insert({
        agendamento_id: id,
        usuario_responsavel: usuario,
        acao: "Paciente adicionado à viagem",
        dados_anteriores: { veiculo_id: null } as never,
        dados_novos: { ...viagem, status: "Veiculo definido" } as never,
      });

      resultado.ok.push(id);
    } catch (e) {
      resultado.erros.push({ id, nome: id, mensagem: (e as Error).message });
    }
  }

  return resultado;
}




export async function cancelarAgendamento(id: string, motivo?: string) {
  return atualizarAgendamento(id, {
    status: "Cancelado",
    observacoes: motivo ? `[CANCELADO] ${motivo}` : undefined,
  });
}

export async function listarHistorico(agendamentoId: string) {
  const { data, error } = await supabase
    .from("historico_alteracoes")
    .select("*")
    .eq("agendamento_id", agendamentoId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return data;
}

// ============================================================
// Marcação em bloco: várias sessões (datas/horários) para o
// MESMO paciente/unidade/procedimento em uma única operação.
// ============================================================

export type SessaoBloco = { data_viagem: string; horario_procedimento: string };

export type ComunsBloco = Omit<
  AgendamentoInsert,
  "data_viagem" | "horario_procedimento" | "grupo_agendamento_id" | "criado_por" | "atualizado_por" | "criado_por_user_id"
>;

export type ResultadoBloco = {
  grupo_agendamento_id: string;
  criados: Agendamento[];
  ignoradas_duplicadas: SessaoBloco[];
};

/**
 * Cria N agendamentos de uma vez, todos vinculados pelo mesmo
 * `grupo_agendamento_id`. Detecta duplicidades no banco (mesmo CPF +
 * unidade + data + horário não cancelados) e as ignora, retornando
 * a lista dos que foram efetivamente criados e das sessões descartadas.
 *
 * A inserção é atômica: em caso de falha do INSERT em lote, nenhum
 * registro parcial é persistido.
 */
export async function criarAgendamentosEmLote(
  comuns: ComunsBloco,
  sessoes: SessaoBloco[],
  opts: { ignorarDuplicadasSilenciosamente?: boolean } = {},
): Promise<ResultadoBloco> {
  if (sessoes.length === 0) throw new Error("Informe pelo menos uma data/horário.");
  if (!comuns.cpf || !comuns.unidade_destino || !comuns.municipio_destino || !comuns.procedimento) {
    throw new Error("Paciente, município, unidade e procedimento são obrigatórios.");
  }

  // Duplicidade interna do próprio bloco (defesa em profundidade — UI já valida).
  const chaves = new Set<string>();
  for (const s of sessoes) {
    const k = `${s.data_viagem}|${s.horario_procedimento}`;
    if (chaves.has(k)) throw new Error("Existem sessões idênticas (mesma data e horário) dentro do bloco.");
    chaves.add(k);
  }

  const usuario = await getUsuarioAtual();
  const { data: userData } = await supabase.auth.getUser();
  const userId = userData.user?.id ?? null;
  const idade = calcularIdade(comuns.data_nascimento);
  const grupo_agendamento_id = (globalThis.crypto ?? crypto).randomUUID();

  // Duplicidades já existentes no banco (mesmo CPF+datas do bloco).
  // A validação de unidade/procedimento agora usa normNome.
  const datas = Array.from(new Set(sessoes.map((s) => s.data_viagem)));
  const { data: existentes, error: errBusca } = await supabase
    .from("agendamentos")
    .select("data_viagem, horario_procedimento, unidade_destino, procedimento")
    .eq("cpf", comuns.cpf)
    .in("data_viagem", datas)
    .neq("status", "Cancelado");
  if (errBusca) throw errBusca;

  if (existentes && existentes.length > 0) {
    const sessoesConflitantes = sessoes.filter(s => 
      existentes.some(e => 
        e.data_viagem === s.data_viagem &&
        e.horario_procedimento?.slice(0, 5) === s.horario_procedimento.slice(0, 5) &&
        (normNome((e as any).unidade_destino) === normNome(comuns.unidade_destino!) ||
         normNome((e as any).procedimento) === normNome(comuns.procedimento!))
      )
    );
    
    if (sessoesConflitantes.length > 0) {
      const datasConflito = sessoesConflitantes.map(s => new Date(s.data_viagem).toLocaleDateString('pt-BR')).join(', ');
      throw new Error(`Já existem agendamentos ativos para este paciente nas seguintes datas/horários: ${datasConflito}. Verifique se as unidades/procedimentos são equivalentes.`);
    }
  }


  const norm = (v: string) => (v.length >= 5 ? v.slice(0, 5) : v);
  
  const duplicadas: SessaoBloco[] = [];
  const aInserir: SessaoBloco[] = [];
  
  for (const s of sessoes) {
    const conflito = existentes?.some(e => 
      e.data_viagem === s.data_viagem &&
      norm(String(e.horario_procedimento)) === norm(s.horario_procedimento) &&
      (normNome((e as any).unidade_destino) === normNome(comuns.unidade_destino!) ||
       normNome((e as any).procedimento) === normNome(comuns.procedimento!))
    );
    
    if (conflito) duplicadas.push(s);
    else aInserir.push(s);
  }

  if (duplicadas.length > 0 && !opts.ignorarDuplicadasSilenciosamente) {
    const lista = duplicadas.map((d) => `${d.data_viagem.split("-").reverse().join("/")} ${d.horario_procedimento}`).join(", ");
    throw new Error(`Existem ${duplicadas.length} sessão(ões) já cadastradas para este paciente com unidades/procedimentos equivalentes: ${lista}.`);
  }


  if (aInserir.length === 0) {
    return { grupo_agendamento_id, criados: [], ignoradas_duplicadas: duplicadas };
  }

  const payloads: AgendamentoInsert[] = aInserir.map((s) => ({
    ...comuns,
    data_viagem: s.data_viagem,
    horario_procedimento: s.horario_procedimento,
    idade: idade ?? comuns.idade ?? null,
    criado_por: usuario,
    atualizado_por: usuario,
    criado_por_user_id: userId,
    grupo_agendamento_id,
    // Cópia própria do array de acompanhantes por sessão (evita referência compartilhada).
    acompanhantes: Array.isArray(comuns.acompanhantes)
      ? (JSON.parse(JSON.stringify(comuns.acompanhantes)) as never)
      : (comuns.acompanhantes as never),
  }));

  // INSERT atômico em lote.
  const { data, error } = await supabase.from("agendamentos").insert(payloads).select();
  if (error) throw error;
  const criados = (data ?? []) as Agendamento[];

  if (criados.length > 0) {
    await supabase.from("historico_alteracoes").insert(
      criados.map((a) => ({
        agendamento_id: a.id,
        usuario_responsavel: usuario,
        acao: "Criação",
        dados_novos: a as never,
      })),
    );
  }

  return { grupo_agendamento_id, criados, ignoradas_duplicadas: duplicadas };
}

/** Lista sessões pertencentes ao mesmo bloco (ordenadas por data/horário). */
export async function listarAgendamentosDoBloco(grupoId: string) {
  const { data, error } = await supabase
    .from("agendamentos")
    .select("id, data_viagem, horario_procedimento, status")
    .eq("grupo_agendamento_id", grupoId)
    .order("data_viagem", { ascending: true })
    .order("horario_procedimento", { ascending: true });
  if (error) throw error;
  return data ?? [];
}

// ============================================================
// Edição de horários de uma viagem já criada
//
// A "viagem" é derivada dos agendamentos (data + veículo + motorista +
// saída + retorno). Editar os horários faz UPDATE apenas dos campos
// logísticos `horario_saida` e `horario_retorno_previsto` de TODOS os
// agendamentos da viagem. NUNCA altera horario_procedimento (horário do
// atendimento), paciente, unidade, município, acompanhantes, veículo ou
// motorista, e nunca cria/remove associações.
// ============================================================

export type ConflitoViagem = { tipo: "veiculo" | "motorista"; saida: string; retorno: string };

/** Detecta conflito de veículo/motorista ignorando os agendamentos da própria viagem. */
export function detectarConflitoEdicaoViagem(params: {
  data: string;
  veiculo_id: string;
  motorista_id: string | null;
  validarMotorista: boolean;
  saida: string;
  retorno: string | null;
  idsDaViagem: string[];
  agendamentos: Agendamento[];
}): ConflitoViagem | null {
  const min = (t?: string | null) => {
    const m = String(t ?? "").match(/^(\d{1,2}):(\d{2})/);
    return m ? Number(m[1]) * 60 + Number(m[2]) : null;
  };
  const s = min(params.saida);
  const r = min(params.retorno);
  if (s === null || r === null) return null;
  const ids = new Set(params.idsDaViagem);
  for (const a of params.agendamentos) {
    if (ids.has(a.id)) continue;
    if (a.data_viagem !== params.data) continue;
    if (a.status === "Cancelado") continue;
    const as = min(a.horario_saida);
    const ar = min(a.horario_retorno_previsto);
    if (as === null || ar === null) continue;
    if (!(as < r && s < ar)) continue;
    if (a.veiculo_id === params.veiculo_id) {
      return { tipo: "veiculo", saida: String(a.horario_saida), retorno: String(a.horario_retorno_previsto) };
    }
    if (params.validarMotorista && params.motorista_id && a.motorista_id === params.motorista_id) {
      return { tipo: "motorista", saida: String(a.horario_saida), retorno: String(a.horario_retorno_previsto) };
    }
  }
  return null;
}

export async function atualizarHorariosDaViagem(
  ids: string[],
  novo: { horario_saida: string; horario_retorno_previsto: string | null },
): Promise<number> {
  if (ids.length === 0) throw new Error("Viagem sem agendamentos associados.");
  const usuario = await getUsuarioAtual();

  const { data: anteriores, error: errAnt } = await supabase
    .from("agendamentos")
    .select("id, horario_saida, horario_retorno_previsto, veiculo, veiculo_placa, data_viagem")
    .in("id", ids);
  if (errAnt) throw errAnt;

  const { error } = await supabase
    .from("agendamentos")
    .update({
      horario_saida: novo.horario_saida,
      horario_retorno_previsto: novo.horario_retorno_previsto,
      atualizado_por: usuario,
    })
    .in("id", ids);
  if (error) throw error;

  const registros = (anteriores ?? []).map((a) => ({
    agendamento_id: a.id,
    usuario_responsavel: usuario,
    acao: `Horário da viagem alterado de ${String(a.horario_saida ?? "—").slice(0, 5)}–${String(a.horario_retorno_previsto ?? "—").slice(0, 5)} para ${novo.horario_saida.slice(0, 5)}–${(novo.horario_retorno_previsto ?? "—").slice(0, 5)}`,
    dados_anteriores: {
      data_viagem: a.data_viagem,
      veiculo: a.veiculo,
      veiculo_placa: a.veiculo_placa,
      horario_saida: a.horario_saida,
      horario_retorno_previsto: a.horario_retorno_previsto,
    } as never,
    dados_novos: {
      horario_saida: novo.horario_saida,
      horario_retorno_previsto: novo.horario_retorno_previsto,
    } as never,
  }));
  if (registros.length > 0) {
    await supabase.from("historico_alteracoes").insert(registros);
  }
  return ids.length;
}


// ============================================================
// IDENTIFICAÇÃO POSTERIOR DO MOTORISTA (viagem em PLANTÃO)
// Preserva a mesma viagem: pacientes, veículo, horários e destinos.
// ============================================================

export async function identificarMotoristaDaViagem(
  ids: string[],
  motorista: { id: string; nome: string; telefone: string | null },
): Promise<number> {
  if (ids.length === 0) throw new Error("Viagem sem agendamentos associados.");
  const usuario = await getUsuarioAtual();

  const { data: anteriores, error: errAnt } = await supabase
    .from("agendamentos")
    .select("id, motorista_id, motorista_nome, modo_motorista, data_viagem, veiculo, horario_saida, horario_retorno_previsto")
    .in("id", ids);
  if (errAnt) throw errAnt;

  const { error } = await supabase
    .from("agendamentos")
    .update({
      motorista_id: motorista.id,
      motorista_nome: motorista.nome,
      motorista_telefone: motorista.telefone,
      modo_motorista: "motorista_definido",
      atualizado_por: usuario,
    })
    .in("id", ids);
  if (error) throw error;

  const registros = (anteriores ?? []).map((a) => ({
    agendamento_id: a.id,
    usuario_responsavel: usuario,
    acao: `Motorista identificado: PLANTÃO → ${motorista.nome}`,
    dados_anteriores: {
      motorista_id: a.motorista_id,
      motorista_nome: a.motorista_nome,
      modo_motorista: a.modo_motorista,
      data_viagem: a.data_viagem,
      veiculo: a.veiculo,
      horario_saida: a.horario_saida,
      horario_retorno_previsto: a.horario_retorno_previsto,
    } as never,
    dados_novos: {
      motorista_id: motorista.id,
      motorista_nome: motorista.nome,
      modo_motorista: "motorista_definido",
    } as never,
  }));
  if (registros.length > 0) await supabase.from("historico_alteracoes").insert(registros);
  return ids.length;
}


// ============================================================
// TROCA DE VEÍCULO / MOTORISTA DE UMA VIAGEM JÁ CRIADA
// Atualiza SOMENTE os campos logísticos de todos os agendamentos da
// viagem, em uma única operação (statement atômico). Não altera dados
// do paciente, horário de procedimento, unidade ou destino, e nunca
// cria/remove associações.
// ============================================================

export const MOTIVOS_ALTERACAO_VIAGEM = [
  "Manutenção do veículo",
  "Pane / problema mecânico",
  "Motorista indisponível",
  "Troca operacional de escala",
  "Reorganização logística",
  "Capacidade / necessidade do paciente",
] as const;

export type RecursosViagem = {
  veiculo_id: string;
  veiculo: string;
  veiculo_placa: string;
  motorista_id: string | null;
  motorista_nome: string | null;
  motorista_telefone: string | null;
  modo_motorista: string;
};

export async function alterarRecursosDaViagem(
  ids: string[],
  novo: RecursosViagem,
  motivo: string,
): Promise<number> {
  if (ids.length === 0) throw new Error("Viagem sem agendamentos associados.");
  const motivoLimpo = motivo.trim();
  if (!motivoLimpo) throw new Error("Informe o motivo da alteração da viagem.");
  const usuario = await getUsuarioAtual();

  const { data: anteriores, error: errAnt } = await supabase
    .from("agendamentos")
    .select(
      "id, veiculo_id, veiculo, veiculo_placa, motorista_id, motorista_nome, motorista_telefone, modo_motorista, data_viagem, horario_saida, horario_retorno_previsto",
    )
    .in("id", ids);
  if (errAnt) throw errAnt;

  const { error } = await supabase
    .from("agendamentos")
    .update({
      veiculo_id: novo.veiculo_id,
      veiculo: novo.veiculo,
      veiculo_placa: novo.veiculo_placa,
      motorista_id: novo.motorista_id,
      motorista_nome: novo.motorista_nome,
      motorista_telefone: novo.motorista_telefone,
      modo_motorista: novo.modo_motorista,
      atualizado_por: usuario,
    })
    .in("id", ids);
  if (error) throw error;

  const registros = (anteriores ?? []).map((a) => ({
    agendamento_id: a.id,
    usuario_responsavel: usuario,
    acao: `Viagem alterada: veículo ${a.veiculo ?? "—"} → ${novo.veiculo}; motorista ${a.motorista_nome ?? (a.modo_motorista === "plantao" ? "PLANTÃO" : "—")} → ${novo.motorista_nome ?? (novo.modo_motorista === "plantao" ? "PLANTÃO" : "—")}. Motivo: ${motivoLimpo}`,
    dados_anteriores: {
      veiculo_id: a.veiculo_id,
      veiculo: a.veiculo,
      veiculo_placa: a.veiculo_placa,
      motorista_id: a.motorista_id,
      motorista_nome: a.motorista_nome,
      motorista_telefone: a.motorista_telefone,
      modo_motorista: a.modo_motorista,
      data_viagem: a.data_viagem,
      horario_saida: a.horario_saida,
      horario_retorno_previsto: a.horario_retorno_previsto,
    } as never,
    dados_novos: { ...novo, motivo: motivoLimpo } as never,
  }));
  if (registros.length > 0) await supabase.from("historico_alteracoes").insert(registros);
  return ids.length;
}


// ============================================================
// CONFIRMAÇÃO EM LOTE (atendimento)
// Aplica SOMENTE o status "Confirmado" aos agendamentos selecionados,
// em uma única operação. A revalidação de status acontece no próprio
// UPDATE (filtro por status pendente), de forma que registros já
// Confirmados / Faltou / Cancelado por outro usuário NÃO são
// sobrescritos silenciosamente. Nada mais é alterado.
// ============================================================

/** Status considerados "finalizados": nunca sobrescritos pela confirmação em lote. */
export const STATUS_FINALIZADOS: StatusAgendamento[] = ["Confirmado", "Faltou", "Cancelado", "Realizado"];

/** Um agendamento é elegível à confirmação em lote quando ainda está pendente. */
export function isConfirmavelEmLote(r: Pick<Agendamento, "status">): boolean {
  return !STATUS_FINALIZADOS.includes(r.status);
}

export type ResultadoConfirmacaoLote = {
  solicitados: number;
  confirmados: number;
  naoAlterados: Array<{ id: string; nome_paciente: string; status: StatusAgendamento }>;
};

export async function confirmarAgendamentosEmLote(ids: string[]): Promise<ResultadoConfirmacaoLote> {
  if (ids.length === 0) throw new Error("Nenhum agendamento selecionado.");
  const usuario = await getUsuarioAtual();

  // Estado imediatamente anterior (para histórico individual e para o relatório de exceções)
  const { data: anteriores, error: errAnt } = await supabase
    .from("agendamentos")
    .select("id, nome_paciente, status")
    .in("id", ids);
  if (errAnt) throw errAnt;

  const pendentes = (anteriores ?? []).filter((a) => isConfirmavelEmLote(a));
  const idsPendentes = pendentes.map((a) => a.id);

  let alterados: Array<{ id: string; nome_paciente: string; status: StatusAgendamento }> = [];
  if (idsPendentes.length > 0) {
    // Revalidação atômica: só atualiza quem AINDA não está finalizado.
    const { data, error } = await supabase
      .from("agendamentos")
      .update({ status: "Confirmado", atualizado_por: usuario })
      .in("id", idsPendentes)
      .not("status", "in", `(${STATUS_FINALIZADOS.map((s) => `"${s}"`).join(",")})`)
      .select("id, nome_paciente, status");
    if (error) throw error;
    alterados = data ?? [];
  }

  const idsAlterados = new Set(alterados.map((a) => a.id));

  if (alterados.length > 0) {
    const agora = new Date().toISOString();
    const registros = alterados.map((a) => {
      const antes = pendentes.find((p) => p.id === a.id);
      return {
        agendamento_id: a.id,
        usuario_responsavel: usuario,
        acao: `Confirmação em lote: ${antes?.status ?? "—"} → Confirmado`,
        dados_anteriores: { status: antes?.status ?? null } as never,
        dados_novos: { status: "Confirmado", origem: "Confirmação em lote", em: agora } as never,
      };
    });
    await supabase.from("historico_alteracoes").insert(registros);
  }

  const naoAlterados = (anteriores ?? [])
    .filter((a) => !idsAlterados.has(a.id))
    .map((a) => ({ id: a.id, nome_paciente: a.nome_paciente, status: a.status }));

  return { solicitados: ids.length, confirmados: alterados.length, naoAlterados };
}

/**
 * Referência visual (somente leitura): veículos e motoristas que já participam
 * de algum agendamento ativo (não cancelado) nas datas informadas.
 * Não interfere em capacidade, disponibilidade ou conflito.
 */
export async function listarRecursosUtilizadosNasDatas(
  datas: string[],
): Promise<{ veiculos: Set<string>; motoristas: Set<string> }> {
  const veiculos = new Set<string>();
  const motoristas = new Set<string>();
  if (datas.length === 0) return { veiculos, motoristas };
  const { data, error } = await supabase
    .from("agendamentos")
    .select("veiculo_id, motorista_id, status")
    .in("data_viagem", datas)
    .neq("status", "Cancelado");
  if (error) throw error;
  for (const r of data ?? []) {
    if (r.veiculo_id) veiculos.add(r.veiculo_id);
    if (r.motorista_id) motoristas.add(r.motorista_id);
  }
  return { veiculos, motoristas };
}
