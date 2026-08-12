import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { normalizarCEP, formatarCEP } from "./cep";
import { normalizarString } from "./cepsPadronizacao";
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
        bairros_vazios_antes: 0,
        bairros_preenchidos: 0,
        bairros_continuarao_vazios: 0,
        ceps_corrigidos: 0,
        ruas_corrigidas: 0,
        municipios_corrigidos: 0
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
        // Prioridade 1: CEP exato
        if (cepPac.length === 8) {
            const matches = cepsMap.get(cepPac);
            if (matches && matches.length === 1) {
                ref = matches[0];
                metodo = `Identificado pelo CEP ${formatarCEP(cepPac)}`;
                kpis.por_cep++;
            }
            else if (matches && matches.length > 1) {
                situacao = "REVISAR";
                motivo = "Múltiplos registros (bairros) para o mesmo CEP";
                opcoes = matches.map(m => ({ cep: m.cep, logradouro: m.logradouro, bairro: m.bairro, municipio: m.municipio }));
            }
        }
        // Prioridade 2: Logradouro + Município (se ainda não achou)
        if (!ref && situacao !== "REVISAR" && p.logradouro && p.cidade) {
            const key = `${normalizarString(p.logradouro)}|${normalizarString(p.cidade)}`;
            const matches = ruasMap.get(key);
            if (matches && matches.length === 1) {
                ref = matches[0];
                metodo = `Identificado por ${p.logradouro} + ${p.cidade}`;
                kpis.por_rua++;
            }
            else if (matches && matches.length > 1) {
                // Tentar filtrar pelo bairro se disponível
                if (!isBairroVazio(p.bairro)) {
                    const normBairro = normalizarString(p.bairro);
                    const matchBairro = matches.find(m => normalizarString(m.bairro || "") === normBairro);
                    if (matchBairro) {
                        ref = matchBairro;
                        metodo = `Identificado por ${p.logradouro} + ${p.bairro} + ${p.cidade}`;
                        kpis.por_rua_bairro_municipio++;
                    }
                    else {
                        situacao = "REVISAR";
                        motivo = "Logradouro ambíguo no município (múltiplos bairros)";
                        opcoes = matches.map(m => ({ cep: m.cep, logradouro: m.logradouro, bairro: m.bairro, municipio: m.municipio }));
                    }
                }
                else {
                    situacao = "REVISAR";
                    motivo = "Logradouro ambíguo no município";
                    opcoes = matches.map(m => ({ cep: m.cep, logradouro: m.logradouro, bairro: m.bairro, municipio: m.municipio }));
                }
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
        // Verificando o que mudou
        const campos_alterados = [];
        if (normalizarCEP(p.cep) !== normalizarCEP(ref.cep))
            campos_alterados.push("CEP");
        if (normalizarString(p.logradouro || "") !== normalizarString(ref.logradouro || ""))
            campos_alterados.push("Logradouro");
        if (normalizarString(p.bairro || "") !== normalizarString(ref.bairro || ""))
            campos_alterados.push("Bairro");
        if (normalizarString(p.cidade || "") !== normalizarString(ref.municipio || ""))
            campos_alterados.push("Município");
        const mudou = campos_alterados.length > 0;
        if (mudou) {
            kpis.atualizar++;
            if (campos_alterados.includes("CEP"))
                kpis.ceps_corrigidos++;
            if (campos_alterados.includes("Logradouro"))
                kpis.ruas_corrigidas++;
            if (campos_alterados.includes("Município"))
                kpis.municipios_corrigidos++;
            if (isBairroVazio(p.bairro) && !isBairroVazio(ref.bairro)) {
                kpis.bairros_preenchidos++;
            }
            else if (isBairroVazio(p.bairro) && isBairroVazio(ref.bairro)) {
                kpis.bairros_continuarao_vazios++;
            }
        }
        else {
            kpis.ja_correto++;
            if (isBairroVazio(p.bairro))
                kpis.bairros_continuarao_vazios++;
        }
        resultados.push({
            id: p.id, paciente_id: p.id.slice(0, 8), nome: p.nome, cpf: p.cpf || "—",
            cep_atual: p.cep, cep_base: ref.cep,
            rua_atual: p.logradouro, rua_base: ref.logradouro,
            bairro_atual: p.bairro, bairro_base: ref.bairro,
            municipio_atual: p.cidade, municipio_base: ref.municipio,
            uf_atual: p.estado, uf_base: ref.uf,
            numero: p.numero || "Não informado", complemento: p.complemento || "—",
            resultado: mudou ? "ATUALIZAR" : "JA_CORRETO",
            metodo,
            campos_alterados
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
