import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import * as XLSX from "xlsx";

export type Paciente = Database["public"]["Tables"]["pacientes"]["Row"];
export type PacienteInsert = Database["public"]["Tables"]["pacientes"]["Insert"];
export type PacienteUpdate = Database["public"]["Tables"]["pacientes"]["Update"];

export function normalizarCPF(v?: string | null) {
  return (v ?? "").replace(/\D/g, "");
}
export function formatarCPF(v?: string | null) {
  const d = normalizarCPF(v);
  if (d.length !== 11) return v ?? "";
  return `${d.slice(0,3)}.${d.slice(3,6)}.${d.slice(6,9)}-${d.slice(9)}`;
}
export function validarCPF(cpf?: string | null): boolean {
  const d = normalizarCPF(cpf);
  if (d.length !== 11 || /^(\d)\1+$/.test(d)) return false;
  let s = 0;
  for (let i = 0; i < 9; i++) s += Number(d[i]) * (10 - i);
  let r = (s * 10) % 11; if (r === 10) r = 0;
  if (r !== Number(d[9])) return false;
  s = 0;
  for (let i = 0; i < 10; i++) s += Number(d[i]) * (11 - i);
  r = (s * 10) % 11; if (r === 10) r = 0;
  return r === Number(d[10]);
}
export function validarCNS(cns?: string | null): boolean {
  const d = (cns ?? "").replace(/\D/g, "");
  if (d.length !== 15) return false;
  return true; // valida apenas tamanho — algumas bases municipais não seguem o cálculo completo
}

export async function listarPacientes(termo = "") {
  let q = supabase.from("pacientes").select("*").order("nome", { ascending: true }).limit(500);
  const t = termo.trim();
  if (t) {
    const num = normalizarCPF(t);
    if (num.length >= 3) {
      q = q.or(`cpf.ilike.%${num}%,cns.ilike.%${num}%,nome.ilike.%${t}%`);
    } else {
      q = q.ilike("nome", `%${t}%`);
    }
  }
  const { data, error } = await q;
  if (error) throw error;
  return data ?? [];
}

export async function buscarPacientes(termo: string): Promise<Paciente[]> {
  const t = termo.trim();
  if (t.length < 2) return [];
  const num = normalizarCPF(t);
  const filtros: string[] = [`nome.ilike.%${t}%`];
  if (num.length >= 3) {
    filtros.push(`cpf.ilike.%${num}%`);
    filtros.push(`cns.ilike.%${num}%`);
  }
  const { data, error } = await supabase
    .from("pacientes")
    .select("*")
    .or(filtros.join(","))
    .order("nome")
    .limit(10);
  if (error) throw error;
  return data ?? [];
}

export async function obterPaciente(id: string) {
  const { data, error } = await supabase.from("pacientes").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  return data;
}

export async function upsertPaciente(input: PacienteInsert & { id?: string }): Promise<Paciente> {
  const cpf = normalizarCPF(input.cpf);
  if (!validarCPF(cpf)) throw new Error("CPF inválido.");
  const cns = (input.cns ?? "").replace(/\D/g, "") || null;
  const { data: userData } = await supabase.auth.getUser();
  const payload: PacienteInsert = {
    ...input,
    cpf,
    cns,
    criado_por_user_id: input.criado_por_user_id ?? userData.user?.id ?? null,
  };

  // procura existente por CPF
  const { data: existente } = await supabase.from("pacientes").select("*").eq("cpf", cpf).maybeSingle();
  if (existente) {
    const { data, error } = await supabase
      .from("pacientes")
      .update({ ...payload, id: undefined } as PacienteUpdate)
      .eq("id", existente.id)
      .select()
      .single();
    if (error) throw error;
    return data;
  }
  const { data, error } = await supabase.from("pacientes").insert(payload).select().single();
  if (error) throw error;
  return data;
}

export async function deletarPaciente(id: string) {
  const { error } = await supabase.from("pacientes").delete().eq("id", id);
  if (error) throw error;
}

export async function historicoPaciente(p: Pick<Paciente, "id" | "cpf">) {
  // pega por paciente_id OU por CPF (compatível com agendamentos antigos)
  const { data, error } = await supabase
    .from("agendamentos")
    .select("*")
    .or(`paciente_id.eq.${p.id},cpf.eq.${p.cpf}`)
    .order("data_viagem", { ascending: false });
  if (error) throw error;
  return data ?? [];
}

// ---------- Importação por planilha ----------

const COL_ALIAS: Record<string, keyof PacienteInsert> = {
  "nome": "nome", "paciente": "nome", "nome do paciente": "nome", "nome paciente": "nome",
  "cpf": "cpf",
  "cns": "cns", "cartao sus": "cns", "cartão sus": "cns", "cartao_sus": "cns",
  "data nascimento": "data_nascimento", "data de nascimento": "data_nascimento",
  "nascimento": "data_nascimento", "data_nascimento": "data_nascimento", "dn": "data_nascimento",
  "telefone": "telefone", "celular": "telefone",
  "endereco": "logradouro", "endereço": "logradouro", "logradouro": "logradouro", "rua": "logradouro",
  "numero": "numero", "número": "numero", "nº": "numero",
  "complemento": "complemento",
  "bairro": "bairro",
  "cidade": "cidade", "municipio": "cidade", "município": "cidade",
  "estado": "estado", "uf": "estado",
  "cep": "cep",
  "comorbidades": "comorbidades", "comorbidade": "comorbidades",
  "observacoes": "observacoes", "observações": "observacoes", "obs": "observacoes",
};

