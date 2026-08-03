/**
 * Blocos logísticos, turnos e condições especiais — SOMENTE CLASSIFICAÇÃO.
 *
 * Este módulo é a ÚNICA fonte de verdade da configuração experimental de
 * blocos logísticos. Ele não grava nada, não cria viagens, não sugere veículo
 * nem motorista e não altera agendamentos. Reaproveita integralmente os
 * helpers oficiais da operação:
 *  - `lugaresDeAgendamento` (passageiros = 1 paciente + acompanhantes)
 *  - `getRestricaoVeiculo` / `restricaoEhPrioridade` (necessidade de veículo)
 *  - `temMaqueiro` / `temComorbidade` / `temCuidadosEspeciais` (atenção)
 *
 * Nenhuma migration, tabela ou RLS é envolvida. A configuração abaixo poderá
 * virar cadastro administrativo em etapa futura, se o teste for aprovado.
 */
import { getAcompanhantes, type Agendamento } from "@/lib/agendamentos";
import {
  lugaresDeAgendamento,
  getRestricaoVeiculo,
  restricaoEhPrioridade,
  RESTRICAO_VEICULO_LABEL,
  type RestricaoVeiculo,
} from "@/lib/veiculos";
import {
  temMaqueiro,
  temComorbidade,
  temCuidadosEspeciais,
} from "@/lib/alertasOperacionais";
import { hhmm, minutosDe, categoriasVeiculo, type CategoriasVeiculo } from "@/lib/apoioLogistico";

// ------------------------------------------------------------------
// Normalização
// ------------------------------------------------------------------

