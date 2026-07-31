import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  X, FileDown, Download, Printer, Truck, AlertTriangle, Users, MapPin, Clock, ExternalLink,
} from "lucide-react";
import { listarAgendamentos, getAcompanhantes, type Agendamento } from "@/lib/agendamentos";
import { listarVeiculos, getRestricaoVeiculo, RESTRICAO_VEICULO_LABEL, lugaresDeAgendamento } from "@/lib/veiculos";
import {
  aplicarFiltrosApoio, agruparHierarquia, calcularIndicadores, calcularMotoristas,
  calcularNecessidadesFrota, estimarTransportes, listarAtencoes, listarPendencias,
  hhmm, FILTROS_APOIO_PADRAO, type FiltrosApoio, type ModoJanela, type Severidade,
} from "@/lib/apoioLogistico";
import { exportarApoioExcel, exportarApoioPDF } from "@/lib/apoioLogisticoExport";
import { AlertasBadges } from "@/components/AlertasBadges";

type Props = {
  dataInicial?: string;
  selecionados?: string[];
  onClose: () => void;
  onAbrirPlanejamento?: (payload: {
    data: string; veiculoId?: string | null; motoristaId?: string | null; ids: string[];
  }) => void;
};

const inputCls = "h-9 rounded-md border bg-background px-2 text-xs";
const chip = "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-[11px]";

const SEV_CLS: Record<Severidade, string> = {
  "Crítica": "bg-destructive/15 text-destructive border-destructive/40",
  "Atenção": "bg-warning/15 text-warning border-warning/40",
  "Informação": "bg-muted text-muted-foreground border-border",
};

/**
 * Relatório de Apoio Logístico — SOMENTE LEITURA.
 * Não executa INSERT/UPDATE/DELETE. Toda atribuição continua nos fluxos
 * existentes (definir transporte, lote, Planejar por veículo).
 */
