import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { getAcompanhantes, listarAgendamentos, type Agendamento } from "@/lib/agendamentos";
import { listarVeiculos, calcularOcupacao, lugaresDeAgendamento, TIPO_LABEL, type Veiculo, type TipoVeiculo } from "@/lib/veiculos";
import { PageHeader } from "@/components/AppShell";
import { StatusBadge } from "@/components/StatusBadge";
import { useMemo, useState } from "react";
import { Truck, AlertTriangle } from "lucide-react";
import { DateRangeFilter, formatRangeBR } from "@/components/DateRangeFilter";

export const Route = createFileRoute("/agenda")({
  head: () => ({
    meta: [
      { title: "Agenda Diária — Transporte de Pacientes" },
      { name: "description", content: "Agenda de transporte agrupada por unidade ou por veículo." },
    ],
  }),
  component: AgendaDiaria,
});

type Modo = "unidade" | "veiculo";
type FiltroVagas = "todos" | "lotados" | "comVagas";

function AgendaDiaria() {
  const hoje = new Date().toISOString().slice(0, 10);
  const [inicio, setInicio] = useState(hoje);
  const [fim, setFim] = useState(hoje);
  const [modo, setModo] = useState<Modo>("unidade");
  const [filtroMotorista, setFiltroMotorista] = useState("");
  const [filtroTipo, setFiltroTipo] = useState<"" | TipoVeiculo>("");
  const [filtroMunicipio, setFiltroMunicipio] = useState("");
  const [filtroUnidade, setFiltroUnidade] = useState("");
  const [filtroVagas, setFiltroVagas] = useState<FiltroVagas>("todos");

  const { data: rows = [] } = useQuery({ queryKey: ["agendamentos"], queryFn: listarAgendamentos });
  const { data: veiculos = [] } = useQuery({ queryKey: ["veiculos"], queryFn: listarVeiculos });

  const filtrados = rows
    .filter((r) => r.data_viagem >= inicio && r.data_viagem <= fim)
    .filter((r) => !filtroMunicipio || r.municipio_destino.toLowerCase().includes(filtroMunicipio.toLowerCase()))
    .filter((r) => !filtroUnidade || r.unidade_destino.toLowerCase().includes(filtroUnidade.toLowerCase()))
    .sort((a, b) =>
      a.data_viagem.localeCompare(b.data_viagem) ||
      a.horario_procedimento.localeCompare(b.horario_procedimento)
    );

  const totalPacientes = filtrados.filter((r) => r.status !== "Cancelado").length;
  const totalAcomp = filtrados
    .filter((r) => r.status !== "Cancelado")
    .reduce((s, r) => s + getAcompanhantes(r).length, 0);

  return (
    <>
      <PageHeader
        title="Agenda"
        description={`${formatRangeBR(inicio, fim)} · ${totalPacientes} pacientes · ${totalAcomp} acompanhantes · ${totalPacientes + totalAcomp} passageiros`}
        actions={
          <div className="flex items-center gap-2">
            <div className="inline-flex rounded-lg border bg-card p-0.5">
              <button onClick={() => setModo("unidade")} className={`px-3 h-8 text-xs rounded-md ${modo === "unidade" ? "bg-primary text-primary-foreground" : ""}`}>Por unidade</button>
              <button onClick={() => setModo("veiculo")} className={`px-3 h-8 text-xs rounded-md ${modo === "veiculo" ? "bg-primary text-primary-foreground" : ""}`}>Por veículo</button>
            </div>
            <DateRangeFilter inicio={inicio} fim={fim} onChange={(i, f) => { setInicio(i); setFim(f); }} />
          </div>
        }
      />

      <div className="p-8 space-y-6">
        {modo === "veiculo" && (
          <div className="rounded-xl border bg-card p-4 grid grid-cols-2 md:grid-cols-5 gap-3">
            <input placeholder="Motorista" value={filtroMotorista} onChange={(e) => setFiltroMotorista(e.target.value)} className="filter" />
            <select value={filtroTipo} onChange={(e) => setFiltroTipo(e.target.value as never)} className="filter">
              <option value="">Todos os tipos</option>
              <option value="VAN">Van</option>
              <option value="CARRO_PASSEIO">Carro de passeio</option>
            </select>
            <input placeholder="Município" value={filtroMunicipio} onChange={(e) => setFiltroMunicipio(e.target.value)} className="filter" />
            <input placeholder="Unidade SUS" value={filtroUnidade} onChange={(e) => setFiltroUnidade(e.target.value)} className="filter" />
            <select value={filtroVagas} onChange={(e) => setFiltroVagas(e.target.value as FiltroVagas)} className="filter">
              <option value="todos">Todas as ocupações</option>
              <option value="comVagas">Apenas com vagas</option>
              <option value="lotados">Apenas lotados</option>
            </select>
          </div>
        )}

        {filtrados.length === 0 && (
          <div className="rounded-xl border bg-card p-10 text-center text-sm text-muted-foreground">
            Nenhum agendamento neste período.
          </div>
        )}

        {modo === "unidade" && <PorUnidade filtrados={filtrados} />}
        {modo === "veiculo" && (
          <PorVeiculo
            filtrados={filtrados}
            veiculos={veiculos}
            inicio={inicio}
            fim={fim}
            filtroMotorista={filtroMotorista}
            filtroTipo={filtroTipo}
            filtroVagas={filtroVagas}
          />
        )}
      </div>

      <style>{`
        .filter { height:2.25rem; padding:0 0.625rem; border:1px solid var(--color-border); border-radius:0.375rem; font-size:0.8125rem; background:var(--color-background); outline:none; }
        .filter:focus { border-color: var(--color-primary); box-shadow: 0 0 0 2px color-mix(in oklab, var(--color-primary) 15%, transparent); }
      `}</style>
    </>
  );
}