function norm(v: string | null | undefined): string {
  return (v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase();
}

// ------------------------------------------------------------------
// 1. Configuração controlada dos blocos compartilhados
// Somente municípios listados explicitamente pertencem a um bloco
// compartilhado. Nada é inferido por estado nem por texto de endereço.
// ------------------------------------------------------------------

export const BLOCO_VOLTA_REDONDA_MUNICIPIOS = [
  "Volta Redonda",
  "Barra Mansa",
  "Pinheiral",
  "Resende",
] as const;

export const BLOCO_RIO_DE_JANEIRO_MUNICIPIOS = [
  "Rio de Janeiro",
  "Nova Iguaçu",
  "Belford Roxo",
  "Duque de Caxias",
  "Niterói",
] as const;

/**
 * Municípios que NUNCA podem ser absorvidos por um bloco compartilhado,
 * mesmo que pertençam ao mesmo estado ou ao corredor geográfico.
 */
export const MUNICIPIOS_BLOCO_PROPRIO_OBRIGATORIO = [
  "Piraí",
  "Valença",
  "Paraíba do Sul",
  "Vassouras",
  "Juiz de Fora",
] as const;

const SET_VOLTA_REDONDA = new Set(BLOCO_VOLTA_REDONDA_MUNICIPIOS.map(norm));
const SET_RIO = new Set(BLOCO_RIO_DE_JANEIRO_MUNICIPIOS.map(norm));
const SET_ISOLADO = new Set(MUNICIPIOS_BLOCO_PROPRIO_OBRIGATORIO.map(norm));

export type TipoBloco = "compartilhado" | "individual" | "nao_definido";

export type Bloco = {
  /** Chave estável do bloco. */
  id: string;
  /** Rótulo exibido, ex.: "Bloco Volta Redonda". */
  nome: string;
  tipo: TipoBloco;
  /** Municípios configurados no bloco (apenas para blocos compartilhados). */
  municipiosConfigurados: string[];
};

export const BLOCO_NAO_DEFINIDO: Bloco = {
  id: "nao_definido",
  nome: "Bloco não definido",
  tipo: "nao_definido",
  municipiosConfigurados: [],
};

/**
 * Classifica o município de destino em um bloco logístico.
 * Regras, nesta ordem:
 *  1. município sem nome → "Bloco não definido";
 *  2. município na lista de bloco próprio obrigatório (ex.: Piraí) → bloco individual;
 *  3. município na lista do Bloco Volta Redonda → bloco compartilhado;
 *  4. município na lista do Bloco Rio de Janeiro → bloco compartilhado;
 *  5. qualquer outro município (inclusive todos os do Estado de São Paulo)
 *     → bloco individual próprio, um por município.
 *
 * O parâmetro `estado` é aceito para auditoria/uso futuro, mas NUNCA é usado
 * para incluir um município em bloco compartilhado.
 */
export function obterBlocoLogistico(
  municipio: string | null | undefined,
  _estado?: string | null,
): Bloco {
  const n = norm(municipio);
  if (!n) return BLOCO_NAO_DEFINIDO;

  if (SET_ISOLADO.has(n)) {
    return { id: `municipio:${n}`, nome: `Bloco ${municipio!.trim()}`, tipo: "individual", municipiosConfigurados: [] };
  }
  if (SET_VOLTA_REDONDA.has(n)) {
    return {
      id: "bloco:volta_redonda",
      nome: "Bloco Volta Redonda",
      tipo: "compartilhado",
      municipiosConfigurados: [...BLOCO_VOLTA_REDONDA_MUNICIPIOS],
    };
  }
  if (SET_RIO.has(n)) {
    return {
      id: "bloco:rio_de_janeiro",
      nome: "Bloco Rio de Janeiro",
      tipo: "compartilhado",
      municipiosConfigurados: [...BLOCO_RIO_DE_JANEIRO_MUNICIPIOS],
    };
  }
  return { id: `municipio:${n}`, nome: `Bloco ${municipio!.trim()}`, tipo: "individual", municipiosConfigurados: [] };
}

export function obterBlocoDoAgendamento(r: Agendamento): Bloco {
  return obterBlocoLogistico(r.municipio_destino, (r as { estado?: string | null }).estado ?? null);
}

export const AVISO_BLOCO_COMPARTILHADO =
  "Destinos apresentados no mesmo bloco por possuírem possibilidade de análise conjunta, condicionada aos horários, unidades e necessidades dos pacientes.";

// ------------------------------------------------------------------
// 2. Turnos
// ------------------------------------------------------------------

export type TurnoId = "antes_07" | "turno_01" | "turno_02" | "turno_03" | "nao_definido";

export type Turno = { id: TurnoId; nome: string; ordem: number };

export const TURNOS: Turno[] = [
  { id: "antes_07", nome: "Antes das 07:00", ordem: 0 },
  { id: "turno_01", nome: "Turno 01 — 07:00 às 12:00", ordem: 1 },
  { id: "turno_02", nome: "Turno 02 — 12:01 às 18:00", ordem: 2 },
  { id: "turno_03", nome: "Turno 03 — após 18:00", ordem: 3 },
  { id: "nao_definido", nome: "Horário não definido", ordem: 4 },
];

const TURNO_POR_ID = new Map(TURNOS.map((t) => [t.id, t]));

/**
 * Turno do atendimento a partir do horário registrado.
 * 00:00–06:59 → "Antes das 07:00" (sem premissa operacional definida);
 * 07:00–12:00 → Turno 01; 12:01–18:00 → Turno 02; 18:01+ → Turno 03;
 * horário ausente ou inválido → "Horário não definido" (pendência informativa).
 */
export function obterTurnoLogistico(horario: string | null | undefined): Turno {
  const m = minutosDe(horario);
  if (m === null) return TURNO_POR_ID.get("nao_definido")!;
  if (m < 7 * 60) return TURNO_POR_ID.get("antes_07")!;
  if (m <= 12 * 60) return TURNO_POR_ID.get("turno_01")!;
  if (m <= 18 * 60) return TURNO_POR_ID.get("turno_02")!;
  return TURNO_POR_ID.get("turno_03")!;
}

// ------------------------------------------------------------------
// 3. Grupos de condição especial
// ------------------------------------------------------------------

export type GrupoAtencao = "atencao" | "sem_atencao";

export const GRUPO_ATENCAO_LABEL: Record<GrupoAtencao, string> = {
  atencao: "Grupo A — Pacientes com atenção especial",
  sem_atencao: "Grupo B — Sem atenção especial registrada",
};

export function temCriterioVeiculo(r: Agendamento): boolean {
  const rest = getRestricaoVeiculo(r);
  return rest !== "sem_restricao";
}

export function temCondicaoClinica(r: Agendamento): boolean {
  return temComorbidade(r) || temCuidadosEspeciais(r);
}

/** Grupo A quando há qualquer critério de veículo, maqueiro, comorbidade ou cuidado. */
export function obterGrupoAtencao(r: Agendamento): GrupoAtencao {
  if (temCriterioVeiculo(r) || temMaqueiro(r) || temCondicaoClinica(r)) return "atencao";
  return "sem_atencao";
}

// ------------------------------------------------------------------
// 4. Estilo visual da linha (cor + badge + símbolo, nunca só cor)
// ------------------------------------------------------------------

export type CondicaoVisual =
  | "veiculo_e_clinica"
  | "criterio_veiculo"
  | "clinica"
  | "maqueiro"
  | "neutra";

export type EstiloLinha = {
  condicao: CondicaoVisual;
  /** Classes Tailwind com tokens semânticos (claro, escuro e impressão). */
  classe: string;
  /** Rótulo textual da condição — garante leitura sem depender da cor. */
  rotulo: string;
  /** Símbolo para impressão em preto e branco. */
  simbolo: string;
  /** Badges adicionais sempre visíveis. */
  badges: string[];
};

export const LEGENDA_LINHAS: { condicao: CondicaoVisual; classe: string; rotulo: string; simbolo: string }[] = [
  { condicao: "criterio_veiculo", classe: "bg-alerta-prioridade/20 border-l-4 border-l-alerta-prioridade", rotulo: "Critério especial de veículo", simbolo: "▲" },
  { condicao: "clinica", classe: "bg-alerta-comorbidade/15 border-l-4 border-l-alerta-comorbidade", rotulo: "Comorbidade ou cuidado especial", simbolo: "◆" },
  { condicao: "veiculo_e_clinica", classe: "bg-alerta-cuidado/20 border-l-4 border-l-alerta-cuidado", rotulo: "Critério de veículo e comorbidade", simbolo: "★" },
  { condicao: "maqueiro", classe: "bg-alerta-maqueiro/20 border-l-4 border-l-alerta-maqueiro", rotulo: "Necessidade de maqueiro", simbolo: "■" },
  { condicao: "neutra", classe: "border-l-4 border-l-border", rotulo: "Sem condição especial registrada", simbolo: "–" },
];

const ESTILO_POR_CONDICAO = new Map(LEGENDA_LINHAS.map((l) => [l.condicao, l]));

/**
 * Define a cor de fundo, a borda lateral, o símbolo e os badges da linha.
 * Precedência: veículo+clínica (roxo) → clínica (vermelho) → veículo (âmbar)
 * → maqueiro isolado (azul) → neutra. O badge "Maqueiro" é sempre preservado.
 */
export function obterEstiloLinhaOperacional(r: Agendamento): EstiloLinha {
  const veic = temCriterioVeiculo(r);
  const clin = temCondicaoClinica(r);
  const maq = temMaqueiro(r);

  let condicao: CondicaoVisual = "neutra";
  if (veic && clin) condicao = "veiculo_e_clinica";
  else if (clin) condicao = "clinica";
  else if (veic) condicao = "criterio_veiculo";
  else if (maq) condicao = "maqueiro";

  const base = ESTILO_POR_CONDICAO.get(condicao)!;
  const badges: string[] = [];
  const rest = getRestricaoVeiculo(r);
  if (rest !== "sem_restricao") badges.push(RESTRICAO_VEICULO_LABEL[rest]);
  if (maq) badges.push("Maqueiro");
  if (temComorbidade(r)) badges.push("Comorbidade");
  if (temCuidadosEspeciais(r)) badges.push("Cuidado especial");

  return { condicao, classe: base.classe, rotulo: base.rotulo, simbolo: base.simbolo, badges };
}

// ------------------------------------------------------------------
// 5. Ordenação dos pacientes dentro do bloco/turno
// ------------------------------------------------------------------

function pesoCondicao(r: Agendamento): number {
  const rest: RestricaoVeiculo = getRestricaoVeiculo(r);
  const clin = temCondicaoClinica(r);
  if (rest === "ambulancia") return 0;
  if (rest === "carro_passeio_ou_ambulancia") return 1;
  if (rest !== "sem_restricao" && clin) return 2;
  if (restricaoEhPrioridade(rest)) return 3;
  if (temMaqueiro(r)) return 4;
  if (clin) return 5;
  return 6;
}

export function ordenarPacientesOperacional(rows: Agendamento[]): Agendamento[] {
  return [...rows].sort((a, b) =>
    pesoCondicao(a) - pesoCondicao(b) ||
    (a.municipio_destino ?? "").localeCompare(b.municipio_destino ?? "", "pt-BR") ||
    (hhmm(a.horario_procedimento) || "99:99").localeCompare(hhmm(b.horario_procedimento) || "99:99") ||
    (a.unidade_destino ?? "").localeCompare(b.unidade_destino ?? "", "pt-BR") ||
    (a.nome_paciente ?? "").localeCompare(b.nome_paciente ?? "", "pt-BR"));
}

// ------------------------------------------------------------------
// 6. Agregação Bloco → Turno → Condição → Município
// ------------------------------------------------------------------

export type ResumoMunicipioBloco = {
  municipio: string;
  pacientes: number;
  acompanhantes: number;
  passageiros: number;
  unidades: number;
};

export type LinhaCondicaoResumo = { condicao: string; pacientes: number; passageiros: number | null };

export type GrupoCondicao = {
  grupo: GrupoAtencao;
  rotulo: string;
  pacientes: Agendamento[];
  totalPacientes: number;
  passageiros: number;
};

export type BlocoTurno = {
  id: string;
  turno: Turno;
  pacientes: number;
  acompanhantes: number;
  passageiros: number;
  municipios: ResumoMunicipioBloco[];
  totalMunicipios: number;
  totalUnidades: number;
  primeiroHorario: string;
  ultimoHorario: string;
  categorias: CategoriasVeiculo;
  maqueiro: number;
  comorbidades: number;
  cuidados: number;
  semVeiculo: number;
  comVeiculo: number;
  semMotorista: number;
  comMotorista: number;
  gruposCondicao: GrupoCondicao[];
  resumoCondicoes: LinhaCondicaoResumo[];
  narrativa: string;
};

export type BlocoLogisticoAgrupado = {
  bloco: Bloco;
  turnos: BlocoTurno[];
  pacientes: number;
  acompanhantes: number;
  passageiros: number;
  totalMunicipios: number;
};

function somaAcomp(l: Agendamento[]): number {
  return l.reduce((s, r) => s + getAcompanhantes(r).length, 0);
}
function somaPax(l: Agendamento[]): number {
  return l.reduce((s, r) => s + lugaresDeAgendamento(r), 0);
}
function paxDe(l: Agendamento[]): number {
  return somaPax(l);
}

function listaFrases(partes: string[]): string {
  if (partes.length === 0) return "";
  if (partes.length === 1) return partes[0];
  return `${partes.slice(0, -1).join(", ")} e ${partes[partes.length - 1]}`;
}

/** Narrativa objetiva do bloco/turno — apenas conta a demanda registrada. */
export function narrativaBlocoTurno(bloco: Bloco, t: BlocoTurno): string {
  const muns = listaFrases(t.municipios.map((m) => m.municipio));
  let texto = `O ${bloco.nome}, em ${t.turno.nome}, possui ${t.pacientes} paciente(s) e ${t.passageiros} passageiro(s)`;
  texto += muns ? `, distribuídos entre ${muns}.` : ".";

  const partes: string[] = [];
  const c = t.categorias;
  if (c.prioridadePasseio.passageiros > 0) partes.push(`${c.prioridadePasseio.passageiros} passageiro(s) com prioridade para carro de passeio`);
  if (c.ambulancia.passageiros > 0) partes.push(`${c.ambulancia.passageiros} passageiro(s) com ambulância obrigatória`);
  if (c.passeioOuAmbulancia.passageiros > 0) partes.push(`${c.passeioOuAmbulancia.passageiros} passageiro(s) que aceitam carro de passeio ou ambulância`);
  if (t.maqueiro > 0) partes.push(`${t.maqueiro} paciente(s) com necessidade de maqueiro`);
  if (t.comorbidades > 0) partes.push(`${t.comorbidades} paciente(s) com comorbidade informada`);
  if (t.cuidados > 0) partes.push(`${t.cuidados} paciente(s) com cuidado especial informado`);
  if (partes.length > 0) texto += ` Há ${listaFrases(partes)}.`;

  texto += ` Situação registrada: ${t.comVeiculo} com veículo e ${t.semVeiculo} sem veículo; ${t.comMotorista} com motorista e ${t.semMotorista} sem motorista.`;
  return texto;
}

function montarResumoCondicoes(lista: Agendamento[]): LinhaCondicaoResumo[] {
  const c = categoriasVeiculo(lista);
  const out: LinhaCondicaoResumo[] = [
    { condicao: "Ambulância obrigatória", pacientes: c.ambulancia.pacientes, passageiros: c.ambulancia.passageiros },
    { condicao: "Passeio ou ambulância", pacientes: c.passeioOuAmbulancia.pacientes, passageiros: c.passeioOuAmbulancia.passageiros },
    { condicao: "Prioridade de passeio", pacientes: c.prioridadePasseio.pacientes, passageiros: c.prioridadePasseio.passageiros },
    { condicao: "Maqueiro", pacientes: lista.filter(temMaqueiro).length, passageiros: null },
    { condicao: "Comorbidade ou cuidado especial", pacientes: lista.filter(temCondicaoClinica).length, passageiros: null },
    { condicao: "Sem restrição específica", pacientes: c.semRestricao.pacientes, passageiros: c.semRestricao.passageiros },
  ];
  return out.filter((l) => l.pacientes > 0);
}

function montarTurno(bloco: Bloco, turno: Turno, lista: Agendamento[]): BlocoTurno {
  const porMunicipio = new Map<string, Agendamento[]>();
  for (const r of lista) {
    const k = r.municipio_destino || "—";
    const arr = porMunicipio.get(k) ?? [];
    arr.push(r);
    porMunicipio.set(k, arr);
  }

  const municipios: ResumoMunicipioBloco[] = [...porMunicipio.entries()]
    .map(([municipio, itens]) => ({
      municipio,
      pacientes: itens.length,
      acompanhantes: somaAcomp(itens),
      passageiros: paxDe(itens),
      unidades: new Set(itens.map((r) => norm(r.unidade_destino))).size,
    }))
    .sort((a, b) => b.passageiros - a.passageiros || a.municipio.localeCompare(b.municipio, "pt-BR"));

  const minutos = lista.map((r) => minutosDe(r.horario_procedimento)).filter((v): v is number => v !== null);
  const fmt = (min: number) => `${String(Math.floor(min / 60)).padStart(2, "0")}:${String(min % 60).padStart(2, "0")}`;

  const comAtencao = lista.filter((r) => obterGrupoAtencao(r) === "atencao");
  const semAtencao = lista.filter((r) => obterGrupoAtencao(r) === "sem_atencao");

  const gruposCondicao: GrupoCondicao[] = ([
    ["atencao", comAtencao],
    ["sem_atencao", semAtencao],
  ] as [GrupoAtencao, Agendamento[]][])
    .filter(([, l]) => l.length > 0)
    .map(([grupo, l]) => ({
      grupo,
      rotulo: GRUPO_ATENCAO_LABEL[grupo],
      pacientes: ordenarPacientesOperacional(l),
      totalPacientes: l.length,
      passageiros: paxDe(l),
    }));

  const t: BlocoTurno = {
    id: `${bloco.id}|${turno.id}`,
    turno,
    pacientes: lista.length,
    acompanhantes: somaAcomp(lista),
    passageiros: paxDe(lista),
    municipios,
    totalMunicipios: municipios.length,
    totalUnidades: new Set(lista.map((r) => `${norm(r.municipio_destino)}|${norm(r.unidade_destino)}`)).size,
    primeiroHorario: minutos.length ? fmt(Math.min(...minutos)) : "—",
    ultimoHorario: minutos.length ? fmt(Math.max(...minutos)) : "—",
    categorias: categoriasVeiculo(lista),
    maqueiro: lista.filter(temMaqueiro).length,
    comorbidades: lista.filter(temComorbidade).length,
    cuidados: lista.filter(temCuidadosEspeciais).length,
    comVeiculo: lista.filter((r) => r.veiculo_id || r.veiculo_placa).length,
    semVeiculo: lista.filter((r) => !(r.veiculo_id || r.veiculo_placa)).length,
    comMotorista: lista.filter((r) => r.motorista_id || r.motorista_nome).length,
    semMotorista: lista.filter((r) => !(r.motorista_id || r.motorista_nome)).length,
    gruposCondicao,
    resumoCondicoes: montarResumoCondicoes(lista),
    narrativa: "",
  };
  t.narrativa = narrativaBlocoTurno(bloco, t);
  return t;
}

/** Ordem dos blocos: compartilhados primeiro, depois individuais, depois não definidos. */
function pesoBloco(b: Bloco): number {
  if (b.id === "bloco:volta_redonda") return 0;
  if (b.id === "bloco:rio_de_janeiro") return 1;
  if (b.tipo === "compartilhado") return 2;
  if (b.tipo === "individual") return 3;
  return 4;
}

export function agruparPorBlocoETurno(rows: Agendamento[]): BlocoLogisticoAgrupado[] {
  const mapa = new Map<string, { bloco: Bloco; itens: Agendamento[] }>();
  for (const r of rows) {
    const b = obterBlocoDoAgendamento(r);
    const atual = mapa.get(b.id) ?? { bloco: b, itens: [] };
    atual.itens.push(r);
    mapa.set(b.id, atual);
  }

  const saida: BlocoLogisticoAgrupado[] = [];
  for (const { bloco, itens } of mapa.values()) {
    const porTurno = new Map<TurnoId, Agendamento[]>();
    for (const r of itens) {
      const t = obterTurnoLogistico(r.horario_procedimento);
      const arr = porTurno.get(t.id) ?? [];
      arr.push(r);
      porTurno.set(t.id, arr);
    }
    const turnos = TURNOS
      .filter((t) => (porTurno.get(t.id)?.length ?? 0) > 0)
      .map((t) => montarTurno(bloco, t, porTurno.get(t.id)!));

    saida.push({
      bloco,
      turnos,
      pacientes: itens.length,
      acompanhantes: somaAcomp(itens),
      passageiros: paxDe(itens),
      totalMunicipios: new Set(itens.map((r) => norm(r.municipio_destino))).size,
    });
  }

  return saida.sort((a, b) =>
    pesoBloco(a.bloco) - pesoBloco(b.bloco) ||
    b.passageiros - a.passageiros ||
    a.bloco.nome.localeCompare(b.bloco.nome, "pt-BR"));
}

// ------------------------------------------------------------------
// 7. Filtros específicos de bloco / turno / atenção
// ------------------------------------------------------------------

export type FiltrosBloco = {
  bloco: string;
  turno: "" | TurnoId;
  atencao: "" | GrupoAtencao;
  condicaoVeiculo: "" | RestricaoVeiculo;
  comorbidade: "" | "sim" | "nao";
};

export const FILTROS_BLOCO_PADRAO: FiltrosBloco = {
  bloco: "",
  turno: "",
  atencao: "",
  condicaoVeiculo: "",
  comorbidade: "",
};

export function aplicarFiltrosBloco(rows: Agendamento[], f: FiltrosBloco): Agendamento[] {
  return rows.filter((r) => {
    if (f.bloco && obterBlocoDoAgendamento(r).id !== f.bloco) return false;
    if (f.turno && obterTurnoLogistico(r.horario_procedimento).id !== f.turno) return false;
    if (f.atencao && obterGrupoAtencao(r) !== f.atencao) return false;
    if (f.condicaoVeiculo && getRestricaoVeiculo(r) !== f.condicaoVeiculo) return false;
    if (f.comorbidade === "sim" && !temCondicaoClinica(r)) return false;
    if (f.comorbidade === "nao" && temCondicaoClinica(r)) return false;
    return true;
  });
}

/** Blocos disponíveis no conjunto (para popular o filtro). */
export function blocosDisponiveis(rows: Agendamento[]): Bloco[] {
  const m = new Map<string, Bloco>();
  for (const r of rows) {
    const b = obterBlocoDoAgendamento(r);
    if (!m.has(b.id)) m.set(b.id, b);
  }
  return [...m.values()].sort((a, b) => pesoBloco(a) - pesoBloco(b) || a.nome.localeCompare(b.nome, "pt-BR"));
}

/** Municípios existentes dentro de um bloco no conjunto informado. */
export function municipiosDoBloco(rows: Agendamento[], blocoId: string): string[] {
  const s = new Set<string>();
  for (const r of rows) {
    if (obterBlocoDoAgendamento(r).id !== blocoId) continue;
    if (r.municipio_destino) s.add(r.municipio_destino);
  }
  return [...s].sort((a, b) => a.localeCompare(b, "pt-BR"));
}
