import { Fragment, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  X, FileDown, Download, Printer, Truck, Users, MapPin, Clock, ChevronDown, ChevronRight, Layers,
} from "lucide-react";
import { listarAgendamentos, getAcompanhantes } from "@/lib/agendamentos";
import { listarVeiculos, getRestricaoVeiculo, RESTRICAO_VEICULO_LABEL, lugaresDeAgendamento, type RestricaoVeiculo } from "@/lib/veiculos";
import {
  aplicarFiltrosApoio, agruparHierarquia, calcularIndicadores, calcularSituacaoLogistica,
  resumirNecessidadesVeiculo, listarAtencoes, listarPendencias, condicoesDoGrupo,
  narrativaMunicipio, frasesCategorias,
  hhmm, horarioOuNaoDefinido, FILTROS_APOIO_PADRAO,
  type FiltrosApoio, type ModoJanela, type Severidade,
} from "@/lib/apoioLogistico";
import {
  agruparPorBlocoETurno, aplicarFiltrosBloco, blocosDisponiveis, municipiosDoBloco,
  obterEstiloLinhaOperacional, LEGENDA_LINHAS, AVISO_BLOCO_COMPARTILHADO, TURNOS,
  FILTROS_BLOCO_PADRAO, type FiltrosBloco, type GrupoAtencao, type TurnoId,
} from "@/lib/blocosLogisticos";
import { exportarApoioExcel, exportarApoioPDF } from "@/lib/apoioLogisticoExport";
import { AlertasBadges } from "@/components/AlertasBadges";


type Props = {
  dataInicial?: string;
  selecionados?: string[];
  onClose: () => void;
};

const inputCls = "h-9 rounded-md border bg-background px-2 text-xs";
const chip = "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px]";

const SEV_CLS: Record<Severidade, string> = {
  "Crítica": "bg-destructive/15 text-destructive border-destructive/40",
  "Atenção": "bg-warning/15 text-warning border-warning/40",
  "Informação": "bg-muted text-muted-foreground border-border",
};

/**
 * Relatório de Apoio Logístico — SOMENTE LEITURA e SOMENTE INFORMATIVO.
 * Não sugere viagens, não agrupa pacientes em veículos, não estima frota
 * nem motoristas. Toda organização continua manual, nos fluxos existentes.
 */
