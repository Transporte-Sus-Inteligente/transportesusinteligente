import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { normalizarCEP } from "./cep";
import { normalizarString } from "./cepsPadronizacao";

export type ResultadoSimulacao = {
  id: string;
  nome: string;
  cpf: string;
  paciente_id: string; // ID visível
  cep_atual: string | null;
  cep_base: string | null;
  rua_atual: string | null;
  rua_base: string | null;
  bairro_atual: string | null;
  bairro_base: string | null;
  municipio_atual: string | null;
  municipio_base: string | null;
  uf_atual: string | null;
  uf_base: string | null;
  numero: string | null;
  complemento: string | null;
  resultado: "ATUALIZAR" | "JA_CORRETO" | "REVISAR" | "NAO_ENCONTROU" | "DADOS_INSUFICIENTES";
  metodo?: string;
  motivo?: string;
  campos_alterados: string[];
  opcoes_ambiguas?: Array<{
    cep: string;
    logradouro: string;
    bairro: string | null;
    municipio: string;
  }>;
};

export type KPIsSimulacao = {
  total: number;
  atualizar: number;
  ja_correto: number;
  revisar: number;
  nao_encontrou: number;
  dados_insuficientes: number;
  por_cep: number;
  por_rua: number;
  por_rua_bairro_municipio: number;
  bairros_vazios_antes: number;
  bairros_preenchidos: number;
  bairros_continuarao_vazios: number;
  ceps_corrigidos: number;
  ruas_corrigidas: number;
  municipios_corrigidos: number;
};

export type RespostaSimulacao = {
  resultados: ResultadoSimulacao[];
  kpis: KPIsSimulacao;
};

async function fetchAll<T>(supabase: any, table: string, select = "*"): Promise<T[]> {
  let all: T[] = [];
  let from = 0;
  const step = 1000;
  
  while (true) {
    const { data, error } = await supabase
      .from(table)
      .select(select)
      .range(from, from + step - 1)
      .order("created_at", { ascending: true });
    
    if (error) throw error;
    if (!data || data.length === 0) break;
    
    all = [...all, ...data];
    if (data.length < step) break;
    from += step;
  }
  return all;
}

