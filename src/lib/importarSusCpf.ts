import { supabase } from "@/integrations/supabase/client";
import type { Paciente, PacienteInsert } from "./pacientes";
import { normalizarCPF, validarCPF } from "./pacientes";

// ---- Normalizadores ----
const CPF_INVALIDO_TXT = /^(invalid[oa]?|sem\s*cpf|nao\s*informad[oa]|não\s*informad[oa]|null|-+|n\/?d)$/i;

export function normalizarSUS(v: unknown): string | null {
  if (v == null || v === "") return null;
  let s = String(v).replace(/\D/g, "");
  if (!s) return null;
  if (s.length > 15) return null;
  if (s.length < 15) s = s.padStart(15, "0");
  return s.length === 15 ? s : null;
}
export function normalizarCEP(v: unknown): string | null {
  if (v == null || v === "") return null;
  let s = String(v).replace(/\D/g, "");
  if (!s) return null;
  if (s.length > 8) return null;
  if (s.length < 8) s = s.padStart(8, "0");
  return s.length === 8 ? s : null;
}
export function formatarCEP(cep: string) { return `${cep.slice(0,5)}-${cep.slice(5)}`; }

function normalizarNome(v: unknown): string {
  return String(v ?? "").replace(/\s+/g, " ").trim();
}
function normalizarNumero(v: unknown): string {
  const s = String(v ?? "").trim();
  if (!s) return "";
  if (/^s\/?\s*n$/i.test(s)) return "S/N";
  return s;
}
function normalizarTelefone(ddd: unknown, tel: unknown): string | null {
  const d = String(ddd ?? "").replace(/\D/g, "");
  const t = String(tel ?? "").replace(/\D/g, "");
  if (!t) return null;
  let full = t;
  if (t.length === 10 || t.length === 11) {
    full = t;
  } else if (d.length === 2 && (t.length === 8 || t.length === 9)) {
    full = d + t;
  } else {
    return null;
  }
  if (full.length !== 10 && full.length !== 11) return null;
  return full;
}
export function formatarTelefone(dig: string): string {
  if (dig.length === 11) return `(${dig.slice(0,2)}) ${dig.slice(2,7)}-${dig.slice(7)}`;
  if (dig.length === 10) return `(${dig.slice(0,2)}) ${dig.slice(2,6)}-${dig.slice(6)}`;
  return dig;
}
function telefoneDigitos(v?: string | null): string {
  return String(v ?? "").replace(/\D/g, "");
}

function parseDataNasc(v: unknown, XLSX: typeof import("xlsx")): { data: string | null; erro?: string } {
  if (v == null || v === "") return { data: null };
  if (v instanceof Date) {
    return validarData(v.getFullYear(), v.getMonth() + 1, v.getDate());
  }
  if (typeof v === "number") {
    const d = XLSX.SSF?.parse_date_code?.(v);
    if (d) return validarData(d.y, d.m, d.d);
    return { data: null, erro: "Data inválida" };
  }
  const s = String(v).trim();
  const m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
  if (m) {
    let yy = m[3]; if (yy.length === 2) yy = (Number(yy) > 30 ? "19" : "20") + yy;
    return validarData(Number(yy), Number(m[2]), Number(m[1]));
  }
  const iso = s.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (iso) return validarData(Number(iso[1]), Number(iso[2]), Number(iso[3]));
  return { data: null, erro: "Data não interpretável" };
}
function validarData(y: number, m: number, d: number): { data: string | null; erro?: string } {
  if (!y || !m || !d) return { data: null, erro: "Data inválida" };
  const dt = new Date(Date.UTC(y, m - 1, d));
  if (dt.getUTCFullYear() !== y || dt.getUTCMonth() !== m - 1 || dt.getUTCDate() !== d) return { data: null, erro: "Data impossível" };
  if (dt.getTime() > Date.now()) return { data: null, erro: "Data futura" };
  const mm = String(m).padStart(2, "0"), dd = String(d).padStart(2, "0");
  return { data: `${y}-${mm}-${dd}` };
}

// ---- Tipos de prévia ----
export type Acao =
  | "atualizar"
  | "novo_completo"
  | "ignorar_incompleto"
  | "bloquear_conflito"
  | "ignorar_sem_identificador";

