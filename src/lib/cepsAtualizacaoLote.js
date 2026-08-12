import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { normalizarCEP, formatarCEP } from "./cep";
import { normalizarString, extrairPartesEndereco } from "./cepsPadronizacao";
async function fetchAll(supabase, table, select = "*") {
    let all = [];
    let from = 0;
    const step = 1000;
    while (true) {
        const { data, error } = await supabase
            .from(table)
            .select(select)
            .range(from, from + step - 1)
            .order("created_at", { ascending: true });
        if (error)
            throw error;
        if (!data || data.length === 0)
            break;
        all = [...all, ...data];
        if (data.length < step)
            break;
        from += step;
    }
    return all;
}
export const simularAtualizacaoEnderecos = createServerFn({ method: "POST" })
    .middleware([requireSupabaseAuth])
    .handler(async ({ context }) => {
    // 1. Carregar Pacientes e Base CEP
    // Buscamos colunas adicionais para detalhamento
    const [pacientes, ceps] = await Promise.all([
        fetchAll(context.supabase, "pacientes", "id, nome, cpf, cep, logradouro, bairro, cidade, estado, numero, complemento"),
        fetchAll(context.supabase, "ceps_referencia")
    ]);
    const cepsMap = new Map();
    ceps.forEach(c => {
        const norm = normalizarCEP(c.cep);
        if (!cepsMap.has(norm))
            cepsMap.set(norm, []);
        cepsMap.get(norm).push(c);
    });
    const ruasMap = new Map();
    ceps.forEach(c => {
        const key = `${normalizarString(c.logradouro || "")}|${normalizarString(c.municipio || "")}`;
        if (!ruasMap.has(key))
            ruasMap.set(key, []);
        ruasMap.get(key).push(c);
    });
    const resultados = [];
    const kpis = {
        total: pacientes.length,
        atualizar: 0,
        ja_correto: 0,
        revisar: 0,
        nao_encontrou: 0,
        dados_insuficientes: 0,
        por_cep: 0,
        por_rua: 0,
        por_rua_bairro_municipio: 0,
        conflitos_cep_rua: 0,
        bairros_vazios_antes: 0,
        bairros_preenchidos: 0,
        bairros_continuarao_vazios: 0,
        ceps_corrigidos: 0,
        ruas_corrigidas: 0,
        municipios_corrigidos: 0,
        campos_apagados: 0
    };
    const isBairroVazio = (b) => {
        if (!b)
            return true;
        const n = normalizarString(b);
        return n === "" || n === "NAO INFORMADO" || n === "NÃO INFORMADO";
    };
    for (const p of pacientes) {
        if (isBairroVazio(p.bairro)) {
            kpis.bairros_vazios_antes++;
        }
        const cepPac = normalizarCEP(p.cep);
        let ref = null;
        let metodo = "";
        let situacao = "NAO_ENCONTROU";
        let motivo = "";
        let opcoes = undefined;
        // Se não tem nem logradouro nem CEP, é insuficiente
        if (!p.logradouro && cepPac.length < 8) {
            resultados.push({
                id: p.id, paciente_id: p.id.slice(0, 8), nome: p.nome, cpf: p.cpf || "—",
                cep_atual: p.cep, cep_base: null,
                rua_atual: p.logradouro, rua_base: null,
                bairro_atual: p.bairro, bairro_base: null,
                municipio_atual: p.cidade, municipio_base: null,
                uf_atual: p.estado, uf_base: null,
                numero: p.numero || "Não informado", complemento: p.complemento || "—",
                resultado: "DADOS_INSUFICIENTES",
                campos_alterados: []
            });
            kpis.dados_insuficientes++;
            if (isBairroVazio(p.bairro))
                kpis.bairros_continuarao_vazios++;
            continue;
        }
        // --- FASE 1: Identificação pelo Nome da Rua (Prioridade para evitar CEPs genéricos/errados) ---
        const partesPac = extrairPartesEndereco(p.logradouro || "");
        const nomeRuaNorm = partesPac.nome;
        const cidadeNorm = normalizarString(p.cidade || "");
        if (nomeRuaNorm && cidadeNorm) {
            const key = `${nomeRuaNorm}|${cidadeNorm}`;
            const matchesRua = ruasMap.get(key);
            if (matchesRua && matchesRua.length === 1) {
                ref = matchesRua[0];
                metodo = "Identificado pelo Nome da Rua";
                kpis.por_rua++;
                // Verificar se o CEP atual conflita com o encontrado pelo nome
                if (cepPac.length === 8 && normalizarCEP(ref.cep) !== cepPac) {
                    kpis.conflitos_cep_rua++;
                    motivo = `Conflito: Nome da rua aponta CEP ${formatarCEP(ref.cep)}, mas paciente tem ${formatarCEP(p.cep)}`;
                }
            }
            else if (matchesRua && matchesRua.length > 1) {
                // Tentar desempate pelo bairro
                const bairroPacNorm = normalizarString(p.bairro || "");
                const matchBairro = matchesRua.find(m => normalizarString(m.bairro || "") === bairroPacNorm);
                if (matchBairro) {
                    ref = matchBairro;
                    metodo = "Identificado por Rua + Bairro + Município";
                    kpis.por_rua_bairro_municipio++;
                }
                else {
                    situacao = "REVISAR";
                    motivo = "Nome da rua ambíguo no município (múltiplos bairros)";
                    opcoes = matchesRua.map(m => ({ cep: m.cep, logradouro: m.logradouro, bairro: m.bairro, municipio: m.municipio }));
                }
            }
        }
        // --- FASE 2: Identificação pelo CEP (Fallback ou Refinamento) ---
        if (!ref && situacao !== "REVISAR" && cepPac.length === 8) {
            const matchesCEP = cepsMap.get(cepPac);
            if (matchesCEP && matchesCEP.length === 1) {
                ref = matchesCEP[0];
                metodo = "Identificado pelo CEP";
                kpis.por_cep++;
            }
            else if (matchesCEP && matchesCEP.length > 1) {
                situacao = "REVISAR";
                motivo = "CEP aponta para múltiplos logradouros/bairros na base";
                opcoes = matchesCEP.map(m => ({ cep: m.cep, logradouro: m.logradouro, bairro: m.bairro, municipio: m.municipio }));
            }
        }
        if (!ref) {
            if (situacao === "REVISAR") {
                kpis.revisar++;
            }
            else {
                kpis.nao_encontrou++;
            }
            resultados.push({
                id: p.id, paciente_id: p.id.slice(0, 8), nome: p.nome, cpf: p.cpf || "—",
                cep_atual: p.cep, cep_base: null,
                rua_atual: p.logradouro, rua_base: null,
                bairro_atual: p.bairro, bairro_base: null,
                municipio_atual: p.cidade, municipio_base: null,
                uf_atual: p.estado, uf_base: null,
                numero: p.numero || "Não informado", complemento: p.complemento || "—",
                resultado: situacao,
                motivo,
                opcoes_ambiguas: opcoes,
                campos_alterados: []
            });
            if (isBairroVazio(p.bairro))
                kpis.bairros_continuarao_vazios++;
            continue;
        }
        // --- FASE 3: Proteção de Dados e Justificativa ---
        // Bloqueio: Nenhum campo preenchido pode ser substituído por vazio/null
        const refBase = {
            cep: ref.cep,
            logradouro: ref.logradouro || p.logradouro, // Preservar se base estiver vazia
            bairro: ref.bairro || p.bairro, // Herança: se base não tem bairro, manter atual
            municipio: ref.municipio || p.cidade, // NUNCA apagar município
            uf: ref.uf || p.estado
        };
        // Garantir que campos na base não venham como "null" string ou similar
        if (refBase.bairro === "null" || refBase.bairro === null)
            refBase.bairro = p.bairro;
        const campos_alterados = [];
        if (normalizarCEP(p.cep) !== normalizarCEP(refBase.cep))
            campos_alterados.push("CEP");
        if (normalizarString(p.logradouro || "") !== normalizarString(refBase.logradouro || ""))
            campos_alterados.push("Logradouro");
        if (normalizarString(p.bairro || "") !== normalizarString(refBase.bairro || ""))
            campos_alterados.push("Bairro");
        if (normalizarString(p.cidade || "") !== normalizarString(refBase.municipio || ""))
            campos_alterados.push("Município");
        // Auditoria de campos apagados (Segurança Crítica)
        const apagouAlgum = ((!!p.cidade && !refBase.municipio) ||
            (!!p.logradouro && !refBase.logradouro) ||
            (!!p.cep && !refBase.cep));
        if (apagouAlgum) {
            kpis.campos_apagados++;
            situacao = "REVISAR";
            motivo = "Bloqueado: A atualização apagaria dados preenchidos";
            metodo = "Erro de Segurança";
        }
        const mudou = campos_alterados.length > 0 && situacao !== "REVISAR";
        if (mudou) {
            kpis.atualizar++;
            if (campos_alterados.includes("CEP"))
                kpis.ceps_corrigidos++;
            if (campos_alterados.includes("Logradouro"))
                kpis.ruas_corrigidas++;
            if (campos_alterados.includes("Município"))
                kpis.municipios_corrigidos++;
            if (isBairroVazio(p.bairro) && !isBairroVazio(refBase.bairro)) {
                kpis.bairros_preenchidos++;
            }
            else if (isBairroVazio(p.bairro) && isBairroVazio(refBase.bairro)) {
                kpis.bairros_continuarao_vazios++;
            }
        }
        else if (situacao !== "REVISAR") {
            kpis.ja_correto++;
            if (isBairroVazio(p.bairro))
                kpis.bairros_continuarao_vazios++;
        }
        else {
            kpis.revisar++;
        }
        resultados.push({
            id: p.id, paciente_id: p.id.slice(0, 8), nome: p.nome, cpf: p.cpf || "—",
            cep_atual: p.cep, cep_base: refBase.cep,
            rua_atual: p.logradouro, rua_base: refBase.logradouro,
            bairro_atual: p.bairro, bairro_base: refBase.bairro,
            municipio_atual: p.cidade, municipio_base: refBase.municipio,
            uf_atual: p.estado, uf_base: refBase.uf,
            numero: p.numero || "Não informado", complemento: p.complemento || "—",
            resultado: situacao !== "REVISAR" ? (mudou ? "ATUALIZAR" : "JA_CORRETO") : "REVISAR",
            metodo: metodo || "Busca na base",
            motivo,
            opcoes_ambiguas: opcoes,
            campos_alterados: mudou ? campos_alterados : []
        });
    }
    return { resultados, kpis };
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
    if (pError)
        throw pError;
    const pacMap = new Map(pacientes.map(p => [p.id, p]));
    let atualizados = 0;
    for (const d of data) {
        const p = pacMap.get(d.id);
        if (!p)
            continue;
        const historico = [];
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
            if (uError)
                throw uError;
            const { error: hError } = await context.supabase
                .from("paciente_enderecos_historico")
                .insert(historico);
            if (hError)
                throw hError;
            atualizados++;
        }
    }
    return { atualizados };
});
