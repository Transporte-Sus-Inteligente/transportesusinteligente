import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { normalizarCPF, validarCPF } from "@/lib/pacientes";
import { getUsuarioAtual } from "@/lib/agendamentos";
import { normNome } from "@/lib/unidades";

type AgendamentoInsert = Database["public"]["Tables"]["agendamentos"]["Insert"];

export const CAMPOS_SISTEMA = [
  { key: "nome", label: "Nome do paciente", required: true },
  { key: "cpf", label: "CPF", required: true },
  { key: "cns", label: "Cartão SUS", required: false },
  { key: "telefone", label: "Telefone", required: false },
  { key: "data_nascimento", label: "Data de nascimento", required: false },
  { key: "cep", label: "CEP", required: false },
  { key: "logradouro", label: "Logradouro", required: false },
  { key: "numero", label: "Número", required: false },
  { key: "complemento", label: "Complemento", required: false },
  { key: "bairro", label: "Bairro", required: false },
  { key: "cidade", label: "Cidade", required: false },
  { key: "comorbidades_paciente", label: "Comorbidades do paciente", required: false },
  { key: "data_viagem", label: "Data do agendamento", required: true },
  { key: "horario_procedimento", label: "Horário do agendamento", required: true },
  { key: "quantidade_acompanhantes", label: "Quantidade de acompanhantes", required: false },
  { key: "procedimento", label: "Procedimento", required: true },
  { key: "municipio_destino", label: "Município de realização", required: true },
  { key: "unidade_destino", label: "Unidade de realização", required: true },
  { key: "observacoes", label: "Observações desta data", required: false },
  { key: "restricao_veiculo", label: "Necessidade de veículo", required: false },
  { key: "necessita_maqueiro", label: "Necessita de maqueiro", required: false },
  { key: "observacoes_transporte", label: "Cuidados para o transporte", required: false },
];

const SUGGESTIONS: Record<string, string[]> = {
  nome: ["nome", "paciente", "nome do paciente", "nome paciente"],
  cpf: ["cpf", "documento"],
  cns: ["cns", "cartao sus", "cartão sus", "sus"],
  telefone: ["telefone", "celular", "contato"],
  data_nascimento: ["data de nascimento", "nascimento", "dn", "data nascimento"],
  cep: ["cep"],
  logradouro: ["logradouro", "endereco", "endereço", "rua"],
  numero: ["numero", "número", "nº"],
  complemento: ["complemento"],
  bairro: ["bairro"],
  cidade: ["cidade"],
  comorbidades_paciente: ["comorbidades", "comorbidades do paciente"],
  data_viagem: ["data", "data do agendamento", "data agendamento", "data viagem"],
  horario_procedimento: ["horario", "horário", "hora", "horario agendamento"],
  quantidade_acompanhantes: ["acompanhantes", "quantidade de acompanhantes", "acompanhante"],
  procedimento: ["procedimento", "exame", "consulta"],
  municipio_destino: ["municipio", "município", "municipio de realizacao", "municipio destino"],
  unidade_destino: ["unidade", "unidade de realizacao", "local", "unidade destino"],
  observacoes: ["observacoes", "observações", "obs"],
  restricao_veiculo: ["veiculo", "necessidade de veículo", "tipo de veículo"],
  necessita_maqueiro: ["maqueiro", "necessita de maqueiro"],
  observacoes_transporte: ["cuidados", "comorbidades ou cuidados relevantes para o transporte", "cuidados transporte"],
};

export function sugerirMapeamento(headers: string[]): Record<string, string> {
  const mapping: Record<string, string> = {};
  const normalizedHeaders = headers.map(h => ({
    raw: h,
    norm: h.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim()
  }));

  for (const field of CAMPOS_SISTEMA) {
    const suggestions = SUGGESTIONS[field.key] || [];
    const found = normalizedHeaders.find(h => suggestions.includes(h.norm));
    if (found) mapping[field.key] = found.raw;
  }
  return mapping;
}

