import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import type * as XLSX from "xlsx";

export type Unidade = Database["public"]["Tables"]["unidades_saude"]["Row"];
export type UnidadeInsert = Database["public"]["Tables"]["unidades_saude"]["Insert"];
export type ImportacaoUnidade = Database["public"]["Tables"]["unidades_importacoes"]["Row"];

export type ErroImportacao = { linha: number; motivo: string; dados?: Record<string, unknown> };
export type RelatorioImportacaoUnidades = {
  total_linhas: number;
  criadas: number;
  atualizadas: number;
  ignoradas: number;
  erros: ErroImportacao[];
};

export function normalizarCEP(v?: string | null) {
  return (v ?? "").replace(/\D/g, "");
}
export function formatarCEP(v?: string | null) {
  const d = normalizarCEP(v);
  if (d.length !== 8) return v ?? "";
  return `${d.slice(0, 5)}-${d.slice(5)}`;
}

export async function listarUnidades(termo = ""): Promise<Unidade[]> {
  let q = supabase.from("unidades_saude").select("*").order("nome", { ascending: true }).limit(1000);
  const t = termo.trim();
  if (t) {
    const num = normalizarCEP(t);
    const filtros: string[] = [
      `nome.ilike.%${t}%`,
      `municipio.ilike.%${t}%`,
      `bairro.ilike.%${t}%`,
    ];
    if (num.length >= 3) filtros.push(`cep.ilike.%${num}%`);
    q = q.or(filtros.join(","));
  }
  const { data, error } = await q;
  if (error) throw error;
  return data ?? [];
}

export async function criarUnidade(input: UnidadeInsert): Promise<Unidade> {
  const payload = normalizarUnidadeCompleta(input);
  const { data: userData } = await supabase.auth.getUser();
  const { data, error } = await supabase
    .from("unidades_saude")
    .insert({ ...payload, criado_por_user_id: userData.user?.id ?? null })
    .select()
    .single();
  if (error) throw error;
  return data;
}

export function normNome(v?: string | null): string {
  return (v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\s+/g, " ").trim().toUpperCase();
}

const STOPWORDS_UNIDADE = new Set(["DE", "DA", "DO", "DAS", "DOS", "E", "DR", "DRA", "SANTA", "SAO"]);

function tokensRelevantes(nome: string): string[] {
  return normNome(nome)
    .replace(/[^A-Z0-9 ]/g, " ")
    .split(" ")
    .filter((t) => t.length >= 3 && !STOPWORDS_UNIDADE.has(t));
}

/**
 * Busca unidades possivelmente correspondentes no MESMO município.
 * A comparação nunca unifica registros — apenas devolve candidatos para o
 * usuário decidir entre reaproveitar a unidade existente ou criar uma nova.
 */
export async function buscarUnidadesSemelhantes(
  nome: string,
  municipio: string,
): Promise<Unidade[]> {
  const tokens = tokensRelevantes(nome);
  const m = normNome(municipio);
  if (tokens.length === 0 || !m) return [];

  const { data, error } = await supabase
    .from("unidades_saude")
    .select("*")
    .ilike("municipio", `%${municipio.trim()}%`)
    .limit(500);
  if (error) throw error;

  const candidatos: { u: Unidade; score: number }[] = [];
  for (const u of data ?? []) {
    if (normNome(u.municipio) !== m) continue;
    const alvo = tokensRelevantes(u.nome);
    if (alvo.length === 0) continue;
    const comuns = tokens.filter((t) => alvo.some((a) => a === t || a.startsWith(t) || t.startsWith(a)));
    const score = comuns.length / Math.min(tokens.length, alvo.length);
    if (score >= 0.6) candidatos.push({ u, score });
  }
  return candidatos.sort((a, b) => b.score - a.score).slice(0, 8).map((c) => c.u);
}

/** Busca unidade equivalente (mesmo nome normalizado + mesmo município). */
export async function encontrarUnidadeEquivalente(
  nome: string,
  municipio: string,
): Promise<Unidade | null> {
  const n = normNome(nome);
  const m = normNome(municipio);
  if (!n || !m) return null;
  const { data } = await supabase
    .from("unidades_saude")
    .select("*")
    .ilike("municipio", m)
    .limit(200);
  if (!data) return null;
  for (const u of data) {
    if (normNome(u.nome) === n && normNome(u.municipio) === m) return u;
  }
  return null;
}

