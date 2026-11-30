import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";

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

export async function atualizarEnderecoPaciente(
  id: string,
  endereco: Pick<PacienteUpdate, "cep" | "logradouro" | "numero" | "complemento" | "bairro" | "cidade" | "estado">,
): Promise<Paciente> {
  const { data: userData } = await supabase.auth.getUser();

  const { data: anterior, error: erroAnterior } = await supabase
    .from("pacientes")
    .select("cep, logradouro, numero, complemento, bairro, cidade, estado")
    .eq("id", id)
    .single();

  if (erroAnterior) throw erroAnterior;

  const { data, error } = await supabase
    .from("pacientes")
    .update(endereco)
    .eq("id", id)
    .select()
    .single();

  if (error) throw error;

  const historico = Object.keys(endereco)
    .filter((campo) => (anterior as Record<string, unknown>)[campo] !== (endereco as Record<string, unknown>)[campo])
    .map((campo) => ({
      paciente_id: id,
      campo,
      valor_anterior: String((anterior as Record<string, unknown>)[campo] ?? ""),
      valor_novo: String((endereco as Record<string, unknown>)[campo] ?? ""),
      motivo: "Confirmação/correção de endereço antes de nova marcação",
      criado_por_user_id: userData.user?.id ?? null,
    }));

  if (historico.length > 0) {
    const { error: erroHistorico } = await supabase
      .from("paciente_enderecos_historico")
      .insert(historico);

    if (erroHistorico) throw erroHistorico;
  }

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

// ---------- Importação de Pacientes (Planilha) ----------
// Nota: a importação completa de Pacientes + Agendamentos centralizada em importarAgendamentos.ts
// preserva o comportamento específico desta função para o módulo de cadastro base.


const COL_ALIAS: Record<string, keyof PacienteInsert | "ddd"> = {
  "nome": "nome", "paciente": "nome", "nome do paciente": "nome", "nome paciente": "nome",
  "cpf": "cpf",
  "cns": "cns", "cartao sus": "cns", "cartão sus": "cns", "cartao_sus": "cns", "cartaosus": "cns",
  "data nascimento": "data_nascimento", "data de nascimento": "data_nascimento",
  "nascimento": "data_nascimento", "data_nascimento": "data_nascimento", "dn": "data_nascimento",
  "telefone": "telefone", "celular": "telefone", "telefones": "telefone", "fone": "telefone",
  "ddd": "ddd",
  "endereco": "logradouro", "endereço": "logradouro", "logradouro": "logradouro", "rua": "logradouro",
  "numero": "numero", "número": "numero", "nº": "numero", "n": "numero",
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

function resolveHeader(h: string): keyof PacienteInsert | "ddd" | null {
  const n = normalizeHeader(h);
  if (COL_ALIAS[n]) return COL_ALIAS[n];
  // Cabeçalhos como "BAIRRO SÃO JOÃO", "BAIRRO CENTRO" → bairro
  if (n.startsWith("bairro")) return "bairro";
  if (n.startsWith("cartao sus") || n.startsWith("cartaosus") || n.startsWith("cns")) return "cns";
  if (n.startsWith("nome")) return "nome";
  if (n.startsWith("telefone") || n.startsWith("celular") || n.startsWith("fone")) return "telefone";
  if (n.startsWith("rua") || n.startsWith("logradouro") || n.startsWith("endereco")) return "logradouro";
  return null;
}

function parseDateBR(v: unknown, XLSX: typeof import("xlsx")): string | null {
  if (v == null || v === "") return null;
  if (v instanceof Date) {
    const y = v.getFullYear();
    const m = String(v.getMonth() + 1).padStart(2, "0");
    const d = String(v.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  if (typeof v === "number") {
    const d = XLSX.SSF?.parse_date_code?.(v);
    if (d) {
      const mm = String(d.m).padStart(2, "0");
      const dd = String(d.d).padStart(2, "0");
      return `${d.y}-${mm}-${dd}`;
    }
  }
  const s = String(v).trim();
  const m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
  if (m) {
    const dd = m[1].padStart(2, "0");
    const mm = m[2].padStart(2, "0");
    let yy = m[3];
    if (yy.length === 2) yy = (Number(yy) > 30 ? "19" : "20") + yy;
    return `${yy}-${mm}-${dd}`;
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  return null;
}

function normalizarCNS(v: unknown): string | null {
  if (v == null || v === "") return null;
  let s = String(v).replace(/\D/g, "");
  if (!s) return null;
  if (s.length < 15) s = s.padStart(15, "0"); // preserva zeros à esquerda quando veio como número
  return s;
}

function formatarTelefoneComDDD(numero: string, ddd?: string): string {
  const dig = numero.replace(/\D/g, "");
  if (!dig) return "";
  if (dig.length === 10 || dig.length === 11) {
    const d = dig.slice(0, 2); const rest = dig.slice(2);
    const meio = rest.length === 9 ? rest.slice(0, 5) : rest.slice(0, 4);
    const fim = rest.length === 9 ? rest.slice(5) : rest.slice(4);
    return `(${d}) ${meio}-${fim}`;
  }
  const d = (ddd ?? "").replace(/\D/g, "").slice(0, 2);
  if (dig.length >= 8 && d.length === 2) {
    const meio = dig.length === 9 ? dig.slice(0, 5) : dig.slice(0, 4);
    const fim = dig.length === 9 ? dig.slice(5) : dig.slice(4);
    return `(${d}) ${meio}-${fim}`;
  }
  return dig;
}

function parseTelefones(raw: unknown, ddd?: string): string {
  if (raw == null || raw === "") return "";
  const partes = String(raw).split(/[\/;,\n]+/).map((s) => s.trim()).filter(Boolean);
  const numeros: string[] = [];
  for (const p of partes) {
    const fmt = formatarTelefoneComDDD(p, ddd);
    if (fmt && !numeros.includes(fmt)) numeros.push(fmt);
  }
  return numeros.join(" / ");
}

export type RelatorioImportacao = {
  criados: number;
  atualizados: number;
  ignorados: number;
  preservados: number;
  duplicidades_arquivo: number;
  erros: { linha: number; motivo: string; nome?: string; cpf?: string }[];
};

const CAMPOS_ATUALIZAVEIS: (keyof PacienteInsert)[] = [
  "nome", "cns", "data_nascimento", "telefone",
  "cep", "logradouro", "numero", "complemento", "bairro", "cidade", "estado",
  "comorbidades", "observacoes",
];

export async function importarPlanilhaPacientes(file: File): Promise<RelatorioImportacao> {
  const XLSX = await import("xlsx");
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array", cellDates: true });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const json: Record<string, unknown>[] = XLSX.utils.sheet_to_json(ws, { defval: "", raw: true });

  const rel: RelatorioImportacao = {
    criados: 0, atualizados: 0, ignorados: 0, preservados: 0, duplicidades_arquivo: 0, erros: [],
  };

  // 1) Parse + consolidação por CPF dentro do arquivo
  type Item = { linha: number; cpf: string; dados: Partial<PacienteInsert> };
  const porCpf = new Map<string, Item>();

  for (let i = 0; i < json.length; i++) {
    const row = json[i];
    const linha = i + 2;
    const dados: Partial<PacienteInsert> = {};
    let ddd: string | undefined;
    let telefoneRaw: unknown = undefined;

    for (const k of Object.keys(row)) {
      const key = resolveHeader(k);
      if (!key) continue;
      const v = row[k];
      if (v === "" || v == null) continue;
      if (key === "ddd") { ddd = String(v).replace(/\D/g, "").slice(0, 2); continue; }
      if (key === "telefone") { telefoneRaw = v; continue; }
      if (key === "data_nascimento") {
        const d = parseDateBR(v, XLSX);
        if (d) dados.data_nascimento = d;
      } else if (key === "cns") {
        const c = normalizarCNS(v);
        if (c) dados.cns = c;
      } else if (key === "cpf") {
        dados.cpf = String(v).trim();
      } else {
        (dados as any)[key] = String(v).trim();
      }
    }

    if (telefoneRaw !== undefined) {
      const tel = parseTelefones(telefoneRaw, ddd);
      if (tel) dados.telefone = tel;
    }

    if (!dados.nome || !dados.cpf) {
      rel.ignorados++;
      rel.erros.push({ linha, motivo: "Nome ou CPF ausente", nome: dados.nome, cpf: dados.cpf });
      continue;
    }
    const cpf = normalizarCPF(dados.cpf);
    if (!validarCPF(cpf)) {
      rel.ignorados++;
      rel.erros.push({ linha, motivo: "CPF inválido", nome: dados.nome, cpf });
      continue;
    }
    if (dados.cns && !validarCNS(dados.cns)) {
      delete dados.cns; // não bloqueia — apenas descarta CNS inválido
    }

    const existente = porCpf.get(cpf);
    if (existente) {
      rel.duplicidades_arquivo++;
      for (const campo of Object.keys(dados) as (keyof PacienteInsert)[]) {
        const v = (dados as any)[campo];
        if (v && !(existente.dados as any)[campo]) {
          (existente.dados as any)[campo] = v;
        }
      }
    } else {
      porCpf.set(cpf, { linha, cpf, dados });
    }
  }

  // 2) Busca em lote CPFs existentes
  const cpfs = Array.from(porCpf.keys());
  const existentesPorCpf = new Map<string, Paciente>();
  const CHUNK = 200;
  for (let i = 0; i < cpfs.length; i += CHUNK) {
    const slice = cpfs.slice(i, i + CHUNK);
    const { data, error } = await supabase.from("pacientes").select("*").in("cpf", slice);
    if (error) throw error;
    for (const p of data ?? []) existentesPorCpf.set(p.cpf, p);
  }

  // 3) Gravação — insere novos; atualiza existentes apenas em campos vazios
  for (const [cpf, item] of porCpf) {
    try {
      const existente = existentesPorCpf.get(cpf);
      if (existente) {
        const patch: PacienteUpdate = {};
        let mudou = false;
        for (const campo of CAMPOS_ATUALIZAVEIS) {
          const atual = (existente as any)[campo];
          const novo = (item.dados as any)[campo];
          const vazio = atual == null || atual === "";
          if (vazio && novo) {
            (patch as any)[campo] = novo;
            mudou = true;
          }
        }
        if (!mudou) { rel.preservados++; continue; }
        const { error } = await supabase.from("pacientes").update(patch).eq("id", existente.id);
        if (error) throw error;
        rel.atualizados++;
      } else {
        const payload = { ...item.dados, cpf } as PacienteInsert;
        const { error } = await supabase.from("pacientes").insert(payload);
        if (error) throw error;
        rel.criados++;
      }
    } catch (e) {
      rel.ignorados++;
      rel.erros.push({ linha: item.linha, motivo: (e as Error).message, nome: item.dados.nome, cpf });
    }
  }

  return rel;
}

export async function baixarModeloPlanilhaPacientes() {
  const XLSX = await import("xlsx");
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
