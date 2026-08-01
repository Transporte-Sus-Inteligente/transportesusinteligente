/**
 * Relatório de Apoio Logístico — visão informativa da demanda (SOMENTE LEITURA).
 *
 * Este módulo NÃO grava e NÃO decide nada: não sugere viagens, não agrupa
 * pacientes em veículos, não estima frota, não sugere motoristas nem horários.
 * Ele apenas conta, organiza e apresenta o que já está registrado nos
 * agendamentos, reaproveitando os helpers oficiais da operação:
 *  - `lugaresDeAgendamento` (passageiros)
 *  - `getRestricaoVeiculo`, `veiculoBloqueadoPorRestricao`, `isCarroPasseio`
 *  - helpers de alertas operacionais (`temMaqueiro`, `temComorbidade`, ...)
 */
import { getAcompanhantes, type Agendamento } from "@/lib/agendamentos";
import {
  lugaresDeAgendamento,
  getRestricaoVeiculo,
  veiculoBloqueadoPorRestricao,
  restricaoEhObrigatoria,
  restricaoEhPrioridade,
  isCarroPasseio,
  RESTRICAO_VEICULO_LABEL,
  type RestricaoVeiculo,
  type Veiculo,
} from "@/lib/veiculos";
import {
  temMaqueiro,
  temComorbidade,
  temCuidadosEspeciais,
  getComorbidades,
  getObservacaoTransporte,
  obterAlertasOperacionais,
  ALERTA_LABEL,
} from "@/lib/alertasOperacionais";

// ------------------------------------------------------------------
// Utilidades de horário (mesma normalização usada na operação)
// ------------------------------------------------------------------

export function hhmm(valor: string | null | undefined): string {
  const m = String(valor ?? "").trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  return m ? `${m[1].padStart(2, "0")}:${m[2]}` : "";
}

export function minutosDe(valor: string | null | undefined): number | null {
  const h = hhmm(valor);
  if (!h) return null;
  const [a, b] = h.split(":");
  return Number(a) * 60 + Number(b);
}

