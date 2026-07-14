import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import * as XLSX from "xlsx";
import { normalizarCPF, validarCPF } from "@/lib/pacientes";
import { getUsuarioAtual } from "@/lib/agendamentos";

type AgendamentoInsert = Database["public"]["Tables"]["agendamentos"]["Insert"];

const COL_ALIAS: Record<string, string> = {
  "cpf": "cpf",
  "nome": "nome", "paciente": "nome", "nome do paciente": "nome",
  "data": "data", "data do agendamento": "data", "data agendamento": "data", "data viagem": "data", "data da viagem": "data",
  "horario": "horario", "horário": "horario", "horario procedimento": "horario",
  "horário procedimento": "horario", "horario do procedimento": "horario", "hora": "horario",
  "horario do atendimento": "horario", "horário do atendimento": "horario",
  "horario atendimento": "horario", "horário atendimento": "horario",
  "hora do atendimento": "horario", "hora atendimento": "horario",
  "municipio": "municipio", "município": "municipio",
  "municipio destino": "municipio", "município destino": "municipio",
  "municipio de destino": "municipio", "município de destino": "municipio",
  "municipio de realizacao": "municipio", "município de realização": "municipio",
  "municipio realizacao": "municipio", "município realização": "municipio",
  "municipio do atendimento": "municipio", "município do atendimento": "municipio",
  "municipio atendimento": "municipio", "município atendimento": "municipio",
  "municipio do procedimento": "municipio", "município do procedimento": "municipio",
  "cidade": "municipio", "cidade destino": "municipio", "cidade de destino": "municipio",
  "cidade do atendimento": "municipio", "cidade atendimento": "municipio",
  "cidade de realizacao": "municipio", "cidade de realização": "municipio",
  "destino": "municipio",
  "unidade": "unidade", "unidade destino": "unidade",
  "unidade de realizacao": "unidade", "unidade de realização": "unidade",
  "unidade do atendimento": "unidade", "unidade atendimento": "unidade",
  "local do atendimento": "unidade", "local de atendimento": "unidade",
  "procedimento": "procedimento", "exame": "procedimento",
  "unidade solicitante": "unidade_solicitante", "solicitante": "unidade_solicitante",
  "observacao": "observacoes", "observação": "observacoes", "observacoes": "observacoes", "observações": "observacoes", "obs": "observacoes",
  "status": "status",
  "horario saida": "horario_saida", "horário saída": "horario_saida", "hora saida": "horario_saida",
  "horario retorno": "horario_retorno", "horário retorno": "horario_retorno",
  "tipo": "tipo_transporte", "tipo transporte": "tipo_transporte", "tipo de transporte": "tipo_transporte",

};

function normHeader(h: string) {
  return String(h ?? "").trim().toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}
function resolveHeader(h: string): string | null {
  const n = normHeader(h);
  return COL_ALIAS[n] ?? null;
}

