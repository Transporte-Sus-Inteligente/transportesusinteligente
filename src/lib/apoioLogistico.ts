/**
 * Relatório de Apoio Logístico — motor de cálculo (SOMENTE LEITURA).
 *
 * Este módulo NÃO grava, não altera e não sugere gravação de nenhum
 * agendamento. Ele apenas organiza, agrupa e estima, reaproveitando os
 * helpers oficiais já usados na operação:
 *  - `lugaresDeAgendamento` (capacidade/passageiros)
 *  - `getRestricaoVeiculo`, `veiculoBloqueadoPorRestricao`, `isCarroPasseio`
 *  - helpers de alertas operacionais (`temMaqueiro`, `temComorbidade`, ...)
 *
 * Nenhum cálculo paralelo de capacidade ou restrição é criado aqui.
 */
import {
  getAcompanhantes,
  getStatusIdentificacaoAcompanhantes,
  type Agendamento,
} from "@/lib/agendamentos";
import {
  lugaresDeAgendamento,
  getRestricaoVeiculo,
  veiculoBloqueadoPorRestricao,
  restricaoEhObrigatoria,
  restricaoEhPrioridade,
  isCarroPasseio,
  veiculoCompativelComRestricao,
  RESTRICAO_VEICULO_LABEL,
  type RestricaoVeiculo,
  type Veiculo,
} from "@/lib/veiculos";
import {
  temMaqueiro,
  temComorbidade,
  temCuidadosEspeciais,
  temAcompanhantePendente,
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

// ------------------------------------------------------------------
// Prioridade de municípios (mesma regra da /base)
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
// Indicadores
// ------------------------------------------------------------------

export type IndicadoresApoio = {
  agendamentos: number;
  pacientes: number;
  acompanhantes: number;
  passageiros: number;
  municipios: number;
  unidades: number;
  semVeiculo: number;
  semMotorista: number;
  comMaqueiro: number;
  comCuidados: number;
  comComorbidade: number;
  ambulanciaObrigatoria: number;
  prioridadePasseio: number;
  veiculosUtilizados: number;
  motoristasUtilizados: number;
  veiculosAdicionaisEstimados: number;
  motoristasSimultaneos: number;
};

export function calcularIndicadores(
  rows: Agendamento[],
  propostas: PropostaTransporte[],
  motoristas: ResumoMotoristas,
): IndicadoresApoio {
  const municipios = new Set<string>();
  const unidades = new Set<string>();
  const veiculos = new Set<string>();
  const mots = new Set<string>();
  let acompanhantes = 0, passageiros = 0, semVeiculo = 0, semMotorista = 0;
  let comMaqueiro = 0, comCuidados = 0, comComorbidade = 0, amb = 0, prio = 0;
  const pacientes = new Set<string>();

  for (const r of rows) {
    municipios.add(normalizar(r.municipio_destino));
    unidades.add(`${normalizar(r.municipio_destino)}|${normalizar(r.unidade_destino)}`);
    pacientes.add(`${r.cpf ?? r.id}`);
    acompanhantes += getAcompanhantes(r).length;
    passageiros += lugaresDeAgendamento(r);
    const v = r.veiculo_id || r.veiculo_placa;
    const m = r.motorista_id || r.motorista_nome;
    if (v) veiculos.add(String(v)); else semVeiculo++;
    if (m) mots.add(String(m)); else semMotorista++;
    if (temMaqueiro(r)) comMaqueiro++;
    if (temCuidadosEspeciais(r)) comCuidados++;
    if (temComorbidade(r)) comComorbidade++;
    const rest = getRestricaoVeiculo(r);
    if (rest === "ambulancia") amb++;
    if (restricaoEhPrioridade(rest)) prio++;
  }

  const adicionais = propostas.filter((p) => !p.veiculoDefinido).length;

  return {
    agendamentos: rows.length,
    pacientes: pacientes.size,
    acompanhantes,
    passageiros,
    municipios: municipios.size,
    unidades: unidades.size,
    semVeiculo,
    semMotorista,
    comMaqueiro,
    comCuidados,
    comComorbidade,
    ambulanciaObrigatoria: amb,
    prioridadePasseio: prio,
    veiculosUtilizados: veiculos.size,
    motoristasUtilizados: mots.size,
    veiculosAdicionaisEstimados: adicionais,
    motoristasSimultaneos: motoristas.picoSimultaneo,
  };
}

// ------------------------------------------------------------------
// Hierarquia Município → Horário → Unidade → Pacientes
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

export type GrupoUnidade = {
  unidade: string;
  municipio: string;
  pacientes: Agendamento[];
  passageiros: number;
  veiculos: string[];
  horarios: string[];
};

export type GrupoHorario = {
  chave: string;
  rotulo: string;
  unidades: GrupoUnidade[];
  pacientes: number;
  passageiros: number;
  ambulancia: number;
  prioridade: number;
  maqueiro: number;
  cuidados: number;
  veiculos: string[];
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
  ambulancia: number;
  prioridade: number;
  maqueiro: number;
  cuidados: number;
  veiculosEstimados: number;
  motoristasEstimados: number;
};

function nomeVeiculo(r: Agendamento): string | null {
  if (r.veiculo_placa || r.veiculo) return `${r.veiculo ?? "Veículo"}${r.veiculo_placa ? ` · ${r.veiculo_placa}` : ""}`;
  return null;
}

export function agruparHierarquia(
  rows: Agendamento[],
  modo: ModoJanela,
  propostas: PropostaTransporte[],
): GrupoMunicipio[] {
  const porMunicipio = new Map<string, Agendamento[]>();
  for (const r of rows) {
    const k = r.municipio_destino || "—";
    const arr = porMunicipio.get(k) ?? [];
    arr.push(r);
    porMunicipio.set(k, arr);
  }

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
            passageiros: pacientes.reduce((s, r) => s + lugaresDeAgendamento(r), 0),
            veiculos: Array.from(new Set(pacientes.map(nomeVeiculo).filter(Boolean) as string[])),
            horarios: Array.from(new Set(pacientes.map((r) => hhmm(r.horario_procedimento) || "—"))).sort(),
          }));
        return {
          chave,
          rotulo: rotuloJanela(chave, modo),
          unidades,
          pacientes: itens.length,
          passageiros: itens.reduce((s, r) => s + lugaresDeAgendamento(r), 0),
          ambulancia: itens.filter((r) => getRestricaoVeiculo(r) === "ambulancia").length,
          prioridade: itens.filter((r) => restricaoEhPrioridade(getRestricaoVeiculo(r))).length,
          maqueiro: itens.filter(temMaqueiro).length,
          cuidados: itens.filter(temCuidadosEspeciais).length,
          veiculos: Array.from(new Set(itens.map(nomeVeiculo).filter(Boolean) as string[])),
        };
      });

    const minutos = lista.map((r) => minutosDe(r.horario_procedimento)).filter((v): v is number => v !== null);
    const propostasMun = propostas.filter((p) => normalizar(p.municipio) === normalizar(municipio));

    saida.push({
      municipio,
      horarios,
      pacientes: lista.length,
      acompanhantes: lista.reduce((s, r) => s + getAcompanhantes(r).length, 0),
      passageiros: lista.reduce((s, r) => s + lugaresDeAgendamento(r), 0),
      unidades: new Set(lista.map((r) => normalizar(r.unidade_destino))).size,
      menorHorario: minutos.length ? fmtMin(Math.min(...minutos)) : "—",
      maiorHorario: minutos.length ? fmtMin(Math.max(...minutos)) : "—",
      comVeiculo: lista.filter((r) => r.veiculo_id || r.veiculo_placa).length,
      semVeiculo: lista.filter((r) => !(r.veiculo_id || r.veiculo_placa)).length,
      ambulancia: lista.filter((r) => getRestricaoVeiculo(r) === "ambulancia").length,
      prioridade: lista.filter((r) => restricaoEhPrioridade(getRestricaoVeiculo(r))).length,
      maqueiro: lista.filter(temMaqueiro).length,
      cuidados: lista.filter(temCuidadosEspeciais).length,
      veiculosEstimados: propostasMun.length,
      motoristasEstimados: propostasMun.length,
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
// Estimativa de veículos — estratégia determinística
// ------------------------------------------------------------------

export type ClasseNecessidade = "ambulancia" | "passeio_ou_ambulancia" | "prioridade_passeio" | "livre";

export const CLASSE_LABEL: Record<ClasseNecessidade, string> = {
  ambulancia: "Ambulância (obrigatória)",
  passeio_ou_ambulancia: "Carro de passeio ou ambulância (obrigatória)",
  prioridade_passeio: "Carro de passeio prioritário (recomendado)",
  livre: "Veículo sem restrição específica",
};

function classeDe(r: Agendamento): ClasseNecessidade {
  const rest = getRestricaoVeiculo(r);
  if (rest === "ambulancia") return "ambulancia";
  if (rest === "carro_passeio_ou_ambulancia") return "passeio_ou_ambulancia";
  if (restricaoEhPrioridade(rest)) return "prioridade_passeio";
  return "livre";
}

function restricaoDaClasse(c: ClasseNecessidade): RestricaoVeiculo {
  if (c === "ambulancia") return "ambulancia";
  if (c === "passeio_ou_ambulancia") return "carro_passeio_ou_ambulancia";
  return "sem_restricao";
}

export type PropostaTransporte = {
  id: string;
  codigo: string;
  municipio: string;
  classe: ClasseNecessidade;
  janela: string;
  janelaRotulo: string;
  unidades: { unidade: string; horarios: string[]; pacientes: number; passageiros: number }[];
  pacientes: Agendamento[];
  qtdPacientes: number;
  acompanhantes: number;
  passageiros: number;
  atendimentoInicio: string;
  atendimentoFim: string;
  saidaSugerida: string | null;
  retornoInformado: string | null;
  veiculoDefinido: { id: string | null; nome: string; placa: string | null; capacidade: number | null } | null;
  veiculoRecomendado: Veiculo | null;
  capacidadeNecessaria: number;
  motoristaDefinido: { id: string | null; nome: string } | null;
  maqueiro: number;
  cuidados: number;
  prioridade: number;
  prioridadeAtendida: boolean | null;
  pendencias: string[];
  janelaOperacionalPendente: boolean;
  inicioOperacional: number | null;
  fimOperacional: number | null;
};

type Janela = { inicio: number; fim: number };

function janelaDeProposta(pacientes: Agendamento[]): { j: Janela | null; pendente: boolean } {
  const saidas = pacientes.map((r) => minutosDe(r.horario_saida)).filter((v): v is number => v !== null);
  const retornos = pacientes.map((r) => minutosDe(r.horario_retorno_previsto)).filter((v): v is number => v !== null);
  if (saidas.length > 0 && retornos.length > 0) {
    return { j: { inicio: Math.min(...saidas), fim: Math.max(...retornos) }, pendente: false };
  }
  return { j: null, pendente: true };
}

function sobrepoem(a: Janela, b: Janela): boolean {
  return a.inicio < b.fim && b.inicio < a.fim;
}

/**
 * Gera a proposta preliminar de transportes.
 *
 * Ordem determinística:
 *  1. ambulância obrigatória;
 *  2. carro de passeio ou ambulância;
 *  3. prioridade de carro de passeio;
 *  4. demais passageiros.
 * Dentro de cada classe: município → janela de horário. Escolhe entre os
 * veículos ativos compatíveis o de MENOR capacidade suficiente, sem
 * ultrapassar capacidade e sem reutilizar veículo em períodos sobrepostos.
 */
export function estimarTransportes(
  rows: Agendamento[],
  veiculos: Veiculo[],
  modo: ModoJanela,
): { propostas: PropostaTransporte[]; naoAlocados: { row: Agendamento; motivo: string }[] } {
  const ativos = veiculos.filter((v) => v.ativo);
  const ordemClasses: ClasseNecessidade[] = ["ambulancia", "passeio_ou_ambulancia", "prioridade_passeio", "livre"];
  const propostas: PropostaTransporte[] = [];
  const naoAlocados: { row: Agendamento; motivo: string }[] = [];
  const ocupacaoVeiculo = new Map<string, Janela[]>();

  function veiculoLivre(v: Veiculo, j: Janela | null): boolean {
    if (!j) return true;
    const usos = ocupacaoVeiculo.get(v.id) ?? [];
    return !usos.some((u) => sobrepoem(u, j));
  }
  function reservar(v: Veiculo, j: Janela | null) {
    if (!j) return;
    const usos = ocupacaoVeiculo.get(v.id) ?? [];
    usos.push(j);
    ocupacaoVeiculo.set(v.id, usos);
  }

  let seq = 0;

  function montar(
    municipio: string,
    classe: ClasseNecessidade,
    janelaChave: string,
    pacientes: Agendamento[],
    veiculoRow: Agendamento | null,
  ): PropostaTransporte {
    seq++;
    const passageiros = pacientes.reduce((s, r) => s + lugaresDeAgendamento(r), 0);
    const acompanhantes = pacientes.reduce((s, r) => s + getAcompanhantes(r).length, 0);
    const minutos = pacientes.map((r) => minutosDe(r.horario_procedimento)).filter((v): v is number => v !== null);
    const { j, pendente } = janelaDeProposta(pacientes);

    const porUnidade = new Map<string, Agendamento[]>();
    for (const r of pacientes) {
      const u = r.unidade_destino || "—";
      const arr = porUnidade.get(u) ?? [];
      arr.push(r);
      porUnidade.set(u, arr);
    }
    // Sequência das paradas ordenada pelos horários dos pacientes.
    const unidades = [...porUnidade.entries()]
      .map(([unidade, itens]) => ({
        unidade,
        horarios: Array.from(new Set(itens.map((r) => hhmm(r.horario_procedimento) || "—"))).sort(),
        pacientes: itens.length,
        passageiros: itens.reduce((s, r) => s + lugaresDeAgendamento(r), 0),
        ord: Math.min(...itens.map((r) => minutosDe(r.horario_procedimento) ?? 9999)),
      }))
      .sort((a, b) => a.ord - b.ord || a.unidade.localeCompare(b.unidade, "pt-BR"))
      .map(({ unidade, horarios, pacientes: p, passageiros: px }) => ({ unidade, horarios, pacientes: p, passageiros: px }));

    const definido = veiculoRow
      ? {
          id: veiculoRow.veiculo_id ?? null,
          nome: veiculoRow.veiculo ?? "Veículo atribuído",
          placa: veiculoRow.veiculo_placa ?? null,
          capacidade: ativos.find((v) => v.id === veiculoRow.veiculo_id)?.capacidade ?? null,
        }
      : null;

    const motoristaRow = pacientes.find((r) => r.motorista_id || r.motorista_nome);
    const motoristaDefinido = motoristaRow
      ? { id: motoristaRow.motorista_id ?? null, nome: motoristaRow.motorista_nome ?? "Motorista atribuído" }
      : null;

    const tipoDefinido = definido?.id ? ativos.find((v) => v.id === definido.id)?.tipo : undefined;
    const prioridade = pacientes.filter((r) => restricaoEhPrioridade(getRestricaoVeiculo(r))).length;

    const saidas = pacientes.map((r) => hhmm(r.horario_saida)).filter(Boolean);
    const retornos = pacientes.map((r) => hhmm(r.horario_retorno_previsto)).filter(Boolean);

    const pendencias: string[] = [];
    if (!definido) pendencias.push("Veículo não definido");
    if (!motoristaDefinido) pendencias.push("Motorista não definido");
    if (saidas.length === 0) pendencias.push("Saída ainda não definida");
    if (retornos.length === 0) pendencias.push("Retorno ainda não definido");
    if (pacientes.some((r) => !(r.local_saida ?? "").trim())) pendencias.push("Local de embarque não informado");
    if (pacientes.some(temAcompanhantePendente)) pendencias.push("Acompanhante pendente de identificação");
    if (definido?.capacidade != null && passageiros > definido.capacidade) {
      pendencias.push(`Capacidade excedida em ${passageiros - definido.capacidade} lugar(es)`);
    }

    return {
      id: `p-${seq}`,
      codigo: `TRANSPORTE ${String(seq).padStart(2, "0")}`,
      municipio,
      classe,
      janela: janelaChave,
      janelaRotulo: rotuloJanela(janelaChave, modo),
      unidades,
      pacientes,
      qtdPacientes: pacientes.length,
      acompanhantes,
      passageiros,
      atendimentoInicio: minutos.length ? fmtMin(Math.min(...minutos)) : "—",
      atendimentoFim: minutos.length ? fmtMin(Math.max(...minutos)) : "—",
      saidaSugerida: saidas.length ? saidas.sort()[0] : null,
      retornoInformado: retornos.length ? retornos.sort().slice(-1)[0] : null,
      veiculoDefinido: definido,
      veiculoRecomendado: null,
      capacidadeNecessaria: passageiros,
      motoristaDefinido,
      maqueiro: pacientes.filter(temMaqueiro).length,
      cuidados: pacientes.filter(temCuidadosEspeciais).length,
      prioridade,
      prioridadeAtendida: prioridade === 0 ? null : tipoDefinido ? isCarroPasseio(tipoDefinido) : null,
      pendencias,
      janelaOperacionalPendente: pendente,
      inicioOperacional: j?.inicio ?? null,
      fimOperacional: j?.fim ?? null,
    };
  }

  for (const classe of ordemClasses) {
    const daClasse = rows.filter((r) => classeDe(r) === classe);
    if (daClasse.length === 0) continue;

    const porMunicipio = new Map<string, Agendamento[]>();
    for (const r of daClasse) {
      const k = r.municipio_destino || "—";
      const arr = porMunicipio.get(k) ?? [];
      arr.push(r);
      porMunicipio.set(k, arr);
    }

    const municipiosOrdenados = [...porMunicipio.keys()].sort((a, b) =>
      prioridadeMunicipio(a) - prioridadeMunicipio(b) || a.localeCompare(b, "pt-BR"));

    for (const municipio of municipiosOrdenados) {
      const lista = porMunicipio.get(municipio)!;
      const porJanela = new Map<string, Agendamento[]>();
      for (const r of lista) {
        const k = chaveJanela(r.horario_procedimento, modo);
        const arr = porJanela.get(k) ?? [];
        arr.push(r);
        porJanela.set(k, arr);
      }

      for (const janelaChave of [...porJanela.keys()].sort()) {
        const itens = porJanela.get(janelaChave)!;

        // 1) Agendamentos que JÁ possuem veículo formam propostas próprias.
        const comVeiculo = new Map<string, Agendamento[]>();
        const semVeiculo: Agendamento[] = [];
        for (const r of itens) {
          const chave = r.veiculo_id ?? (r.veiculo_placa ? `placa:${r.veiculo_placa}` : null);
          if (chave) {
            const arr = comVeiculo.get(chave) ?? [];
            arr.push(r);
            comVeiculo.set(chave, arr);
          } else semVeiculo.push(r);
        }
        for (const [, grupo] of comVeiculo) {
          const p = montar(municipio, classe, janelaChave, grupo, grupo[0]);
          const vAtivo = ativos.find((v) => v.id === grupo[0].veiculo_id);
          if (vAtivo) {
            const j = p.inicioOperacional !== null && p.fimOperacional !== null
              ? { inicio: p.inicioOperacional, fim: p.fimOperacional } : null;
            reservar(vAtivo, j);
          }
          propostas.push(p);
        }

        // 2) Restantes: empacotar em veículos compatíveis.
        const restricaoClasse = restricaoDaClasse(classe);
        const compativeis = ativos.filter((v) => {
          if (classe === "prioridade_passeio") return true; // preferência, não obrigação
          return veiculoCompativelComRestricao(v.tipo, restricaoClasse);
        });
        if (compativeis.length === 0 && semVeiculo.length > 0) {
          for (const r of semVeiculo) {
            naoAlocados.push({
              row: r,
              motivo: classe === "ambulancia"
                ? "Ambulância indisponível na frota ativa"
                : "Nenhum veículo ativo compatível com a necessidade",
            });
          }
          continue;
        }

        const fila = [...semVeiculo].sort((a, b) => lugaresDeAgendamento(b) - lugaresDeAgendamento(a));
        while (fila.length > 0) {
          const grupo: Agendamento[] = [];
          let pax = 0;
          // Janela preliminar do grupo (só para reserva de veículo).
          const tentativa = [fila[0]];
          const { j: jTent } = janelaDeProposta(tentativa);

          const ordenados = [...compativeis].sort((a, b) => a.capacidade - b.capacidade);
          const preferenciaPasseio = classe === "prioridade_passeio"
            ? ordenados.filter((v) => isCarroPasseio(v.tipo))
            : [];
          const candidatos = [...preferenciaPasseio, ...ordenados.filter((v) => !preferenciaPasseio.includes(v))];

          const paxTotal = fila.reduce((s, r) => s + lugaresDeAgendamento(r), 0);
          let escolhido =
            candidatos.find((v) => veiculoLivre(v, jTent) && v.capacidade >= paxTotal) ??
            candidatos.find((v) => veiculoLivre(v, jTent) && v.capacidade >= lugaresDeAgendamento(fila[0])) ??
            null;

          if (!escolhido) {
            const r = fila.shift()!;
            naoAlocados.push({
              row: r,
              motivo: "Capacidade indisponível entre os veículos compatíveis no período",
            });
            continue;
          }

          for (let i = 0; i < fila.length; ) {
            const cand = fila[i];
            const custo = lugaresDeAgendamento(cand);
            if (pax + custo <= escolhido.capacidade) {
              grupo.push(cand);
              pax += custo;
              fila.splice(i, 1);
            } else i++;
          }
          if (grupo.length === 0) {
            const r = fila.shift()!;
            naoAlocados.push({ row: r, motivo: "Passageiros excedem a capacidade de qualquer veículo compatível" });
            continue;
          }

          const p = montar(municipio, classe, janelaChave, grupo, null);
          p.veiculoRecomendado = escolhido;
          if (classe === "prioridade_passeio") {
            p.prioridadeAtendida = isCarroPasseio(escolhido.tipo);
          }
          const j = p.inicioOperacional !== null && p.fimOperacional !== null
            ? { inicio: p.inicioOperacional, fim: p.fimOperacional } : null;
          reservar(escolhido, j);
          propostas.push(p);
        }
      }
    }
  }

  // Renumera na ordem final (município prioritário → janela).
  propostas.sort((a, b) =>
    prioridadeMunicipio(a.municipio) - prioridadeMunicipio(b.municipio) ||
    a.municipio.localeCompare(b.municipio, "pt-BR") ||
    a.janela.localeCompare(b.janela));
  propostas.forEach((p, i) => { p.codigo = `TRANSPORTE ${String(i + 1).padStart(2, "0")}`; });

  return { propostas, naoAlocados };
}

// ------------------------------------------------------------------
// Necessidades da frota
// ------------------------------------------------------------------

export type LinhaFrota = {
  classe: ClasseNecessidade;
  label: string;
  necessarios: number;
  disponiveis: number;
  pendentes: number;
  recomendacao: boolean;
};

export function calcularNecessidadesFrota(propostas: PropostaTransporte[]): LinhaFrota[] {
  const classes: ClasseNecessidade[] = ["ambulancia", "passeio_ou_ambulancia", "prioridade_passeio", "livre"];
  return classes
    .map((classe) => {
      const daClasse = propostas.filter((p) => p.classe === classe);
      const disponiveis = daClasse.filter((p) => !!p.veiculoDefinido).length;
      return {
        classe,
        label: CLASSE_LABEL[classe],
        necessarios: daClasse.length,
        disponiveis,
        pendentes: daClasse.length - disponiveis,
        recomendacao: classe === "prioridade_passeio",
      };
    })
    .filter((l) => l.necessarios > 0);
}

// ------------------------------------------------------------------
// Motoristas
// ------------------------------------------------------------------

export type PeriodoMotoristas = {
  periodo: string;
  veiculosSimultaneos: number;
  motoristasDefinidos: number;
  motoristasPendentes: number;
  pendenteHorario: number;
};

export type ResumoMotoristas = {
  veiculosNoDia: number;
  picoSimultaneo: number;
  motoristasNecessarios: number;
  motoristasDefinidos: number;
  motoristasPendentes: number;
  periodos: PeriodoMotoristas[];
  semJanela: number;
};

const BLOCOS: [string, number, number][] = [
  ["03:00–08:00", 180, 480],
  ["08:00–12:00", 480, 720],
  ["12:00–18:00", 720, 1080],
  ["18:00–24:00", 1080, 1440],
];

export function calcularMotoristas(propostas: PropostaTransporte[]): ResumoMotoristas {
  const comJanela = propostas.filter((p) => p.inicioOperacional !== null && p.fimOperacional !== null);
  const semJanela = propostas.length - comJanela.length;

  // Pico de simultaneidade por varredura de eventos.
  const eventos: [number, number][] = [];
  for (const p of comJanela) {
    eventos.push([p.inicioOperacional!, 1]);
    eventos.push([p.fimOperacional!, -1]);
  }
  eventos.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  let atual = 0, pico = 0;
  for (const [, d] of eventos) { atual += d; if (atual > pico) pico = atual; }

  const periodos: PeriodoMotoristas[] = BLOCOS.map(([periodo, ini, fim]) => {
    const noBloco = comJanela.filter((p) => p.inicioOperacional! < fim && ini < p.fimOperacional!);
    const definidos = noBloco.filter((p) => !!p.motoristaDefinido).length;
    return {
      periodo,
      veiculosSimultaneos: noBloco.length,
      motoristasDefinidos: definidos,
      motoristasPendentes: noBloco.length - definidos,
      pendenteHorario: 0,
    };
  }).filter((b) => b.veiculosSimultaneos > 0);

  if (semJanela > 0) {
    periodos.push({
      periodo: "Horário operacional pendente",
      veiculosSimultaneos: semJanela,
      motoristasDefinidos: propostas.filter((p) => p.inicioOperacional === null && p.motoristaDefinido).length,
      motoristasPendentes: propostas.filter((p) => p.inicioOperacional === null && !p.motoristaDefinido).length,
      pendenteHorario: semJanela,
    });
  }

  const definidosTotal = propostas.filter((p) => !!p.motoristaDefinido).length;
  const necessarios = Math.max(pico, semJanela > 0 ? pico + semJanela : pico);

  return {
    veiculosNoDia: propostas.length,
    picoSimultaneo: pico,
    motoristasNecessarios: necessarios,
    motoristasDefinidos: definidosTotal,
    motoristasPendentes: Math.max(0, propostas.length - definidosTotal),
    periodos,
    semJanela,
  };
}

// ------------------------------------------------------------------
// Atenções operacionais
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
// Pendências
// ------------------------------------------------------------------

export type Severidade = "Crítica" | "Atenção" | "Informação";

export type Pendencia = {
  severidade: Severidade;
  titulo: string;
  quantidade: number;
  detalhe: string;
};

export function listarPendencias(
  rows: Agendamento[],
  propostas: PropostaTransporte[],
  naoAlocados: { row: Agendamento; motivo: string }[],
  veiculos: Veiculo[],
): Pendencia[] {
  const p: Pendencia[] = [];
  const push = (severidade: Severidade, titulo: string, quantidade: number, detalhe: string) => {
    if (quantidade > 0) p.push({ severidade, titulo, quantidade, detalhe });
  };

  const veiculosPorId = new Map(veiculos.map((v) => [v.id, v]));

  push("Crítica", "Pacientes sem veículo", rows.filter((r) => !(r.veiculo_id || r.veiculo_placa)).length,
    "Necessário definir transporte antes de concluir a escala.");
  push("Crítica", "Pacientes sem motorista", rows.filter((r) => !(r.motorista_id || r.motorista_nome)).length,
    "Motorista pendente de definição.");
  push("Crítica", "Transporte incompatível com a restrição",
    rows.filter((r) => {
      const v = r.veiculo_id ? veiculosPorId.get(r.veiculo_id) : undefined;
      return !!v && veiculoBloqueadoPorRestricao(v.tipo, getRestricaoVeiculo(r));
    }).length,
    "Veículo atribuído não atende à restrição obrigatória.");
  push("Crítica", "Capacidade excedida",
    propostas.filter((p2) => p2.pendencias.some((x) => x.startsWith("Capacidade excedida"))).length,
    "Propostas com passageiros acima da capacidade do veículo atribuído.");
  push("Crítica", "Necessidade sem veículo compatível na frota ativa",
    naoAlocados.filter((n) => n.motivo.includes("indisponível") || n.motivo.includes("compatível")).length,
    "Não há veículo ativo compatível para atender a necessidade.");

  push("Atenção", "Horários de saída não definidos", rows.filter((r) => !hhmm(r.horario_saida)).length,
    "Sem saída definida o agrupamento usa apenas o horário do atendimento.");
  push("Atenção", "Horários de retorno não definidos", rows.filter((r) => !hhmm(r.horario_retorno_previsto)).length,
    "Impede o cálculo preciso de simultaneidade de motoristas.");
  push("Atenção", "Acompanhante pendente de identificação",
    rows.filter((r) => getStatusIdentificacaoAcompanhantes(r).pendentes > 0).length,
    "Confirmar identificação antes do embarque.");
  push("Atenção", "Cuidados especiais a revisar", rows.filter(temCuidadosEspeciais).length,
    "Revisar as observações de transporte antes de definir o veículo.");
  push("Atenção", "Prioridade de carro de passeio não atendida",
    propostas.filter((x) => x.prioridadeAtendida === false).length,
    "Recomendação operacional; exige ciência da Logística.");

  push("Informação", "Local de embarque não informado", rows.filter((r) => !(r.local_saida ?? "").trim()).length,
    "Informar o ponto de encontro dos pacientes.");
  push("Informação", "Pacientes com maqueiro", rows.filter(temMaqueiro).length,
    "Garantir equipe e veículo adequados.");

  const ordem: Record<Severidade, number> = { "Crítica": 0, "Atenção": 1, "Informação": 2 };
  return p.sort((a, b) => ordem[a.severidade] - ordem[b.severidade] || b.quantidade - a.quantidade);
}