export type LinhaValidada = {
  id: string;
  linhaOrigem: number;
  dadosOriginais: Record<string, any>;
  paciente: {
    nome: string;
    cpf: string;
    cns?: string;
    telefone?: string;
    data_nascimento?: string;
    cep?: string;
    logradouro?: string;
    numero?: string;
    complemento?: string;
    bairro?: string;
    cidade?: string;
    comorbidades?: string;
  };
  agendamento: {
    data_viagem: string;
    horario_procedimento: string;
    acompanhantes: number;
    procedimento: string;
    municipio_destino: string;
    unidade_destino: string;
    observacoes?: string;
    restricao_veiculo: string;
    necessita_maqueiro: boolean;
    observacoes_transporte?: string;
  };
  status: "valido" | "erro" | "aviso";
  mensagens: string[];
  pacienteStatus: "novo" | "existente" | "divergente" | "invalido";
  agendamentoStatus: "novo" | "duplicado_banco" | "duplicado_arquivo";
};

export async function baixarModeloImportacao() {
  const XLSX = await import("xlsx");
  const headers = CAMPOS_SISTEMA.map(c => c.label);
  const exemplo = [
    "João da Silva", "123.456.789-01", "700000000000000", "(24) 99999-0000", "15/03/1970",
    "27170-000", "Rua das Flores", "123", "", "Centro", "Piraí", "Hipertensão",
    "15/08/2026", "08:30", "1", "Consulta Cardiologia", "Piraí", "Hospital Municipal",
    "Jejum de 8h", "Carro de passeio", "Não", "Dificuldade de locomoção"
  ];
  
  const ws = XLSX.utils.aoa_to_sheet([headers, exemplo]);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Importação");

  const instructions = [
    ["Campo", "Obrigatório", "Formato / Valores aceitos"],
    ["Nome do paciente", "Sim", "Texto livre"],
    ["CPF", "Sim", "11 dígitos (com ou sem máscara)"],
    ["Data", "Sim", "DD/MM/AAAA"],
    ["Horário", "Sim", "HH:MM"],
    ["Necessidade de veículo", "Não", "Carro de passeio, Ambulância, Passeio ou ambulância"],
    ["Necessita de maqueiro", "Não", "Sim, Não, S, N, 1, 0"],
    ["Quantidade acompanhantes", "Não", "Número (0, 1, 2...)"]
  ];
  const wsInst = XLSX.utils.aoa_to_sheet(instructions);
  XLSX.utils.book_append_sheet(wb, wsInst, "Instruções");

  XLSX.writeFile(wb, "modelo_importacao_transporte.xlsx");
}