/** Cria unidade se ainda não existir; retorna a unidade final (nova ou existente) + flag. */
export async function criarOuLocalizarUnidade(
  input: UnidadeInsert,
): Promise<{ unidade: Unidade; jaExistia: boolean }> {
  const existente = await encontrarUnidadeEquivalente(input.nome, input.municipio);
  if (existente) return { unidade: existente, jaExistia: true };
  const unidade = await criarUnidade(input);
  return { unidade, jaExistia: false };
}

export async function atualizarUnidade(id: string, patch: Partial<UnidadeInsert>): Promise<Unidade> {
  const payload = normalizarUnidadeParcial(patch);
  const { data, error } = await supabase.from("unidades_saude").update(payload).eq("id", id).select().single();
  if (error) throw error;
  return data;
}

export async function removerUnidade(id: string) {
  const { error } = await supabase.from("unidades_saude").delete().eq("id", id);
  if (error) throw error;
}

function normalizarUnidadeParcial(input: Partial<UnidadeInsert>): Partial<UnidadeInsert> {
  const out: Partial<UnidadeInsert> = { ...input };
  if (input.nome != null) out.nome = String(input.nome).trim().toUpperCase();
  if (input.cep != null) out.cep = normalizarCEP(input.cep);
  if (input.bairro != null) out.bairro = String(input.bairro).trim().toUpperCase();
  if (input.municipio != null) out.municipio = String(input.municipio).trim().toUpperCase();
  if (input.estado != null) out.estado = String(input.estado).trim().toUpperCase().slice(0, 2);
  if (input.endereco != null) out.endereco = String(input.endereco).trim();
  if (input.complemento !== undefined) out.complemento = input.complemento ? String(input.complemento).trim() || null : null;
  if (input.referencia !== undefined) out.referencia = input.referencia ? String(input.referencia).trim() || null : null;
  return out;
}

function normalizarUnidadeCompleta(input: UnidadeInsert): UnidadeInsert {
  const out = normalizarUnidadeParcial(input);
  for (const k of ["nome", "endereco", "cep", "bairro", "municipio", "estado"] as const) {
    if (!out[k]) throw new Error(`Campo obrigatório: ${k}`);
  }
  return out as UnidadeInsert;
}

// ----- Importação por planilha -----

const COLUNAS: Record<string, string[]> = {
  nome: ["nome da unidade", "nome unidade", "nome_unidade", "unidade", "nome", "estabelecimento", "nome do estabelecimento"],
  endereco: ["endereco completo", "endereço completo", "endereco", "endereço", "logradouro", "rua", "av", "avenida"],
  cep: ["cep", "c.e.p.", "codigo postal", "código postal"],
  bairro: ["bairro", "distrito"],
  municipio: ["municipio", "município", "cidade", "city"],
  estado: ["uf", "estado", "sigla uf"],
  complemento: ["complemento", "compl"],
  referencia: ["referencia", "referência", "ponto de referencia", "ponto de referência", "obs", "observacao", "observação"],
};

function mapearLinha(row: Record<string, unknown>): Partial<UnidadeInsert> {
  const norm: Record<string, unknown> = {};
  for (const k of Object.keys(row)) {
    norm[String(k).trim().toLowerCase()] = row[k];
  }
  const out: Record<string, unknown> = {};
  for (const [campo, aliases] of Object.entries(COLUNAS)) {
    for (const a of aliases) {
      if (norm[a] != null && String(norm[a]).trim() !== "") {
        out[campo] = String(norm[a]);
        break;
      }
    }
  }
  return out as Partial<UnidadeInsert>;
}