export type CampoAlteracao = { campo: string; atual: string; novo: string };
export type LinhaPrevia = {
  linha: number;
  nome: string;
  cpf: string | null;
  cpfMasc: string;
  sus: string | null;
  susMasc: string;
  acao: Acao;
  chave?: "cpf" | "sus";
  pacienteExistenteId?: string;
  alteracoes: CampoAlteracao[];
  faltantes: string[];
  avisos: string[];
  motivo?: string;
  dadosParaGravar?: Partial<PacienteInsert>;
  linhasOrigem: number[];
};

export type PreviaSusCpf = {
  totalLinhas: number;
  unicosAposDedup: number;
  encontradosPorCpf: number;
  encontradosPorSus: number;
  atualizacoes: LinhaPrevia[];
  novosCompletos: LinhaPrevia[];
  novosIncompletos: LinhaPrevia[];
  conflitos: LinhaPrevia[];
  ignorados: LinhaPrevia[];
  duplicidadesConsolidadas: number;
};

export type RelatorioSusCpf = {
  atualizados: number;
  novosCriados: number;
  ignoradosIncompletos: number;
  conflitos: number;
  erros: { linha: number; motivo: string; nome?: string }[];
};

// ---- Leitura da planilha ----
type LinhaBruta = {
  linha: number;
  nome: string;
  cpfRaw: string;
  susRaw: string;
  dataRaw: unknown;
  cepRaw: unknown;
  tipoLogRaw: string;
  logradouroRaw: string;
  numeroRaw: string;
  bairroRaw: string;
  dddRaw: string;
  telRaw: string;
};

