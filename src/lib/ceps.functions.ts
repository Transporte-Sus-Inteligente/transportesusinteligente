import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { supabase } from "@/integrations/supabase/client";
import { normalizarCEP } from "./cep";

export const buscarCepLocal = createServerFn({ method: "GET" })
  .inputValidator((data) => z.object({ cep: z.string() }).parse(data))
  .handler(async ({ data }) => {
    const cepNorm = normalizarCEP(data.cep);
    if (cepNorm.length !== 8) return null;

    const { data: registro, error } = await supabase
      .from("ceps_referencia")
      .select("*")
      .eq("cep", cepNorm)
      .maybeSingle();

    if (error) throw new Error(error.message);
    return registro;
  });

export const listarImportacoesCep = createServerFn({ method: "GET" })
  .inputValidator((v: unknown) => v)
  .handler(async () => {
    const { data, error } = await supabase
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

export const upsertCepsReferencia = createServerFn({ method: "POST" })
  .inputValidator((data) => z.array(z.object({
    cep: z.string(),
    logradouro: z.string().optional().nullable(),
    bairro: z.string().optional().nullable(),
    municipio: z.string().optional().nullable(),
    uf: z.string().optional().nullable(),
    codigo_ibge: z.string().optional().nullable(),
    fonte_consulta: z.string().optional().nullable(),
  })).parse(data))
  .handler(async ({ data }) => {
    const { data: result, error } = await supabase
      .from("ceps_referencia")
      .upsert(
        data.map(d => ({
          ...d,
          cep: normalizarCEP(d.cep),
          updated_at: new Date().toISOString()
        })),
        { onConflict: "cep" }
      );

    if (error) throw new Error(error.message);
    return result;
  });

export const registrarImportacaoCep = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({
    arquivo_nome: z.string(),
    total_registros: z.number(),
    ceps_novos: z.number(),
    ceps_atualizados: z.number(),
    detalhes: z.any().optional(),
  }).parse(data))
  .handler(async ({ data }) => {
    const { data: user } = await supabase.auth.getUser();
    
    const { data: result, error } = await supabase
      .from("ceps_importacoes")
      .insert({
        ...data,
        criado_por: user?.user?.id,
      })
      .select()
      .single();

    if (error) throw new Error(error.message);
    return result;
  });

export const corrigirPacientesPorCeps = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({
    importacaoId: z.string().optional(),
  }).parse(data))
  .handler(async ({ data }) => {
    // 1. Pegar todos os pacientes com CEP preenchido (8 dígitos)
    const { data: pacientes, error: pError } = await supabase
      .from("pacientes")
      .select("id, nome, cep, logradouro, bairro, cidade, estado, numero, complemento");

    if (pError) throw new Error(pError.message);

    const cepsPacientes = Array.from(new Set(pacientes.map(p => normalizarCEP(p.cep)).filter(c => c.length === 8)));
    
    // 2. Pegar referências para esses CEPs
    const { data: referencias, error: rError } = await supabase
      .from("ceps_referencia")
      .select("*")
      .in("cep", cepsPacientes);

    if (rError) throw new Error(rError.message);

    const refMap = new Map(referencias.map(r => [r.cep, r]));
    const historico: any[] = [];
    const updates: any[] = [];
    let corrigidos = 0;

    const { data: userData } = await supabase.auth.getUser();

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
            criado_por_user_id: userData?.user?.id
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
        await supabase.from("pacientes").update(up).eq("id", up.id);
      }
    }

    if (historico.length > 0) {
      await supabase.from("paciente_enderecos_historico").insert(historico);
    }

    // Se veio de uma importação, atualizar contadores
    if (data.importacaoId) {
      await supabase.from("ceps_importacoes")
        .update({
          pacientes_analisados: pacientes.length,
          pacientes_corrigidos: corrigidos
        })
        .eq("id", data.importacaoId);
    }

    return { analisados: pacientes.length, corrigidos };
  });