export function RelatorioApoioLogisticoDialog({ dataInicial, selecionados = [], onClose, onAbrirPlanejamento }: Props) {
  const { data: todos = [] } = useQuery({ queryKey: ["agendamentos"], queryFn: listarAgendamentos });
  const { data: veiculos = [] } = useQuery({ queryKey: ["veiculos"], queryFn: listarVeiculos });

  const temSelecao = selecionados.length > 0;
  const [escopo, setEscopo] = useState<"todos" | "selecionados">(temSelecao ? "selecionados" : "todos");
  const [modo, setModo] = useState<ModoJanela>("exato");
  const [f, setF] = useState<FiltrosApoio>({ ...FILTROS_APOIO_PADRAO, data: dataInicial ?? "" });

  const base = useMemo(() => {
    const ativos = todos.filter((r) => r.status !== "Cancelado");
    if (escopo === "selecionados" && temSelecao) {
      const set = new Set(selecionados);
      return ativos.filter((r) => set.has(r.id));
    }
    return ativos;
  }, [todos, escopo, selecionados, temSelecao]);

  const rows = useMemo(() => aplicarFiltrosApoio(base, f), [base, f]);

  const { propostas, naoAlocados } = useMemo(
    () => estimarTransportes(rows, veiculos, modo), [rows, veiculos, modo]);
  const motoristas = useMemo(() => calcularMotoristas(propostas), [propostas]);
  const indicadores = useMemo(() => calcularIndicadores(rows, propostas, motoristas), [rows, propostas, motoristas]);
  const grupos = useMemo(() => agruparHierarquia(rows, modo, propostas), [rows, modo, propostas]);
  const frota = useMemo(() => calcularNecessidadesFrota(propostas), [propostas]);
  const veiculosPorId = useMemo(() => new Map(veiculos.map((v) => [v.id, v])), [veiculos]);
  const atencoes = useMemo(() => listarAtencoes(rows, veiculosPorId), [rows, veiculosPorId]);
  const pendencias = useMemo(
    () => listarPendencias(rows, propostas, naoAlocados, veiculos), [rows, propostas, naoAlocados, veiculos]);

  const municipiosDisp = useMemo(
    () => Array.from(new Set(base.map((r) => r.municipio_destino).filter(Boolean))).sort(), [base]);

  const filtrosResumo = useMemo(() => {
    const p: string[] = [];
    if (f.municipio) p.push(`Município: ${f.municipio}`);
    if (f.unidade) p.push(`Unidade: ${f.unidade}`);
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
    p.push(`Agrupamento: ${modo === "exato" ? "horário exato" : `janela de ${modo} min`}`);
    return p.join(" · ");
  }, [f, modo]);

  const escopoLabel = escopo === "selecionados"
    ? `Somente selecionados (${selecionados.length})`
    : "Todos da data";

  function pacote() {
    return {
      dataISO: f.data,
      escopo: escopoLabel,
      filtrosResumo,
      rows, indicadores, propostas, frota, motoristas, atencoes, pendencias, naoAlocados,
    };
  }

  const set = <K extends keyof FiltrosApoio>(k: K, v: FiltrosApoio[K]) => setF((p) => ({ ...p, [k]: v }));

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 p-4 overflow-y-auto">
      <div className="w-full max-w-[1200px] rounded-xl border bg-card shadow-xl my-4">
        <div className="flex items-center justify-between border-b p-4 sticky top-0 bg-card z-10 rounded-t-xl">
          <div>
            <h2 className="text-base font-bold flex items-center gap-2">
              <Truck className="h-4 w-4 text-primary" /> Relatório de apoio logístico
            </h2>
            <p className="text-xs text-muted-foreground">
              Apoio à decisão · somente leitura · nenhum agendamento é alterado por este relatório.
            </p>
          </div>
          <div className="flex items-center gap-2">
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
                Agrupar horário:
                <select value={modo} onChange={(e) => setModo(e.target.value as ModoJanela)} className={inputCls}>
                  <option value="exato">Horário exato</option>
                  <option value="30">Janela de 30 min</option>
                  <option value="60">Janela de 60 min</option>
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
            </div>
          </div>

          {/* Indicadores */}
          <div className="grid gap-2 md:grid-cols-4 lg:grid-cols-8 text-xs">
            {[
              ["Agendamentos", indicadores.agendamentos],
              ["Pacientes", indicadores.pacientes],
              ["Acompanhantes", indicadores.acompanhantes],
              ["Passageiros", indicadores.passageiros],
              ["Municípios", indicadores.municipios],
              ["Unidades", indicadores.unidades],
              ["Sem veículo", indicadores.semVeiculo],
              ["Sem motorista", indicadores.semMotorista],
              ["Maqueiro", indicadores.comMaqueiro],
              ["Cuidados especiais", indicadores.comCuidados],
              ["Ambulância obrigatória", indicadores.ambulanciaObrigatoria],
              ["Prioridade passeio", indicadores.prioridadePasseio],
              ["Veículos utilizados", indicadores.veiculosUtilizados],
              ["Motoristas utilizados", indicadores.motoristasUtilizados],
              ["Veículos adicionais est.", indicadores.veiculosAdicionaisEstimados],
              ["Motoristas simultâneos", indicadores.motoristasSimultaneos],
            ].map(([label, valor]) => (
              <div key={String(label)} className="rounded-lg border bg-card p-2">
                <div className="text-lg font-bold leading-none">{valor as number}</div>
                <div className="text-[11px] text-muted-foreground">{label as string}</div>
              </div>
            ))}
          </div>
          <p className="text-xs text-muted-foreground">
            {indicadores.pacientes} pacientes · {indicadores.acompanhantes} acompanhantes · {indicadores.passageiros} passageiros
          </p>

          {/* Hierarquia */}
          <section className="space-y-3">
            <h3 className="text-sm font-bold">Município → Horário → Unidade → Pacientes</h3>
            {grupos.length === 0 && <p className="text-xs text-muted-foreground">Nenhum agendamento no conjunto filtrado.</p>}
            {grupos.map((g) => (
              <div key={g.municipio} className="rounded-lg border overflow-hidden">
                <div className="bg-muted/50 p-3">
                  <div className="font-bold text-sm uppercase flex items-center gap-2">
                    <MapPin className="h-4 w-4 text-primary" /> {g.municipio}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    {g.pacientes} pacientes · {g.acompanhantes} acompanhantes · {g.passageiros} passageiros ·{" "}
                    {g.unidades} unidade(s) · atendimentos entre {g.menorHorario} e {g.maiorHorario}
                  </div>
                  <div className="text-xs mt-1 flex flex-wrap gap-x-3">
                    <span className="text-success">{g.comVeiculo} com veículo</span>
                    <span className={g.semVeiculo ? "text-warning font-semibold" : ""}>{g.semVeiculo} sem veículo</span>
                    {g.ambulancia > 0 && <span className="text-destructive">{g.ambulancia} ambulância(s) obrigatória(s)</span>}
                    {g.prioridade > 0 && <span className="text-warning">{g.prioridade} prioridade(s) de passeio</span>}
                    {g.maqueiro > 0 && <span>{g.maqueiro} maqueiro</span>}
                    {g.cuidados > 0 && <span>{g.cuidados} cuidado(s) especial(is)</span>}
                    <span className="text-muted-foreground">
                      estimativa: {g.veiculosEstimados} veículo(s) · {g.motoristasEstimados} motorista(s)
                    </span>
                  </div>
                </div>
                <div className="divide-y">
                  {g.horarios.map((h) => (
                    <div key={h.chave} className="p-3">
                      <div className="text-xs font-semibold flex flex-wrap items-center gap-2">
                        <Clock className="h-3.5 w-3.5 text-primary" /> {h.rotulo}
                        <span className="text-muted-foreground font-normal">
                          {h.pacientes} paciente(s) · {h.passageiros} passageiro(s) · {h.unidades.length} unidade(s)
                        </span>
                        {h.ambulancia > 0 && <span className={`${chip} border-destructive/40 text-destructive`}>{h.ambulancia} ambulância</span>}
                        {h.prioridade > 0 && <span className={`${chip} border-warning/40 text-warning`}>{h.prioridade} prioridade passeio</span>}
                        {h.maqueiro > 0 && <span className={chip}>{h.maqueiro} maqueiro</span>}
                        {h.veiculos.length > 0 && <span className={chip}><Truck className="h-3 w-3" /> {h.veiculos.join(" · ")}</span>}
                      </div>
                      <div className="mt-2 space-y-2">
                        {h.unidades.map((u) => (
                          <div key={u.unidade} className="rounded-md border bg-muted/20 p-2">
                            <div className="text-xs font-semibold">
                              {u.unidade}{" "}
                              <span className="font-normal text-muted-foreground">
                                — {u.municipio} · {u.pacientes.length} paciente(s) · {u.passageiros} passageiro(s) · atendimentos {u.horarios.join(", ")}
                                {u.veiculos.length > 0 ? ` · veículo: ${u.veiculos.join(" · ")}` : " · veículo pendente"}
                              </span>
                            </div>
                            <ul className="mt-1 space-y-1">
                              {u.pacientes.map((r) => (
                                <li key={r.id} className="text-xs flex flex-wrap items-center gap-2">
                                  <span className="font-medium">{r.nome_paciente}</span>
                                  <span className="text-muted-foreground">
                                    atendimento {hhmm(r.horario_procedimento) || "—"} ·{" "}
                                    {hhmm(r.horario_saida) ? `saída ${hhmm(r.horario_saida)}` : "Saída ainda não definida"}
                                    {hhmm(r.horario_retorno_previsto) ? ` · retorno ${hhmm(r.horario_retorno_previsto)}` : ""}
                                    {" · "}{lugaresDeAgendamento(r)} passageiro(s)
                                    {getAcompanhantes(r).length > 0 ? ` (${getAcompanhantes(r).length} acomp.)` : ""}
                                  </span>
                                  <AlertasBadges row={r} />
                                </li>
                              ))}
                            </ul>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </section>

          {/* Necessidades da frota */}
          <section className="space-y-2">
            <h3 className="text-sm font-bold">Quadro de necessidades da frota</h3>
            <table className="w-full text-xs border rounded-lg overflow-hidden">
              <thead className="bg-muted/50">
                <tr>
                  <th className="text-left p-2">Tipo de veículo</th>
                  <th className="text-right p-2">Necessários</th>
                  <th className="text-right p-2">Já atribuídos</th>
                  <th className="text-right p-2">Pendentes</th>
                  <th className="text-left p-2">Observação</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {frota.map((l) => (
                  <tr key={l.classe}>
                    <td className="p-2">{l.label}</td>
                    <td className="p-2 text-right font-semibold">{l.necessarios}</td>
                    <td className="p-2 text-right">{l.disponiveis}</td>
                    <td className={`p-2 text-right ${l.pendentes > 0 ? "text-warning font-semibold" : ""}`}>{l.pendentes}</td>
                    <td className="p-2 text-muted-foreground">
                      {l.recomendacao ? "Quantidade recomendada, não obrigatória" : "Obrigatória"}
                    </td>
                  </tr>
                ))}
                {frota.length === 0 && <tr><td colSpan={5} className="p-2 text-muted-foreground">Sem necessidades calculadas.</td></tr>}
              </tbody>
            </table>
          </section>

          {/* Motoristas */}
          <section className="space-y-2">
            <h3 className="text-sm font-bold">Quadro de motoristas</h3>
            <p className="text-xs text-muted-foreground">
              {motoristas.veiculosNoDia} veículo(s) planejado(s) no dia · {motoristas.picoSimultaneo} simultâneo(s) no período crítico ·{" "}
              {motoristas.motoristasNecessarios} motorista(s) necessário(s) · {motoristas.motoristasDefinidos} definido(s)
              {motoristas.semJanela > 0 ? ` · ${motoristas.semJanela} com horário operacional pendente` : ""}
            </p>
            <table className="w-full text-xs border rounded-lg overflow-hidden">
              <thead className="bg-muted/50">
                <tr>
                  <th className="text-left p-2">Período</th>
                  <th className="text-right p-2">Veículos simultâneos</th>
                  <th className="text-right p-2">Motoristas definidos</th>
                  <th className="text-right p-2">Motoristas pendentes</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {motoristas.periodos.map((p) => (
                  <tr key={p.periodo}>
                    <td className="p-2">{p.periodo}</td>
                    <td className="p-2 text-right">{p.veiculosSimultaneos}</td>
                    <td className="p-2 text-right">{p.motoristasDefinidos}</td>
                    <td className={`p-2 text-right ${p.motoristasPendentes > 0 ? "text-warning font-semibold" : ""}`}>{p.motoristasPendentes}</td>
                  </tr>
                ))}
                {motoristas.periodos.length === 0 && <tr><td colSpan={4} className="p-2 text-muted-foreground">Sem períodos calculados.</td></tr>}
              </tbody>
            </table>
          </section>

          {/* Propostas */}
          <section className="space-y-2">
            <h3 className="text-sm font-bold">Proposta de organização dos transportes</h3>
            <p className="text-xs text-muted-foreground">
              Sugestão preliminar, não gravada. A atribuição só ocorre nos fluxos operacionais existentes.
            </p>
            <div className="grid gap-2 lg:grid-cols-2">
              {propostas.map((p) => (
                <div key={p.id} className="rounded-lg border p-3 space-y-1">
                  <div className="flex items-start justify-between gap-2">
                    <div className="text-xs font-bold">{p.codigo} — {p.municipio.toUpperCase()}</div>
                    {onAbrirPlanejamento && (
                      <button
                        onClick={() => onAbrirPlanejamento({
                          data: p.pacientes[0]?.data_viagem ?? f.data,
                          veiculoId: p.veiculoDefinido?.id ?? p.veiculoRecomendado?.id ?? null,
                          motoristaId: p.motoristaDefinido?.id ?? null,
                          ids: p.pacientes.map((r) => r.id),
                        })}
                        className="inline-flex items-center gap-1 h-7 px-2 rounded-md border text-[11px] font-semibold hover:bg-muted whitespace-nowrap"
                      >
                        <ExternalLink className="h-3 w-3" /> Abrir no Planejar por veículo
                      </button>
                    )}
                  </div>
                  <div className="text-xs text-muted-foreground">
                    Atendimento: {p.atendimentoInicio} a {p.atendimentoFim} · {p.janelaRotulo}
                  </div>
                  <div className="text-xs">
                    Paradas: {p.unidades.map((u) => `${u.unidade} (${u.horarios.join(", ")})`).join(" → ")}
                  </div>
                  <div className="text-xs">
                    <Users className="inline h-3 w-3" /> {p.qtdPacientes} paciente(s) · {p.acompanhantes} acompanhante(s) · {p.passageiros} passageiro(s)
                  </div>
                  <div className="text-xs">
                    Saída: {p.saidaSugerida ?? "Saída ainda não definida"} · Retorno: {p.retornoInformado ?? "Retorno ainda não definido"}
                  </div>
                  <div className="text-xs">
                    {p.veiculoDefinido
                      ? <>Veículo definido: <strong>{p.veiculoDefinido.nome}{p.veiculoDefinido.placa ? ` (${p.veiculoDefinido.placa})` : ""}</strong></>
                      : p.veiculoRecomendado
                        ? <>Sugestão: <strong>{p.veiculoRecomendado.nome}</strong> (cap. {p.veiculoRecomendado.capacidade}) · mínimo {p.capacidadeNecessaria} lugares</>
                        : <>Capacidade mínima necessária: {p.capacidadeNecessaria}</>}
                  </div>
                  <div className="text-xs">Motorista: {p.motoristaDefinido?.nome ?? "pendente"}</div>
                  <div className="flex flex-wrap gap-1">
                    {p.maqueiro > 0 && <span className={chip}>{p.maqueiro} maqueiro</span>}
                    {p.cuidados > 0 && <span className={chip}>{p.cuidados} cuidado especial</span>}
                    {p.prioridade > 0 && (
                      <span className={`${chip} border-warning/40 text-warning`}>
                        {p.prioridade} prioridade de passeio
                        {p.prioridadeAtendida === false ? " (não atendida)" : p.prioridadeAtendida ? " (atendida)" : ""}
                      </span>
                    )}
                  </div>
                  {p.pendencias.length > 0 && (
                    <div className="text-[11px] text-warning flex items-start gap-1">
                      <AlertTriangle className="h-3 w-3 mt-0.5 shrink-0" /> {p.pendencias.join(" · ")}
                    </div>
                  )}
                </div>
              ))}
              {propostas.length === 0 && <p className="text-xs text-muted-foreground">Nenhuma proposta gerada para o conjunto filtrado.</p>}
            </div>
          </section>

          {/* Atenções */}
          <section className="space-y-2">
            <h3 className="text-sm font-bold">Atenções operacionais</h3>
            {atencoes.length === 0 && <p className="text-xs text-muted-foreground">Nenhuma atenção operacional registrada.</p>}
            <div className="space-y-1">
              {atencoes.map((a) => (
                <div key={a.row.id} className="rounded-md border p-2 text-xs">
                  <div className="flex flex-wrap items-center gap-2">
                    <strong>{a.paciente}</strong>
                    <span className="text-muted-foreground">
                      {a.horario} · {a.municipio} · {a.unidade} · {a.passageiros} passageiro(s)
                    </span>
                    <AlertasBadges row={a.row} />
                  </div>
                  <div className="mt-1 flex flex-wrap gap-1">
                    {a.alertas.map((x) => <span key={x} className={chip}>{x}</span>)}
                  </div>
                  {a.observacao && <div className="mt-1 text-muted-foreground">Transporte: {a.observacao}</div>}
                </div>
              ))}
            </div>
          </section>

          {/* Pendências */}
          <section className="space-y-2">
            <h3 className="text-sm font-bold">Pendências para concluir a escala</h3>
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

          {/* Não alocados */}
          <section className="space-y-2">
            <h3 className="text-sm font-bold">Pacientes ainda não alocados</h3>
            {naoAlocados.length === 0 && (
              <p className="text-xs text-muted-foreground">Todos os pacientes do conjunto foram contemplados em alguma proposta.</p>
            )}
            <div className="space-y-1">
              {naoAlocados.map(({ row, motivo }) => (
                <div key={row.id} className="rounded-md border p-2 text-xs flex flex-wrap items-center gap-2">
                  <strong>{row.nome_paciente}</strong>
                  <span className="text-muted-foreground">
                    {row.municipio_destino} · {row.unidade_destino} · {hhmm(row.horario_procedimento) || "—"} ·{" "}
                    {lugaresDeAgendamento(row)} passageiro(s) · {RESTRICAO_VEICULO_LABEL[getRestricaoVeiculo(row)]}
                  </span>
                  <AlertasBadges row={row} />
                  <span className="ml-auto text-warning font-semibold">{motivo}</span>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