export const simularAtualizacaoEnderecos = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .handler(async ({ context }) => {
    // 1. Carregar Pacientes e Base CEP
    const [pacientes, ceps] = await Promise.all([
      fetchAll<any>(context.supabase, "pacientes"),
      fetchAll<any>(context.supabase, "ceps_referencia")
    ]);

    const cepsMap = new Map<string, any[]>();
    ceps.forEach(c => {
      const norm = normalizarCEP(c.cep);
      if (!cepsMap.has(norm)) cepsMap.set(norm, []);
      cepsMap.get(norm)!.push(c);
    });

    const ruasMap = new Map<string, any[]>();
    ceps.forEach(c => {
      const key = `${normalizarString(c.logradouro || "")}|${normalizarString(c.municipio || "")}`;
      if (!ruasMap.has(key)) ruasMap.set(key, []);
      ruasMap.get(key)!.push(c);
    });

    const resultados: ResultadoSimulacao[] = [];

    for (const p of pacientes) {
      const cepPac = normalizarCEP(p.cep);
      let ref: any = null;
      let metodo = "";

      // Prioridade 1: CEP exato
      if (cepPac.length === 8) {
        const matches = cepsMap.get(cepPac);
        if (matches && matches.length === 1) {
          ref = matches[0];
          metodo = "CEP";
        } else if (matches && matches.length > 1) {
          resultados.push({
            id: p.id, nome: p.nome, cpf: p.cpf,
            cep_atual: p.cep, cep_base: cepPac,
            rua_atual: p.logradouro, rua_base: null,
            bairro_atual: p.bairro, bairro_base: null,
            municipio_atual: p.cidade, municipio_base: null,
            resultado: "REVISAR", motivo: "Múltiplos registros para o mesmo CEP"
          });
          continue;
        }
      }

      // Prioridade 2: Logradouro + Município
      if (!ref && p.logradouro && p.cidade) {
        const key = `${normalizarString(p.logradouro)}|${normalizarString(p.cidade)}`;
        const matches = ruasMap.get(key);
        if (matches && matches.length === 1) {
          ref = matches[0];
          metodo = "Logradouro+Município";
        } else if (matches && matches.length > 1) {
          resultados.push({
            id: p.id, nome: p.nome, cpf: p.cpf,
            cep_atual: p.cep, cep_base: null,
            rua_atual: p.logradouro, rua_base: matches[0].logradouro,
            bairro_atual: p.bairro, bairro_base: null,
            municipio_atual: p.cidade, municipio_base: p.cidade,
            resultado: "REVISAR", motivo: "Logradouro ambíguo no município"
          });
          continue;
        }
      }

      if (!ref) {
        resultados.push({
          id: p.id, nome: p.nome, cpf: p.cpf,
          cep_atual: p.cep, cep_base: null,
          rua_atual: p.logradouro, rua_base: null,
          bairro_atual: p.bairro, bairro_base: null,
          municipio_atual: p.cidade, municipio_base: null,
          resultado: "NAO_ENCONTROU"
        });
        continue;
      }

      const mudou = 
        normalizarCEP(p.cep) !== normalizarCEP(ref.cep) ||
        normalizarString(p.logradouro || "") !== normalizarString(ref.logradouro || "") ||
        normalizarString(p.bairro || "") !== normalizarString(ref.bairro || "") ||
        normalizarString(p.cidade || "") !== normalizarString(ref.municipio || "");

      resultados.push({
        id: p.id, nome: p.nome, cpf: p.cpf,
        cep_atual: p.cep, cep_base: ref.cep,
        rua_atual: p.logradouro, rua_base: ref.logradouro,
        bairro_atual: p.bairro, bairro_base: ref.bairro,
        municipio_atual: p.cidade, municipio_base: ref.municipio,
        resultado: mudou ? "ATUALIZAR" : "JA_CORRETO",
        motivo: mudou ? `Identificado por ${metodo}` : undefined
      });
    }

    return resultados;
  });

export const executarAtualizacaoEnderecos = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.array(z.object({
    id: z.string(),
    cep_base: z.string(),
    rua_base: z.string(),
    bairro_base: z.string().nullable(),
    municipio_base: z.string(),
    uf_base: z.string().optional()
  })).parse(data))
  .handler(async ({ data, context }) => {
    const ids = data.map(d => d.id);
    
    // Carregar dados atuais para histórico
    const { data: pacientes, error: pError } = await context.supabase
      .from("pacientes")
      .select("id, cep, logradouro, bairro, cidade, estado")
      .in("id", ids);
    
    if (pError) throw pError;
    
    const pacMap = new Map(pacientes.map(p => [p.id, p]));
    let atualizados = 0;

    for (const d of data) {
      const p = pacMap.get(d.id);
      if (!p) continue;

      const historico: any[] = [];
      const campos = [
        { c: "cep", v: d.cep_base, ant: p.cep },
        { c: "logradouro", v: d.rua_base, ant: p.logradouro },
        { c: "bairro", v: d.bairro_base, ant: p.bairro },
        { c: "cidade", v: d.municipio_base, ant: p.cidade }
      ];

      for (const item of campos) {
        if (item.v !== item.ant) {
          historico.push({
            paciente_id: d.id,
            campo: item.c,
            valor_anterior: item.ant,
            valor_novo: item.v,
            motivo: "Padronização pela Base de CEP",
            cep_utilizado: d.cep_base,
            criado_por_user_id: context.userId
          });
        }
      }

      if (historico.length > 0) {
        const { error: uError } = await context.supabase
          .from("pacientes")
          .update({
            cep: d.cep_base,
            logradouro: d.rua_base,
            bairro: d.bairro_base,
            cidade: d.municipio_base,
            updated_at: new Date().toISOString()
          })
          .eq("id", d.id);
        
        if (uError) throw uError;

        const { error: hError } = await context.supabase
          .from("paciente_enderecos_historico")
          .insert(historico);
        
        if (hError) throw hError;
        
        atualizados++;
      }
    }

    return { atualizados };
  });
