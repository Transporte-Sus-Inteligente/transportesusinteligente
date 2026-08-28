import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Search, X, Loader2, ArrowUpDown, Truck, User, Filter } from "lucide-react";
import { StatusBadge } from "@/components/StatusBadge";
import { STATUS_LIST, calcularIdade, type Agendamento } from "@/lib/agendamentos";
import { formatarCPF, type Paciente } from "@/lib/pacientes";
import {
  pesquisarPacientesHistorico,
  listarAgendamentosDoPaciente,
  resumirHistorico,
  aplicarFiltrosHistorico,
  formatarDataBR,
  FILTROS_HISTORICO_VAZIOS,
  type FiltrosHistorico,
} from "@/lib/historicoPaciente";
import { cn } from "@/lib/utils";

export type HistoricoPacienteDialogProps = {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  /** Abre os detalhes/edição já existentes do agendamento (opcional). */
  onAbrirAgendamento?: (row: Agendamento) => void;
};

/**
 * Consulta histórica somente-leitura: pesquisa o paciente no backend e lista
 * TODOS os agendamentos vinculados a ele, sem recorte de data.
 */
export function HistoricoPacienteDialog({ open, onOpenChange, onAbrirAgendamento }: HistoricoPacienteDialogProps) {
  const [termo, setTermo] = useState("");
  const [paciente, setPaciente] = useState<Paciente | null>(null);
  const [ordem, setOrdem] = useState<"recentes" | "antigos">("recentes");
  const [mostrarFiltros, setMostrarFiltros] = useState(false);
  const [filtros, setFiltros] = useState<FiltrosHistorico>(FILTROS_HISTORICO_VAZIOS);

  const termoBusca = termo.trim();

  const { data: sugestoes = [], isFetching: buscando } = useQuery({
    queryKey: ["historico-paciente-busca", termoBusca],
    queryFn: () => pesquisarPacientesHistorico(termoBusca),
    enabled: open && !paciente && termoBusca.length >= 2,
  });

  const { data: agendamentos = [], isLoading: carregando } = useQuery({
    queryKey: ["historico-paciente-agendamentos", paciente?.id],
    queryFn: () => listarAgendamentosDoPaciente(paciente!),
    enabled: open && !!paciente,
  });

  const resumo = useMemo(() => resumirHistorico(agendamentos), [agendamentos]);
  const lista = useMemo(() => aplicarFiltrosHistorico(agendamentos, filtros, ordem), [agendamentos, filtros, ordem]);

  function fechar() {
    onOpenChange(false);
  }

  function voltar() {
    setPaciente(null);
    setFiltros(FILTROS_HISTORICO_VAZIOS);
    setMostrarFiltros(false);
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm flex items-start sm:items-center justify-center p-0 sm:p-4">
      <div className="bg-card border w-full sm:max-w-4xl sm:rounded-xl shadow-lg h-[100dvh] sm:h-auto sm:max-h-[90vh] flex flex-col">
        <header className="flex items-center justify-between gap-3 px-4 sm:px-6 py-4 border-b">
          <h2 className="text-base font-bold flex items-center gap-2">
            <Search className="h-4 w-4 text-primary" /> Histórico do paciente
          </h2>
          <button onClick={fechar} className="p-2 rounded-lg hover:bg-muted" aria-label="Fechar">
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="flex-1 overflow-y-auto px-4 sm:px-6 py-4 space-y-4">
          {!paciente && (
            <>
              <div>
                <label className="text-xs font-semibold text-muted-foreground">Pesquisar por nome ou CPF</label>
                <input
                  autoFocus
                  value={termo}
                  onChange={(e) => setTermo(e.target.value)}
                  placeholder="Ex.: MARIA APARECIDA DA SILVA ou 000.000.000-00"
                  className="mt-1 w-full h-11 px-3 rounded-lg border bg-background text-sm outline-none focus:border-primary"
                />
                <p className="mt-1 text-[11px] text-muted-foreground">
                  Digite ao menos 2 caracteres. A busca é feita no servidor.
                </p>
              </div>

              {buscando && (
                <p className="text-xs text-muted-foreground flex items-center gap-2">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> Buscando pacientes…
                </p>
              )}

              {!buscando && termoBusca.length >= 2 && sugestoes.length === 0 && (
                <p className="text-sm text-muted-foreground">Nenhum paciente encontrado.</p>
              )}

              <div className="grid gap-2">
                {sugestoes.map((p) => (
                  <div key={p.id} className="rounded-lg border bg-background p-3 flex flex-wrap items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="font-semibold text-sm truncate flex items-center gap-2">
                        <User className="h-3.5 w-3.5 text-primary shrink-0" /> {p.nome}
                      </p>
                      <p className="text-[11px] text-muted-foreground">
                        CPF final {(p.cpf ?? "").replace(/\D/g, "").slice(-4) || "—"}
                        {" · "}Nascimento {formatarDataBR(p.data_nascimento)}
                        {p.telefone ? ` · ${p.telefone}` : ""}
                      </p>
                    </div>
                    <button
                      onClick={() => setPaciente(p)}
                      className="h-9 px-3 rounded-lg bg-primary text-primary-foreground text-xs font-semibold hover:opacity-90"
                    >
                      Ver histórico
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}

          {paciente && (
            <>
              <section className="rounded-xl border bg-muted/30 p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h3 className="font-bold text-sm">{paciente.nome}</h3>
                    <p className="text-[11px] text-muted-foreground">
                      CPF {formatarCPF(paciente.cpf)} · Telefone {paciente.telefone || "—"} · Nascimento{" "}
                      {formatarDataBR(paciente.data_nascimento)}
                      {calcularIdade(paciente.data_nascimento) !== null ? ` (${calcularIdade(paciente.data_nascimento)} anos)` : ""}
                    </p>
                  </div>
                  <button onClick={voltar} className="h-9 px-3 rounded-lg border text-xs font-semibold hover:bg-muted">
                    Trocar paciente
                  </button>
                </div>

                <div className="mt-3 grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
                  <Indicador label="Total" valor={resumo.total} />
                  <Indicador label="Confirmados" valor={resumo.confirmados} />
                  <Indicador label="Faltas" valor={resumo.faltas} />
                  <Indicador label="Cancelados" valor={resumo.cancelados} />
                  <Indicador label="Futuros" valor={resumo.futuros} />
                </div>
              </section>

              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="text-sm font-semibold">
                  {carregando ? "Carregando…" : `${resumo.total} agendamento${resumo.total === 1 ? "" : "s"} encontrado${resumo.total === 1 ? "" : "s"}`}
                  {!carregando && lista.length !== resumo.total && (
                    <span className="text-muted-foreground font-normal"> · {lista.length} após filtros</span>
                  )}
                </p>
                <div className="flex gap-2">
                  <button
                    onClick={() => setMostrarFiltros((v) => !v)}
                    className={cn("h-9 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-muted",
                      mostrarFiltros && "border-primary text-primary")}
                  >
                    <Filter className="h-3.5 w-3.5" /> Filtros
                  </button>
                  <button
                    onClick={() => setOrdem((o) => (o === "recentes" ? "antigos" : "recentes"))}
                    className="h-9 px-3 rounded-lg border text-xs font-semibold inline-flex items-center gap-1.5 hover:bg-muted"
                  >
                    <ArrowUpDown className="h-3.5 w-3.5" />
                    {ordem === "recentes" ? "Mais recente → antigo" : "Mais antigo → recente"}
                  </button>
                </div>
              </div>

              {mostrarFiltros && (
                <div className="rounded-xl border bg-background p-3 grid grid-cols-1 sm:grid-cols-3 gap-2">
                  <input type="date" value={filtros.de} onChange={(e) => setFiltros((f) => ({ ...f, de: e.target.value }))} className="h-9 px-2 rounded-lg border bg-background text-xs" />
                  <input type="date" value={filtros.ate} onChange={(e) => setFiltros((f) => ({ ...f, ate: e.target.value }))} className="h-9 px-2 rounded-lg border bg-background text-xs" />
                  <select value={filtros.status} onChange={(e) => setFiltros((f) => ({ ...f, status: e.target.value as FiltrosHistorico["status"] }))} className="h-9 px-2 rounded-lg border bg-background text-xs">
                    <option value="">Todos os status</option>
                    {STATUS_LIST.map((s) => <option key={s} value={s}>{s}</option>)}
                  </select>
                  <input placeholder="Município" value={filtros.municipio} onChange={(e) => setFiltros((f) => ({ ...f, municipio: e.target.value }))} className="h-9 px-2 rounded-lg border bg-background text-xs" />
                  <input placeholder="Unidade" value={filtros.unidade} onChange={(e) => setFiltros((f) => ({ ...f, unidade: e.target.value }))} className="h-9 px-2 rounded-lg border bg-background text-xs" />
                  <input placeholder="Procedimento" value={filtros.procedimento} onChange={(e) => setFiltros((f) => ({ ...f, procedimento: e.target.value }))} className="h-9 px-2 rounded-lg border bg-background text-xs" />
                  <button onClick={() => setFiltros(FILTROS_HISTORICO_VAZIOS)} className="h-9 px-3 rounded-lg border text-xs font-semibold hover:bg-muted sm:col-span-3">
                    Limpar filtros
                  </button>
                </div>
              )}

              {carregando && (
                <p className="text-sm text-muted-foreground flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin" /> Carregando agendamentos…
                </p>
              )}

              {!carregando && lista.length === 0 && (
                <p className="text-sm text-muted-foreground">Nenhum agendamento para os filtros aplicados.</p>
              )}

              <ul className="grid gap-2">
                {lista.map((r) => {
                  const veiculo = [r.veiculo, r.veiculo_placa].filter(Boolean).join(" · ");
                  return (
                    <li key={r.id}>
                      <button
                        type="button"
                        onClick={() => onAbrirAgendamento?.(r)}
                        disabled={!onAbrirAgendamento}
                        className="w-full text-left rounded-xl border bg-background p-3 hover:bg-muted/50 transition-colors disabled:cursor-default"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold font-mono">
                              {formatarDataBR(r.data_viagem)} • {(r.horario_procedimento ?? "").slice(0, 5)}
                            </p>
                            <p className="text-sm mt-0.5 break-words">
                              {r.unidade_destino} — {r.municipio_destino}
                            </p>
                            <p className="text-xs text-muted-foreground">{r.procedimento}</p>
                          </div>
                          <div className="flex flex-col items-start sm:items-end gap-1">
                            <StatusBadge status={r.status} />
                            <span className="text-[11px] text-muted-foreground inline-flex items-center gap-1">
                              <Truck className="h-3 w-3" /> {veiculo || "Sem veículo"}
                            </span>
                          </div>
                        </div>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function Indicador({ label, valor }: { label: string; valor: number }) {
  return (
    <div className="rounded-lg border bg-card px-2 py-2">
      <p className="text-lg font-bold tabular-nums">{valor}</p>
      <p className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</p>
    </div>
  );
}