function parseData(v: unknown): string | null {
  if (v == null || v === "") return null;
  if (v instanceof Date) {
    const y = v.getFullYear();
    const m = String(v.getMonth() + 1).padStart(2, "0");
    const d = String(v.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  }
  if (typeof v === "number") {
    const d = XLSX.SSF?.parse_date_code?.(v);
    if (d) return `${d.y}-${String(d.m).padStart(2, "0")}-${String(d.d).padStart(2, "0")}`;
  }
  const s = String(v).trim();
  const m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
  if (m) {
    let yy = m[3]; if (yy.length === 2) yy = (Number(yy) > 30 ? "19" : "20") + yy;
    return `${yy}-${m[2].padStart(2, "0")}-${m[1].padStart(2, "0")}`;
  }
  if (/^\d{4}-\d{2}-\d{2}/.test(s)) return s.slice(0, 10);
  return null;
}

function parseHora(v: unknown): string | null {
  if (v == null || v === "") return null;
  if (v instanceof Date) {
    const hh = v.getHours(), mm = v.getMinutes();
    if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
    return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:00`;
  }
  if (typeof v === "number" && isFinite(v)) {
    const frac = v - Math.floor(v);
    const base = frac === 0 && v < 1 ? v : frac;
    const total = Math.round(base * 24 * 60);
    const hh = Math.floor(total / 60) % 24;
    const mm = ((total % 60) + 60) % 60;
    return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:00`;
  }
  const s = String(v).trim().replace(/\s+/g, "");
  if (!s) return null;
  const m = s.match(/^(\d{1,2})[:h.](\d{1,2})(?::(\d{1,2}))?/i);
  if (m) {
    const hh = Number(m[1]), mm = Number(m[2]);
    if (hh < 0 || hh > 23 || mm < 0 || mm > 59) return null;
    return `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}:${(m[3] ?? "00").padStart(2, "0")}`;
  }
  const only = s.match(/^(\d{1,2})h?$/i);
  if (only) {
    const hh = Number(only[1]);
    if (hh >= 0 && hh <= 23) return `${String(hh).padStart(2, "0")}:00:00`;
  }
  return null;
}

export type LinhaPrevia = {
  linha: number;
  cpf: string;
  nome_arquivo?: string;
  dados: Partial<AgendamentoInsert>;
  status: "novo" | "duplicado" | "paciente_nao_cadastrado" | "invalido";
  motivo?: string;
};

export type PreviaImportacao = {
  total: number;
  novos: LinhaPrevia[];
  duplicados: LinhaPrevia[];
  pacientes_nao_cadastrados: LinhaPrevia[];
  invalidos: LinhaPrevia[];
};

export async function gerarPreviaAgendamentos(file: File): Promise<PreviaImportacao> {
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array", cellDates: true });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const json: Record<string, unknown>[] = XLSX.utils.sheet_to_json(ws, { defval: "", raw: true });

  const linhas: LinhaPrevia[] = [];

  for (let i = 0; i < json.length; i++) {
    const row = json[i];
    const linha = i + 2;
    const raw: Record<string, unknown> = {};
    for (const k of Object.keys(row)) {
      const key = resolveHeader(k);
      if (!key) continue;
      const v = row[k];
      if (v === "" || v == null) continue;
      raw[key] = v;
    }

    const cpfRaw = raw.cpf;
    let cpfDigits = normalizarCPF(String(cpfRaw ?? ""));
    // Excel pode ter lido como número e removido zeros à esquerda
    if (typeof cpfRaw === "number" && cpfDigits.length > 0 && cpfDigits.length < 11) {
      cpfDigits = cpfDigits.padStart(11, "0");
    }
    const cpf = cpfDigits;
    const nome_arquivo = raw.nome ? String(raw.nome).trim() : undefined;

    if (!cpf || cpf.length !== 11) {
      linhas.push({ linha, cpf, nome_arquivo, dados: {}, status: "invalido", motivo: "CPF ausente ou formato inválido" });
      continue;
    }


    const data = parseData(raw.data);
    const horario = parseHora(raw.horario);
    const municipio = raw.municipio ? String(raw.municipio).trim() : "";
    const unidade = raw.unidade ? String(raw.unidade).trim() : "";
    const procedimento = raw.procedimento ? String(raw.procedimento).trim() : "";

    if (!data) {
      linhas.push({ linha, cpf, nome_arquivo, dados: {}, status: "invalido", motivo: "Data inválida" });
      continue;
    }
    if (!horario) {
      linhas.push({ linha, cpf, nome_arquivo, dados: {}, status: "invalido", motivo: "Horário inválido" });
      continue;
    }
    if (!municipio || !unidade || !procedimento) {
      linhas.push({
        linha, cpf, nome_arquivo, dados: {}, status: "invalido",
        motivo: !municipio ? "Município ausente" : !unidade ? "Unidade ausente" : "Procedimento ausente",
      });
      continue;
    }

    const dados: Partial<AgendamentoInsert> = {
      cpf,
      data_viagem: data,
      horario_procedimento: horario,
      municipio_destino: municipio,
      unidade_destino: unidade,
      procedimento,
      unidade_solicitante: raw.unidade_solicitante ? String(raw.unidade_solicitante).trim() : unidade,
      observacoes: raw.observacoes ? String(raw.observacoes).trim() : "Aguardando logística",
      tipo_transporte: (raw.tipo_transporte ? String(raw.tipo_transporte).trim().toLowerCase() : "intermunicipal"),
      status: (raw.status ? String(raw.status).trim() : "Agendado") as never,
      horario_saida: parseHora(raw.horario_saida) ?? null,
      horario_retorno_previsto: parseHora(raw.horario_retorno) ?? null,
    };

    linhas.push({ linha, cpf, nome_arquivo, dados, status: "novo" });
  }

  // Buscar pacientes por CPF em lote
  const cpfs = Array.from(new Set(linhas.filter((l) => l.status === "novo").map((l) => l.cpf)));
  const pacientesPorCpf = new Map<string, { id: string; nome: string; cns: string | null; telefone: string | null; data_nascimento: string | null; cep: string | null; logradouro: string | null; numero: string | null; bairro: string | null; cidade: string | null; estado: string | null; complemento: string | null; comorbidades: string | null }>();
  const CHUNK = 200;
  for (let i = 0; i < cpfs.length; i += CHUNK) {
    const slice = cpfs.slice(i, i + CHUNK);
    const { data, error } = await supabase.from("pacientes").select("id,nome,cns,telefone,data_nascimento,cep,logradouro,numero,bairro,cidade,estado,complemento,comorbidades").in("cpf", slice);
    if (error) throw error;
    for (const p of data ?? []) pacientesPorCpf.set((p as never as { cpf: string }).cpf ?? "", p as never);
  }
  // Re-consultar com cpf incluído
  const pacFull = new Map<string, Record<string, unknown>>();
  for (let i = 0; i < cpfs.length; i += CHUNK) {
    const slice = cpfs.slice(i, i + CHUNK);
    const { data, error } = await supabase.from("pacientes").select("*").in("cpf", slice);
    if (error) throw error;
    for (const p of data ?? []) pacFull.set((p as { cpf: string }).cpf, p as Record<string, unknown>);
  }

  // Marcar não cadastrados e preencher paciente_id + dados cadastrais
  for (const l of linhas) {
    if (l.status !== "novo") continue;
    const p = pacFull.get(l.cpf);
    if (!p) {
      l.status = "paciente_nao_cadastrado";
      l.motivo = "Paciente não cadastrado";
      continue;
    }
    l.dados.paciente_id = p.id as string;
    l.dados.nome_paciente = (p.nome as string) ?? "";
    l.dados.cns = (p.cns as string) ?? null;
    l.dados.telefone = (p.telefone as string) ?? "";
    l.dados.data_nascimento = (p.data_nascimento as string) ?? null;
    l.dados.cep = (p.cep as string) ?? null;
    l.dados.logradouro = (p.logradouro as string) ?? null;
    l.dados.numero = (p.numero as string) ?? null;
    l.dados.bairro = (p.bairro as string) ?? null;
    l.dados.cidade = (p.cidade as string) ?? null;
    l.dados.estado = (p.estado as string) ?? null;
    l.dados.complemento = (p.complemento as string) ?? null;
    l.dados.comorbidades = (p.comorbidades as string) ?? null;
    // Explicitamente NÃO atribuir veículo, motorista, acompanhantes
    l.dados.veiculo_id = null;
    l.dados.motorista_id = null;
    l.dados.motorista_nome = null;
    l.dados.motorista_telefone = null;
    l.dados.veiculo = null;
    l.dados.veiculo_placa = null;
    l.dados.local_saida = null;
    l.dados.acompanhantes = [];
    l.dados.necessita_acompanhante = false;
    l.dados.nome_acompanhante = null;
  }

  // Detectar duplicados no banco
  const novos = linhas.filter((l) => l.status === "novo");
  const chaves = novos.map((l) => ({
    cpf: l.cpf,
    data: l.dados.data_viagem!,
    unidade: l.dados.unidade_destino!,
    horario: l.dados.horario_procedimento!,
  }));
  if (chaves.length) {
    const { data: existentes, error } = await supabase
      .from("agendamentos")
      .select("cpf,data_viagem,unidade_destino,horario_procedimento,procedimento,status")
      .in("cpf", Array.from(new Set(chaves.map((c) => c.cpf))))
      .neq("status", "Cancelado");
    if (error) throw error;
    const set = new Set(
      (existentes ?? []).map((e) => `${e.cpf}|${e.data_viagem}|${e.unidade_destino}|${e.horario_procedimento}`)
    );
    for (const l of novos) {
      const k = `${l.cpf}|${l.dados.data_viagem}|${l.dados.unidade_destino}|${l.dados.horario_procedimento}`;
      if (set.has(k)) {
        l.status = "duplicado";
        l.motivo = "Agendamento já existente";
      }
    }
  }

  // Duplicados internos ao arquivo
  const vistos = new Set<string>();
  for (const l of linhas) {
    if (l.status !== "novo") continue;
    const k = `${l.cpf}|${l.dados.data_viagem}|${l.dados.unidade_destino}|${l.dados.horario_procedimento}`;
    if (vistos.has(k)) { l.status = "duplicado"; l.motivo = "Duplicado dentro do arquivo"; }
    else vistos.add(k);
  }

  return {
    total: linhas.length,
    novos: linhas.filter((l) => l.status === "novo"),
    duplicados: linhas.filter((l) => l.status === "duplicado"),
    pacientes_nao_cadastrados: linhas.filter((l) => l.status === "paciente_nao_cadastrado"),
    invalidos: linhas.filter((l) => l.status === "invalido"),
  };
}

export type RelatorioAgendamentos = {
  criados: number;
  duplicados_evitados: number;
  pacientes_nao_cadastrados: number;
  invalidos: number;
  sem_veiculo: number;
  sem_motorista: number;
  sem_acompanhantes: number;
  erros: { linha: number; cpf: string; motivo: string }[];
};

export async function importarAgendamentos(previa: PreviaImportacao): Promise<RelatorioAgendamentos> {
  const usuario = await getUsuarioAtual();
  const { data: userData } = await supabase.auth.getUser();
  const userId = userData.user?.id ?? null;

  const rel: RelatorioAgendamentos = {
    criados: 0,
    duplicados_evitados: previa.duplicados.length,
    pacientes_nao_cadastrados: previa.pacientes_nao_cadastrados.length,
    invalidos: previa.invalidos.length,
    sem_veiculo: 0,
    sem_motorista: 0,
    sem_acompanhantes: 0,
    erros: [],
  };

  for (const l of previa.novos) {
    try {
      const payload = {
        ...(l.dados as AgendamentoInsert),
        criado_por: usuario,
        atualizado_por: usuario,
        criado_por_user_id: userId,
      };
      const { error } = await supabase.from("agendamentos").insert(payload);
      if (error) {
        if (error.code === "23505") { rel.duplicados_evitados++; continue; }
        throw error;
      }
      rel.criados++;
      rel.sem_veiculo++;
      rel.sem_motorista++;
      rel.sem_acompanhantes++;
    } catch (e) {
      rel.erros.push({ linha: l.linha, cpf: l.cpf, motivo: (e as Error).message });
    }
  }

  return rel;
}

export function baixarInconsistencias(previa: PreviaImportacao) {
  const rows = [
    ...previa.pacientes_nao_cadastrados.map((l) => ({
      linha: l.linha, nome: l.nome_arquivo ?? "", cpf: l.cpf, motivo: l.motivo ?? "Paciente não cadastrado",
    })),
    ...previa.invalidos.map((l) => ({
      linha: l.linha, nome: l.nome_arquivo ?? "", cpf: l.cpf, motivo: l.motivo ?? "Linha inválida",
    })),
    ...previa.duplicados.map((l) => ({
      linha: l.linha, nome: l.nome_arquivo ?? "", cpf: l.cpf, motivo: l.motivo ?? "Duplicidade",
    })),
  ];
  const ws = XLSX.utils.json_to_sheet(rows);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Inconsistências");
  XLSX.writeFile(wb, "inconsistencias-agendamentos.xlsx");
}

export function baixarModeloAgendamentos() {
  const headers = ["CPF", "Nome", "Data", "Horário", "Município", "Unidade", "Procedimento", "Unidade Solicitante", "Observação"];
  const exemplo = ["12345678909", "João da Silva", "15/03/2026", "08:30", "Volta Redonda", "Hospital São João Batista", "Consulta cardiologia", "UBS Centro", ""];
  const ws = XLSX.utils.aoa_to_sheet([headers, exemplo]);
  ws["!cols"] = headers.map(() => ({ wch: 22 }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Agendamentos");
  XLSX.writeFile(wb, "modelo-agendamentos.xlsx");
}