function PorUnidade({ filtrados }: { filtrados: Agendamento[] }) {
  const grupos = new Map<string, Map<string, Map<string, Agendamento[]>>>();
  for (const r of filtrados) {
    if (!grupos.has(r.data_viagem)) grupos.set(r.data_viagem, new Map());
    const dia = grupos.get(r.data_viagem)!;
    if (!dia.has(r.municipio_destino)) dia.set(r.municipio_destino, new Map());
    const m = dia.get(r.municipio_destino)!;
    if (!m.has(r.unidade_destino)) m.set(r.unidade_destino, []);
    m.get(r.unidade_destino)!.push(r);
  }

  return (
    <>
      {[...grupos.entries()].map(([dia, municipios]) => (
        <div key={dia} className="space-y-3">
          <h2 className="text-sm font-bold text-foreground">📅 {formatRangeBR(dia, dia)}</h2>
          {[...municipios.entries()].map(([mun, unidades]) => (
            <section key={mun} className="rounded-xl border bg-card overflow-hidden shadow-sm">
              <header className="bg-primary/5 border-b px-5 py-3">
                <h3 className="text-sm font-semibold text-primary">📍 {mun}</h3>
              </header>
              {[...unidades.entries()].map(([unidade, lista]) => (
                <div key={unidade} className="border-b last:border-b-0">
                  <h4 className="px-5 py-2.5 text-xs font-semibold uppercase tracking-wide text-muted-foreground bg-muted/40">
                    {unidade}
                  </h4>
                  <table className="w-full text-sm">
                    <thead className="text-xs uppercase text-muted-foreground">
                      <tr>
                        <th className="text-left px-5 py-2 w-20">Horário</th>
                        <th className="text-left px-5 py-2">Paciente</th>
                        <th className="text-left px-5 py-2 w-16">Idade</th>
                        <th className="text-left px-5 py-2">Procedimento</th>
                        <th className="text-left px-5 py-2 w-16">Acomp.</th>
                        <th className="text-left px-5 py-2">Transporte</th>
                        <th className="text-left px-5 py-2 w-32">Status</th>
                      </tr>
                    </thead>
                    <tbody>
                      {lista.map((r) => {
                        const acomp = getAcompanhantes(r);
                        return (
                          <tr key={r.id} className="border-t">
                            <td className="px-5 py-3 font-mono">{r.horario_procedimento.slice(0, 5)}</td>
                            <td className="px-5 py-3">
                              <div className="font-medium">{r.nome_paciente}</div>
                              <div className="text-xs text-muted-foreground">CPF {r.cpf} · {r.telefone}</div>
                            </td>
                            <td className="px-5 py-3 text-xs tabular-nums">{r.idade !== null ? r.idade : "—"}</td>
                            <td className="px-5 py-3">{r.procedimento}</td>
                            <td className="px-5 py-3 tabular-nums">{acomp.length}</td>
                            <td className="px-5 py-3 text-xs">
                              {r.veiculo || r.veiculo_placa || r.motorista_nome ? (
                                <span className="inline-flex items-center gap-1 text-success">
                                  <Truck className="h-3.5 w-3.5" />
                                  {[r.veiculo_placa, r.motorista_nome].filter(Boolean).join(" · ") || "✓"}
                                </span>
                              ) : <span className="text-muted-foreground">—</span>}
                            </td>
                            <td className="px-5 py-3"><StatusBadge status={r.status} /></td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              ))}
            </section>
          ))}
        </div>
      ))}
    </>
  );
}

function PorVeiculo({
  filtrados, veiculos, inicio, fim, filtroMotorista, filtroTipo, filtroVagas,
}: {
  filtrados: Agendamento[]; veiculos: Veiculo[]; inicio: string; fim: string;
  filtroMotorista: string; filtroTipo: "" | TipoVeiculo; filtroVagas: FiltroVagas;
}) {
  // Para cada data + veiculo, montar o card
  const datas = useMemo(() => {
    const set = new Set<string>();
    for (const r of filtrados) set.add(r.data_viagem);
    // Se não houver agendamentos, mostrar apenas o range
    if (set.size === 0) set.add(inicio);
    return [...set].sort();
  }, [filtrados, inicio]);

  const semVeiculo = filtrados.filter((r) => !r.veiculo_id);

  return (
    <>
      {datas.map((dia) => {
        const veicsDoDia = veiculos
          .filter((v) => v.ativo)
          .filter((v) => !filtroTipo || v.tipo === filtroTipo)
          .filter((v) => !filtroMotorista || (v.motorista_nome ?? "").toLowerCase().includes(filtroMotorista.toLowerCase()))
          .map((v) => {
            const lista = filtrados.filter((a) => a.veiculo_id === v.id && a.data_viagem === dia);
            const oc = calcularOcupacao(v, lista);
            return { v, lista, oc };
          })
          .filter(({ oc }) => {
            if (filtroVagas === "lotados") return oc.alerta === "LOTADO";
            if (filtroVagas === "comVagas") return oc.alerta !== "LOTADO";
            return true;
          });

        return (
          <div key={dia} className="space-y-3">
            <h2 className="text-sm font-bold text-foreground">📅 {formatRangeBR(dia, dia)}</h2>

            {veicsDoDia.length === 0 && (
              <p className="text-xs text-muted-foreground rounded-lg border bg-card p-4">Nenhum veículo corresponde aos filtros.</p>
            )}

            <div className="grid gap-4 lg:grid-cols-2">
              {veicsDoDia.map(({ v, lista, oc }) => (
                <VeiculoCard key={v.id} v={v} lista={lista} oc={oc} />
              ))}
            </div>

            {dia === inicio && semVeiculo.length > 0 && (
              <section className="rounded-xl border-2 border-dashed border-warning bg-warning/5 p-4">
                <h3 className="text-sm font-bold text-warning flex items-center gap-2 mb-2">
                  <AlertTriangle className="h-4 w-4" /> Agendamentos sem veículo atribuído ({semVeiculo.filter((r) => r.data_viagem >= inicio && r.data_viagem <= fim).length})
                </h3>
                <ul className="text-xs space-y-1">
                  {semVeiculo.filter((r) => r.data_viagem >= inicio && r.data_viagem <= fim).slice(0, 30).map((r) => (
                    <li key={r.id}>
                      <span className="font-mono">{r.data_viagem.split("-").reverse().join("/")} {r.horario_procedimento.slice(0, 5)}</span>
                      {" · "}<strong>{r.nome_paciente}</strong> · {r.municipio_destino}/{r.unidade_destino} · {getAcompanhantes(r).length} acomp.
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        );
      })}
    </>
  );
}

function VeiculoCard({ v, lista, oc }: { v: Veiculo; lista: Agendamento[]; oc: ReturnType<typeof calcularOcupacao> }) {
  const pct = Math.min(100, (oc.ocupados / oc.capacidade) * 100);
  return (
    <div className={`rounded-xl border bg-card overflow-hidden shadow-sm ${oc.alerta === "LOTADO" ? "border-destructive" : ""}`}>
      <header className="px-5 py-3 border-b flex items-center justify-between gap-2">
        <div>
          <h3 className="font-semibold text-foreground flex items-center gap-2">
            <Truck className="h-4 w-4 text-primary" /> {v.nome}
          </h3>
          <p className="text-[11px] text-muted-foreground">
            {TIPO_LABEL[v.tipo as TipoVeiculo]} · Placa <strong className="font-mono">{v.placa}</strong> · Motorista: {v.motorista_nome || "—"}
          </p>
        </div>
        <span className={`text-[10px] px-2 py-1 rounded-full font-bold uppercase ${
          oc.alerta === "LOTADO" ? "bg-destructive text-destructive-foreground"
          : oc.alerta === "POUCAS_VAGAS" ? "bg-warning text-warning-foreground"
          : "bg-success/15 text-success"
        }`}>
          {oc.alerta === "LOTADO" ? "Lotado" : oc.alerta === "POUCAS_VAGAS" ? "Poucas vagas" : "Disponível"}
        </span>
      </header>
      <div className="px-5 py-3 border-b bg-muted/30">
        <div className="flex items-center justify-between text-xs mb-1.5">
          <span className="text-muted-foreground">Ocupação</span>
          <span className="font-mono font-semibold">
            {oc.ocupados}/{oc.capacidade} · <span className={oc.lotado ? "text-destructive" : "text-success"}>{oc.restantes} vagas restantes</span>
          </span>
        </div>
        <div className="h-2 rounded-full bg-background overflow-hidden">
          <div className={`h-full ${oc.alerta === "LOTADO" ? "bg-destructive" : oc.alerta === "POUCAS_VAGAS" ? "bg-warning" : "bg-success"}`} style={{ width: `${pct}%` }} />
        </div>
      </div>
      {lista.length === 0 ? (
        <p className="px-5 py-4 text-xs text-muted-foreground">Nenhum paciente vinculado a este veículo na data.</p>
      ) : (
        <table className="w-full text-xs">
          <thead className="text-muted-foreground uppercase">
            <tr>
              <th className="text-left px-5 py-2 w-16">Hora</th>
              <th className="text-left px-5 py-2">Paciente</th>
              <th className="text-left px-5 py-2">Destino</th>
              <th className="text-right px-5 py-2 w-20">Acomp.</th>
              <th className="text-right px-5 py-2 w-20">Lugares</th>
            </tr>
          </thead>
          <tbody>
            {lista.map((r) => {
              const acomp = getAcompanhantes(r).length;
              return (
                <tr key={r.id} className="border-t">
                  <td className="px-5 py-2 font-mono">{r.horario_procedimento.slice(0, 5)}</td>
                  <td className="px-5 py-2 font-medium">{r.nome_paciente}</td>
                  <td className="px-5 py-2">{r.municipio_destino}<div className="text-muted-foreground">{r.unidade_destino}</div></td>
                  <td className="px-5 py-2 text-right tabular-nums">{acomp}</td>
                  <td className="px-5 py-2 text-right tabular-nums font-semibold">{lugaresDeAgendamento(r)}</td>
                </tr>
              );
            })}
            <tr className="border-t bg-muted/40 font-semibold">
              <td colSpan={3} className="px-5 py-2 text-right">Total de passageiros:</td>
              <td className="px-5 py-2 text-right tabular-nums">{lista.reduce((s, r) => s + getAcompanhantes(r).length, 0)}</td>
              <td className="px-5 py-2 text-right tabular-nums">{oc.ocupados}</td>
            </tr>
          </tbody>
        </table>
      )}
    </div>
  );
}
