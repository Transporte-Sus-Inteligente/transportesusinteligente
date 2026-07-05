import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { Download, FileDown, Printer } from "lucide-react";
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, CartesianGrid,
  LineChart, Line, PieChart, Pie, Cell, Legend,
} from "recharts";
import { PageHeader } from "@/components/AppShell";
import { DateRangeFilter, formatRangeBR } from "@/components/DateRangeFilter";
import {
  listarAgendamentosPorTipo, getAcompanhantes, STATUS_LIST, getUsuarioAtual,
  type Agendamento,
} from "@/lib/agendamentos";
import {
  listarProgramacoesHemodialise, MUNICIPIOS_HEMODIALISE, DIAS_SEMANA,
} from "@/lib/hemodialise";
import {
  exportarExcelHemodialise, gerarPDFHemodialise, type FiltrosHemodialise, type KPIsHemodialise,
} from "@/lib/relatoriosHemodialise";

export const Route = createFileRoute("/hemodialise/relatorios")({
  head: () => ({
    meta: [
      { title: "Relatórios de Hemodiálise — Barra do Piraí" },
      { name: "description", content: "Relatórios exclusivos dos transportes sanitários para hemodiálise." },
    ],
  }),
  component: RelatoriosHemodialise,
});

const CHART_COLORS = ["#2563eb", "#0891b2", "#059669", "#d97706", "#dc2626", "#7c3aed", "#db2777"];

type Agrup = "paciente" | "municipio" | "clinica" | "veiculo" | "motorista" | "dia_semana" | "status";

function dowFromISO(iso: string): number {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay();
}