function normalizeHeader(h: string) {
  return String(h ?? "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

function parseDateBR(v: unknown): string | null {
  if (v == null || v === "") return null;
  if (v instanceof Date) return v.toISOString().slice(0, 10);
  if (typeof v === "number") {
    // serial do Excel
    const d = XLSX.SSF?.parse_date_code?.(v);
    if (d) {
      const mm = String(d.m).padStart(2, "0");
      const dd = String(d.d).padStart(2, "0");
      return `${d.y}-${mm}-${dd}`;
    }
  }
  const s = String(v).trim();
  // dd/mm/aaaa
  const m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
  if (m) {
    const dd = m[1].padStart(2, "0");
    const mm = m[2].padStart(2, "0");
    let yy = m[3];
    if (yy.length === 2) yy = (Number(yy) > 30 ? "19" : "20") + yy;
    return `${yy}-${mm}-${dd}`;
  }
  // ISO
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  return null;
}

export type RelatorioImportacao = {
  criados: number;
  atualizados: number;
  ignorados: number;
  erros: { linha: number; motivo: string; nome?: string; cpf?: string }[];
};

export async function importarPlanilhaPacientes(file: File): Promise<RelatorioImportacao> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array" });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const json: Record<string, unknown>[] = XLSX.utils.sheet_to_json(ws, { defval: "", raw: true });

  const rel: RelatorioImportacao = { criados: 0, atualizados: 0, ignorados: 0, erros: [] };

  for (let i = 0; i < json.length; i++) {
    const row = json[i];
    const linhaPlanilha = i + 2; // 1 = cabeçalho
    const obj: Partial<PacienteInsert> = {};
    for (const k of Object.keys(row)) {
      const key = COL_ALIAS[normalizeHeader(k)];
      if (!key) continue;
      const v = row[k];
      if (v === "" || v == null) continue;
      if (key === "data_nascimento") {
        const d = parseDateBR(v);
        if (d) (obj as Record<string, unknown>)[key] = d;
      } else {
        (obj as Record<string, unknown>)[key] = String(v).trim();
      }
    }
    if (!obj.nome || !obj.cpf) {
      rel.ignorados++;
      rel.erros.push({ linha: linhaPlanilha, motivo: "Nome ou CPF ausente", nome: obj.nome, cpf: obj.cpf });
      continue;
    }
    const cpf = normalizarCPF(obj.cpf);
    if (!validarCPF(cpf)) {
      rel.ignorados++;
      rel.erros.push({ linha: linhaPlanilha, motivo: "CPF inválido", nome: obj.nome, cpf });
      continue;
    }
    const cns = (obj.cns ?? "").toString().replace(/\D/g, "") || null;
    if (cns && !validarCNS(cns)) {
      rel.ignorados++;
      rel.erros.push({ linha: linhaPlanilha, motivo: "Cartão SUS inválido", nome: obj.nome, cpf });
      continue;
    }
    try {
      const { data: existente } = await supabase.from("pacientes").select("id").eq("cpf", cpf).maybeSingle();
      const payload = { ...obj, cpf, cns } as PacienteInsert;
      if (existente) {
        const { error } = await supabase.from("pacientes").update(payload as PacienteUpdate).eq("id", existente.id);
        if (error) throw error;
        rel.atualizados++;
      } else {
        const { error } = await supabase.from("pacientes").insert(payload);
        if (error) throw error;
        rel.criados++;
      }
    } catch (e) {
      rel.ignorados++;
      rel.erros.push({ linha: linhaPlanilha, motivo: (e as Error).message, nome: obj.nome, cpf });
    }
  }
  return rel;
}

export function baixarModeloPlanilhaPacientes() {
  const headers = [
    "Nome", "CPF", "CNS", "Data de Nascimento", "Telefone",
    "CEP", "Logradouro", "Número", "Complemento", "Bairro", "Cidade", "Estado",
    "Comorbidades", "Observações",
  ];
  const exemplo = [
    "João da Silva", "12345678909", "700000000000000", "15/03/1965", "(24) 99999-0000",
    "27170-000", "Rua das Flores", "123", "Apto 2", "Centro", "Barra do Piraí", "RJ",
    "Hipertensão; Diabetes", "—",
  ];
  const ws = XLSX.utils.aoa_to_sheet([headers, exemplo]);
  ws["!cols"] = headers.map(() => ({ wch: 22 }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Pacientes");
  XLSX.writeFile(wb, "modelo-pacientes.xlsx");
}