function fmtMin(min: number): string {
  const h = Math.floor(min / 60) % 24;
  const m = min % 60;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export const NAO_DEFINIDO = "Não definido";

/** Horário registrado ou "Não definido" — nunca estimado. */
export function horarioOuNaoDefinido(valor: string | null | undefined): string {
  return hhmm(valor) || NAO_DEFINIDO;
}

// ------------------------------------------------------------------
// Ordenação de municípios (mesma regra de exibição da /base)
// ------------------------------------------------------------------

const MUNICIPIOS_PRIORITARIOS = ["VOLTA REDONDA", "BARRA MANSA", "RIO DE JANEIRO"];

function normalizar(v: string | null | undefined): string {
  return (v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase();
}

export function prioridadeMunicipio(nome: string | null | undefined): number {
  const n = normalizar(nome);
  const i = MUNICIPIOS_PRIORITARIOS.findIndex((m) => normalizar(m) === n);
  return i === -1 ? 999 : i;
}

// ------------------------------------------------------------------
// Filtros
// ------------------------------------------------------------------

export type ModoJanela = "exato" | "30" | "60";
export type SimNao = "" | "sim" | "nao";

export type FiltrosApoio = {
  data: string;
  municipio: string;
  unidade: string;
  paciente: string;
  procedimento: string;
  horaInicio: string;
  horaFim: string;
  tipoTransporte: "" | "intermunicipal" | "municipal" | "hemodialise";
  status: string;
  veiculo: "" | "com" | "sem";
  motorista: "" | "com" | "sem";
  maqueiro: SimNao;
  cuidados: SimNao;
  ambulancia: SimNao;
  prioridadePasseio: SimNao;
  passageiros: "" | "1" | "2" | "3+";
};

export const FILTROS_APOIO_PADRAO: FiltrosApoio = {
  data: "",
  municipio: "",
  unidade: "",
  paciente: "",
  procedimento: "",
  horaInicio: "",
  horaFim: "",
  tipoTransporte: "",
  status: "",
  veiculo: "",
  motorista: "",
  maqueiro: "",
  cuidados: "",
  ambulancia: "",
  prioridadePasseio: "",
  passageiros: "",
};

function contem(alvo: string | null | undefined, termo: string): boolean {
  if (!termo.trim()) return true;
  return normalizar(alvo).includes(normalizar(termo));
}

export function aplicarFiltrosApoio(rows: Agendamento[], f: FiltrosApoio): Agendamento[] {
  const ini = minutosDe(f.horaInicio);
  const fim = minutosDe(f.horaFim);
  return rows.filter((r) => {
    if (f.data && r.data_viagem !== f.data) return false;
    if (!contem(r.municipio_destino, f.municipio)) return false;
    if (!contem(r.unidade_destino, f.unidade)) return false;
    if (!contem(r.nome_paciente, f.paciente)) return false;
    if (!contem(r.procedimento, f.procedimento)) return false;
    if (f.tipoTransporte && (r as { tipo_transporte?: string }).tipo_transporte !== f.tipoTransporte) return false;
    if (f.status && r.status !== f.status) return false;

    const h = minutosDe(r.horario_procedimento);
    if (ini !== null && (h === null || h < ini)) return false;
    if (fim !== null && (h === null || h > fim)) return false;

    const comV = !!(r.veiculo_id || r.veiculo_placa);
    const comM = !!(r.motorista_id || r.motorista_nome);
    if (f.veiculo === "com" && !comV) return false;
    if (f.veiculo === "sem" && comV) return false;
    if (f.motorista === "com" && !comM) return false;
    if (f.motorista === "sem" && comM) return false;

    if (f.maqueiro === "sim" && !temMaqueiro(r)) return false;
    if (f.maqueiro === "nao" && temMaqueiro(r)) return false;
    if (f.cuidados === "sim" && !temCuidadosEspeciais(r)) return false;
    if (f.cuidados === "nao" && temCuidadosEspeciais(r)) return false;

    const rest = getRestricaoVeiculo(r);
    const exigeAmb = rest === "ambulancia";
    if (f.ambulancia === "sim" && !exigeAmb) return false;
    if (f.ambulancia === "nao" && exigeAmb) return false;
    const prio = restricaoEhPrioridade(rest);
    if (f.prioridadePasseio === "sim" && !prio) return false;
    if (f.prioridadePasseio === "nao" && prio) return false;

    const pax = lugaresDeAgendamento(r);
    if (f.passageiros === "1" && pax !== 1) return false;
    if (f.passageiros === "2" && pax !== 2) return false;
    if (f.passageiros === "3+" && pax < 3) return false;

    return true;
  });
}

// ------------------------------------------------------------------
// 1. Resumo geral da data
// ------------------------------------------------------------------

export type IndicadoresApoio = {
  agendamentos: number;
  pacientes: number;
  acompanhantes: number;
  passageiros: number;
  municipios: number;
  unidades: number;
  comVeiculo: number;
  semVeiculo: number;
  comMotorista: number;
  semMotorista: number;
  ambulanciaObrigatoria: number;
  passeioOuAmbulancia: number;
  prioridadePasseio: number;
  comMaqueiro: number;
  comCuidados: number;
  comComorbidade: number;
  /** Passageiros por categoria exclusiva de necessidade de veículo. */
  categorias: CategoriasVeiculo;
};

export function calcularIndicadores(rows: Agendamento[]): IndicadoresApoio {
  const municipios = new Set<string>();
  const unidades = new Set<string>();
  const pacientes = new Set<string>();
  let acompanhantes = 0, passageiros = 0;
  let comVeiculo = 0, semVeiculo = 0, comMotorista = 0, semMotorista = 0;
  let comMaqueiro = 0, comCuidados = 0, comComorbidade = 0;
  let amb = 0, passeioOuAmb = 0, prio = 0;

  for (const r of rows) {
    municipios.add(normalizar(r.municipio_destino));
    unidades.add(`${normalizar(r.municipio_destino)}|${normalizar(r.unidade_destino)}`);
    pacientes.add(`${r.cpf ?? r.id}`);
    acompanhantes += getAcompanhantes(r).length;
    passageiros += lugaresDeAgendamento(r);
    if (r.veiculo_id || r.veiculo_placa) comVeiculo++; else semVeiculo++;
    if (r.motorista_id || r.motorista_nome) comMotorista++; else semMotorista++;
    if (temMaqueiro(r)) comMaqueiro++;
    if (temCuidadosEspeciais(r)) comCuidados++;
    if (temComorbidade(r)) comComorbidade++;
    const rest = getRestricaoVeiculo(r);
    if (rest === "ambulancia") amb++;
    if (rest === "carro_passeio_ou_ambulancia") passeioOuAmb++;
    if (restricaoEhPrioridade(rest)) prio++;
  }

  return {
    agendamentos: rows.length,
    pacientes: pacientes.size,
    acompanhantes,
    passageiros,
    municipios: municipios.size,
    unidades: unidades.size,
    comVeiculo,
    semVeiculo,
    comMotorista,
    semMotorista,
    ambulanciaObrigatoria: amb,
    passeioOuAmbulancia: passeioOuAmb,
    prioridadePasseio: prio,
    comMaqueiro,
    comCuidados,
    comComorbidade,
    categorias: categoriasVeiculo(rows),
  };
}

// ------------------------------------------------------------------
// 2 e 3. Demanda por município → horário → unidade
// ------------------------------------------------------------------

export function chaveJanela(horario: string | null | undefined, modo: ModoJanela): string {
  const m = minutosDe(horario);
  if (m === null) return "--:--";
  if (modo === "exato") return fmtMin(m);
  const passo = modo === "30" ? 30 : 60;
  return fmtMin(Math.floor(m / passo) * passo);
}

export function rotuloJanela(chave: string, modo: ModoJanela): string {
  if (chave === "--:--") return "Horário não informado";
  if (modo === "exato") return chave;
  const m = minutosDe(chave) ?? 0;
  const passo = modo === "30" ? 30 : 60;
  return `${chave} – ${fmtMin(m + passo - 1)}`;
}

// ------------------------------------------------------------------
// Categorias de necessidade de veículo — CONTAGEM POR PASSAGEIROS
// Cada agendamento pertence a UMA única categoria (campo oficial
// `restricao_veiculo`), portanto não há contagem duplicada.
// ------------------------------------------------------------------

export type ParCategoria = { pacientes: number; passageiros: number };

export type CategoriasVeiculo = {
  ambulancia: ParCategoria;
  passeioOuAmbulancia: ParCategoria;
  prioridadePasseio: ParCategoria;
  semRestricao: ParCategoria;
  /** Total de passageiros do conjunto (1 paciente + acompanhantes). */
  totalPassageiros: number;
  /** Soma das quatro categorias — deve ser igual a `totalPassageiros`. */
  somaCategorias: number;
  consistente: boolean;
};

const CATEGORIA_POR_RESTRICAO: Record<RestricaoVeiculo, keyof Omit<CategoriasVeiculo, "totalPassageiros" | "somaCategorias" | "consistente">> = {
  ambulancia: "ambulancia",
  carro_passeio_ou_ambulancia: "passeioOuAmbulancia",
  carro_passeio: "prioridadePasseio",
  sem_restricao: "semRestricao",
};

export function categoriasVeiculo(rows: Agendamento[]): CategoriasVeiculo {
  const zero = (): ParCategoria => ({ pacientes: 0, passageiros: 0 });
  const c: CategoriasVeiculo = {
    ambulancia: zero(),
    passeioOuAmbulancia: zero(),
    prioridadePasseio: zero(),
    semRestricao: zero(),
    totalPassageiros: 0,
    somaCategorias: 0,
    consistente: true,
  };
  for (const r of rows) {
    const pax = lugaresDeAgendamento(r);
    c.totalPassageiros += pax;
    const alvo = c[CATEGORIA_POR_RESTRICAO[getRestricaoVeiculo(r)]];
    alvo.pacientes += 1;
    alvo.passageiros += pax;
  }
  c.somaCategorias =
    c.ambulancia.passageiros + c.passeioOuAmbulancia.passageiros +
    c.prioridadePasseio.passageiros + c.semRestricao.passageiros;
  c.consistente = c.somaCategorias === c.totalPassageiros;
  return c;
}

/** Frases objetivas das categorias (passageiros primeiro, pacientes como apoio). */
export function frasesCategorias(c: CategoriasVeiculo): string[] {
  const out: string[] = [];
  const add = (par: ParCategoria, texto: string) => {
    if (par.passageiros > 0) out.push(`${par.passageiros} passageiros ${texto} — ${par.pacientes} paciente(s)`);
  };
  add(c.prioridadePasseio, "com prioridade para carro de passeio");
  add(c.ambulancia, "com ambulância obrigatória");
  add(c.passeioOuAmbulancia, "que aceitam carro de passeio ou ambulância");
  add(c.semRestricao, "sem restrição específica de veículo");
  return out;
}

/** Narrativa automática e objetiva do município (sem recomendação). */
export function narrativaMunicipio(g: GrupoMunicipio): string {
  const c = g.categorias;
  const partes: string[] = [];
  if (c.prioridadePasseio.passageiros > 0) partes.push(`${c.prioridadePasseio.passageiros} passageiros possuem prioridade para carro de passeio`);
  if (c.ambulancia.passageiros > 0) partes.push(`${c.ambulancia.passageiros} necessitam obrigatoriamente de ambulância`);
  if (c.passeioOuAmbulancia.passageiros > 0) partes.push(`${c.passeioOuAmbulancia.passageiros} podem utilizar carro de passeio ou ambulância`);
  if (c.semRestricao.passageiros > 0) partes.push(`${c.semRestricao.passageiros} não possuem restrição específica de veículo`);

  let texto = `${g.municipio} possui ${g.pacientes} paciente(s) agendado(s), totalizando ${g.passageiros} passageiro(s)`;
  texto += partes.length > 0 ? `. Desses, ${partes.join(", ")}.` : ".";

  const extra: string[] = [];
  if (g.maqueiro > 0) extra.push(`${g.maqueiro} paciente(s) com necessidade de maqueiro`);
  if (g.comorbidades > 0) extra.push(`${g.comorbidades} paciente(s) com comorbidades informadas`);
  if (g.cuidados > 0) extra.push(`${g.cuidados} paciente(s) com cuidados especiais informados`);
  if (extra.length > 0) texto += ` Há ainda ${extra.join(" e ")}.`;

  texto += ` Situação atual: ${g.comVeiculo} com veículo definido, ${g.semVeiculo} sem veículo, ${g.comMotorista} com motorista definido e ${g.semMotorista} sem motorista.`;
  return texto;
}

export type GrupoUnidade = {
  unidade: string;
  municipio: string;
  pacientes: Agendamento[];
  passageiros: number;
  acompanhantes: number;
  ambulancia: number;
  passeioOuAmbulancia: number;
  prioridade: number;
  maqueiro: number;
  cuidados: number;
  comorbidades: number;
  categorias: CategoriasVeiculo;
  horarios: string[];
};

export type GrupoHorario = {
  chave: string;
  rotulo: string;
  unidades: GrupoUnidade[];
  pacientes: number;
  passageiros: number;
  acompanhantes: number;
  ambulancia: number;
  passeioOuAmbulancia: number;
  prioridade: number;
  maqueiro: number;
  cuidados: number;
  comorbidades: number;
  categorias: CategoriasVeiculo;
};

export type GrupoMunicipio = {
  municipio: string;
  horarios: GrupoHorario[];
  pacientes: number;
  acompanhantes: number;
  passageiros: number;
  unidades: number;
  menorHorario: string;
  maiorHorario: string;
  comVeiculo: number;
  semVeiculo: number;
  comMotorista: number;
  semMotorista: number;
  ambulancia: number;
  passeioOuAmbulancia: number;
  prioridade: number;
  maqueiro: number;
  cuidados: number;
  comorbidades: number;
  categorias: CategoriasVeiculo;
};

/** Rótulos curtos das condições especiais do grupo (para a coluna "Condições"). */
export function condicoesDoGrupo(g: {
  categorias: CategoriasVeiculo; maqueiro: number; cuidados: number; comorbidades?: number;
}): string[] {
  const c = g.categorias;
  const out: string[] = [];
  if (c.ambulancia.passageiros > 0) out.push(`${c.ambulancia.passageiros} passageiro(s) com ambulância obrigatória`);
  if (c.passeioOuAmbulancia.passageiros > 0) out.push(`${c.passeioOuAmbulancia.passageiros} passageiro(s) carro de passeio ou ambulância`);
  if (c.prioridadePasseio.passageiros > 0) out.push(`${c.prioridadePasseio.passageiros} passageiro(s) com prioridade de passeio`);
  if (g.maqueiro > 0) out.push(`${g.maqueiro} paciente(s) com maqueiro`);
  if (g.comorbidades && g.comorbidades > 0) out.push(`${g.comorbidades} paciente(s) com comorbidade`);
  if (g.cuidados > 0) out.push(`${g.cuidados} paciente(s) com cuidado especial`);
  return out;
}

export function agruparHierarquia(rows: Agendamento[], modo: ModoJanela): GrupoMunicipio[] {
  const porMunicipio = new Map<string, Agendamento[]>();
  for (const r of rows) {
    const k = r.municipio_destino || "—";
    const arr = porMunicipio.get(k) ?? [];
    arr.push(r);
    porMunicipio.set(k, arr);
  }

  const contarAmb = (l: Agendamento[]) => l.filter((r) => getRestricaoVeiculo(r) === "ambulancia").length;
  const contarPassAmb = (l: Agendamento[]) =>
    l.filter((r) => getRestricaoVeiculo(r) === "carro_passeio_ou_ambulancia").length;
  const contarPrio = (l: Agendamento[]) => l.filter((r) => restricaoEhPrioridade(getRestricaoVeiculo(r))).length;
  const somaPax = (l: Agendamento[]) => l.reduce((s, r) => s + lugaresDeAgendamento(r), 0);
  const somaAcomp = (l: Agendamento[]) => l.reduce((s, r) => s + getAcompanhantes(r).length, 0);

  const saida: GrupoMunicipio[] = [];
  for (const [municipio, lista] of porMunicipio) {
    const porHorario = new Map<string, Agendamento[]>();
    for (const r of lista) {
      const k = chaveJanela(r.horario_procedimento, modo);
      const arr = porHorario.get(k) ?? [];
      arr.push(r);
      porHorario.set(k, arr);
    }

    const horarios: GrupoHorario[] = [...porHorario.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([chave, itens]) => {
        const porUnidade = new Map<string, Agendamento[]>();
        for (const r of itens) {
          const u = r.unidade_destino || "—";
          const arr = porUnidade.get(u) ?? [];
          arr.push(r);
          porUnidade.set(u, arr);
        }
        const unidades: GrupoUnidade[] = [...porUnidade.entries()]
          .sort((a, b) => a[0].localeCompare(b[0], "pt-BR"))
          .map(([unidade, pacientes]) => ({
            unidade,
            municipio,
            pacientes: [...pacientes].sort((a, b) =>
              (a.nome_paciente ?? "").localeCompare(b.nome_paciente ?? "", "pt-BR")),
            passageiros: somaPax(pacientes),
            acompanhantes: somaAcomp(pacientes),
            ambulancia: contarAmb(pacientes),
            passeioOuAmbulancia: contarPassAmb(pacientes),
            prioridade: contarPrio(pacientes),
            maqueiro: pacientes.filter(temMaqueiro).length,
            cuidados: pacientes.filter(temCuidadosEspeciais).length,
            comorbidades: pacientes.filter(temComorbidade).length,
            categorias: categoriasVeiculo(pacientes),
            horarios: Array.from(new Set(pacientes.map((r) => hhmm(r.horario_procedimento) || "—"))).sort(),
          }));
        return {
          chave,
          rotulo: rotuloJanela(chave, modo),
          unidades,
          pacientes: itens.length,
          passageiros: somaPax(itens),
          acompanhantes: somaAcomp(itens),
          ambulancia: contarAmb(itens),
          passeioOuAmbulancia: contarPassAmb(itens),
          prioridade: contarPrio(itens),
          maqueiro: itens.filter(temMaqueiro).length,
          cuidados: itens.filter(temCuidadosEspeciais).length,
          comorbidades: itens.filter(temComorbidade).length,
          categorias: categoriasVeiculo(itens),
        };
      });

    const minutos = lista.map((r) => minutosDe(r.horario_procedimento)).filter((v): v is number => v !== null);

    saida.push({
      municipio,
      horarios,
      pacientes: lista.length,
      acompanhantes: somaAcomp(lista),
      passageiros: somaPax(lista),
      unidades: new Set(lista.map((r) => normalizar(r.unidade_destino))).size,
      menorHorario: minutos.length ? fmtMin(Math.min(...minutos)) : "—",
      maiorHorario: minutos.length ? fmtMin(Math.max(...minutos)) : "—",
      comVeiculo: lista.filter((r) => r.veiculo_id || r.veiculo_placa).length,
      semVeiculo: lista.filter((r) => !(r.veiculo_id || r.veiculo_placa)).length,
      comMotorista: lista.filter((r) => r.motorista_id || r.motorista_nome).length,
      semMotorista: lista.filter((r) => !(r.motorista_id || r.motorista_nome)).length,
      ambulancia: contarAmb(lista),
      passeioOuAmbulancia: contarPassAmb(lista),
      prioridade: contarPrio(lista),
      maqueiro: lista.filter(temMaqueiro).length,
      cuidados: lista.filter(temCuidadosEspeciais).length,
      comorbidades: lista.filter(temComorbidade).length,
      categorias: categoriasVeiculo(lista),
    });
  }

  saida.sort((a, b) => {
    const pa = prioridadeMunicipio(a.municipio);
    const pb = prioridadeMunicipio(b.municipio);
    if (pa !== pb) return pa - pb;
    return a.municipio.localeCompare(b.municipio, "pt-BR");
  });
  return saida;
}

// ------------------------------------------------------------------
// Necessidades de veículo registradas (contagem, sem recomendação)
// ------------------------------------------------------------------

export type LinhaNecessidadeVeiculo = {
  restricao: RestricaoVeiculo;
  label: string;
  pacientes: number;
  passageiros: number;
  preferencia: boolean;
};

const ORDEM_RESTRICOES: RestricaoVeiculo[] = [
  "ambulancia",
  "carro_passeio_ou_ambulancia",
  "carro_passeio",
  "sem_restricao",
];

export function resumirNecessidadesVeiculo(rows: Agendamento[]): LinhaNecessidadeVeiculo[] {
  return ORDEM_RESTRICOES.map((restricao) => {
    const lista = rows.filter((r) => getRestricaoVeiculo(r) === restricao);
    return {
      restricao,
      label: RESTRICAO_VEICULO_LABEL[restricao],
      pacientes: lista.length,
      passageiros: lista.reduce((s, r) => s + lugaresDeAgendamento(r), 0),
      preferencia: restricaoEhPrioridade(restricao),
    };
  }).filter((l) => l.pacientes > 0);
}

// ------------------------------------------------------------------
// 4. Condições especiais (atenção operacional)
// ------------------------------------------------------------------

export type LinhaAtencao = {
  row: Agendamento;
  paciente: string;
  horario: string;
  municipio: string;
  unidade: string;
  passageiros: number;
  alertas: string[];
  observacao: string;
};

export function listarAtencoes(rows: Agendamento[], veiculosPorId: Map<string, Veiculo>): LinhaAtencao[] {
  const saida: LinhaAtencao[] = [];
  for (const r of rows) {
    const alertas = obterAlertasOperacionais(r).map((a) => ALERTA_LABEL[a]);
    const rest = getRestricaoVeiculo(r);
    if (restricaoEhObrigatoria(rest)) alertas.push(RESTRICAO_VEICULO_LABEL[rest]);
    const v = r.veiculo_id ? veiculosPorId.get(r.veiculo_id) : undefined;
    if (v && veiculoBloqueadoPorRestricao(v.tipo, rest)) alertas.push(ALERTA_LABEL.transporte_incompativel);
    if (v && restricaoEhPrioridade(rest) && !isCarroPasseio(v.tipo)) alertas.push(ALERTA_LABEL.prioridade_nao_atendida);
    if (alertas.length === 0) continue;

    const partes = [getComorbidades(r), getObservacaoTransporte(r)].filter(Boolean);
    saida.push({
      row: r,
      paciente: r.nome_paciente,
      horario: hhmm(r.horario_procedimento) || "—",
      municipio: r.municipio_destino,
      unidade: r.unidade_destino,
      passageiros: lugaresDeAgendamento(r),
      alertas: Array.from(new Set(alertas)),
      observacao: partes.join(" · "),
    });
  }
  return saida.sort((a, b) =>
    prioridadeMunicipio(a.municipio) - prioridadeMunicipio(b.municipio) ||
    a.municipio.localeCompare(b.municipio, "pt-BR") ||
    a.horario.localeCompare(b.horario));
}

// ------------------------------------------------------------------
// 5. Situação atual da organização logística (somente registrado)
// ------------------------------------------------------------------

export type SituacaoLogistica = {
  comVeiculo: number;
  semVeiculo: number;
  comMotorista: number;
  semMotorista: number;
  comSaida: number;
  semSaida: number;
  comRetorno: number;
  semRetorno: number;
  comEmbarque: number;
  semEmbarque: number;
  transporteIncompativel: number;
  prioridadeNaoAtendida: number;
};

export function calcularSituacaoLogistica(rows: Agendamento[], veiculos: Veiculo[]): SituacaoLogistica {
  const porId = new Map(veiculos.map((v) => [v.id, v]));
  const s: SituacaoLogistica = {
    comVeiculo: 0, semVeiculo: 0, comMotorista: 0, semMotorista: 0,
    comSaida: 0, semSaida: 0, comRetorno: 0, semRetorno: 0,
    comEmbarque: 0, semEmbarque: 0,
    transporteIncompativel: 0, prioridadeNaoAtendida: 0,
  };
  for (const r of rows) {
    if (r.veiculo_id || r.veiculo_placa) s.comVeiculo++; else s.semVeiculo++;
    if (r.motorista_id || r.motorista_nome) s.comMotorista++; else s.semMotorista++;
    if (hhmm(r.horario_saida)) s.comSaida++; else s.semSaida++;
    if (hhmm(r.horario_retorno_previsto)) s.comRetorno++; else s.semRetorno++;
    if ((r.local_saida ?? "").trim()) s.comEmbarque++; else s.semEmbarque++;
    const rest = getRestricaoVeiculo(r);
    const v = r.veiculo_id ? porId.get(r.veiculo_id) : undefined;
    if (v && veiculoBloqueadoPorRestricao(v.tipo, rest)) s.transporteIncompativel++;
    if (v && restricaoEhPrioridade(rest) && !isCarroPasseio(v.tipo)) s.prioridadeNaoAtendida++;
  }
  return s;
}

// ------------------------------------------------------------------
// Pendências operacionais (contagem do que está registrado)
// ------------------------------------------------------------------

export type Severidade = "Crítica" | "Atenção" | "Informação";

export type Pendencia = {
  severidade: Severidade;
  titulo: string;
  quantidade: number;
  detalhe: string;
};

export function listarPendencias(rows: Agendamento[], veiculos: Veiculo[]): Pendencia[] {
  const s = calcularSituacaoLogistica(rows, veiculos);
  const p: Pendencia[] = [];
  const push = (severidade: Severidade, titulo: string, quantidade: number, detalhe: string) => {
    if (quantidade > 0) p.push({ severidade, titulo, quantidade, detalhe });
  };

  push("Crítica", "Pacientes sem veículo definido", s.semVeiculo,
    "Aguardam organização manual da Logística.");
  push("Crítica", "Pacientes sem motorista definido", s.semMotorista,
    "Aguardam organização manual da Logística.");
  push("Crítica", "Transporte incompatível com a restrição", s.transporteIncompativel,
    "Veículo registrado não atende à restrição obrigatória do agendamento.");

  push("Atenção", "Sem horário de saída definido", s.semSaida, "Horário de saída não registrado.");
  push("Atenção", "Sem horário de retorno definido", s.semRetorno, "Horário de retorno não registrado.");
  push("Atenção", "Cuidados especiais a revisar", rows.filter(temCuidadosEspeciais).length,
    "Revisar as observações de transporte registradas.");
  push("Atenção", "Prioridade de carro de passeio não atendida", s.prioridadeNaoAtendida,
    "Preferência operacional, não obrigação.");

  push("Informação", "Local de embarque não informado", s.semEmbarque,
    "Informar o ponto de encontro dos pacientes.");
  push("Informação", "Pacientes com maqueiro", rows.filter(temMaqueiro).length,
    "Garantir equipe e veículo adequados.");
  push("Informação", "Pacientes com comorbidade informada", rows.filter(temComorbidade).length,
    "Informação clínica registrada no agendamento.");

  const ordem: Record<Severidade, number> = { "Crítica": 0, "Atenção": 1, "Informação": 2 };
  return p.sort((a, b) => ordem[a.severidade] - ordem[b.severidade] || b.quantidade - a.quantidade);
}