function parseExcelDate(v: unknown, XLSX: typeof import("xlsx")): string | null {
  if (!v) return null;
  if (v instanceof Date) return v.toISOString().split('T')[0];
  if (typeof v === 'number') {
    const d = XLSX.SSF.parse_date_code(v);
    return `${d.y}-${String(d.m).padStart(2, '0')}-${String(d.d).padStart(2, '0')}`;
  }
  const s = String(v).trim();
  const m = s.match(/^(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})$/);
  if (m) {
    let y = m[3];
    if (y.length === 2) y = (Number(y) > 30 ? "19" : "20") + y;
    return `${y}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  }
  return null;
}

function parseExcelTime(v: any): string | null {
  if (v === null || v === undefined || v === "") return null;

  const fmt = (h: number, m: number): string | null => {
    if (!Number.isFinite(h) || !Number.isFinite(m)) return null;
    if (h < 0 || h > 23 || m < 0 || m > 59) return null;
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
  };

  // Excel com cellDates: true entrega células de hora como Date
  if (v instanceof Date && !isNaN(v.getTime())) {
    return fmt(v.getHours(), v.getMinutes());
  }

  if (typeof v === "number") {
    // Fração do dia (0.29166 = 07:00)
    if (v > 0 && v < 1) {
      const total = Math.round(v * 24 * 60);
      return fmt(Math.floor(total / 60) % 24, total % 60);
    }
    // Serial de data+hora do Excel (ex.: 45678.29166)
    if (v >= 1) {
      const frac = v - Math.floor(v);
      if (frac > 0) {
        const total = Math.round(frac * 24 * 60);
        return fmt(Math.floor(total / 60) % 24, total % 60);
      }
      // Números inteiros: 7 => 07:00 | 700/0700 => 07:00 | 1430 => 14:30
      if (v <= 24) return fmt(v % 24, 0);
      if (v <= 2359) return fmt(Math.floor(v / 100), v % 100);
    }
    return null;
  }

  let s = String(v).trim();
  if (!s) return null;

  // Data ISO ou texto de Date ("1899-12-30T07:00:00", "Sat Dec 30 1899 07:00:00 GMT-0300")
  const iso = s.match(/T(\d{1,2}):(\d{2})/);
  if (iso) return fmt(Number(iso[1]), Number(iso[2]));

  const ampm = /p\.?m\.?/i.test(s) ? "pm" : /a\.?m\.?/i.test(s) ? "am" : null;
  s = s.replace(/[aApP]\.?[mM]\.?/g, "").trim();

  // "07:00", "07h00", "07.00", "07 00", "7-00"
  const sep = s.match(/(\d{1,2})\s*[:hH.,\-\s]\s*(\d{1,2})/);
  if (sep) {
    let h = Number(sep[1]);
    const m = Number(sep[2]);
    if (ampm === "pm" && h < 12) h += 12;
    if (ampm === "am" && h === 12) h = 0;
    return fmt(h, m);
  }

  // Somente dígitos: "7", "07", "700", "0700", "1430"
  const digits = s.match(/^(\d{1,4})h?$/i);
  if (digits) {
    const n = Number(digits[1]);
    let h: number;
    let m = 0;
    if (digits[1].length <= 2) {
      h = n;
    } else {
      h = Math.floor(n / 100);
      m = n % 100;
    }
    if (ampm === "pm" && h < 12) h += 12;
    if (ampm === "am" && h === 12) h = 0;
    return fmt(h, m);
  }

  return null;
}


function parseMaqueiro(v: any): boolean {
  if (!v) return false;
  const s = String(v).trim().toLowerCase();
  return ["sim", "s", "1", "true", "x"].includes(s);
}

function parseRestricao(v: any): string {
  const s = String(v || "").toLowerCase();
  if (s.includes("ambulancia")) return "ambulancia";
  if (s.includes("passeio") && s.includes("ambulancia")) return "carro_passeio_ou_ambulancia";
  if (s.includes("passeio") || s.includes("carro")) return "carro_passeio";
  return "sem_restricao";
}

export async function processarArquivoImportacao(
  file: File, 
  mapping: Record<string, string>
): Promise<LinhaValidada[]> {
  const XLSX = await import("xlsx");
  const buf = await file.arrayBuffer();
  const wb = XLSX.read(buf, { type: "array", cellDates: true });
  const ws = wb.Sheets[wb.SheetNames[0]];
  const rows = XLSX.utils.sheet_to_json<Record<string, any>>(ws, { defval: "" });

  const validadas: LinhaValidada[] = [];
  const cpfsParaBusca = new Set<string>();

  const preProcessadas = rows.map((row, idx) => {
    const get = (key: string) => row[mapping[key]] ?? "";
    const cpf = normalizarCPF(String(get("cpf")));
    if (cpf) cpfsParaBusca.add(cpf);

    return {
      linhaOrigem: idx + 2,
      dadosOriginais: row,
      paciente: {
        nome: String(get("nome")).trim(),
        cpf,
        cns: String(get("cns")).trim() || undefined,
        telefone: String(get("telefone")).trim() || undefined,
        data_nascimento: parseExcelDate(get("data_nascimento"), XLSX) || undefined,
        cep: String(get("cep")).trim() || undefined,
        logradouro: String(get("logradouro")).trim() || undefined,
        numero: String(get("numero")).trim() || undefined,
        complemento: String(get("complemento")).trim() || undefined,
        bairro: String(get("bairro")).trim() || undefined,
        cidade: String(get("cidade")).trim() || undefined,
        comorbidades: String(get("comorbidades_paciente")).trim() || undefined,
      },
      agendamento: {
        data_viagem: parseExcelDate(get("data_viagem"), XLSX) || "",
        horario_procedimento: parseExcelTime(get("horario_procedimento")) || "",
        acompanhantes: Number(get("quantidade_acompanhantes")) || 0,
        procedimento: String(get("procedimento")).trim(),
        municipio_destino: String(get("municipio_destino")).trim(),
        unidade_destino: String(get("unidade_destino")).trim(),
        observacoes: String(get("observacoes")).trim() || undefined,
        restricao_veiculo: parseRestricao(get("restricao_veiculo")),
        necessita_maqueiro: parseMaqueiro(get("necessita_maqueiro")),
        observacoes_transporte: String(get("observacoes_transporte")).trim() || undefined,
      }
    };
  });

  // 1. Busca pacientes existentes
  const pacientesBanco = new Map<string, any>();
  if (cpfsParaBusca.size > 0) {
    const { data } = await supabase.from("pacientes").select("*").in("cpf", Array.from(cpfsParaBusca));
    data?.forEach(p => pacientesBanco.set(p.cpf, p));
  }

  // 2. Busca agendamentos para duplicidade
  const agendamentosExistentes = new Set<string>();
  if (cpfsParaBusca.size > 0) {
    const { data } = await supabase
      .from("agendamentos")
      .select("cpf, data_viagem, horario_procedimento, unidade_destino, procedimento, municipio_destino")
      .in("cpf", Array.from(cpfsParaBusca))
      .neq("status", "Cancelado");
    data?.forEach(a => {
      const key = `${a.cpf}|${a.data_viagem}|${a.horario_procedimento?.slice(0,5)}|${normNome(a.municipio_destino)}`;
      agendamentosExistentes.add(key);
    });
  }

  const vistosNoArquivo = new Set<string>();

  for (const item of preProcessadas) {
    const mensagens: string[] = [];
    let pStatus: LinhaValidada["pacienteStatus"] = "novo";
    let aStatus: LinhaValidada["agendamentoStatus"] = "novo";

    // Validação Paciente
    if (!item.paciente.nome) mensagens.push("Nome do paciente é obrigatório.");
    if (!item.paciente.cpf) {
      mensagens.push("CPF é obrigatório.");
      pStatus = "invalido";
    } else if (!validarCPF(item.paciente.cpf)) {
      mensagens.push("CPF inválido.");
      pStatus = "invalido";
    } else {
      const existente = pacientesBanco.get(item.paciente.cpf);
      if (existente) {
        if (normNome(existente.nome) !== normNome(item.paciente.nome)) {
          mensagens.push(`Divergência: Nome no banco é "${existente.nome}".`);
          pStatus = "divergente";
        } else {
          pStatus = "existente";
        }
      }
    }

    // Validação Agendamento
    if (!item.agendamento.data_viagem) mensagens.push("Data do agendamento inválida ou ausente.");
    if (!item.agendamento.horario_procedimento) mensagens.push("Horário inválido ou ausente.");
    if (!item.agendamento.procedimento) mensagens.push("Procedimento é obrigatório.");
    if (!item.agendamento.municipio_destino) mensagens.push("Município de destino é obrigatório.");
    if (!item.agendamento.unidade_destino) mensagens.push("Unidade de saúde é obrigatória.");

    if (item.paciente.cpf && item.agendamento.data_viagem && item.agendamento.horario_procedimento) {
      const key = `${item.paciente.cpf}|${item.agendamento.data_viagem}|${item.agendamento.horario_procedimento}|${normNome(item.agendamento.municipio_destino)}`;
      if (agendamentosExistentes.has(key)) {
        mensagens.push("Possível agendamento já existente (mesmo horário e município).");
        aStatus = "duplicado_banco";
      } else if (vistosNoArquivo.has(key)) {
        mensagens.push("Agendamento duplicado dentro da planilha.");
        aStatus = "duplicado_arquivo";
      } else {
        vistosNoArquivo.add(key);
      }
    }

    validadas.push({
      id: crypto.randomUUID(),
      ...item,
      status: mensagens.some(m => m.includes("obrigatório") || m.includes("inválido")) ? "erro" : mensagens.length > 0 ? "aviso" : "valido",
      mensagens,
      pacienteStatus: pStatus,
      agendamentoStatus: aStatus,
    });
  }

  return validadas;
}

export async function executarImportacaoFinal(linhas: LinhaValidada[]) {
  const usuario = await getUsuarioAtual();
  const { data: userData } = await supabase.auth.getUser();
  const userId = userData.user?.id ?? null;

  let criados = 0;
  let pacientesNovos = 0;
  const erros: any[] = [];

  for (const linha of linhas) {
    if (linha.status === "erro" || linha.agendamentoStatus !== "novo") continue;

    try {
      // 1. Garantir Paciente
      let pacienteId: string;
      const { data: pExistente } = await supabase.from("pacientes").select("id").eq("cpf", linha.paciente.cpf).maybeSingle();
      
      if (pExistente) {
        pacienteId = pExistente.id;
      } else {
        const { data: pNovo, error: pErr } = await supabase.from("pacientes").insert({
          nome: linha.paciente.nome,
          cpf: linha.paciente.cpf,
          cns: linha.paciente.cns,
          telefone: linha.paciente.telefone,
          data_nascimento: linha.paciente.data_nascimento,
          cep: linha.paciente.cep,
          logradouro: linha.paciente.logradouro,
          numero: linha.paciente.numero,
          complemento: linha.paciente.complemento,
          bairro: linha.paciente.bairro,
          cidade: linha.paciente.cidade,
          comorbidades: linha.paciente.comorbidades,
          criado_por_user_id: userId
        }).select().single();
        if (pErr) throw pErr;
        pacienteId = pNovo.id;
        pacientesNovos++;
      }

      // 2. Criar Agendamento
      const acomp = Array.from({ length: linha.agendamento.acompanhantes }, () => ({
        nome: "", cpf: "", telefone: "", vinculo: "", observacao: ""
      }));

      const { error: aErr } = await supabase.from("agendamentos").insert({
        paciente_id: pacienteId,
        nome_paciente: linha.paciente.nome,
        cpf: linha.paciente.cpf,
        telefone: linha.paciente.telefone || "",
        data_viagem: linha.agendamento.data_viagem,
        horario_procedimento: `${linha.agendamento.horario_procedimento}:00`,
        procedimento: linha.agendamento.procedimento,
        municipio_destino: linha.agendamento.municipio_destino,
        unidade_destino: linha.agendamento.unidade_destino,
        unidade_solicitante: "Importação",
        acompanhantes: acomp as any,
        necessita_acompanhante: linha.agendamento.acompanhantes > 0,
        observacoes: linha.agendamento.observacoes,
        restricao_veiculo: linha.agendamento.restricao_veiculo,
        necessita_maqueiro: linha.agendamento.necessita_maqueiro,
        observacoes_comorbidades_transporte: linha.agendamento.observacoes_transporte,
        status: "Agendado",
        criado_por: usuario,
        criado_por_user_id: userId
      });

      if (aErr) throw aErr;
      criados++;
    } catch (e: any) {
      erros.push({ linha: linha.linhaOrigem, erro: e.message });
    }
  }

  return { criados, pacientesNovos, erros };
}

export async function gerarRelatorioFinal(linhas: LinhaValidada[], resultado: any) {
  const XLSX = await import("xlsx");
  const data = linhas.map(l => ({
    Linha: l.linhaOrigem,
    Paciente: l.paciente.nome,
    CPF: l.paciente.cpf,
    Data: l.agendamento.data_viagem,
    Horário: l.agendamento.horario_procedimento,
    Status: l.status,
    Mensagens: l.mensagens.join("; "),
    Resultado: l.status === "erro" ? "Não importado" : "Processado"
  }));

  const ws = XLSX.utils.json_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Relatório");
  XLSX.writeFile(wb, "relatorio_importacao.xlsx");
}