function RelatoriosHemodialise() {
  const hoje = new Date().toISOString().slice(0, 10);
  const inicioPadrao = new Date(); inicioPadrao.setDate(inicioPadrao.getDate() - 30);
  const [inicio, setInicio] = useState(inicioPadrao.toISOString().slice(0, 10));
  const [fim, setFim] = useState(hoje);
  const [municipio, setMunicipio] = useState("");
  const [clinica, setClinica] = useState("");
  const [paciente, setPaciente] = useState("");
  const [cpf, setCpf] = useState("");
  const [veiculo, setVeiculo] = useState("");
  const [motorista, setMotorista] = useState("");
  const [status, setStatus] = useState("");
  const [diaSemana, setDiaSemana] = useState<string>("");
  const [progAtivo, setProgAtivo] = useState<"todas" | "ativas" | "inativas">("todas");
  const [agrup, setAgrup] = useState<Agrup>("paciente");

  const { data: rows = [] } = useQuery<Agendamento[]>({
    queryKey: ["agendamentos", "hemodialise"],
    queryFn: () => listarAgendamentosPorTipo("hemodialise"),
  });

  const { data: programacoes = [] } = useQuery({
    queryKey: ["programacoes_hemodialise"],
    queryFn: listarProgramacoesHemodialise,
  });

  const filtrados = useMemo(() => {
    const u = (s: string) => s.trim().toLowerCase();
    const progIdsAtivas = new Set(programacoes.filter((p) => p.ativo).map((p) => p.id));
    const progIdsInativas = new Set(programacoes.filter((p) => !p.ativo).map((p) => p.id));
    return rows.filter((r) => {
      if (r.data_viagem < inicio || r.data_viagem > fim) return false;
      if (municipio && r.municipio_destino !== municipio) return false;
      if (clinica && !u(r.unidade_destino ?? "").includes(u(clinica))) return false;
      if (paciente && !u(r.nome_paciente).includes(u(paciente))) return false;
      if (cpf && !(r.cpf ?? "").replace(/\D/g, "").includes(cpf.replace(/\D/g, ""))) return false;
      if (veiculo && !u(`${r.veiculo ?? ""} ${r.veiculo_placa ?? ""}`).includes(u(veiculo))) return false;
      if (motorista && !u(r.motorista_nome ?? "").includes(u(motorista))) return false;
      if (status && r.status !== status) return false;
      if (diaSemana !== "" && dowFromISO(r.data_viagem) !== Number(diaSemana)) return false;
      if (progAtivo !== "todas") {
        const pid = r.programacao_hemodialise_id;
        if (!pid) return progAtivo === "inativas" ? false : false;
        if (progAtivo === "ativas" && !progIdsAtivas.has(pid)) return false;
        if (progAtivo === "inativas" && !progIdsInativas.has(pid)) return false;
      }
      return true;
    });
  }, [rows, programacoes, inicio, fim, municipio, clinica, paciente, cpf, veiculo, motorista, status, diaSemana, progAtivo]);

  const kpis = useMemo<KPIsHemodialise & { pacientesAtivos: number; progAtivas: number; progInativas: number }>(() => {
    let realizados = 0, confirmados = 0, faltas = 0, cancelados = 0, semContato = 0, semVeiculo = 0, comAcomp = 0, totalAcomp = 0;
    const municipios = new Set<string>();
    const clinicas = new Set<string>();
    for (const r of filtrados) {
      if (r.status === "Realizado") realizados++;
      if (r.status === "Confirmado") confirmados++;
      if (r.status === "Faltou") faltas++;
      if (r.status === "Cancelado") cancelados++;
      if (r.status === "Sem contato") semContato++;
      if (!r.veiculo_id) semVeiculo++;
      const acomp = getAcompanhantes(r);
      if (acomp.length > 0) comAcomp++;
      totalAcomp += acomp.length;
      if (r.municipio_destino) municipios.add(r.municipio_destino);
      if (r.unidade_destino) clinicas.add(r.unidade_destino);
    }
    const pacientesAtivos = new Set(programacoes.filter((p) => p.ativo).map((p) => p.paciente_id)).size;
    const progAtivas = programacoes.filter((p) => p.ativo).length;
    const progInativas = programacoes.filter((p) => !p.ativo).length;
    return {
      transportesGerados: filtrados.length,
      realizados, confirmados, faltas, cancelados, semContato,
      aguardandoLogistica: semVeiculo,
      semVeiculo,
      comAcompanhante: comAcomp,
      totalAcompanhantes: totalAcomp,
      municipios: municipios.size,
      clinicas: clinicas.size,
      pacientesAtivos, progAtivas, progInativas,
    };
  }, [filtrados, programacoes]);

  // Agrupamentos
  const grupos = useMemo(() => {
    const m = new Map<string, Agendamento[]>();
    for (const r of filtrados) {
      let k = "—";
      switch (agrup) {
        case "paciente": k = r.nome_paciente; break;
        case "municipio": k = r.municipio_destino || "—"; break;
        case "clinica": k = r.unidade_destino || "—"; break;
        case "veiculo": k = [r.veiculo, r.veiculo_placa].filter(Boolean).join(" · ") || "Sem veículo"; break;
        case "motorista": k = r.motorista_nome ?? "Sem motorista"; break;
        case "dia_semana": k = DIAS_SEMANA[dowFromISO(r.data_viagem)]?.longo ?? "—"; break;
        case "status": k = r.status; break;
      }
      if (!m.has(k)) m.set(k, []);
      m.get(k)!.push(r);
    }
    return [...m.entries()].sort((a, b) => b[1].length - a[1].length);
  }, [filtrados, agrup]);

  const tabelaOrdenada = useMemo(() => {
    return [...filtrados].sort((a, b) =>
      a.data_viagem.localeCompare(b.data_viagem) ||
      (a.municipio_destino ?? "").localeCompare(b.municipio_destino ?? "") ||
      (a.unidade_destino ?? "").localeCompare(b.unidade_destino ?? "") ||
      a.horario_procedimento.localeCompare(b.horario_procedimento) ||
      a.nome_paciente.localeCompare(b.nome_paciente),
    );
  }, [filtrados]);

  // Gráficos
  const porMunicipio = useMemo(
    () => MUNICIPIOS_HEMODIALISE.map((m) => ({
      name: m,
      total: filtrados.filter((r) => r.municipio_destino === m).length,
    })).filter((x) => x.total > 0),
    [filtrados],
  );

  const porClinica = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of filtrados) m.set(r.unidade_destino, (m.get(r.unidade_destino) ?? 0) + 1);
    return [...m.entries()].map(([name, total]) => ({ name, total })).sort((a, b) => b.total - a.total).slice(0, 10);
  }, [filtrados]);

  const evolucaoMensal = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of filtrados) {
      const k = r.data_viagem.slice(0, 7);
      m.set(k, (m.get(k) ?? 0) + 1);
    }
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([name, total]) => ({ name, total }));
  }, [filtrados]);

  const evolucaoSemanal = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of filtrados) {
      const [y, mo, d] = r.data_viagem.split("-").map(Number);
      const dt = new Date(Date.UTC(y, mo - 1, d));
      const dow = dt.getUTCDay();
      dt.setUTCDate(dt.getUTCDate() - dow);
      const k = dt.toISOString().slice(0, 10);
      m.set(k, (m.get(k) ?? 0) + 1);
    }
    return [...m.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([name, total]) => ({ name, total }));
  }, [filtrados]);

  const statusChart = useMemo(() => STATUS_LIST.map((s) => ({
    name: s, total: filtrados.filter((r) => r.status === s).length,
  })).filter((x) => x.total > 0), [filtrados]);

  const veiculosTop = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of filtrados) {
      const k = [r.veiculo, r.veiculo_placa].filter(Boolean).join(" · ") || "Sem veículo";
      m.set(k, (m.get(k) ?? 0) + 1);
    }
    return [...m.entries()].map(([name, total]) => ({ name, total })).sort((a, b) => b.total - a.total).slice(0, 8);
  }, [filtrados]);

  const motoristasTop = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of filtrados) {
      const k = r.motorista_nome ?? "Sem motorista";
      m.set(k, (m.get(k) ?? 0) + 1);
    }
    return [...m.entries()].map(([name, total]) => ({ name, total })).sort((a, b) => b.total - a.total).slice(0, 8);
  }, [filtrados]);

  const ocupacaoMediaVeiculo = useMemo(() => {
    const m = new Map<string, { pass: number; viagens: Set<string> }>();
    for (const r of filtrados) {
      const k = [r.veiculo, r.veiculo_placa].filter(Boolean).join(" · ") || "Sem veículo";
      if (!m.has(k)) m.set(k, { pass: 0, viagens: new Set() });
      const rec = m.get(k)!;
      const viagemKey = `${r.data_viagem}|${r.horario_saida ?? ""}`;
      rec.viagens.add(viagemKey);
      rec.pass += 1 + getAcompanhantes(r).length;
    }
    return [...m.entries()].map(([name, v]) => ({
      name,
      media: v.viagens.size ? Number((v.pass / v.viagens.size).toFixed(2)) : 0,
    })).sort((a, b) => b.media - a.media).slice(0, 8);
  }, [filtrados]);

  const filtrosObj: FiltrosHemodialise = {
    inicio, fim,
    municipio: municipio || undefined,
    clinica: clinica || undefined,
    paciente: paciente || undefined,
    cpf: cpf || undefined,
    veiculo: veiculo || undefined,
    motorista: motorista || undefined,
    status: status || undefined,
    dia_semana: diaSemana !== "" ? DIAS_SEMANA[Number(diaSemana)]?.longo : undefined,
  };

  async function baixarExcel() {
    const usuario = await getUsuarioAtual();
    exportarExcelHemodialise(tabelaOrdenada, { ...filtrosObj, usuario_emissao: usuario }, kpis);
  }
  async function baixarPDF() {
    const usuario = await getUsuarioAtual();
    gerarPDFHemodialise(tabelaOrdenada, { ...filtrosObj, usuario_emissao: usuario }, kpis);
  }

  return (
    <>
      <PageHeader
        title="Relatórios de Hemodiálise"
        description={`Período: ${formatRangeBR(inicio, fim)} · ${filtrados.length} transporte(s)`}
        actions={
          <div className="flex flex-wrap gap-2">
            <button onClick={baixarExcel} className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-success text-success-foreground text-sm font-semibold hover:opacity-90">
              <Download className="h-4 w-4" /> Excel
            </button>
            <button onClick={baixarPDF} className="inline-flex items-center gap-2 h-10 px-4 rounded-lg border text-sm font-semibold hover:bg-muted">
              <FileDown className="h-4 w-4" /> PDF
            </button>
            <button onClick={() => window.print()} className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90">
              <Printer className="h-4 w-4" /> Imprimir
            </button>
          </div>
        }
      />

      <div className="p-8 space-y-6">
        {/* Filtros */}
        <div className="rounded-xl border bg-card p-4 space-y-3 no-print">
          <DateRangeFilter inicio={inicio} fim={fim} onChange={(i, f) => { setInicio(i); setFim(f); }} />
          <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
            <select value={municipio} onChange={(e) => setMunicipio(e.target.value)} className="h-9 px-2 border rounded text-sm">
              <option value="">Todos os municípios</option>
              {MUNICIPIOS_HEMODIALISE.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
            <input placeholder="Clínica" value={clinica} onChange={(e) => setClinica(e.target.value)} className="h-9 px-2 border rounded text-sm" />
            <input placeholder="Paciente" value={paciente} onChange={(e) => setPaciente(e.target.value)} className="h-9 px-2 border rounded text-sm" />
            <input placeholder="CPF" value={cpf} onChange={(e) => setCpf(e.target.value)} className="h-9 px-2 border rounded text-sm" />
            <input placeholder="Veículo/Placa" value={veiculo} onChange={(e) => setVeiculo(e.target.value)} className="h-9 px-2 border rounded text-sm" />
            <input placeholder="Motorista" value={motorista} onChange={(e) => setMotorista(e.target.value)} className="h-9 px-2 border rounded text-sm" />
            <select value={status} onChange={(e) => setStatus(e.target.value)} className="h-9 px-2 border rounded text-sm">
              <option value="">Todos os status</option>
              {STATUS_LIST.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <select value={diaSemana} onChange={(e) => setDiaSemana(e.target.value)} className="h-9 px-2 border rounded text-sm">
              <option value="">Todos os dias</option>
              {DIAS_SEMANA.map((d) => <option key={d.valor} value={d.valor}>{d.longo}</option>)}
            </select>
            <select value={progAtivo} onChange={(e) => setProgAtivo(e.target.value as never)} className="h-9 px-2 border rounded text-sm">
              <option value="todas">Programações: todas</option>
              <option value="ativas">Somente ativas</option>
              <option value="inativas">Somente inativas</option>
            </select>
          </div>
          <div className="flex items-center gap-2 text-sm">
            <label className="text-muted-foreground">Agrupar por:</label>
            <select value={agrup} onChange={(e) => setAgrup(e.target.value as Agrup)} className="h-9 px-2 border rounded text-sm">
              <option value="paciente">Paciente</option>
              <option value="municipio">Município</option>
              <option value="clinica">Clínica</option>
              <option value="veiculo">Veículo</option>
              <option value="motorista">Motorista</option>
              <option value="dia_semana">Dia da semana</option>
              <option value="status">Status</option>
            </select>
          </div>
        </div>

        {/* KPIs */}
        <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-2">
          <Kpi label="Pacientes ativos" value={kpis.pacientesAtivos} />
          <Kpi label="Prog. ativas" value={kpis.progAtivas} tone="success" />
          <Kpi label="Prog. inativas" value={kpis.progInativas} />
          <Kpi label="Gerados" value={kpis.transportesGerados} />
          <Kpi label="Realizados" value={kpis.realizados} tone="success" />
          <Kpi label="Confirmados" value={kpis.confirmados} tone="success" />
          <Kpi label="Faltas" value={kpis.faltas} tone="warning" />
          <Kpi label="Cancelados" value={kpis.cancelados} tone="destructive" />
          <Kpi label="Sem contato" value={kpis.semContato} />
          <Kpi label="Aguard. logística" value={kpis.aguardandoLogistica} tone="warning" />
          <Kpi label="Sem veículo" value={kpis.semVeiculo} tone="warning" />
          <Kpi label="C/ acompanhante" value={kpis.comAcompanhante} />
          <Kpi label="Acompanhantes" value={kpis.totalAcompanhantes} />
          <Kpi label="Municípios" value={kpis.municipios} />
          <Kpi label="Clínicas" value={kpis.clinicas} />
        </div>

        {/* Gráficos */}
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 no-print">
          <ChartCard title="Transportes por município">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={porMunicipio}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                <XAxis dataKey="name" fontSize={11} />
                <YAxis fontSize={11} />
                <Tooltip />
                <Bar dataKey="total" fill={CHART_COLORS[0]} radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          <ChartCard title="Transportes por clínica (top 10)">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={porClinica} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                <XAxis type="number" fontSize={11} />
                <YAxis type="category" dataKey="name" fontSize={10} width={140} />
                <Tooltip />
                <Bar dataKey="total" fill={CHART_COLORS[1]} radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          <ChartCard title="Evolução mensal">
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={evolucaoMensal}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                <XAxis dataKey="name" fontSize={11} />
                <YAxis fontSize={11} />
                <Tooltip />
                <Line type="monotone" dataKey="total" stroke={CHART_COLORS[2]} strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </ChartCard>

          <ChartCard title="Evolução semanal">
            <ResponsiveContainer width="100%" height={240}>
              <LineChart data={evolucaoSemanal}>
                <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                <XAxis dataKey="name" fontSize={10} />
                <YAxis fontSize={11} />
                <Tooltip />
                <Line type="monotone" dataKey="total" stroke={CHART_COLORS[5]} strokeWidth={2} />
              </LineChart>
            </ResponsiveContainer>
          </ChartCard>

          <ChartCard title="Distribuição por status">
            <ResponsiveContainer width="100%" height={240}>
              <PieChart>
                <Pie data={statusChart} dataKey="total" nameKey="name" outerRadius={80} label>
                  {statusChart.map((_, i) => <Cell key={i} fill={CHART_COLORS[i % CHART_COLORS.length]} />)}
                </Pie>
                <Tooltip />
                <Legend />
              </PieChart>
            </ResponsiveContainer>
          </ChartCard>

          <ChartCard title="Veículos mais utilizados">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={veiculosTop} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                <XAxis type="number" fontSize={11} />
                <YAxis type="category" dataKey="name" fontSize={10} width={140} />
                <Tooltip />
                <Bar dataKey="total" fill={CHART_COLORS[3]} radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          <ChartCard title="Motoristas mais utilizados">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={motoristasTop} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                <XAxis type="number" fontSize={11} />
                <YAxis type="category" dataKey="name" fontSize={10} width={140} />
                <Tooltip />
                <Bar dataKey="total" fill={CHART_COLORS[6]} radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>

          <ChartCard title="Ocupação média por veículo (pass./viagem)">
            <ResponsiveContainer width="100%" height={240}>
              <BarChart data={ocupacaoMediaVeiculo} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" opacity={0.3} />
                <XAxis type="number" fontSize={11} />
                <YAxis type="category" dataKey="name" fontSize={10} width={140} />
                <Tooltip />
                <Bar dataKey="media" fill={CHART_COLORS[4]} radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </ChartCard>
        </div>

        {/* Agrupamento */}
        <div className="rounded-xl border bg-card overflow-hidden">
          <div className="px-4 py-3 border-b bg-muted/40 text-sm font-semibold">
            Agrupamento por {agrup.replace("_", " ")}
          </div>
          {grupos.length === 0 ? (
            <p className="text-center text-muted-foreground py-6 text-sm">Sem dados no período.</p>
          ) : (
            <table className="w-full text-xs">
              <thead className="bg-muted/20">
                <tr>
                  <th className="text-left px-3 py-2 border-b">Grupo</th>
                  <th className="text-right px-3 py-2 border-b">Total</th>
                  <th className="text-right px-3 py-2 border-b">Realizados</th>
                  <th className="text-right px-3 py-2 border-b">Confirmados</th>
                  <th className="text-right px-3 py-2 border-b">Faltas</th>
                  <th className="text-right px-3 py-2 border-b">Cancelados</th>
                  <th className="text-right px-3 py-2 border-b">Acompanhantes</th>
                </tr>
              </thead>
              <tbody>
                {grupos.map(([grupo, lista]) => {
                  const r = lista.filter((x) => x.status === "Realizado").length;
                  const c = lista.filter((x) => x.status === "Confirmado").length;
                  const f = lista.filter((x) => x.status === "Faltou").length;
                  const ca = lista.filter((x) => x.status === "Cancelado").length;
                  const ac = lista.reduce((s, x) => s + getAcompanhantes(x).length, 0);
                  return (
                    <tr key={grupo} className="border-b last:border-0">
                      <td className="px-3 py-1.5 font-medium">{grupo}</td>
                      <td className="px-3 py-1.5 text-right font-mono">{lista.length}</td>
                      <td className="px-3 py-1.5 text-right font-mono text-success">{r}</td>
                      <td className="px-3 py-1.5 text-right font-mono">{c}</td>
                      <td className="px-3 py-1.5 text-right font-mono text-warning">{f}</td>
                      <td className="px-3 py-1.5 text-right font-mono text-destructive">{ca}</td>
                      <td className="px-3 py-1.5 text-right font-mono">{ac}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Tabela principal */}
        <div className="rounded-xl border bg-card overflow-hidden print-area">
          <div className="px-4 py-3 border-b bg-muted/40 text-sm font-semibold">
            Transportes ({tabelaOrdenada.length})
          </div>
          {tabelaOrdenada.length === 0 ? (
            <p className="text-center text-muted-foreground py-12 text-sm">
              Nenhum transporte de hemodiálise nos filtros selecionados.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead className="bg-muted/20">
                  <tr>
                    <th className="text-left px-3 py-1.5 border-b">Data</th>
                    <th className="text-left px-3 py-1.5 border-b">Paciente</th>
                    <th className="text-left px-3 py-1.5 border-b">CPF</th>
                    <th className="text-left px-3 py-1.5 border-b">Município</th>
                    <th className="text-left px-3 py-1.5 border-b">Clínica</th>
                    <th className="text-left px-3 py-1.5 border-b">Hemo.</th>
                    <th className="text-left px-3 py-1.5 border-b">Saída</th>
                    <th className="text-left px-3 py-1.5 border-b">Retorno</th>
                    <th className="text-left px-3 py-1.5 border-b">Veículo</th>
                    <th className="text-left px-3 py-1.5 border-b">Motorista</th>
                    <th className="text-right px-3 py-1.5 border-b">Acomp.</th>
                    <th className="text-left px-3 py-1.5 border-b">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {tabelaOrdenada.map((r) => (
                    <tr key={r.id} className="border-b last:border-0">
                      <td className="px-3 py-1.5">{r.data_viagem.split("-").reverse().join("/")}</td>
                      <td className="px-3 py-1.5 font-medium">{r.nome_paciente}</td>
                      <td className="px-3 py-1.5">{r.cpf}</td>
                      <td className="px-3 py-1.5">{r.municipio_destino}</td>
                      <td className="px-3 py-1.5">{r.unidade_destino}</td>
                      <td className="px-3 py-1.5 font-mono">{r.horario_procedimento.slice(0, 5)}</td>
                      <td className="px-3 py-1.5 font-mono">{r.horario_saida?.slice(0, 5) ?? "—"}</td>
                      <td className="px-3 py-1.5 font-mono">{r.horario_retorno_previsto?.slice(0, 5) ?? "—"}</td>
                      <td className="px-3 py-1.5">{[r.veiculo, r.veiculo_placa].filter(Boolean).join(" · ") || "—"}</td>
                      <td className="px-3 py-1.5">{r.motorista_nome ?? "—"}</td>
                      <td className="px-3 py-1.5 text-right font-mono">{getAcompanhantes(r).length}</td>
                      <td className="px-3 py-1.5">{r.status}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </div>
    </>
  );
}

function Kpi({ label, value, tone }: { label: string; value: number; tone?: "success" | "warning" | "destructive" }) {
  const color =
    tone === "success" ? "text-success" :
    tone === "warning" ? "text-warning" :
    tone === "destructive" ? "text-destructive" : "text-foreground";
  return (
    <div className="rounded-lg border bg-card px-3 py-2">
      <div className="text-[10px] uppercase tracking-wide text-muted-foreground">{label}</div>
      <div className={`text-xl font-bold tabular-nums ${color}`}>{value}</div>
    </div>
  );
}

function ChartCard({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <div className="text-sm font-semibold mb-2">{title}</div>
      {children}
    </div>
  );
}