export async function importarPlanilhaUnidades(file: File): Promise<RelatorioImportacaoUnidades> {
  const XLSX = await import("xlsx");
  const isCsv = /\.csv$/i.test(file.name) || file.type === "text/csv";
  let wb: XLSX.WorkBook;
  try {
    if (isCsv) {
      let text = await file.text();
      if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
      const sample = text.split(/\r?\n/).slice(0, 5).join("\n");
      const semis = (sample.match(/;/g) ?? []).length;
      const commas = (sample.match(/,/g) ?? []).length;
      if (semis > commas) text = text.replace(/;/g, ",");
      wb = XLSX.read(text, { type: "string" });
    } else {
      const buf = await file.arrayBuffer();
      wb = XLSX.read(buf, { type: "array" });
    }
  } catch (err) {
    throw new Error(`Não foi possível ler o arquivo: ${(err as Error).message}`);
  }
  const sheet = wb.Sheets[wb.SheetNames[0]];
  if (!sheet) throw new Error("Planilha vazia ou formato não reconhecido.");
  const rows = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: "" });
  if (rows.length === 0) throw new Error("Nenhuma linha de dados encontrada na planilha. Verifique se a primeira linha contém os títulos das colunas.");



  const relatorio: RelatorioImportacaoUnidades = { total_linhas: rows.length, criadas: 0, atualizadas: 0, ignoradas: 0, erros: [] };
  const { data: userData } = await supabase.auth.getUser();
  let usuarioNome = userData.user?.email || "Sistema";
  if (userData.user?.id) {
    const { data: prof } = await supabase.from("profiles").select("nome").eq("user_id", userData.user.id).maybeSingle();
    if (prof?.nome?.trim()) usuarioNome = prof.nome.trim();
  }

  for (let i = 0; i < rows.length; i++) {
    const raw = mapearLinha(rows[i]);
    try {
      const payload: UnidadeInsert = {
        nome: String(raw.nome ?? ""),
        endereco: String(raw.endereco ?? ""),
        cep: String(raw.cep ?? ""),
        bairro: String(raw.bairro ?? ""),
        municipio: String(raw.municipio ?? ""),
        estado: String(raw.estado ?? ""),
        complemento: raw.complemento ? String(raw.complemento) : null,
        referencia: raw.referencia ? String(raw.referencia) : null,
      };
      const norm = normalizarUnidadeCompleta(payload);
      // Procura duplicada por (lower(nome), cep)
      const { data: existentes } = await supabase
        .from("unidades_saude")
        .select("id")
        .ilike("nome", norm.nome as string)
        .eq("cep", norm.cep as string)
        .limit(1);
      if (existentes && existentes.length > 0) {
        const { error } = await supabase.from("unidades_saude").update(norm).eq("id", existentes[0].id);
        if (error) throw error;
        relatorio.atualizadas++;
      } else {
        const { error } = await supabase.from("unidades_saude").insert({ ...norm, criado_por_user_id: userData.user?.id ?? null });
        if (error) throw error;
        relatorio.criadas++;
      }
    } catch (err) {
      relatorio.ignoradas++;
      relatorio.erros.push({ linha: i + 2, motivo: (err as Error).message, dados: raw as never });
    }
  }

  await supabase.from("unidades_importacoes").insert({
    arquivo: file.name,
    total_linhas: relatorio.total_linhas,
    criadas: relatorio.criadas,
    atualizadas: relatorio.atualizadas,
    ignoradas: relatorio.ignoradas,
    erros: relatorio.erros as never,
    usuario_nome: usuarioNome,
    user_id: userData.user?.id ?? null,
  });

  return relatorio;
}

export async function listarImportacoes(): Promise<ImportacaoUnidade[]> {
  const { data, error } = await supabase
    .from("unidades_importacoes")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(20);
  if (error) throw error;
  return data ?? [];
}

export async function gerarModeloPlanilhaUnidades() {
  const XLSX = await import("xlsx");
  const aoa = [
    ["nome", "endereco", "cep", "bairro", "municipio", "estado", "complemento", "referencia"],
    ["HOSPITAL MUNICIPAL EXEMPLO", "Rua das Flores, 123", "27130000", "CENTRO", "BARRA DO PIRAÍ", "RJ", "", ""],
  ];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws["!cols"] = [{ wch: 40 }, { wch: 30 }, { wch: 10 }, { wch: 18 }, { wch: 18 }, { wch: 6 }, { wch: 18 }, { wch: 24 }];
  XLSX.utils.book_append_sheet(wb, ws, "Unidades");
  XLSX.writeFile(wb, "modelo-unidades-de-saude.xlsx");
}