function lerPlanilha(buf: ArrayBuffer, XLSX: typeof import("xlsx")): LinhaBruta[] {
  const wb = XLSX.read(buf, { type: "array", cellDates: true });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows: unknown[][] = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "", raw: true, blankrows: false });
  if (rows.length < 2) return [];
  const header = rows[0].map((h) => String(h ?? "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, ""));

  const findAll = (re: RegExp) => header.map((h, i) => (re.test(h) ? i : -1)).filter((i) => i >= 0);
  const first = (re: RegExp) => { const a = findAll(re); return a[0] ?? -1; };

  const iNome = first(/^nome/);
  const iSus = first(/^sus|cartao\s*sus|cns/);
  const iCpf = first(/^cpf/);
  const iData = first(/nascimento|^dn$/);
  const iCep = first(/^cep/);
  const iTipoLog = first(/tipo.*logradouro|tipo\s*log/);
  const iLog = header.findIndex((h) => /^logradouro$/.test(h) || h === "rua" || h === "endereco");
  const iNum = first(/^numero|^n[º°]?$|^n$/);
  const iBairro = first(/^bairro/);

  // Colunas de telefone: duas ocorrências ou explicitamente "ddd" + "telefone"
  const tels = findAll(/telefone|fone|celular/);
  const idds = findAll(/^ddd$/);
  let iDdd = -1, iTel = -1;
  if (idds.length > 0) {
    iDdd = idds[0];
    iTel = tels.find((i) => i !== iDdd) ?? -1;
  } else if (tels.length >= 2) {
    iDdd = tels[0];
    iTel = tels[1];
  } else if (tels.length === 1) {
    iTel = tels[0];
  }

  const out: LinhaBruta[] = [];
  for (let r = 1; r < rows.length; r++) {
    const row = rows[r];
    if (!row || row.every((c) => c === "" || c == null)) continue;
    out.push({
      linha: r + 1,
      nome: normalizarNome(iNome >= 0 ? row[iNome] : ""),
      cpfRaw: String(iCpf >= 0 ? row[iCpf] ?? "" : "").trim(),
      susRaw: String(iSus >= 0 ? row[iSus] ?? "" : "").trim(),
      dataRaw: iData >= 0 ? row[iData] : "",
      cepRaw: iCep >= 0 ? row[iCep] : "",
      tipoLogRaw: String(iTipoLog >= 0 ? row[iTipoLog] ?? "" : "").trim(),
      logradouroRaw: String(iLog >= 0 ? row[iLog] ?? "" : "").trim(),
      numeroRaw: String(iNum >= 0 ? row[iNum] ?? "" : "").trim(),
      bairroRaw: String(iBairro >= 0 ? row[iBairro] ?? "" : "").trim(),
      dddRaw: String(iDdd >= 0 ? row[iDdd] ?? "" : "").trim(),
      telRaw: String(iTel >= 0 ? row[iTel] ?? "" : "").trim(),
    });
  }
  return out;
}

// ---- Consolidação / prévia ----
type Item = {
  linhas: number[];
  nome: string;
  cpf: string | null;
  sus: string | null;
  data: string | null;
  dataErro?: string;
  cep: string | null;
  logradouro: string;
  numero: string;
  bairro: string;
  telefone: string | null;
  conflitos: string[];
};

function processarLinha(l: LinhaBruta, XLSX: typeof import("xlsx")): Item {
  const cpfDig = normalizarCPF(l.cpfRaw);
  const cpfMarcadoInvalido = CPF_INVALIDO_TXT.test(l.cpfRaw.trim());
  const cpf = !cpfMarcadoInvalido && cpfDig.length === 11 && validarCPF(cpfDig) ? cpfDig : null;
  const sus = normalizarSUS(l.susRaw);
  const cep = normalizarCEP(l.cepRaw);
  const { data, erro: dataErro } = parseDataNasc(l.dataRaw, XLSX);
  const tipoLog = l.tipoLogRaw ? l.tipoLogRaw + " " : "";
  const logradouro = (tipoLog + l.logradouroRaw).replace(/\s+/g, " ").trim();
  const numero = normalizarNumero(l.numeroRaw);
  const bairro = l.bairroRaw.trim();
  const telDig = normalizarTelefone(l.dddRaw, l.telRaw);
  const telefone = telDig ? formatarTelefone(telDig) : null;
  return {
    linhas: [l.linha], nome: l.nome, cpf, sus, data, dataErro, cep,
    logradouro, numero, bairro, telefone, conflitos: [],
  };
}

function mesclarItens(a: Item, b: Item): Item {
  const conflitos = [...a.conflitos];
  const pick = <T,>(av: T | null | "" | undefined, bv: T | null | "" | undefined, campo: string): T | null => {
    if (av && bv && av !== bv) conflitos.push(`${campo}: "${String(av)}" ≠ "${String(bv)}"`);
    return (av || bv || null) as T | null;
  };
  return {
    linhas: [...a.linhas, ...b.linhas],
    nome: a.nome || b.nome,
    cpf: pick(a.cpf, b.cpf, "CPF"),
    sus: pick(a.sus, b.sus, "SUS"),
    data: pick(a.data, b.data, "Nascimento"),
    dataErro: a.dataErro ?? b.dataErro,
    cep: pick(a.cep, b.cep, "CEP"),
    logradouro: a.logradouro || b.logradouro,
    numero: a.numero || b.numero,
    bairro: a.bairro || b.bairro,
    telefone: pick(a.telefone, b.telefone, "Telefone"),
    conflitos,
  };
}

function mask(v: string | null, keep = 3): string {
  if (!v) return "—";
  if (v.length <= keep) return v;
  return v.slice(0, keep) + "*".repeat(Math.max(0, v.length - keep - 2)) + v.slice(-2);
}

export async function gerarPreviaSusCpf(file: File): Promise<PreviaSusCpf> {
  const XLSX = await import("xlsx");
  const buf = await file.arrayBuffer();
  const linhas = lerPlanilha(buf, XLSX);
  const total = linhas.length;

  // Consolidação por CPF, depois por SUS
  const porChave = new Map<string, Item>();
  const semChave: Item[] = [];
  for (const l of linhas) {
    const item = processarLinha(l, XLSX);
    const chave = item.cpf ? `cpf:${item.cpf}` : item.sus ? `sus:${item.sus}` : null;
    if (!chave) { semChave.push(item); continue; }
    const ex = porChave.get(chave);
    porChave.set(chave, ex ? mesclarItens(ex, item) : item);
  }
  const consolidados = [...porChave.values(), ...semChave];
  const duplicidadesConsolidadas = total - consolidados.length;

  // Busca lote de existentes
  const cpfs = consolidados.map((i) => i.cpf).filter((v): v is string => !!v);
  const suss = consolidados.map((i) => i.sus).filter((v): v is string => !!v);
  const porCpf = new Map<string, Paciente>();
  const porSus = new Map<string, Paciente>();
  const CHUNK = 200;
  for (let i = 0; i < cpfs.length; i += CHUNK) {
    const { data, error } = await supabase.from("pacientes").select("*").in("cpf", cpfs.slice(i, i + CHUNK));
    if (error) throw error;
    for (const p of data ?? []) porCpf.set(p.cpf, p);
  }
  for (let i = 0; i < suss.length; i += CHUNK) {
    const { data, error } = await supabase.from("pacientes").select("*").in("cns", suss.slice(i, i + CHUNK));
    if (error) throw error;
    for (const p of data ?? []) if (p.cns) porSus.set(p.cns, p);
  }

  const prev: PreviaSusCpf = {
    totalLinhas: total, unicosAposDedup: consolidados.length,
    encontradosPorCpf: 0, encontradosPorSus: 0,
    atualizacoes: [], novosCompletos: [], novosIncompletos: [], conflitos: [], ignorados: [],
    duplicidadesConsolidadas,
  };

  for (const it of consolidados) {
    const base: LinhaPrevia = {
      linha: it.linhas[0],
      linhasOrigem: it.linhas,
      nome: it.nome,
      cpf: it.cpf, cpfMasc: mask(it.cpf),
      sus: it.sus, susMasc: mask(it.sus, 4),
      acao: "ignorar_sem_identificador",
      alteracoes: [], faltantes: [], avisos: [],
    };
    if (it.conflitos.length > 0) {
      base.acao = "bloquear_conflito";
      base.motivo = "Conflito interno na planilha: " + it.conflitos.join("; ");
      prev.conflitos.push(base);
      continue;
    }
    if (it.dataErro) base.avisos.push(it.dataErro);

    // Localizar existente
    let existente: Paciente | undefined;
    if (it.cpf) { existente = porCpf.get(it.cpf); if (existente) { base.chave = "cpf"; prev.encontradosPorCpf++; } }
    if (!existente && it.sus) { existente = porSus.get(it.sus); if (existente) { base.chave = "sus"; prev.encontradosPorSus++; } }

    if (existente) {
      base.pacienteExistenteId = existente.id;
      base.acao = "atualizar";
      const patch: Partial<PacienteInsert> = {};
      const setIfEmpty = <K extends keyof PacienteInsert>(campo: K, novoRaw: string | null, atualRaw: string | null | undefined, labelAtual?: string, labelNovo?: string) => {
        const atualDig = (campo === "cpf" || campo === "cns" || campo === "cep") ? String(atualRaw ?? "").replace(/\D/g, "") : String(atualRaw ?? "").trim();
        const novoDig = (campo === "cpf" || campo === "cns" || campo === "cep") ? String(novoRaw ?? "").replace(/\D/g, "") : String(novoRaw ?? "").trim();
        if (!novoDig) return;
        // Não sobrescrever informação válida existente
        if (atualDig) return;
        (patch as Record<string, unknown>)[campo as string] = novoRaw;
        base.alteracoes.push({ campo: String(campo), atual: labelAtual ?? "—", novo: labelNovo ?? String(novoRaw) });
      };
      if (it.cpf && !existente.cpf) setIfEmpty("cpf", it.cpf, existente.cpf);
      if (it.sus) setIfEmpty("cns", it.sus, existente.cns, mask(existente.cns, 4), mask(it.sus, 4));
      if (it.data) setIfEmpty("data_nascimento", it.data, existente.data_nascimento);
      if (it.cep) setIfEmpty("cep", formatarCEP(it.cep), existente.cep);
      if (it.logradouro) setIfEmpty("logradouro", it.logradouro, existente.logradouro);
      if (it.numero) setIfEmpty("numero", it.numero, existente.numero);
      if (it.bairro) setIfEmpty("bairro", it.bairro, existente.bairro);
      if (it.telefone) {
        const atualDig = telefoneDigitos(existente.telefone);
        const novoDig = telefoneDigitos(it.telefone);
        if (!atualDig && novoDig) {
          (patch as Record<string, unknown>).telefone = it.telefone;
          base.alteracoes.push({ campo: "telefone", atual: "—", novo: it.telefone });
        }
      }
      base.dadosParaGravar = patch;
      prev.atualizacoes.push(base);
      continue;
    }

    // Novo paciente: exigir campos mínimos
    const faltantes: string[] = [];
    if (!it.nome) faltantes.push("Nome");
    if (!it.cpf && !it.sus) faltantes.push("CPF válido ou SUS válido");
    if (!it.data) faltantes.push(it.dataErro ?? "Data de nascimento");
    if (!it.cep) faltantes.push("CEP válido");
    if (!it.logradouro) faltantes.push("Logradouro");
    if (!it.numero) faltantes.push("Número");
    if (!it.bairro) faltantes.push("Bairro");
    if (!it.telefone) faltantes.push("Telefone válido com DDD");

    if (faltantes.length === 0) {
      base.acao = "novo_completo";
      base.dadosParaGravar = {
        nome: it.nome,
        cpf: it.cpf ?? "",
        cns: it.sus,
        data_nascimento: it.data,
        cep: it.cep ? formatarCEP(it.cep) : null,
        logradouro: it.logradouro,
        numero: it.numero,
        bairro: it.bairro,
        telefone: it.telefone,
      };
      prev.novosCompletos.push(base);
    } else {
      base.acao = "ignorar_incompleto";
      base.faltantes = faltantes;
      base.motivo = "Campos mínimos ausentes";
      if (!it.cpf && !it.sus) prev.ignorados.push(base);
      else prev.novosIncompletos.push(base);
    }
  }

  return prev;
}

// ---- Gravação ----
export async function aplicarImportacaoSusCpf(prev: PreviaSusCpf): Promise<RelatorioSusCpf> {
  const rel: RelatorioSusCpf = {
    atualizados: 0, novosCriados: 0,
    ignoradosIncompletos: prev.novosIncompletos.length + prev.ignorados.length,
    conflitos: prev.conflitos.length,
    erros: [],
  };
  const { data: userData } = await supabase.auth.getUser();
  const uid = userData.user?.id ?? null;

  for (const l of prev.atualizacoes) {
    if (!l.pacienteExistenteId || !l.dadosParaGravar || Object.keys(l.dadosParaGravar).length === 0) continue;
    const { error } = await supabase.from("pacientes").update(l.dadosParaGravar).eq("id", l.pacienteExistenteId);
    if (error) rel.erros.push({ linha: l.linha, motivo: error.message, nome: l.nome });
    else rel.atualizados++;
  }

  for (const l of prev.novosCompletos) {
    if (!l.dadosParaGravar) continue;
    const payload: PacienteInsert = { ...(l.dadosParaGravar as PacienteInsert), criado_por_user_id: uid };
    if (!payload.cpf) {
      // Novo apenas por SUS: gerar cpf sintético não deve ocorrer — coluna cpf é NOT NULL/UNIQUE.
      // Se caiu aqui, forçamos falha explícita para não corromper cadastro.
      rel.erros.push({ linha: l.linha, motivo: "CPF ausente — obrigatório no cadastro (apenas SUS não é aceito pelo esquema atual)", nome: l.nome });
      continue;
    }
    const { error } = await supabase.from("pacientes").insert(payload);
    if (error) rel.erros.push({ linha: l.linha, motivo: error.message, nome: l.nome });
    else rel.novosCriados++;
  }
  return rel;
}

// ---- Exportar inconsistências ----
export async function baixarInconsistenciasSusCpf(prev: PreviaSusCpf) {
  const XLSX = await import("xlsx");
  const rows: Record<string, unknown>[] = [];
  const add = (l: LinhaPrevia, acao: string) => rows.push({
    Linha: l.linha,
    Nome: l.nome,
    CPF: l.cpf ?? "",
    SUS: l.sus ?? "",
    Ação: acao,
    "Campos faltantes": l.faltantes.join("; "),
    Motivo: l.motivo ?? "",
    Avisos: l.avisos.join("; "),
  });
  prev.novosIncompletos.forEach((l) => add(l, "Ignorar — novo incompleto"));
  prev.ignorados.forEach((l) => add(l, "Ignorar — sem identificador"));
  prev.conflitos.forEach((l) => add(l, "Bloquear — conflito"));
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Inconsistências");
  XLSX.writeFile(wb, "inconsistencias-sus-cpf.xlsx");
}
