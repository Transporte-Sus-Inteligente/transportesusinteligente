import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import type { Json } from "@/integrations/supabase/types";
import { normalizarCEP } from "./cep";
import { normalizarString, ordenarLogradourosPorSimilaridade } from "./cepsPadronizacao";

export const buscarCepLocal = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({ cep: z.string() }).parse(data))
  .handler(async ({ data, context }) => {
    const cepNorm = normalizarCEP(data.cep);
    if (cepNorm.length !== 8) return null;

    const { data: registro, error } = await context.supabase
      .from("ceps_referencia")
      .select("*")
      .eq("cep", cepNorm)
      .maybeSingle();

    if (error) throw new Error(error.message);
    return registro;
  });

export const listarImportacoesCep = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => v)
  .handler(async ({ context }) => {
    const { data, error } = await context.supabase
      .from("ceps_importacoes")
      .select(`
        *,
        profiles:criado_por (
          nome
        )
      `)
      .order("created_at", { ascending: false });

    if (error) throw new Error(error.message);
    
    return (data || []).map(imp => ({
      ...imp,
      usuario_nome: (imp as any).profiles?.nome || "Desconhecido"
    }));
  });

export const importarBaseCeps = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({
    arquivo_nome: z.string(),
    total_registros: z.number(),
    detalhes: z.record(z.string(), z.unknown()).optional(),
    ceps: z.array(z.object({
      cep: z.string().regex(/^\d{8}$/),
      logradouro: z.string().optional().nullable(),
      bairro: z.string().optional().nullable(),
      municipio: z.string().optional().nullable(),
      uf: z.string().optional().nullable(),
      codigo_ibge: z.string().optional().nullable(),
      fonte_consulta: z.string().optional().nullable(),
    })).min(1).max(10000),
  }).parse(data))
  .handler(async ({ data, context }) => {
    const { data: result, error } = await context.supabase.rpc("importar_base_ceps", {
      _ceps: data.ceps,
      _arquivo_nome: data.arquivo_nome,
      _total_registros: data.total_registros,
      _detalhes: (data.detalhes ?? {}) as Json,
    });

    if (error) throw new Error(error.message);
    const importacao = result?.[0];
    if (!importacao) throw new Error("A importação não retornou confirmação.");
    return importacao;
  });

export const corrigirPacientesPorCeps = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({
    importacaoId: z.string().optional(),
  }).parse(data))
  .handler(async ({ data, context }) => {
    // 1. Pegar todos os pacientes com CEP preenchido (8 dígitos)
    const { data: pacientes, error: pError } = await context.supabase
      .from("pacientes")
      .select("id, nome, cep, logradouro, bairro, cidade, estado, numero, complemento");

    if (pError) throw new Error(pError.message);

    const cepsPacientes = Array.from(new Set(pacientes.map(p => normalizarCEP(p.cep)).filter(c => c.length === 8)));
    
    // 2. Pegar referências para esses CEPs
    const { data: referencias, error: rError } = await context.supabase
      .from("ceps_referencia")
      .select("*")
      .in("cep", cepsPacientes);

    if (rError) throw new Error(rError.message);

    const refMap = new Map(referencias.map(r => [r.cep, r]));
    const historico: any[] = [];
    const updates: any[] = [];
    let corrigidos = 0;

    for (const p of pacientes) {
      const cepNorm = normalizarCEP(p.cep);
      const ref = refMap.get(cepNorm);
      if (!ref) continue;

      let mudou = false;
      const camposParaComparar = [
        { campo: "logradouro", ref: ref.logradouro, pac: p.logradouro },
        { campo: "bairro", ref: ref.bairro, pac: p.bairro },
        { campo: "cidade", ref: ref.municipio, pac: p.cidade },
        { campo: "estado", ref: ref.uf, pac: p.estado },
      ];

      for (const item of camposParaComparar) {
        const valRef = (item.ref || "").trim().toUpperCase();
        const valPac = (item.pac || "").trim().toUpperCase();

        if (valRef && valRef !== valPac) {
          historico.push({
            paciente_id: p.id,
            importacao_id: data.importacaoId,
            campo: item.campo,
            valor_anterior: item.pac,
            valor_novo: item.ref,
            motivo: "Correção automática via base de CEP",
            cep_utilizado: cepNorm,
            criado_por_user_id: context.userId
          });
          p[item.campo as keyof typeof p] = item.ref as any;
          mudou = true;
        }
      }

      if (mudou) {
        updates.push({
          id: p.id,
          logradouro: p.logradouro,
          bairro: p.bairro,
          cidade: p.cidade,
          estado: p.estado,
          updated_at: new Date().toISOString()
        });
        corrigidos++;
      }
    }

    // Aplicar updates e salvar histórico
    if (updates.length > 0) {
      // Supabase não tem update em lote por ID num único comando eficiente sem ser UPSERT
      // Mas upsert em tabela com muitas colunas pode dar problema se não passar tudo.
      // Vamos fazer um a um ou em blocos se for muito grande.
      for (const up of updates) {
        const { error } = await context.supabase.from("pacientes").update(up).eq("id", up.id);
        if (error) throw new Error(error.message);
      }
    }

    if (historico.length > 0) {
      const { error } = await context.supabase.from("paciente_enderecos_historico").insert(historico);
      if (error) throw new Error(error.message);
    }

    // Se veio de uma importação, atualizar contadores
    if (data.importacaoId) {
      const { error } = await context.supabase.from("ceps_importacoes")
        .update({
          pacientes_analisados: pacientes.length,
          pacientes_corrigidos: corrigidos
        })
        .eq("id", data.importacaoId);
      if (error) throw new Error(error.message);
    }

    return { analisados: pacientes.length, corrigidos };
  });

/**
 * Caminho inverso da Base de CEP: Rua → CEP / bairro / município / UF.
 * Busca em `ceps_referencia` por logradouro (opcionalmente restrito ao município)
 * e devolve as correspondências para escolha manual — nunca decide sozinho.
 */
export const buscarLogradourosCep = createServerFn({ method: "GET" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) =>
    z
      .object({
        logradouro: z.string().min(3).max(120),
        municipio: z.string().max(120).optional().nullable(),
      })
      .parse(data),
  )
  .handler(async ({ data, context }) => {
    const termo = data.logradouro.trim();
    if (termo.length < 3) return [];

    const termoNormalizado = normalizarString(termo);
    const tokens = termoNormalizado
      .split(" ")
      .filter((token) => token.length >= 3 && !["RUA", "AVENIDA", "ESTRADA", "TRAVESSA", "PRACA", "DE", "DA", "DO", "DAS", "DOS"].includes(token));
    const principal = tokens.sort((a, b) => b.length - a.length)[0] ?? termo;

    let q = context.supabase
      .from("ceps_referencia")
      .select("cep, logradouro, bairro, municipio, uf")
      .ilike("logradouro", `%${principal}%`)
      .order("logradouro", { ascending: true })
      .limit(80);

    const mun = (data.municipio ?? "").trim();
    if (mun) q = q.ilike("municipio", `%${mun}%`);

    const { data: rows, error } = await q;
    if (error) throw new Error(error.message);
    return ordenarLogradourosPorSimilaridade(termo, rows ?? []).slice(0, 30);
  });