export function RelatorioApoioLogisticoDialog({ dataInicial, selecionados = [], onClose }: Props) {
  const { data: todos = [] } = useQuery({ queryKey: ["agendamentos"], queryFn: listarAgendamentos });
  const { data: veiculos = [] } = useQuery({ queryKey: ["veiculos"], queryFn: listarVeiculos });

  const temSelecao = selecionados.length > 0;
  const [escopo, setEscopo] = useState<"todos" | "selecionados">(temSelecao ? "selecionados" : "todos");
  const [modo, setModo] = useState<ModoJanela>("exato");
  const [f, setF] = useState<FiltrosApoio>({ ...FILTROS_APOIO_PADRAO, data: dataInicial ?? "" });
  const [fb, setFb] = useState<FiltrosBloco>({ ...FILTROS_BLOCO_PADRAO });
  const [expandidos, setExpandidos] = useState<Set<string>>(new Set());
  const [atencaoAberta, setAtencaoAberta] = useState<Set<string>>(new Set());
  const [pacienteAberto, setPacienteAberto] = useState<Set<string>>(new Set());
  const [incluirPacientes, setIncluirPacientes] = useState(true);


  const toggle = (setter: typeof setExpandidos) => (k: string) =>
    setter((p) => {
      const n = new Set(p);
      if (n.has(k)) n.delete(k); else n.add(k);
      return n;
    });
  const toggleBloco = toggle(setExpandidos);
  const toggleAtencao = toggle(setAtencaoAberta);
  const togglePaciente = toggle(setPacienteAberto);


  const base = useMemo(() => {
    const ativos = todos.filter((r) => r.status !== "Cancelado");
    if (escopo === "selecionados" && temSelecao) {
      const set = new Set(selecionados);
      return ativos.filter((r) => set.has(r.id));
    }
    return ativos;
  }, [todos, escopo, selecionados, temSelecao]);

  const rows = useMemo(
    () => aplicarFiltrosBloco(aplicarFiltrosApoio(base, f), fb),
    [base, f, fb],
  );

  const indicadores = useMemo(() => calcularIndicadores(rows), [rows]);
  const grupos = useMemo(() => agruparHierarquia(rows, modo), [rows, modo]);
  const blocos = useMemo(() => agruparPorBlocoETurno(rows), [rows]);
  const necessidades = useMemo(() => resumirNecessidadesVeiculo(rows), [rows]);
  const veiculosPorId = useMemo(() => new Map(veiculos.map((v) => [v.id, v])), [veiculos]);
  const atencoes = useMemo(() => listarAtencoes(rows, veiculosPorId), [rows, veiculosPorId]);
  const situacao = useMemo(() => calcularSituacaoLogistica(rows, veiculos), [rows, veiculos]);
  const pendencias = useMemo(() => listarPendencias(rows, veiculos), [rows, veiculos]);

  const blocosDisp = useMemo(() => blocosDisponiveis(base), [base]);

  /** Ao selecionar um bloco, o filtro de município mostra somente os daquele bloco. */
  const municipiosDisp = useMemo(() => {
    if (fb.bloco) return municipiosDoBloco(base, fb.bloco);
    return Array.from(new Set(base.map((r) => r.municipio_destino).filter(Boolean))).sort();
  }, [base, fb.bloco]);

  const filtrosResumo = useMemo(() => {
    const p: string[] = [];
    if (fb.bloco) p.push(`Bloco: ${blocosDisp.find((b) => b.id === fb.bloco)?.nome ?? fb.bloco}`);
    if (fb.turno) p.push(`Turno: ${TURNOS.find((t) => t.id === fb.turno)?.nome ?? fb.turno}`);
    if (fb.atencao) p.push(fb.atencao === "atencao" ? "Somente atenção especial" : "Somente sem atenção especial");
    if (fb.condicaoVeiculo) p.push(`Critério de veículo: ${RESTRICAO_VEICULO_LABEL[fb.condicaoVeiculo]}`);
    if (fb.comorbidade) p.push(`Comorbidade/cuidado: ${fb.comorbidade}`);
    if (f.municipio) p.push(`Município: ${f.municipio}`);
    if (f.unidade) p.push(`Unidade: ${f.unidade}`);
    if (f.paciente) p.push(`Paciente: ${f.paciente}`);
    if (f.procedimento) p.push(`Procedimento: ${f.procedimento}`);
    if (f.horaInicio || f.horaFim) p.push(`Horário: ${f.horaInicio || "00:00"}–${f.horaFim || "23:59"}`);
    if (f.tipoTransporte) p.push(`Transporte: ${f.tipoTransporte}`);
    if (f.status) p.push(`Status: ${f.status}`);
    if (f.veiculo) p.push(f.veiculo === "com" ? "Com veículo" : "Sem veículo");
    if (f.motorista) p.push(f.motorista === "com" ? "Com motorista" : "Sem motorista");
    if (f.maqueiro) p.push(`Maqueiro: ${f.maqueiro}`);
    if (f.cuidados) p.push(`Cuidados: ${f.cuidados}`);
    if (f.ambulancia) p.push(`Ambulância: ${f.ambulancia}`);
    if (f.prioridadePasseio) p.push(`Prioridade passeio: ${f.prioridadePasseio}`);
    if (f.passageiros) p.push(`Passageiros: ${f.passageiros}`);
    p.push(`Visualização de horário: ${modo === "exato" ? "horário exato" : `janela de ${modo} min`}`);
    return p.join(" · ");
  }, [f, fb, modo, blocosDisp]);

  const escopoLabel = escopo === "selecionados"
    ? `Somente selecionados (${selecionados.length})`
    : "Todos da data";

  function pacote() {
    return {
      dataISO: f.data,
      escopo: escopoLabel,
      filtrosResumo,
      rows, indicadores, grupos, blocos, necessidades, situacao, atencoes, pendencias,
      incluirPacientes,
    };
  }


  const set = <K extends keyof FiltrosApoio>(k: K, v: FiltrosApoio[K]) => setF((p) => ({ ...p, [k]: v }));

  const kpis: [string, number][] = [
    ["Agendamentos", indicadores.agendamentos],
    ["Pacientes", indicadores.pacientes],
    ["Acompanhantes", indicadores.acompanhantes],
    ["Passageiros", indicadores.passageiros],
    ["Municípios", indicadores.municipios],
    ["Unidades", indicadores.unidades],
    ["Com veículo", indicadores.comVeiculo],
    ["Sem veículo", indicadores.semVeiculo],
    ["Com motorista", indicadores.comMotorista],
    ["Sem motorista", indicadores.semMotorista],
    ["Passageiros — ambulância obrigatória", indicadores.categorias.ambulancia.passageiros],
    ["Passageiros — passeio ou ambulância", indicadores.categorias.passeioOuAmbulancia.passageiros],
    ["Passageiros — prioridade de passeio", indicadores.categorias.prioridadePasseio.passageiros],
    ["Passageiros — sem restrição específica", indicadores.categorias.semRestricao.passageiros],
    ["Pacientes com maqueiro", indicadores.comMaqueiro],
    ["Pacientes com comorbidades", indicadores.comComorbidade],
    ["Pacientes com cuidados especiais", indicadores.comCuidados],
  ];

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 overflow-y-auto">
      <div className="w-full max-w-[1200px] rounded-xl border bg-card shadow-xl my-4">
        <div className="flex items-center justify-between border-b p-4 sticky top-0 bg-card z-10 rounded-t-xl">
          <div>
            <h2 className="text-base font-bold flex items-center gap-2">
              <Truck className="h-4 w-4 text-primary" /> Relatório de apoio logístico
            </h2>
            <p className="text-xs text-muted-foreground">
              Visão da demanda do dia · somente leitura · nenhum agendamento é alterado e nenhuma viagem é sugerida.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <label className="hidden md:inline-flex items-center gap-1 text-[11px] text-muted-foreground">
              <input type="checkbox" checked={incluirPacientes} onChange={(e) => setIncluirPacientes(e.target.checked)} />
              Lista de pacientes
            </label>
            <button onClick={() => exportarApoioPDF(pacote())} className="inline-flex items-center gap-1 h-9 px-3 rounded-md border text-xs font-semibold hover:bg-muted">
              <FileDown className="h-3.5 w-3.5" /> PDF
            </button>
            <button onClick={() => exportarApoioExcel(pacote())} className="inline-flex items-center gap-1 h-9 px-3 rounded-md bg-success text-success-foreground text-xs font-semibold hover:opacity-90">
              <Download className="h-3.5 w-3.5" /> Excel
            </button>
            <button onClick={() => window.print()} className="inline-flex items-center gap-1 h-9 px-3 rounded-md border text-xs font-semibold hover:bg-muted">
              <Printer className="h-3.5 w-3.5" /> Imprimir
            </button>
            <button onClick={onClose} className="h-9 w-9 inline-flex items-center justify-center rounded-md border hover:bg-muted">
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="p-4 space-y-5">
          {/* Escopo + filtros */}
          <div className="rounded-lg border bg-muted/30 p-3 space-y-3">
            <div className="flex flex-wrap items-center gap-3 text-xs">
              <span className="font-semibold">Conjunto analisado:</span>
              <label className="inline-flex items-center gap-1">
                <input type="radio" checked={escopo === "todos"} onChange={() => setEscopo("todos")} /> Todos da data
              </label>
              <label className={`inline-flex items-center gap-1 ${temSelecao ? "" : "opacity-50"}`}>
                <input type="radio" disabled={!temSelecao} checked={escopo === "selecionados"} onChange={() => setEscopo("selecionados")} />
                Somente selecionados ({selecionados.length})
              </label>
              <span className={chip}>{escopoLabel}</span>
              <span className="ml-auto flex items-center gap-2">
                Exibir horário:
                <select value={modo} onChange={(e) => setModo(e.target.value as ModoJanela)} className={inputCls}>
                  <option value="exato">Horário exato</option>
                  <option value="30">Faixa de 30 min</option>
                  <option value="60">Faixa de 60 min</option>
                </select>
              </span>
            </div>
            <div className="grid gap-2 md:grid-cols-4 lg:grid-cols-6">
              <input type="date" value={f.data} onChange={(e) => set("data", e.target.value)} className={inputCls} />
              <select value={f.municipio} onChange={(e) => set("municipio", e.target.value)} className={inputCls}>
                <option value="">Todos os municípios</option>
                {municipiosDisp.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
              <input placeholder="Unidade" value={f.unidade} onChange={(e) => set("unidade", e.target.value)} className={inputCls} />
              <input placeholder="Paciente" value={f.paciente} onChange={(e) => set("paciente", e.target.value)} className={inputCls} />
              <input placeholder="Procedimento" value={f.procedimento} onChange={(e) => set("procedimento", e.target.value)} className={inputCls} />
              <div className="flex gap-1">
                <input type="time" value={f.horaInicio} onChange={(e) => set("horaInicio", e.target.value)} className={`${inputCls} w-full`} />
                <input type="time" value={f.horaFim} onChange={(e) => set("horaFim", e.target.value)} className={`${inputCls} w-full`} />
              </div>
              <select value={f.tipoTransporte} onChange={(e) => set("tipoTransporte", e.target.value as FiltrosApoio["tipoTransporte"])} className={inputCls}>
                <option value="">Todo transporte</option>
                <option value="intermunicipal">Intermunicipal</option>
                <option value="municipal">Municipal</option>
                <option value="hemodialise">Hemodiálise</option>
              </select>
              <select value={f.status} onChange={(e) => set("status", e.target.value)} className={inputCls}>
                <option value="">Todos os status</option>
                {["Solicitado", "Aguardando logistica", "Veiculo definido", "Agendado", "Confirmado", "Realizado", "Faltou", "Sem contato"].map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
              <select value={f.veiculo} onChange={(e) => set("veiculo", e.target.value as FiltrosApoio["veiculo"])} className={inputCls}>
                <option value="">Veículo: todos</option>
                <option value="sem">Sem veículo</option>
                <option value="com">Com veículo</option>
              </select>
              <select value={f.motorista} onChange={(e) => set("motorista", e.target.value as FiltrosApoio["motorista"])} className={inputCls}>
                <option value="">Motorista: todos</option>
                <option value="sem">Sem motorista</option>
                <option value="com">Com motorista</option>
              </select>
              <select value={f.maqueiro} onChange={(e) => set("maqueiro", e.target.value as FiltrosApoio["maqueiro"])} className={inputCls}>
                <option value="">Maqueiro: todos</option>
                <option value="sim">Com maqueiro</option>
                <option value="nao">Sem maqueiro</option>
              </select>
              <select value={f.cuidados} onChange={(e) => set("cuidados", e.target.value as FiltrosApoio["cuidados"])} className={inputCls}>
                <option value="">Cuidados: todos</option>
                <option value="sim">Com cuidados especiais</option>
                <option value="nao">Sem cuidados</option>
              </select>
              <select value={f.ambulancia} onChange={(e) => set("ambulancia", e.target.value as FiltrosApoio["ambulancia"])} className={inputCls}>
                <option value="">Ambulância: todos</option>
                <option value="sim">Ambulância obrigatória</option>
                <option value="nao">Sem ambulância</option>
              </select>
              <select value={f.prioridadePasseio} onChange={(e) => set("prioridadePasseio", e.target.value as FiltrosApoio["prioridadePasseio"])} className={inputCls}>
                <option value="">Prioridade passeio: todos</option>
                <option value="sim">Com prioridade</option>
                <option value="nao">Sem prioridade</option>
              </select>
              <select value={f.passageiros} onChange={(e) => set("passageiros", e.target.value as FiltrosApoio["passageiros"])} className={inputCls}>
                <option value="">Passageiros: todos</option>
                <option value="1">1 passageiro</option>
                <option value="2">2 passageiros</option>
                <option value="3+">3 ou mais</option>
              </select>
              <select value={fb.bloco} onChange={(e) => { const v = e.target.value; setFb((p) => ({ ...p, bloco: v })); set("municipio", ""); }} className={inputCls}>
                <option value="">Todos os blocos logísticos</option>
                {blocosDisp.map((b) => <option key={b.id} value={b.id}>{b.nome}</option>)}
              </select>
              <select value={fb.turno} onChange={(e) => setFb((p) => ({ ...p, turno: e.target.value as "" | TurnoId }))} className={inputCls}>
                <option value="">Todos os turnos</option>
                {TURNOS.map((t) => <option key={t.id} value={t.id}>{t.nome}</option>)}
              </select>
              <select value={fb.atencao} onChange={(e) => setFb((p) => ({ ...p, atencao: e.target.value as "" | GrupoAtencao }))} className={inputCls}>
                <option value="">Atenção especial: todos</option>
                <option value="atencao">Somente com atenção especial</option>
                <option value="sem_atencao">Somente sem atenção especial</option>
              </select>
              <select value={fb.condicaoVeiculo} onChange={(e) => setFb((p) => ({ ...p, condicaoVeiculo: e.target.value as "" | RestricaoVeiculo }))} className={inputCls}>
                <option value="">Critério de veículo: todos</option>
                {(["ambulancia", "carro_passeio_ou_ambulancia", "carro_passeio", "sem_restricao"] as RestricaoVeiculo[]).map((r) => (
                  <option key={r} value={r}>{RESTRICAO_VEICULO_LABEL[r]}</option>
                ))}
              </select>
              <select value={fb.comorbidade} onChange={(e) => setFb((p) => ({ ...p, comorbidade: e.target.value as FiltrosBloco["comorbidade"] }))} className={inputCls}>
                <option value="">Comorbidade/cuidado: todos</option>
                <option value="sim">Com comorbidade ou cuidado</option>
                <option value="nao">Sem comorbidade ou cuidado</option>
              </select>
            </div>
          </div>

          {/* Legenda visual */}
          <section className="space-y-1">
            <h3 className="text-sm font-bold">Legenda visual</h3>
            <div className="flex flex-wrap gap-2 text-[11px]">
              {LEGENDA_LINHAS.map((l) => (
                <span key={l.condicao} className={`inline-flex items-center gap-1 rounded-md border px-2 py-1 ${l.classe}`}>
                  <strong className="font-mono">{l.simbolo}</strong> {l.rotulo}
                </span>
              ))}
            </div>
            <p className="text-[11px] text-muted-foreground">
              A leitura nunca depende só da cor: cada linha traz símbolo, borda lateral, badges e texto.
            </p>
          </section>


          {/* 1. Resumo geral da data */}
          <section className="space-y-2">
            <h3 className="text-sm font-bold">1. Resumo geral da data</h3>
            <div className="grid gap-2 md:grid-cols-4 lg:grid-cols-7 text-xs">
              {kpis.map(([label, valor]) => (
                <div key={label} className="rounded-lg border bg-card p-2">
                  <div className="text-lg font-bold leading-none">{valor}</div>
                  <div className="text-[11px] text-muted-foreground">{label}</div>
                </div>
              ))}
            </div>
            <p className="text-xs text-muted-foreground">
              {indicadores.pacientes} pacientes · {indicadores.acompanhantes} acompanhantes · {indicadores.passageiros} passageiros
              {" — "}{indicadores.municipios} municípios · {indicadores.unidades} unidades
              {" — "}{indicadores.comVeiculo} com veículo · {indicadores.semVeiculo} sem veículo
              {" — "}{indicadores.categorias.ambulancia.passageiros} passageiros com ambulância obrigatória ·{" "}
              {indicadores.categorias.prioridadePasseio.passageiros} passageiros com prioridade de passeio ·{" "}
              {indicadores.categorias.semRestricao.passageiros} passageiros sem restrição específica ·{" "}
              {indicadores.comMaqueiro} pacientes com maqueiro
            </p>
            {!indicadores.categorias.consistente && (
              <p className="rounded-md border border-destructive/40 bg-destructive/10 p-2 text-xs font-semibold text-destructive">
                Inconsistência de contagem: a soma das categorias de veículo ({indicadores.categorias.somaCategorias})
                é diferente do total de passageiros ({indicadores.passageiros}).
              </p>
            )}
            {indicadores.categorias.prioridadePasseio.passageiros > 0 && (
              <p className="rounded-md border border-alerta-prioridade bg-alerta-prioridade/15 p-2 text-xs font-semibold">
                Atenção: {indicadores.categorias.prioridadePasseio.passageiros} passageiros possuem prioridade para carro de passeio.
                <span className="block font-normal opacity-80">
                  A prioridade poderá ser revista pela Logística conforme disponibilidade e condições operacionais.
                </span>
              </p>
            )}
            {indicadores.categorias.ambulancia.passageiros > 0 && (
              <p className="rounded-md border border-destructive/40 bg-destructive/10 p-2 text-xs font-semibold text-destructive">
                {indicadores.categorias.ambulancia.passageiros} passageiros necessitam obrigatoriamente de ambulância.
              </p>
            )}
          </section>

          {/* 2. Blocos logísticos → turnos → condição especial → município */}
          <section className="space-y-3">
            <h3 className="text-sm font-bold flex items-center gap-2">
              <Layers className="h-4 w-4 text-primary" /> 2. Blocos logísticos, turnos e condições especiais
            </h3>
            <p className="text-xs text-muted-foreground">
              Agrupamento apenas para análise conjunta pela Logística. Nenhuma viagem é criada, nenhum veículo
              ou motorista é atribuído e não se afirma que os pacientes viajarão juntos.
            </p>
            {blocos.length === 0 && (
              <p className="text-xs text-muted-foreground">Nenhum agendamento no conjunto filtrado.</p>
            )}
            {blocos.map((b) => (
              <div key={b.bloco.id} className="rounded-lg border overflow-hidden">
                <div className="bg-muted/50 p-3">
                  <div className="font-bold text-sm uppercase flex flex-wrap items-center gap-2">
                    <MapPin className="h-4 w-4 text-primary" /> {b.bloco.nome}
                    <span className={chip}>
                      {b.bloco.tipo === "compartilhado" ? "Bloco compartilhado" : b.bloco.tipo === "individual" ? "Bloco individual" : "Sem classificação"}
                    </span>
                  </div>
                  <div className="text-xs font-semibold">
                    {b.pacientes} paciente(s) · {b.acompanhantes} acompanhante(s) · {b.passageiros} passageiro(s) · {b.totalMunicipios} município(s)
                  </div>
                  {b.bloco.tipo === "compartilhado" && (
                    <p className="mt-1 text-[11px] text-muted-foreground">{AVISO_BLOCO_COMPARTILHADO}</p>
                  )}
                  {b.bloco.tipo === "nao_definido" && (
                    <p className="mt-1 text-[11px] text-warning font-semibold">
                      Município de destino não classificado — não foi incluído automaticamente em nenhum bloco.
                    </p>
                  )}
                </div>

                <div className="divide-y">
                  {b.turnos.map((t) => (
                    <div key={t.id} className="p-3 space-y-3">
                      <div>
                        <div className="text-xs font-bold flex flex-wrap items-center gap-2">
                          <Clock className="h-3.5 w-3.5 text-primary" /> {t.turno.nome}
                          <span className="font-normal text-muted-foreground">
                            {t.pacientes} paciente(s) · {t.acompanhantes} acompanhante(s) · {t.passageiros} passageiro(s)
                            {" · "}{t.totalMunicipios} município(s) · {t.totalUnidades} unidade(s)
                            {" · "}atendimentos entre {t.primeiroHorario} e {t.ultimoHorario}
                          </span>
                        </div>
                        {t.turno.id === "nao_definido" && (
                          <p className="text-[11px] text-warning font-semibold">
                            Pendência informativa: horário do atendimento ausente ou inválido.
                          </p>
                        )}
                        <p className="mt-1 text-xs">{t.narrativa}</p>
                      </div>

                      <div className="grid gap-3 lg:grid-cols-2">
                        <div className="overflow-x-auto">
                          <table className="w-full text-xs border rounded-md overflow-hidden">
                            <thead className="bg-muted/40">
                              <tr>
                                <th className="text-left p-1.5">Município</th>
                                <th className="text-right p-1.5">Pacientes</th>
                                <th className="text-right p-1.5">Acompanhantes</th>
                                <th className="text-right p-1.5">Passageiros</th>
                                <th className="text-right p-1.5">Unidades</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y">
                              {t.municipios.map((m) => (
                                <tr key={m.municipio}>
                                  <td className="p-1.5 font-medium">{m.municipio}</td>
                                  <td className="p-1.5 text-right">{m.pacientes}</td>
                                  <td className="p-1.5 text-right">{m.acompanhantes}</td>
                                  <td className="p-1.5 text-right font-semibold">{m.passageiros}</td>
                                  <td className="p-1.5 text-right">{m.unidades}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>

                        <div className="overflow-x-auto">
                          <table className="w-full text-xs border rounded-md overflow-hidden">
                            <thead className="bg-muted/40">
                              <tr>
                                <th className="text-left p-1.5">Condição</th>
                                <th className="text-right p-1.5">Pacientes</th>
                                <th className="text-right p-1.5">Passageiros</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y">
                              {t.resumoCondicoes.map((l) => (
                                <tr key={l.condicao}>
                                  <td className="p-1.5">{l.condicao}</td>
                                  <td className="p-1.5 text-right font-semibold">{l.pacientes}</td>
                                  <td className="p-1.5 text-right">{l.passageiros === null ? "—" : l.passageiros}</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                          <p className="mt-1 text-[11px] text-muted-foreground">
                            Necessidades de veículo são exclusivas entre si. Maqueiro e comorbidade são indicadores
                            paralelos, contados por paciente.
                          </p>
                        </div>
                      </div>

                      {t.gruposCondicao.map((g) => (
                        <div key={g.grupo} className="space-y-1">
                          <div className="text-xs font-semibold">
                            {g.rotulo}
                            <span className="font-normal text-muted-foreground">
                              {" · "}{g.totalPacientes} paciente(s) · {g.passageiros} passageiro(s)
                            </span>
                          </div>
                          <ul className="space-y-1">
                            {g.pacientes.map((r) => {
                              const e = obterEstiloLinhaOperacional(r);
                              const aberto = pacienteAberto.has(`${t.id}|${r.id}`);
                              const acomp = getAcompanhantes(r).length;
                              return (
                                <li key={r.id} className={`rounded-md border pl-2 pr-2 py-1.5 ${e.classe}`}>
                                  <button
                                    onClick={() => togglePaciente(`${t.id}|${r.id}`)}
                                    className="w-full text-left text-xs flex flex-wrap items-center gap-2"
                                  >
                                    {aberto ? <ChevronDown className="h-3 w-3 shrink-0" /> : <ChevronRight className="h-3 w-3 shrink-0" />}
                                    <span className="font-mono font-bold">{e.simbolo}</span>
                                    <span className="font-semibold">{r.nome_paciente}</span>
                                    <span className="text-muted-foreground">
                                      {r.municipio_destino} · {r.unidade_destino} ·{" "}
                                      {hhmm(r.horario_procedimento) || "Horário não definido"} ·{" "}
                                      {lugaresDeAgendamento(r)} passageiro(s)
                                    </span>
                                    <span className="flex flex-wrap gap-1">
                                      {e.badges.map((x) => <span key={x} className={chip}>{x}</span>)}
                                      <span className={chip}>{e.rotulo}</span>
                                    </span>
                                  </button>
                                  {aberto && (
                                    <div className="mt-1 border-t pt-1 text-[11px] space-y-0.5">
                                      <div>Município: {r.municipio_destino} · Unidade: {r.unidade_destino}</div>
                                      <div>
                                        Atendimento: {hhmm(r.horario_procedimento) || "Não definido"} · Saída:{" "}
                                        {horarioOuNaoDefinido(r.horario_saida)} · Retorno:{" "}
                                        {horarioOuNaoDefinido(r.horario_retorno_previsto)}
                                      </div>
                                      <div>Quantidade de acompanhantes: {acomp} · Passageiros: {lugaresDeAgendamento(r)}</div>
                                      <div>Critério de veículo: {RESTRICAO_VEICULO_LABEL[getRestricaoVeiculo(r)]}</div>
                                      <div>Local de embarque: {r.local_saida || "Não informado"}</div>
                                      <div>
                                        Veículo atual: {[r.veiculo, r.veiculo_placa].filter(Boolean).join(" · ") || "Não definido"}
                                        {" · "}Motorista atual: {r.motorista_nome || "Não definido"}
                                      </div>
                                      <div className="flex flex-wrap items-center gap-1"><AlertasBadges row={r} /></div>
                                    </div>
                                  )}
                                </li>
                              );
                            })}
                          </ul>
                        </div>
                      ))}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </section>

          {/* 3. Demanda por município */}

          <section className="space-y-2">
            <h3 className="text-sm font-bold">2. Demanda por município</h3>
            <div className="overflow-x-auto">
              <table className="w-full text-xs border rounded-lg overflow-hidden">
                <thead className="bg-muted/50">
                  <tr>
                    <th className="text-left p-2">Município</th>
                    <th className="text-right p-2">Pacientes</th>
                    <th className="text-right p-2">Acompanhantes</th>
                    <th className="text-right p-2">Passageiros</th>
                    <th className="text-right p-2">Prioridade passeio</th>
                    <th className="text-right p-2">Ambulância</th>
                    <th className="text-right p-2">Passeio ou ambulância</th>
                    <th className="text-right p-2">Sem restrição</th>
                    <th className="text-right p-2">Unidades</th>
                    <th className="text-left p-2">Horários</th>
                    <th className="text-right p-2">Sem veículo</th>
                    <th className="text-left p-2">Condições especiais</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {grupos.map((g) => (
                    <tr key={g.municipio}>
                      <td className="p-2 font-semibold uppercase">{g.municipio}</td>
                      <td className="p-2 text-right">{g.pacientes}</td>
                      <td className="p-2 text-right">{g.acompanhantes}</td>
                      <td className="p-2 text-right font-semibold">{g.passageiros}</td>
                      <td className="p-2 text-right">{g.categorias.prioridadePasseio.passageiros}</td>
                      <td className="p-2 text-right">{g.categorias.ambulancia.passageiros}</td>
                      <td className="p-2 text-right">{g.categorias.passeioOuAmbulancia.passageiros}</td>
                      <td className="p-2 text-right">{g.categorias.semRestricao.passageiros}</td>
                      <td className="p-2 text-right">{g.unidades}</td>
                      <td className="p-2">{g.menorHorario}–{g.maiorHorario}</td>
                      <td className={`p-2 text-right ${g.semVeiculo > 0 ? "text-warning font-semibold" : ""}`}>{g.semVeiculo}</td>
                      <td className="p-2 text-muted-foreground">{condicoesDoGrupo(g).join(" · ") || "—"}</td>
                    </tr>
                  ))}
                  {grupos.length === 0 && (
                    <tr><td colSpan={13} className="p-2 text-muted-foreground">Nenhum agendamento no conjunto filtrado.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
            {grupos.some((g) => !g.categorias.consistente) && (
              <p className="rounded-md border border-destructive/40 bg-destructive/10 p-2 text-xs font-semibold text-destructive">
                Divergência de consistência em:{" "}
                {grupos.filter((g) => !g.categorias.consistente)
                  .map((g) => `${g.municipio} (${g.categorias.somaCategorias} ≠ ${g.passageiros})`).join(" · ")}
              </p>
            )}
            <p className="text-[11px] text-muted-foreground">
              As colunas de necessidade de veículo representam <strong>passageiros</strong> e são exclusivas entre si:
              a soma das quatro colunas é igual ao total de passageiros do município.
            </p>
          </section>

          {/* 3. Demanda por horário e unidade */}
          <section className="space-y-3">
            <h3 className="text-sm font-bold">3. Demanda por horário e unidade</h3>
            <p className="text-xs text-muted-foreground">
              Blocos apenas para visualização da demanda. Não representam viagens.
            </p>
            {grupos.map((g) => (
              <div key={g.municipio} className="rounded-lg border overflow-hidden">
                <div className="bg-muted/50 p-3">
                  <div className="font-bold text-sm uppercase flex items-center gap-2">
                    <MapPin className="h-4 w-4 text-primary" /> {g.municipio}
                  </div>
                  <div className="text-xs font-semibold">
                    {g.pacientes} pacientes · {g.acompanhantes} acompanhantes · {g.passageiros} passageiros
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {g.unidades} unidade(s) · atendimentos entre {g.menorHorario} e {g.maiorHorario}
                  </div>
                  <div className="mt-2 grid gap-2 md:grid-cols-3 text-xs">
                    <div>
                      <div className="font-semibold">Necessidades de veículo (passageiros)</div>
                      <ul className="list-disc pl-4 text-muted-foreground">
                        {frasesCategorias(g.categorias).map((t) => <li key={t}>{t}</li>)}
                      </ul>
                    </div>
                    <div>
                      <div className="font-semibold">Atenções operacionais</div>
                      <ul className="list-disc pl-4 text-muted-foreground">
                        <li>{g.maqueiro} paciente(s) precisam de maqueiro</li>
                        <li>{g.comorbidades} paciente(s) com comorbidades informadas</li>
                        <li>{g.cuidados} paciente(s) com cuidados especiais</li>
                      </ul>
                    </div>
                    <div>
                      <div className="font-semibold">Situação atual</div>
                      <ul className="list-disc pl-4 text-muted-foreground">
                        <li>{g.comVeiculo} paciente(s) com veículo definido</li>
                        <li>{g.semVeiculo} paciente(s) sem veículo</li>
                        <li>{g.comMotorista} paciente(s) com motorista definido</li>
                        <li>{g.semMotorista} paciente(s) sem motorista</li>
                      </ul>
                    </div>
                  </div>
                  <p className="mt-2 text-xs">{narrativaMunicipio(g)}</p>
                </div>
                <div className="divide-y">
                  {g.horarios.map((h) => (
                    <div key={h.chave} className="p-3">
                      <div className="text-xs font-semibold flex flex-wrap items-center gap-2">
                        <Clock className="h-3.5 w-3.5 text-primary" /> {h.rotulo}
                        <span className="text-muted-foreground font-normal">
                          {h.pacientes} paciente(s) · {h.passageiros} passageiro(s) · {h.unidades.length} unidade(s)
                        </span>
                      </div>
                      <div className="mt-2 space-y-2">
                        {h.unidades.map((u) => {
                          const key = `${g.municipio}|${h.chave}|${u.unidade}`;
                          const aberto = expandidos.has(key);
                          const cond = condicoesDoGrupo(u);
                          return (
                            <div key={u.unidade} className="rounded-md border bg-muted/20 p-2">
                              <button
                                onClick={() => toggleBloco(key)}
                                className="w-full text-left text-xs font-semibold flex items-start gap-1"
                              >
                                {aberto ? <ChevronDown className="h-3.5 w-3.5 mt-0.5 shrink-0" /> : <ChevronRight className="h-3.5 w-3.5 mt-0.5 shrink-0" />}
                                <span>
                                  {hhmm(u.horarios[0]) || u.horarios[0]} — {u.unidade}
                                  <span className="font-normal text-muted-foreground">
                                    {" · "}{u.pacientes.length} paciente(s) · {u.passageiros} passageiro(s)
                                    {u.acompanhantes > 0 ? ` · ${u.acompanhantes} acompanhante(s)` : ""}
                                    {" · "}{cond.length > 0 ? cond.join(" · ") : "nenhuma condição especial"}
                                  </span>
                                </span>
                              </button>
                              {aberto && (
                                <ul className="mt-2 space-y-1">
                                  {u.pacientes.map((r) => (
                                    <li key={r.id} className="text-xs border-t pt-1 flex flex-wrap items-center gap-2">
                                      <span className="font-medium">{r.nome_paciente}</span>
                                      <span className="text-muted-foreground">
                                        atendimento {hhmm(r.horario_procedimento) || "—"} ·{" "}
                                        saída {horarioOuNaoDefinido(r.horario_saida)} ·{" "}
                                        retorno {horarioOuNaoDefinido(r.horario_retorno_previsto)} ·{" "}
                                        {r.procedimento || "procedimento não informado"} ·{" "}
                                        {lugaresDeAgendamento(r)} passageiro(s)
                                        {getAcompanhantes(r).length > 0 ? ` (${getAcompanhantes(r).length} acompanhante(s))` : ""}
                                        {" · "}necessidade: {RESTRICAO_VEICULO_LABEL[getRestricaoVeiculo(r)]}
                                        {" · "}veículo: {[r.veiculo, r.veiculo_placa].filter(Boolean).join(" ") || "Não definido"}
                                        {" · "}motorista: {r.motorista_nome || "Não definido"}
                                      </span>
                                      <AlertasBadges row={r} />
                                    </li>
                                  ))}
                                </ul>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </section>

          {/* Necessidades de veículo registradas */}
          <section className="space-y-2">
            <h3 className="text-sm font-bold">Necessidades de veículo registradas</h3>
            <table className="w-full text-xs border rounded-lg overflow-hidden">
              <thead className="bg-muted/50">
                <tr>
                  <th className="text-left p-2">Necessidade registrada</th>
                  <th className="text-right p-2">Pacientes</th>
                  <th className="text-right p-2">Passageiros</th>
                  <th className="text-left p-2">Observação</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {necessidades.map((n) => (
                  <tr key={n.restricao}>
                    <td className="p-2">{n.label}</td>
                    <td className="p-2 text-right font-semibold">{n.pacientes}</td>
                    <td className="p-2 text-right">{n.passageiros}</td>
                    <td className="p-2 text-muted-foreground">
                      {n.preferencia ? "Preferência operacional, não obrigação" : "Necessidade registrada no agendamento"}
                    </td>
                  </tr>
                ))}
                {necessidades.length === 0 && (
                  <tr><td colSpan={4} className="p-2 text-muted-foreground">Nenhuma necessidade registrada.</td></tr>
                )}
              </tbody>
            </table>
            <p className="text-[11px] text-muted-foreground">
              Prioridade de carro de passeio é preferência operacional, não obrigação.
            </p>
          </section>

          {/* 4. Condições especiais */}
          <section className="space-y-2">
            <h3 className="text-sm font-bold">4. Pacientes com atenção operacional</h3>
            {atencoes.length === 0 && <p className="text-xs text-muted-foreground">Nenhuma condição especial registrada.</p>}
            {atencoes.length > 0 && (
              <div className="overflow-x-auto">
                <table className="w-full text-xs border rounded-lg overflow-hidden">
                  <thead className="bg-muted/50">
                    <tr>
                      <th className="text-left p-2">Paciente</th>
                      <th className="text-left p-2">Município</th>
                      <th className="text-left p-2">Unidade</th>
                      <th className="text-right p-2">Horário</th>
                      <th className="text-right p-2">Passageiros</th>
                      <th className="text-left p-2">Condições</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y">
                    {atencoes.map((a) => {
                      const aberto = atencaoAberta.has(a.row.id);
                      return (
                        <Fragment key={a.row.id}>
                          <tr className="cursor-pointer hover:bg-muted/30" onClick={() => toggleAtencao(a.row.id)}>
                            <td className="p-2 font-medium flex items-center gap-1">
                              {aberto ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
                              {a.paciente}
                            </td>
                            <td className="p-2">{a.municipio}</td>
                            <td className="p-2">{a.unidade}</td>
                            <td className="p-2 text-right">{a.horario}</td>
                            <td className="p-2 text-right">{a.passageiros}</td>
                            <td className="p-2">
                              <span className="flex flex-wrap gap-1">
                                {a.alertas.map((x) => <span key={x} className={chip}>{x}</span>)}
                              </span>
                            </td>
                          </tr>
                          {aberto && (
                            <tr className="bg-muted/20">
                              <td colSpan={6} className="p-2 text-muted-foreground">
                                <div className="flex flex-wrap items-center gap-2">
                                  <AlertasBadges row={a.row} />
                                  <span>
                                    Necessidade: {RESTRICAO_VEICULO_LABEL[getRestricaoVeiculo(a.row)]} · saída{" "}
                                    {horarioOuNaoDefinido(a.row.horario_saida)} · retorno{" "}
                                    {horarioOuNaoDefinido(a.row.horario_retorno_previsto)} · veículo{" "}
                                    {[a.row.veiculo, a.row.veiculo_placa].filter(Boolean).join(" ") || "Não definido"} · motorista{" "}
                                    {a.row.motorista_nome || "Não definido"}
                                  </span>
                                </div>
                                {a.observacao && <div className="mt-1">Observações: {a.observacao}</div>}
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>

          {/* 5. Situação atual da organização logística */}
          <section className="space-y-2">
            <h3 className="text-sm font-bold">5. Situação atual da organização logística</h3>
            <div className="grid gap-2 md:grid-cols-3 lg:grid-cols-4 text-xs">
              {([
                ["Com veículo definido", situacao.comVeiculo],
                ["Ainda sem veículo definido", situacao.semVeiculo],
                ["Com motorista definido", situacao.comMotorista],
                ["Ainda sem motorista definido", situacao.semMotorista],
                ["Com horário de saída", situacao.comSaida],
                ["Sem horário de saída", situacao.semSaida],
                ["Com horário de retorno", situacao.comRetorno],
                ["Sem horário de retorno", situacao.semRetorno],
                ["Com local de embarque", situacao.comEmbarque],
                ["Sem local de embarque", situacao.semEmbarque],
                ["Com transporte incompatível", situacao.transporteIncompativel],
                
              ] as [string, number][]).map(([label, valor]) => (
                <div key={label} className="rounded-lg border bg-card p-2">
                  <div className="text-lg font-bold leading-none">{valor}</div>
                  <div className="text-[11px] text-muted-foreground">{label}</div>
                </div>
              ))}
            </div>
            <p className="text-xs text-muted-foreground flex items-center gap-1">
              <Users className="h-3.5 w-3.5" />
              {situacao.semVeiculo} pacientes ainda sem veículo definido · {situacao.semMotorista} pacientes ainda sem motorista definido.
              A definição é feita manualmente pela Logística.
            </p>
          </section>

          {/* Pendências operacionais */}
          <section className="space-y-2">
            <h3 className="text-sm font-bold">Pendências operacionais registradas</h3>
            {pendencias.length === 0 && <p className="text-xs text-muted-foreground">Nenhuma pendência identificada.</p>}
            <div className="space-y-1">
              {pendencias.map((p) => (
                <div key={p.titulo} className={`rounded-md border p-2 text-xs ${SEV_CLS[p.severidade]}`}>
                  <strong>{p.severidade}</strong> · {p.titulo} — <strong>{p.quantidade}</strong>
                  <div className="opacity-80">{p.detalhe}</div>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
