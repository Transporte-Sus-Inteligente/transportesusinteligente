import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  atualizarAgendamento, cancelarAgendamento, listarAgendamentos,
  STATUS_LIST, type Agendamento, type StatusAgendamento, getAcompanhantes,
  getStatusIdentificacaoAcompanhantes,
  ajustarQuantidadeAcompanhantes,
} from "@/lib/agendamentos";
import {
  listarVeiculos, calcularOcupacao, lugaresDeAgendamento, detectarConflitoHorario,
  getRestricaoVeiculo, veiculoCompativelComRestricao, tiposPermitidosPorRestricao,
  veiculoBloqueadoPorRestricao, prioridadeNaoAtendida, restricaoEhObrigatoria,
  RESTRICAO_VEICULO_LABEL, RESTRICAO_VEICULO_BADGE,
  type TipoVeiculo, type RestricaoVeiculo,
} from "@/lib/veiculos";
import { listarMotoristas } from "@/lib/motoristas";
import { exportarExcel, gerarRelatorioPDF } from "@/lib/exporters";
import { PageHeader } from "@/components/AppShell";
import { StatusBadge } from "@/components/StatusBadge";
import { 
  Download, Pencil, X, Save, Printer, Truck, FileDown, 
  CalendarPlus, AlertTriangle, Info, Lock, Users, 
  ChevronDown, ChevronRight, SlidersHorizontal, Clock, 
  Car, Calendar, ChevronLeft, Search, Filter, MoreHorizontal,
  HeartPulse, Stethoscope, ClipboardList, Upload
} from "lucide-react";
import { UnidadeCombobox, MunicipioCombobox } from "@/components/UnidadeCombobox";
import { localizarViagemPorHorarioPaciente, viagensDoVeiculoNaData, type ViagemExistente } from "@/lib/viagens";
import { detectarProximidade, MOTIVO_LABEL, type AgendamentoProximo } from "@/lib/proximidade";
import { useAuth } from "@/lib/auth";
import { LoteTransporteDialog } from "@/components/LoteTransporteDialog";
import { ImportarAgendamentosDialog } from "@/components/ImportarAgendamentosDialog";
import {
  temMaqueiro, temCuidadosEspeciais, temRestricaoVeiculo, temComorbidade,
  temAtencaoOperacional, getObservacaoTransporte,
  getComorbidades, temPrioridadeCarroPasseio, obterAlertasOperacionais,
  ALERTA_LABEL
} from "@/lib/alertasOperacionais";
import { AlertasBadges, AlertaBadge, BadgePrioridadeNaoAtendida } from "@/components/AlertasBadges";
import { PlanejarPorVeiculoDialog } from "@/components/PlanejarPorVeiculoDialog";
import { RelatorioApoioLogisticoDialog } from "@/components/RelatorioApoioLogisticoDialog";
import { PacienteDropdown } from "@/components/PacienteDropdown";
import { ExcelColumnFilter } from "@/components/ExcelColumnFilter";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { format, addDays, subDays, parseISO, isSameDay } from "date-fns";
import { ptBR } from "date-fns/locale";

import { aplicarRegraEmbarque, LOCAL_EMBARQUE_RESIDENCIA, saidaExigeResidencia } from "@/lib/embarque";

function horaHHMM(valor: string | null | undefined): string {
  const match = String(valor ?? "").trim().match(/^(\d{1,2}):(\d{2})(?::\d{2})?$/);
  if (!match) return "";
  return `${match[1].padStart(2, "0")}:${match[2]}`;
}

function textoBusca(valor: string | null | undefined): string {
  return (valor ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();
}

export const Route = createFileRoute("/base")({
  head: () => ({
    meta: [
      { title: "Base de Dados — Transporte de Pacientes" },
      { name: "description", content: "Tabela completa com todos os agendamentos registrados." },
    ],
  }),
  component: BaseDados,
});

const MUNICIPIOS_PRIORITARIOS = ["VOLTA REDONDA", "BARRA MANSA", "RIO DE JANEIRO"];
function prioridadeMunicipio(nome: string): number {
  const n = textoBusca(nome).toUpperCase();
  const idx = MUNICIPIOS_PRIORITARIOS.findIndex((m) => textoBusca(m).toUpperCase() === n);
  return idx === -1 ? 999 : idx;
}

type SituacaoTransporte = "" | "sem_veiculo" | "com_veiculo" | "sem_motorista" | "completo" | "capacidade_pendente";
type FaixaPassageiros = "" | "1" | "2" | "3+";

function BaseDados() {
  const qc = useQueryClient();
  const { data: rows = [] } = useQuery({ queryKey: ["agendamentos"], queryFn: listarAgendamentos });

  const [data, setData] = useState(() => new Date().toISOString().slice(0, 10));
  const [aba, setAba] = useState<"pendentes" | "alocados" | "todos">("pendentes");
  
  // Filtros tipo Excel (Sets de valores selecionados)
  const [filtrosMun, setFiltrosMun] = useState<Set<string>>(new Set());
  const [filtrosHor, setFiltrosHor] = useState<Set<string>>(new Set());
  const [filtrosUni, setFiltrosUni] = useState<Set<string>>(new Set());
  const [filtrosSit, setFiltrosSit] = useState<Set<string>>(new Set());

  const [importOpen, setImportOpen] = useState(false);
  const [paciente, setPaciente] = useState("");
  const [municipio, setMunicipio] = useState(""); // Mantido para o dropdown legado/auxiliar se necessário
  const [unidade, setUnidade] = useState("");
  const [procedimento, setProcedimento] = useState("");
  const [horarioFiltro, setHorarioFiltro] = useState("");
  const [tipoFiltro, setTipoFiltro] = useState<"" | "intermunicipal" | "municipal" | "hemodialise">("");
  const [status, setStatus] = useState<StatusAgendamento | "">("");
  const [situacao, setSituacao] = useState<SituacaoTransporte>("");
  const [faixaPax, setFaixaPax] = useState<FaixaPassageiros>("");
  const [restricao, setRestricao] = useState<"" | RestricaoVeiculo>("");
  const [maqueiroFiltro, setMaqueiroFiltro] = useState<"" | "sim" | "nao">("");
  const [cuidadosFiltro, setCuidadosFiltro] = useState<"" | "sim" | "nao">("");
  const [atencaoFiltro, setAtencaoFiltro] = useState<"" | "sim" | "nao">("");
  const [atencoesPrimeiro, setAtencoesPrimeiro] = useState(false);
  const [modoCompacto, setModoCompacto] = useState(true);
  const [maisFiltros, setMaisFiltros] = useState(false);
  const [editing, setEditing] = useState<Agendamento | null>(null);
  const [transp, setTransp] = useState<Agendamento | null>(null);
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [loteOpen, setLoteOpen] = useState(false);
  const [planejarPorVeiculoOpen, setPlanejarPorVeiculoOpen] = useState(false);
  const [apoioOpen, setApoioOpen] = useState(false);
  const [planejarSeed, setPlanejarSeed] = useState<{
    data: string; veiculoId?: string | null; motoristaId?: string | null; ids: string[];
  } | null>(null);

  const [avisoPrune, setAvisoPrune] = useState<number>(0);

  function toggleSel(id: string) {
    setSelecionados((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
  }
  function limparSel() { setSelecionados(new Set()); }

  const filtered = useMemo(() => {
    let arr = rows.filter((r) => {
      // 1. Data (Obrigatório por ser a única separação)
      if (data && r.data_viagem !== data) return false;

      // 2. Abas (Pendentes / Alocados / Todos)
      const temTransporte = !!(r.veiculo_id || r.veiculo_placa);
      if (aba === "pendentes" && temTransporte) return false;
      if (aba === "alocados" && !temTransporte) return false;

      // 3. Filtros Excel (Sets)
      if (filtrosMun.size > 0 && !filtrosMun.has(r.municipio_destino || "")) return false;
      if (filtrosHor.size > 0 && !filtrosHor.has((r.horario_procedimento || "").slice(0, 5))) return false;
      if (filtrosUni.size > 0 && !filtrosUni.has(r.unidade_destino || "")) return false;
      
      const situacaoAg = !temTransporte ? "sem_veiculo" : (!!(r.motorista_id || r.motorista_nome) ? "completo" : "sem_motorista");
      if (filtrosSit.size > 0 && !filtrosSit.has(situacaoAg)) return false;

      // 4. Outros filtros (Busca por paciente, etc)
      if (paciente && !(r.nome_paciente.toLowerCase().includes(paciente.toLowerCase()) || r.cpf.includes(paciente))) return false;
      if (procedimento && !r.procedimento.toLowerCase().includes(procedimento.toLowerCase())) return false;
      if (tipoFiltro && (r as { tipo_transporte?: string }).tipo_transporte !== tipoFiltro) return false;
      if (status && r.status !== status) return false;
      
      const pax = lugaresDeAgendamento(r);
      if (faixaPax === "1" && pax !== 1) return false;
      if (faixaPax === "2" && pax !== 2) return false;
      if (faixaPax === "3+" && pax < 3) return false;
      
      const rest = getRestricaoVeiculo(r);
      if (restricao && rest !== restricao) return false;
      if (maqueiroFiltro === "sim" && !temMaqueiro(r)) return false;
      if (maqueiroFiltro === "nao" && temMaqueiro(r)) return false;
      if (cuidadosFiltro === "sim" && !temCuidadosEspeciais(r)) return false;
      if (cuidadosFiltro === "nao" && temCuidadosEspeciais(r)) return false;
      if (atencaoFiltro === "sim" && !temAtencaoOperacional(r)) return false;
      if (atencaoFiltro === "nao" && temAtencaoOperacional(r)) return false;
      
      return true;
    });

    function prioridadeAtencao(r: Agendamento): number {
      if (temRestricaoVeiculo(r)) return 0;
      if (temMaqueiro(r)) return 1;
      if (temCuidadosEspeciais(r)) return 2;
      return 9;
    }

    return [...arr].sort((a, b) => {
      if (atencoesPrimeiro) {
        const aa = prioridadeAtencao(a);
        const ab = prioridadeAtencao(b);
        if (aa !== ab) return aa - ab;
      }
      return (
        (a.horario_procedimento ?? "").localeCompare(b.horario_procedimento ?? "") ||
        (a.municipio_destino ?? "").localeCompare(b.municipio_destino ?? "", "pt-BR") ||
        (a.unidade_destino ?? "").localeCompare(b.unidade_destino ?? "", "pt-BR") ||
        (a.nome_paciente ?? "").localeCompare(b.nome_paciente ?? "", "pt-BR")
      );
    });
  }, [rows, data, aba, filtrosMun, filtrosHor, filtrosUni, filtrosSit, paciente, procedimento, tipoFiltro, status, faixaPax, restricao, maqueiroFiltro, cuidadosFiltro, atencaoFiltro, atencoesPrimeiro]);

  const kpis = useMemo(() => {
    const ativos = filtered.filter((r) => r.status !== "Cancelado");
    const passageiros = ativos.reduce((s, r) => s + lugaresDeAgendamento(r), 0);
    const acomp = ativos.reduce((s, r) => s + getAcompanhantes(r).length, 0);
    const comV = ativos.filter((r) => r.veiculo_id || r.veiculo_placa).length;
    const semV = ativos.length - comV;
    const veiculos = new Set(ativos.filter((r) => r.veiculo_placa).map((r) => r.veiculo_placa)).size;
    const municipios = new Set(ativos.map((r) => r.municipio_destino)).size;
    const comMaqueiro = ativos.filter(temMaqueiro).length;
    const comCuidados = ativos.filter(temCuidadosEspeciais).length;
    const comRestricao = ativos.filter(temRestricaoVeiculo).length;
    const comAtencao = ativos.filter(temAtencaoOperacional).length;
    return { agendamentos: ativos.length, pacientes: ativos.length, acomp, passageiros, comV, semV, veiculos, municipios, comMaqueiro, comCuidados, comRestricao, comAtencao };
  }, [filtered]);

  // Prune: remove da seleção pacientes que saíram do resultado dos filtros
  useEffect(() => {
    setSelecionados((s) => {
      if (s.size === 0) return s;
      const visiveis = new Set(filtered.map((r) => r.id));
      const n = new Set<string>();
      for (const id of s) if (visiveis.has(id)) n.add(id);
      if (n.size !== s.size) {
        setAvisoPrune(s.size - n.size);
        window.setTimeout(() => setAvisoPrune(0), 4000);
      }
      return n;
    });
  }, [filtered]);

  async function onCancel(r: Agendamento) {
    if (!confirm(`Cancelar agendamento de ${r.nome_paciente}?`)) return;
    try {
      await cancelarAgendamento(r.id);
      qc.invalidateQueries({ queryKey: ["agendamentos"] });
      toast.success("Agendamento cancelado.");
    } catch (e) { toast.error((e as Error).message); }
  }

  return (
    <>
      <PageHeader
        title="Base de Dados"
        description={`Organização dos transportes do dia — ${kpis.agendamentos} agendamento${kpis.agendamentos === 1 ? "" : "s"} · ${kpis.passageiros} passageiro${kpis.passageiros === 1 ? "" : "s"}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link to="/novo" className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90">
              <CalendarPlus className="h-4 w-4" /> Novo
            </Link>
            <button
              type="button"
              onClick={() => { setPlanejarSeed(null); setPlanejarPorVeiculoOpen(true); }}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-info text-info-foreground text-sm font-semibold hover:opacity-90"
            >
              <Truck className="h-4 w-4" /> Planejar por veículo
            </button>
            <button
              type="button"
              onClick={() => setApoioOpen(true)}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-lg border-2 border-primary text-primary text-sm font-semibold hover:bg-primary/10"
            >
              <ClipboardList className="h-4 w-4" /> Relatório de apoio logístico
            </button>

            <button onClick={() => setImportOpen(true)} className="inline-flex items-center gap-2 h-10 px-4 rounded-lg border text-sm font-semibold hover:bg-muted">
              <Upload className="h-4 w-4" /> Importar
            </button>
            <button onClick={() => exportarExcel(filtered)} className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-success text-success-foreground text-sm font-semibold hover:opacity-90">
              <Download className="h-4 w-4" /> Excel
            </button>
            <button
              onClick={() => gerarRelatorioPDF(filtered, data || new Date().toISOString().slice(0, 10))}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-lg border text-sm font-semibold hover:bg-muted"
            >
              <FileDown className="h-4 w-4" /> PDF
            </button>
          </div>
        }
      />
      <div className="p-8 space-y-5 pb-28">
        {/* Resumo do dia */}
        <div className="rounded-xl border bg-card p-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-xs">
          <span><strong className="text-base">{kpis.agendamentos}</strong> agendamentos</span>
          <span><strong className="text-base">{kpis.acomp}</strong> acompanhantes</span>
          <span><strong className="text-base text-primary">{kpis.passageiros}</strong> passageiros</span>
          <span className={kpis.semV > 0 ? "text-warning font-semibold" : "text-muted-foreground"}>{kpis.semV} sem veículo</span>
          <span className="text-success">{kpis.comV} com veículo</span>
          <span className="text-muted-foreground">{kpis.veiculos} veículo(s) utilizado(s)</span>
          <span className="text-muted-foreground">{kpis.municipios} município(s)</span>
          {kpis.comMaqueiro > 0 && (
            <span className="inline-flex items-center gap-1 text-warning font-semibold" title="Necessitam de maqueiro">
              <HeartPulse className="h-3.5 w-3.5" /> {kpis.comMaqueiro} maqueiro
            </span>
          )}
          {kpis.comCuidados > 0 && (
            <span className="inline-flex items-center gap-1 text-warning font-semibold" title="Com cuidados especiais informados">
              <Stethoscope className="h-3.5 w-3.5" /> {kpis.comCuidados} cuidados especiais
            </span>
          )}
          {kpis.comRestricao > 0 && (
            <span className="inline-flex items-center gap-1 text-warning font-semibold" title="Com restrição específica de veículo">
              <Car className="h-3.5 w-3.5" /> {kpis.comRestricao} restrição de veículo
            </span>
          )}
          {kpis.comAtencao > 0 && (
            <span className="inline-flex items-center gap-1 text-destructive font-semibold" title="Total com atenção operacional (sem duplicidade)">
              <AlertTriangle className="h-3.5 w-3.5" /> {kpis.comAtencao} atenção operacional
            </span>
          )}
          <div className="ml-auto inline-flex rounded-md border overflow-hidden">
            <button
              onClick={() => setModoCompacto(true)}
              className={`px-3 h-8 text-xs ${modoCompacto ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}
            >Lista compacta</button>
            <button
              onClick={() => setModoCompacto(false)}
              className={`px-3 h-8 text-xs ${!modoCompacto ? "bg-primary text-primary-foreground" : "hover:bg-muted"}`}
            >Lista detalhada</button>
          </div>
        </div>

        {/* Filtros compactos */}
        <div className="rounded-xl border bg-card p-3 space-y-3">
          <div className="flex flex-wrap gap-2 items-center">
            <PacienteDropdown
              pacientes={filtered}
              selecionados={selecionados}
              onToggle={toggleSel}
              onLimpar={limparSel}
              onSelecionarVisiveis={(ids) => {
                setSelecionados(s => {
                  const n = new Set(s);
                  for (const id of ids) n.add(id);
                  return n;
                });
              }}
            />
          </div>
          <div className="flex flex-wrap gap-2 items-center">
            <input type="date" value={data} onChange={(e) => setData(e.target.value)} className="filter" />
            <input placeholder="Município" value={municipio} onChange={(e) => setMunicipio(e.target.value)} className="filter" />
            <input placeholder="Unidade" value={unidade} onChange={(e) => setUnidade(e.target.value)} className="filter" />
            <input placeholder="Paciente / CPF" value={paciente} onChange={(e) => setPaciente(e.target.value)} className="filter flex-1 min-w-40" />
            <button
              onClick={() => setMaisFiltros((v) => !v)}
              className="inline-flex items-center gap-1.5 h-9 px-3 rounded-md border text-xs font-semibold hover:bg-muted"
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Mais filtros{(() => {
                const n = [horarioFiltro, procedimento, tipoFiltro, status, situacao, faixaPax, restricao, maqueiroFiltro, cuidadosFiltro, atencaoFiltro].filter(Boolean).length;
                return n > 0 ? ` (${n})` : "";
              })()}
              {maisFiltros ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
            </button>
            <button
              onClick={() => { setData(""); setMunicipio(""); setUnidade(""); setPaciente(""); setHorarioFiltro(""); setProcedimento(""); setTipoFiltro(""); setStatus(""); setSituacao(""); setFaixaPax(""); setRestricao(""); setMaqueiroFiltro(""); setCuidadosFiltro(""); setAtencaoFiltro(""); setAtencoesPrimeiro(false); }}
              className="h-9 px-3 rounded-md border text-xs hover:bg-muted"
            >Limpar filtros</button>
          </div>
          {maisFiltros && (
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-2 pt-2 border-t">
              <input type="time" placeholder="Horário" value={horarioFiltro} onChange={(e) => setHorarioFiltro(e.target.value)} className="filter" />
              <input placeholder="Procedimento" value={procedimento} onChange={(e) => setProcedimento(e.target.value)} className="filter" />
              <select value={tipoFiltro} onChange={(e) => setTipoFiltro(e.target.value as never)} className="filter">
                <option value="">Todos os tipos</option>
                <option value="intermunicipal">Intermunicipal</option>
                <option value="municipal">Municipal</option>
                <option value="hemodialise">Hemodiálise</option>
              </select>
              <select value={status} onChange={(e) => setStatus(e.target.value as never)} className="filter">
                <option value="">Todos os status</option>
                {STATUS_LIST.map((s) => <option key={s} value={s}>{s}</option>)}
              </select>
              <select value={situacao} onChange={(e) => setSituacao(e.target.value as SituacaoTransporte)} className="filter">
                <option value="">Situação do transporte</option>
                <option value="sem_veiculo">Sem veículo</option>
                <option value="com_veiculo">Com veículo</option>
                <option value="sem_motorista">Sem motorista</option>
                <option value="completo">Transporte completo</option>
                <option value="capacidade_pendente">Capacidade pendente</option>
              </select>
              <select value={faixaPax} onChange={(e) => setFaixaPax(e.target.value as FaixaPassageiros)} className="filter">
                <option value="">Passageiros: todos</option>
                <option value="1">1 passageiro</option>
                <option value="2">2 passageiros</option>
                <option value="3+">3 ou mais</option>
              </select>
              <select value={restricao} onChange={(e) => setRestricao(e.target.value as "" | RestricaoVeiculo)} className="filter">
                <option value="">Restrição de veículo: todos</option>
                <option value="sem_restricao">Sem restrição</option>
                <option value="carro_passeio">Carro de passeio</option>
                <option value="ambulancia">Ambulância</option>
                <option value="carro_passeio_ou_ambulancia">Carro de passeio ou ambulância</option>
              </select>
              <select value={maqueiroFiltro} onChange={(e) => setMaqueiroFiltro(e.target.value as "" | "sim" | "nao")} className="filter">
                <option value="">Maqueiro: todos</option>
                <option value="sim">Necessita de maqueiro</option>
                <option value="nao">Não necessita</option>
              </select>
              <select value={cuidadosFiltro} onChange={(e) => setCuidadosFiltro(e.target.value as "" | "sim" | "nao")} className="filter">
                <option value="">Cuidados especiais: todos</option>
                <option value="sim">Com cuidados informados</option>
                <option value="nao">Sem cuidados informados</option>
              </select>
              <select value={atencaoFiltro} onChange={(e) => setAtencaoFiltro(e.target.value as "" | "sim" | "nao")} className="filter">
                <option value="">Atenção operacional: todos</option>
                <option value="sim">Com alguma atenção</option>
                <option value="nao">Sem atenção</option>
              </select>
              <label className="filter inline-flex items-center gap-2 cursor-pointer">
                <input type="checkbox" checked={atencoesPrimeiro} onChange={(e) => setAtencoesPrimeiro(e.target.checked)} />
                <span>Atenções primeiro</span>
              </label>
            </div>
          )}
        </div>


        <GruposLogistica rows={filtered} compacto={modoCompacto} onDefinirTransporte={setTransp} onEditar={setEditing} onCancelar={onCancel} selecionados={selecionados} onToggleSel={toggleSel} setSelecionados={setSelecionados} />


      </div>

      {/* Barra fixa inferior de seleção em lote */}
      {selecionados.size > 0 && (() => {
        const sel = filtered.filter((r) => selecionados.has(r.id));
        const acomp = sel.reduce((s, p) => s + getAcompanhantes(p).length, 0);
        const pax = sel.reduce((s, p) => s + lugaresDeAgendamento(p), 0);
        const muns = new Set(sel.map((p) => p.municipio_destino)).size;
        const horarios = new Set(sel.map((p) => (p.horario_procedimento ?? "").slice(0, 5))).size;
        const unis = new Set(sel.map((p) => `${p.municipio_destino}|${p.unidade_destino}`)).size;
        const jaCom = sel.filter((p) => p.veiculo_id || p.veiculo_placa).length;
        return (
          <div className="fixed bottom-0 left-0 right-0 z-30 border-t bg-card/95 backdrop-blur shadow-lg px-4 py-3 flex flex-wrap items-center gap-3">
            <Users className="h-4 w-4 text-primary" />
            <span className="text-sm font-semibold">
              {sel.length} paciente(s) · {acomp} acomp. · <span className="text-primary">{pax} passageiros</span>
            </span>
            <span className="text-xs text-muted-foreground">
              {muns} município(s) · {horarios} horário(s) · {unis} unidade(s)
            </span>
            {jaCom > 0 && (
              <span className="text-xs inline-flex items-center gap-1 px-2 py-0.5 rounded bg-warning/15 text-warning font-semibold">
                <AlertTriangle className="h-3 w-3" /> {jaCom} já com veículo — será solicitada confirmação
              </span>
            )}
            {avisoPrune > 0 && (
              <span className="text-xs text-muted-foreground italic">
                ({avisoPrune} removido(s) da seleção pelo filtro)
              </span>
            )}
            <div className="ml-auto flex gap-2">
              <button onClick={limparSel} className="h-9 px-3 rounded border text-xs">Limpar seleção</button>
              <button
                onClick={() => setLoteOpen(true)}
                className="h-9 px-4 rounded bg-primary text-primary-foreground text-sm font-semibold inline-flex items-center gap-2 hover:opacity-90"
              >
                <Truck className="h-4 w-4" /> Definir transporte em lote
              </button>
            </div>
          </div>
        );
      })()}


      {editing && <EditDialog row={editing} onClose={() => { setEditing(null); qc.invalidateQueries({ queryKey: ["agendamentos"] }); }} />}
      {transp && <TransporteDialog row={transp} onClose={() => { setTransp(null); qc.invalidateQueries({ queryKey: ["agendamentos"] }); }} />}
      {loteOpen && (
        <LoteTransporteDialog
          pacientes={filtered.filter((r) => selecionados.has(r.id))}
          onClose={() => setLoteOpen(false)}
          onDone={() => { limparSel(); qc.invalidateQueries({ queryKey: ["agendamentos"] }); }}
        />
      )}
      {planejarPorVeiculoOpen && (
        <PlanejarPorVeiculoDialog
          dataInicial={planejarSeed?.data ?? data ?? undefined}
          veiculoInicialId={planejarSeed?.veiculoId ?? undefined}
          motoristaInicialId={planejarSeed?.motoristaId ?? undefined}
          preSelecionados={planejarSeed?.ids}
          onAbrirRelatorio={() => { setPlanejarPorVeiculoOpen(false); setApoioOpen(true); }}
          onClose={() => { setPlanejarPorVeiculoOpen(false); setPlanejarSeed(null); }}
          onDone={() => { setPlanejarPorVeiculoOpen(false); setPlanejarSeed(null); qc.invalidateQueries({ queryKey: ["agendamentos"] }); }}
        />
      )}
      {apoioOpen && (
        <RelatorioApoioLogisticoDialog
          dataInicial={data || undefined}
          selecionados={Array.from(selecionados)}
          onClose={() => setApoioOpen(false)}

        />
      )}



      <ImportarAgendamentosDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        onImportado={() => qc.invalidateQueries({ queryKey: ["agendamentos"] })}
      />

      <style>{`
        .filter { height:2.25rem; padding:0 0.625rem; border:1px solid var(--color-border); border-radius:0.375rem; font-size:0.8125rem; background:var(--color-background); outline:none; }
        .filter:focus { border-color: var(--color-primary); box-shadow: 0 0 0 2px color-mix(in oklab, var(--color-primary) 15%, transparent); }
      `}</style>
    </>
  );
}

type GrupoMun = { municipio: string; pacientes: Agendamento[] };

function agruparPorMunicipio(rows: Agendamento[]): GrupoMun[] {
  const map = new Map<string, Agendamento[]>();
  for (const r of rows) {
    const mun = r.municipio_destino || "—";
    if (!map.has(mun)) map.set(mun, []);
    map.get(mun)!.push(r);
  }
  const arr: GrupoMun[] = [];
  for (const [municipio, pacientes] of map) {
    pacientes.sort((a, b) =>
      ((a.horario_procedimento ?? "").slice(0, 5)).localeCompare((b.horario_procedimento ?? "").slice(0, 5)) ||
      (a.unidade_destino ?? "").localeCompare(b.unidade_destino ?? "", "pt-BR") ||
      (a.nome_paciente ?? "").localeCompare(b.nome_paciente ?? "", "pt-BR"),
    );
    arr.push({ municipio, pacientes });
  }
  arr.sort((a, b) => {
    const pa = prioridadeMunicipio(a.municipio);
    const pb = prioridadeMunicipio(b.municipio);
    if (pa !== pb) return pa - pb;
    return a.municipio.localeCompare(b.municipio, "pt-BR");
  });
  return arr;
}

type GruposLogisticaProps = {
  rows: Agendamento[];
  compacto: boolean;
  onDefinirTransporte: (r: Agendamento) => void;
  onEditar: (r: Agendamento) => void;
  onCancelar: (r: Agendamento) => void;
  selecionados: Set<string>;
  onToggleSel: (id: string) => void;
  setSelecionados: React.Dispatch<React.SetStateAction<Set<string>>>;
};

function GruposLogistica({ rows, compacto, onDefinirTransporte, onEditar, onCancelar, selecionados, onToggleSel, setSelecionados }: GruposLogisticaProps) {
  const grupos = useMemo(() => agruparPorMunicipio(rows), [rows]);
  const [expandidos, setExpandidos] = useState<Set<string>>(new Set());
  const [recolhidos, setRecolhidos] = useState<Set<string>>(new Set());

  if (grupos.length === 0) {
    return (
      <div className="rounded-xl border bg-card p-12 text-center text-muted-foreground text-sm">
        Nenhum agendamento encontrado com os filtros atuais.
      </div>
    );
  }
  const agora = new Date();

  function marcarLote(ids: string[], marcar: boolean) {
    setSelecionados((s) => {
      const n = new Set(s);
      for (const id of ids) {
        if (marcar) n.add(id); else n.delete(id);
      }
      return n;
    });
  }

  function TriCheckbox({ ids }: { ids: string[] }) {
    const total = ids.length;
    const marc = ids.filter((id) => selecionados.has(id)).length;
    const state: "none" | "some" | "all" = total === 0 ? "none" : marc === 0 ? "none" : marc === total ? "all" : "some";
    return (
      <input
        type="checkbox"
        className="cursor-pointer"
        checked={state === "all"}
        ref={(el) => { if (el) el.indeterminate = state === "some"; }}
        onChange={() => marcarLote(ids, state !== "all")}
        onClick={(e) => e.stopPropagation()}
      />
    );
  }

  function toggleExpand(id: string) {
    setExpandidos((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id); else n.add(id);
      return n;
    });
  }
  function toggleRecolher(mun: string) {
    setRecolhidos((s) => {
      const n = new Set(s);
      if (n.has(mun)) n.delete(mun); else n.add(mun);
      return n;
    });
  }

  return (
    <div className="space-y-4">
      <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground px-1">
        {rows.length} agendamento{rows.length === 1 ? "" : "s"} · agrupado por município · ordenado por horário
      </div>
      {grupos.map((mun) => {
        const ativos = mun.pacientes.filter((p) => p.status !== "Cancelado");
        const idsMun = ativos.map((p) => p.id);
        const idsSemV = ativos.filter((p) => !p.veiculo_id && !p.veiculo_placa).map((p) => p.id);
        const paxMun = mun.pacientes.reduce((s, p) => s + lugaresDeAgendamento(p), 0);
        const acompMun = mun.pacientes.reduce((s, p) => s + getAcompanhantes(p).length, 0);
        const comVeicMun = mun.pacientes.filter((p) => p.veiculo_id || p.veiculo_placa).length;
        const semVeicMun = mun.pacientes.length - comVeicMun;
        const maqueiroMun = mun.pacientes.filter(temMaqueiro).length;
        const cuidadosMun = mun.pacientes.filter(temCuidadosEspeciais).length;
        const restricaoMun = mun.pacientes.filter(temRestricaoVeiculo).length;
        const atencaoMun = mun.pacientes.filter(temAtencaoOperacional).length;
        const recolhido = recolhidos.has(mun.municipio);

        return (
          <div key={mun.municipio} className="rounded-xl border bg-card shadow-sm overflow-hidden">
            {/* Cabeçalho do município — faixa compacta ~44px */}
            <div className="h-11 px-4 border-b bg-muted/40 flex items-center gap-3">
              <TriCheckbox ids={idsMun} />
              <button
                onClick={() => toggleRecolher(mun.municipio)}
                className="inline-flex items-center gap-1 font-bold text-sm hover:text-primary"
                title={recolhido ? "Expandir" : "Recolher"}
              >
                {recolhido ? <ChevronRight className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
                {mun.municipio}
              </button>
              <span className="text-xs text-muted-foreground">
                {mun.pacientes.length} paciente{mun.pacientes.length === 1 ? "" : "s"} · {acompMun} acomp. ·{" "}
                <span className="text-primary font-semibold">{paxMun} passageiro{paxMun === 1 ? "" : "s"}</span>
                {semVeicMun > 0 && <> · <span className="text-warning font-semibold">{semVeicMun} sem veículo</span></>}
                {comVeicMun > 0 && <> · <span className="text-success">{comVeicMun} com veículo</span></>}
                {atencaoMun > 0 && (
                  <> · <span className="text-destructive font-semibold" title={`Maqueiro: ${maqueiroMun} · Cuidados: ${cuidadosMun} · Restrição: ${restricaoMun}`}>
                    {atencaoMun} c/ atenção
                  </span></>
                )}
              </span>
              <div className="ml-auto flex items-center gap-1">
                {idsSemV.length > 0 && (
                  <button
                    onClick={() => marcarLote(idsSemV, true)}
                    className="h-7 px-2 rounded text-[11px] border hover:bg-muted"
                    title="Selecionar pacientes sem veículo neste município"
                  >
                    Selecionar sem veículo
                  </button>
                )}
                <button
                  onClick={() => marcarLote(idsMun, true)}
                  className="h-7 px-2 rounded text-[11px] border hover:bg-muted"
                >Selecionar todos</button>
              </div>
            </div>

            {!recolhido && (
              <div className="overflow-x-auto">
                <table className="w-full text-xs">
                  <thead className="bg-card">
                    <tr className="text-left text-[10px] uppercase tracking-wide text-muted-foreground border-b">
                      <th className="w-8 px-3 py-2"></th>
                      <th className="w-16 px-2 py-2 text-center">Horário</th>
                      <th className="px-2 py-2">Paciente</th>
                      <th className="px-2 py-2">Unidade</th>
                      <th className="w-24 px-2 py-2 text-center">Passageiros</th>
                      <th className="px-2 py-2">Transporte</th>
                      <th className="w-24 px-2 py-2">Status</th>
                      <th className="w-32 px-2 py-2 text-right">Ações</th>
                    </tr>
                  </thead>
                  <tbody>
                    {mun.pacientes.map((p, idx) => {
                      const semVeic = !p.veiculo_id && !p.veiculo_placa;
                      const semMot = !p.motorista_id && !p.motorista_nome;
                      const acompCount = getAcompanhantes(p).length;
                      const pax = lugaresDeAgendamento(p);
                      const sit = getStatusIdentificacaoAcompanhantes(p);
                      const horario = (p.horario_procedimento ?? "").slice(0, 5);
                      const horarioAnterior = idx > 0 ? (mun.pacientes[idx - 1].horario_procedimento ?? "").slice(0, 5) : null;
                      const primeiroDoHorario = horario !== horarioAnterior;
                      const dt = new Date(`${p.data_viagem}T${horario || "00:00"}:00`);
                      const proximoMin = (dt.getTime() - agora.getTime()) / 60000;
                      const proximo = proximoMin >= 0 && proximoMin <= 120;
                      const expandido = expandidos.has(p.id);
                      const cancelado = p.status === "Cancelado";

                      // ids do mesmo município+horário (para checkbox por horário na primeira linha do grupo)
                      const idsMesmoHorario = mun.pacientes
                        .filter((x) => (x.horario_procedimento ?? "").slice(0, 5) === horario && x.status !== "Cancelado")
                        .map((x) => x.id);

                      return (
                        <React.Fragment key={p.id}>
                            <tr
                              data-row-id={p.id}
                              className={`border-t hover:bg-muted/40 cursor-pointer ${primeiroDoHorario ? "border-t-2 border-t-muted" : ""} ${cancelado ? "opacity-60" : ""}`}
                            onClick={() => toggleExpand(p.id)}
                          >
                            <td className="px-3 py-2 align-middle" onClick={(e) => e.stopPropagation()}>
                              <input
                                type="checkbox"
                                checked={selecionados.has(p.id)}
                                disabled={cancelado}
                                onChange={() => onToggleSel(p.id)}
                              />
                            </td>
                            <td className="px-2 py-2 text-center align-middle" onClick={(e) => e.stopPropagation()}>
                              {primeiroDoHorario ? (
                                <label className="inline-flex items-center gap-1 cursor-pointer" title="Selecionar todos deste horário">
                                  <TriCheckbox ids={idsMesmoHorario} />
                                  <span className="font-mono font-semibold text-primary text-sm">{horario}</span>
                                </label>
                              ) : (
                                <span className="font-mono text-muted-foreground text-[11px]">{horario}</span>
                              )}
                            </td>
                            <td className="px-2 py-2 align-middle">
                              <div className="font-semibold text-sm leading-tight">{p.nome_paciente}</div>
                              <div className="text-[10px] text-muted-foreground">
                                {p.idade !== null && <>{p.idade} anos</>}
                                {!compacto && p.cpf && <> · <span className="font-mono">{p.cpf}</span></>}
                                {!compacto && p.telefone && <> · {p.telefone}</>}
                              </div>
                            </td>
                            <td className="px-2 py-2 align-middle max-w-[220px]">
                              <div className="truncate text-[12px]" title={p.unidade_destino}>
                                {p.unidade_destino}
                              </div>
                              {!compacto && p.procedimento && (
                                <div className="text-[10px] text-muted-foreground italic truncate" title={p.procedimento}>
                                  {p.procedimento}
                                </div>
                              )}
                            </td>
                            <td className="px-2 py-2 text-center align-middle">
                              <span
                                className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded bg-primary/10 text-primary font-semibold"
                                title={acompCount > 0 ? `Paciente + ${acompCount} acompanhante${acompCount === 1 ? "" : "s"}` : "Somente paciente"}
                              >
                                <Users className="h-3 w-3" />
                                {pax}
                              </span>
                              <AlertasBadges row={p} className="mt-1 justify-center" />
                            </td>
                            <td className="px-2 py-2 align-middle">
                              {semVeic ? (
                                <span className="text-[11px] px-2 py-0.5 rounded bg-warning/20 text-warning font-semibold">Sem veículo</span>
                              ) : (
                                <div className="leading-tight">
                                  <div className="inline-flex items-center gap-1 text-[11px] font-semibold text-success">
                                    <Truck className="h-3 w-3" />
                                    {(p.veiculo || p.veiculo_placa) ?? ""}
                                    {p.veiculo_placa && p.veiculo && <span className="font-mono text-muted-foreground"> · {p.veiculo_placa}</span>}
                                  </div>
                                  <div className="text-[10px] text-muted-foreground">
                                    {semMot ? <span className="text-warning">Motorista pendente</span> : p.motorista_nome}
                                  </div>
                                </div>
                              )}
                              {proximo && <div className="text-[9px] text-destructive font-semibold mt-0.5">HORÁRIO PRÓXIMO</div>}
                            </td>
                            <td className="px-2 py-2 align-middle">
                              <StatusBadge status={p.status} />
                            </td>
                            <td className="px-2 py-2 align-middle" onClick={(e) => e.stopPropagation()}>
                              <div className="flex items-center gap-0.5 justify-end">
                                <button
                                  onClick={() => onDefinirTransporte(p)}
                                  className="p-1.5 rounded hover:bg-primary/10 text-primary"
                                  title={semVeic ? "Definir transporte" : "Editar transporte"}
                                >
                                  <Truck className="h-3.5 w-3.5" />
                                </button>
                                <button onClick={() => window.open(`/voucher/${p.id}`, "_blank")} className="p-1.5 rounded hover:bg-muted" title="Voucher">
                                  <Printer className="h-3.5 w-3.5" />
                                </button>
                                <button onClick={() => onEditar(p)} className="p-1.5 rounded hover:bg-muted text-primary" title="Editar">
                                  <Pencil className="h-3.5 w-3.5" />
                                </button>
                                {!cancelado && (
                                  <button onClick={() => onCancelar(p)} className="p-1.5 rounded hover:bg-destructive/10 text-destructive" title="Cancelar">
                                    <X className="h-3.5 w-3.5" />
                                  </button>
                                )}
                              </div>
                            </td>
                          </tr>
                          {expandido && (
                            <tr key={`${p.id}-detalhes`} className="bg-muted/20 border-t">
                              <td></td>
                              <td colSpan={7} className="px-4 py-3">
                                <div className="space-y-3 text-[11px]">
                                  {/* 1. Atenções para o transporte */}
                                  <section className="rounded-lg border bg-card p-3">
                                    <div className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground mb-2">
                                      Atenções para o transporte
                                    </div>
                                    {temAtencaoOperacional(p) ? (
                                      <AlertasBadges row={p} size="md" />
                                    ) : (
                                      <span className="text-muted-foreground">Nenhuma atenção operacional registrada.</span>
                                    )}
                                  </section>

                                  {/* 2. Comorbidades e cuidados — sempre separados */}
                                  <section className="grid grid-cols-1 md:grid-cols-2 gap-3">
                                    <div className="rounded-lg border border-alerta-comorbidade/40 bg-alerta-comorbidade/10 p-3">
                                      <div className="text-[10px] font-bold uppercase tracking-wide mb-1">Comorbidades informadas</div>
                                      {temComorbidade(p)
                                        ? <div className="whitespace-pre-wrap break-words">{getComorbidades(p)}</div>
                                        : <div className="text-muted-foreground">Nenhuma comorbidade informada.</div>}
                                    </div>
                                    <div className="rounded-lg border border-alerta-cuidado/40 bg-alerta-cuidado/10 p-3">
                                      <div className="text-[10px] font-bold uppercase tracking-wide mb-1">Cuidados relevantes para o transporte</div>
                                      {temCuidadosEspeciais(p)
                                        ? <div className="whitespace-pre-wrap break-words">{getObservacaoTransporte(p)}</div>
                                        : <div className="text-muted-foreground">Nenhum cuidado especial informado.</div>}
                                    </div>
                                  </section>
                                  {!temComorbidade(p) && !temCuidadosEspeciais(p) && (
                                    <div className="text-muted-foreground">Nenhuma comorbidade ou cuidado especial informado.</div>
                                  )}

                                  {/* 3. Observações gerais do agendamento */}
                                  <section className="rounded-lg border bg-card p-3">
                                    <div className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground mb-1">Observações do agendamento</div>
                                    <div className="whitespace-pre-wrap break-words">
                                      {p.observacoes?.trim() || <span className="text-muted-foreground">Sem observações.</span>}
                                    </div>
                                  </section>

                                  {/* 4. Necessidades operacionais */}
                                  <section className="rounded-lg border bg-card p-3">
                                    <div className="text-[10px] font-bold uppercase tracking-wide text-muted-foreground mb-2">Necessidades operacionais</div>
                                    <div className="grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-1">
                                      <div><span className="text-muted-foreground">Maqueiro:</span> <strong>{temMaqueiro(p) ? "Sim" : "Não"}</strong></div>
                                      <div><span className="text-muted-foreground">Necessidade de veículo:</span> <strong>{RESTRICAO_VEICULO_LABEL[getRestricaoVeiculo(p)]}</strong></div>
                                      <div><span className="text-muted-foreground">Passageiros:</span> <strong>{pax}</strong></div>
                                      <div><span className="text-muted-foreground">Acompanhantes:</span> <strong>{acompCount}</strong></div>
                                      <div className="col-span-2"><span className="text-muted-foreground">Identificação dos acompanhantes:</span> {sit.label}</div>
                                      <div><span className="text-muted-foreground">Local de embarque:</span> {p.local_saida || "—"}</div>
                                      <div><span className="text-muted-foreground">Saída:</span> {p.horario_saida?.slice(0, 5) || "—"}</div>
                                      <div><span className="text-muted-foreground">Retorno:</span> {p.horario_retorno_previsto?.slice(0, 5) || "—"}</div>
                                      <div><span className="text-muted-foreground">Veículo atual:</span> {(p.veiculo || p.veiculo_placa) ?? "—"}</div>
                                      <div><span className="text-muted-foreground">Motorista atual:</span> {p.motorista_nome || "—"}</div>
                                    </div>
                                  </section>

                                  {/* Dados cadastrais */}
                                  <section className="grid grid-cols-2 md:grid-cols-4 gap-x-6 gap-y-1">
                                    <div><span className="text-muted-foreground">CPF:</span> <span className="font-mono">{p.cpf}</span></div>
                                    {p.cns && <div><span className="text-muted-foreground">CNS:</span> <span className="font-mono">{p.cns}</span></div>}
                                    {p.telefone && <div><span className="text-muted-foreground">Telefone:</span> {p.telefone}</div>}
                                    {p.cep && <div><span className="text-muted-foreground">CEP:</span> {p.cep}</div>}
                                    <div className="col-span-2"><span className="text-muted-foreground">Procedimento:</span> {p.procedimento}</div>
                                    {(p.logradouro || p.bairro || p.cidade) && (
                                      <div className="col-span-full">
                                        <span className="text-muted-foreground">Endereço:</span>{" "}
                                        {[p.logradouro, p.numero, p.bairro, p.cidade, p.estado].filter(Boolean).join(", ")}
                                      </div>
                                    )}
                                  </section>
                                </div>
                              </td>
                            </tr>
                          )}
                        </React.Fragment>

                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}



function EditDialog({ row, onClose }: { row: Agendamento; onClose: () => void }) {
  const [form, setForm] = useState<Agendamento>(row);
  const [saving, setSaving] = useState(false);
  const acompAtuais = useMemo(() => getAcompanhantes(form), [form]);
  const [qtdAcomp, setQtdAcomp] = useState<number>(acompAtuais.length);
  const identificados = acompAtuais.filter((a) => (a.nome ?? "").trim()).length;

  function set<K extends keyof Agendamento>(k: K, v: Agendamento[K]) {
    setForm((s) => ({ ...s, [k]: v }));
  }

  async function save() {
    // Se reduzir e houver identificados que serão perdidos, pedir confirmação.
    if (qtdAcomp < acompAtuais.length) {
      const perdidos = Math.max(0, identificados - qtdAcomp);
      if (perdidos > 0) {
        const ok = window.confirm(
          `A redução removerá os dados de ${perdidos} acompanhante(s) já identificado(s). Deseja continuar?`,
        );
        if (!ok) return;
      }
    }
    const novaLista = ajustarQuantidadeAcompanhantes(acompAtuais, qtdAcomp);
    setSaving(true);
    try {
      await atualizarAgendamento(row.id, {
        ...form,
        acompanhantes: novaLista as never,
        necessita_acompanhante: novaLista.length > 0,
        nome_acompanhante: novaLista.find((a) => (a.nome ?? "").trim())?.nome ?? null,
      });
      toast.success("Agendamento atualizado.");
      onClose();
    } catch (e) { toast.error((e as Error).message); }
    finally { setSaving(false); }
  }

  return (
    <Modal title="Editar agendamento" onClose={onClose}>
      <div className="p-6 grid grid-cols-1 md:grid-cols-2 gap-4 text-sm">
        <Lbl label="Paciente"><input className="i" value={form.nome_paciente} onChange={(e) => set("nome_paciente", e.target.value)} /></Lbl>
        <Lbl label="Telefone"><input className="i" value={form.telefone} onChange={(e) => set("telefone", e.target.value)} /></Lbl>
        <Lbl label="CPF"><input className="i" value={form.cpf} onChange={(e) => set("cpf", e.target.value)} /></Lbl>
        <Lbl label="CNS"><input className="i" value={form.cns ?? ""} onChange={(e) => set("cns", e.target.value)} /></Lbl>
        <Lbl label="CEP"><input
          className="i"
          value={form.cep ?? ""}
          onChange={(e) => set("cep", e.target.value)}
          onBlur={async (e) => {
            const cep = e.target.value.replace(/\D/g, "");
            if (cep.length !== 8) return;
            try {
              const r = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
              const j = await r.json();
              if (j?.erro) return;
              setForm((s) => ({
                ...s,
                logradouro: j.logradouro || s.logradouro || "",
                bairro: j.bairro || s.bairro || "",
                cidade: j.localidade || s.cidade || "",
                estado: j.uf || s.estado || "",
                complemento: s.complemento || j.complemento || "",
              }));
            } catch { /* noop */ }
          }}
        /></Lbl>
        <Lbl label="Logradouro" full><input className="i" value={form.logradouro ?? ""} onChange={(e) => set("logradouro", e.target.value)} /></Lbl>
        <Lbl label="Número"><input className="i" value={form.numero ?? ""} onChange={(e) => set("numero", e.target.value)} /></Lbl>
        <Lbl label="Bairro"><input className="i" value={form.bairro ?? ""} onChange={(e) => set("bairro", e.target.value)} /></Lbl>
        <Lbl label="Cidade"><input className="i" value={form.cidade ?? ""} onChange={(e) => set("cidade", e.target.value)} /></Lbl>
        <Lbl label="Estado"><input className="i" value={form.estado ?? ""} onChange={(e) => set("estado", e.target.value)} /></Lbl>
        <Lbl label="Complemento" full><input className="i" value={form.complemento ?? ""} onChange={(e) => set("complemento", e.target.value)} /></Lbl>
        <Lbl label="Data nascimento"><input type="date" className="i" value={form.data_nascimento ?? ""} onChange={(e) => set("data_nascimento", e.target.value)} /></Lbl>
        <Lbl label="Data"><input type="date" className="i" value={form.data_viagem} onChange={(e) => set("data_viagem", e.target.value)} /></Lbl>
        <Lbl label="Horário"><input type="time" className="i" value={form.horario_procedimento.slice(0, 5)} onChange={(e) => set("horario_procedimento", e.target.value)} /></Lbl>
        <Lbl label="Município">
          <MunicipioCombobox value={form.municipio_destino} onChange={(m) => set("municipio_destino", m)} />
        </Lbl>
        <Lbl label="Unidade">
          <UnidadeCombobox
            value={form.unidade_destino}
            municipio={form.municipio_destino}
            onChange={(nome, u) => setForm((s) => ({ ...s, unidade_destino: nome, municipio_destino: u?.municipio ?? s.municipio_destino }))}
          />
        </Lbl>
        <Lbl label="Procedimento"><input className="i" value={form.procedimento} onChange={(e) => set("procedimento", e.target.value)} /></Lbl>
        <Lbl label="Status">
          <select className="i" value={form.status} onChange={(e) => set("status", e.target.value as StatusAgendamento)}>
            {STATUS_LIST.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </Lbl>
        <Lbl label="Quantidade de acompanhantes">
          <select
            className="i"
            value={qtdAcomp}
            onChange={(e) => setQtdAcomp(Number(e.target.value))}
          >
            {[0, 1, 2, 3].map((n) => (
              <option key={n} value={n}>{n} acompanhante{n === 1 ? "" : "s"}</option>
            ))}
          </select>
          <p className="text-[11px] text-muted-foreground mt-1">
            A Marcação informa apenas a quantidade. Nome e CPF de cada acompanhante são preenchidos depois pela Logística.
            {qtdAcomp > 0 && (
              <> Situação atual: <strong>{identificados} de {acompAtuais.length} identificado(s)</strong>.</>
            )}
          </p>
        </Lbl>
        <Lbl label="Observações" full>
          <textarea className="i min-h-20" value={form.observacoes ?? ""} onChange={(e) => set("observacoes", e.target.value)} />
        </Lbl>
        <Lbl label="Necessidade de veículo" full>
          <select
            className="i"
            value={getRestricaoVeiculo(form)}
            onChange={(e) => setForm((s) => ({ ...s, restricao_veiculo: e.target.value } as typeof s))}
          >
            <option value="sem_restricao">{RESTRICAO_VEICULO_LABEL.sem_restricao}</option>
            <option value="carro_passeio">{RESTRICAO_VEICULO_LABEL.carro_passeio}</option>
            <option value="ambulancia">{RESTRICAO_VEICULO_LABEL.ambulancia}</option>
            <option value="carro_passeio_ou_ambulancia">{RESTRICAO_VEICULO_LABEL.carro_passeio_ou_ambulancia}</option>
          </select>
          <p className="text-[11px] text-muted-foreground mt-1">
            Informe somente quando houver exigência específica de tipo de veículo para este paciente.
            {(form as { veiculo_id?: string | null }).veiculo_id && getRestricaoVeiculo(form) !== "sem_restricao" && (
              <span className="block text-warning font-semibold mt-1">
                Atenção: já existe veículo atribuído. A Logística deverá revisar a compatibilidade.
              </span>
            )}
          </p>
        </Lbl>
        <Lbl label="Maqueiro" full>
          <label className="inline-flex items-center gap-2 rounded-md border bg-muted/30 px-3 py-2 text-sm">
            <input
              type="checkbox"
              checked={!!(form as { necessita_maqueiro?: boolean }).necessita_maqueiro}
              onChange={(e) => setForm((s) => ({ ...s, necessita_maqueiro: e.target.checked } as typeof s))}
            />
            <span>Necessita <strong>maqueiro</strong> para embarque/desembarque</span>
          </label>
        </Lbl>
        <Lbl label="Comorbidades ou cuidados relevantes para o transporte" full>
          <textarea
            className="i min-h-20"
            maxLength={1000}
            value={(form as { observacoes_comorbidades_transporte?: string | null }).observacoes_comorbidades_transporte ?? ""}
            onChange={(e) => setForm((s) => ({ ...s, observacoes_comorbidades_transporte: e.target.value } as typeof s))}
            placeholder="Ex.: dificuldade para caminhar, oxigenoterapia, mobilidade reduzida…"
          />
          <p className="text-[11px] text-muted-foreground mt-1">
            Informe somente cuidados relevantes ao transporte. Não substitui prontuário.
          </p>
        </Lbl>
      </div>
      <DialogFooter saving={saving} onSave={save} onClose={onClose} />
    </Modal>
  );
}

function TransporteDialog({ row, onClose }: { row: Agendamento; onClose: () => void }) {
  const { isAdmin, isLogistica } = useAuth();
  const podeForcar = isAdmin || isLogistica;
  const { data: veiculos = [] } = useQuery({ queryKey: ["veiculos"], queryFn: listarVeiculos });
  const { data: motoristas = [] } = useQuery({ queryKey: ["motoristas"], queryFn: listarMotoristas });
  const { data: todos = [] } = useQuery({ queryKey: ["agendamentos"], queryFn: listarAgendamentos });
  const [veiculoId, setVeiculoId] = useState<string>(row.veiculo_id ?? "");
  const [motoristaId, setMotoristaId] = useState<string>(row.motorista_id ?? "");
  const [buscaMot, setBuscaMot] = useState("");
  const [horarioSaida, setHorarioSaida] = useState<string>(row.horario_saida?.slice(0, 5) ?? "");
  const [horarioRetorno, setHorarioRetorno] = useState<string>(row.horario_retorno_previsto?.slice(0, 5) ?? "");
  const [localSaida, setLocalSaida] = useState<string>(row.local_saida ?? "");
  const [municipioDestino, setMunicipioDestino] = useState<string>(row.municipio_destino ?? "");
  const [obs, setObs] = useState(row.observacao_viagem ?? "");
  const [acomp, setAcomp] = useState(() =>
    getAcompanhantes(row).map((a) => ({ nome: a.nome ?? "", cpf: a.cpf ?? "" }))
  );
  const [saving, setSaving] = useState(false);
  const [destravar, setDestravar] = useState(false);
  const [proximos, setProximos] = useState<AgendamentoProximo[]>([]);

  const veiculo = veiculos.find((v) => v.id === veiculoId) ?? null;
  const motorista = motoristas.find((m) => m.id === motoristaId) ?? null;
  const lugaresNecessarios = lugaresDeAgendamento(row);

  // Viagem já existente para este veículo + data cujo intervalo contém o horário do procedimento.
  // Não exige saída/retorno previamente digitados: esses campos são puxados da viagem encontrada.
  const viagemExistente: ViagemExistente | null = useMemo(
    () => (veiculoId
      ? localizarViagemPorHorarioPaciente(todos, veiculoId, row.data_viagem, row.horario_procedimento, {
        municipio_destino: municipioDestino || row.municipio_destino,
        unidade_destino: row.unidade_destino,
        veiculo,
        ignorarId: row.id,
        lugaresNecessarios,
      })
      : null),
    [veiculoId, todos, row.data_viagem, row.horario_procedimento, row.municipio_destino, row.unidade_destino, row.id, municipioDestino, veiculo, lugaresNecessarios],
  );

  // Outras viagens (períodos diferentes) do mesmo veículo no dia — informativo
  const outrasViagens = useMemo(
    () => (veiculoId ? viagensDoVeiculoNaData(todos, veiculoId, row.data_viagem, row.id) : []),
    [veiculoId, todos, row.data_viagem, row.id],
  );

  // Conflito de horário (sobreposição) com OUTRA viagem do mesmo veículo
  const conflitoHorario = useMemo(
    () => (veiculoId && horarioSaida && horarioRetorno
      ? detectarConflitoHorario(veiculoId, row.data_viagem, horarioSaida, horarioRetorno, row.id, todos)
      : null),
    [veiculoId, row.data_viagem, horarioSaida, horarioRetorno, row.id, todos],
  );

  const bloqueado = !!viagemExistente && !destravar;

  // Ao escolher um veículo com viagem compatível ao horário do procedimento, reaproveitar campos.
  useEffect(() => {
    if (!viagemExistente) return;
    setDestravar(false);
    const motoristaLocalizado = viagemExistente.motorista_id
      ? null
      : motoristas.find((m) => textoBusca(m.nome) === textoBusca(viagemExistente.motorista_nome));
    if (viagemExistente.motorista_id) setMotoristaId(viagemExistente.motorista_id);
    else if (motoristaLocalizado) setMotoristaId(motoristaLocalizado.id);
    else setMotoristaId("");
    if (viagemExistente.horario_saida) setHorarioSaida(viagemExistente.horario_saida);
    if (viagemExistente.horario_retorno_previsto) setHorarioRetorno(viagemExistente.horario_retorno_previsto);
    if (viagemExistente.local_saida) setLocalSaida(viagemExistente.local_saida);
    if (viagemExistente.municipio_destino) setMunicipioDestino(viagemExistente.municipio_destino);
    if (viagemExistente.observacao_viagem) setObs(viagemExistente.observacao_viagem);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [viagemExistente?.motorista_id, viagemExistente?.motorista_nome, viagemExistente?.horario_saida, viagemExistente?.horario_retorno_previsto, viagemExistente?.local_saida, viagemExistente?.municipio_destino, viagemExistente?.observacao_viagem, motoristas]);

  // Proximidade por CEP/unidade/bairro/município para a data
  useEffect(() => {
    let cancel = false;
    detectarProximidade({
      data_viagem: row.data_viagem,
      unidade_destino: row.unidade_destino,
      municipio_destino: municipioDestino || row.municipio_destino,
      bairro_destino: row.bairro,
      cep_destino: row.cep,
      horario_procedimento: row.horario_procedimento,
      ignorarId: row.id,
    }).then((p) => { if (!cancel) setProximos(p); }).catch(() => {});
    return () => { cancel = true; };
  }, [row.id, row.data_viagem, row.unidade_destino, row.cep, row.bairro, row.horario_procedimento, municipioDestino, row.municipio_destino]);

  const motoristasFiltrados = useMemo(() => {
    const q = buscaMot.trim().toLowerCase();
    const ativos = motoristas.filter((m) => m.ativo || m.id === motoristaId);
    if (!q) return ativos;
    return ativos.filter((m) => m.nome.toLowerCase().includes(q) || (m.cpf ?? "").includes(q.replace(/\D/g, "")));
  }, [motoristas, buscaMot, motoristaId]);

  const ocupacao = useMemo(() => {
    if (!veiculo || !horarioSaida || !horarioRetorno) return null;
    // Ocupação calculada POR VIAGEM (mesmo período saída/retorno), não pelo dia inteiro.
    const lista = todos.filter((a) =>
      a.veiculo_id === veiculo.id &&
      a.data_viagem === row.data_viagem &&
      a.id !== row.id &&
      horaHHMM(a.horario_saida) === horaHHMM(horarioSaida) &&
      horaHHMM(a.horario_retorno_previsto) === horaHHMM(horarioRetorno),
    );
    return calcularOcupacao(veiculo, lista);
  }, [veiculo, todos, row.data_viagem, row.id, horarioSaida, horarioRetorno]);

  const excede = !!ocupacao && (ocupacao.ocupados + lugaresNecessarios) > ocupacao.capacidade;
  const restricao = getRestricaoVeiculo(row);
  const exigeRestricao = restricao !== "sem_restricao";
  const veiculoIncompativel = exigeRestricao && !!veiculo && !veiculoCompativelComRestricao((veiculo as { tipo?: string }).tipo, restricao);

  // Divergências apenas quando o período coincide (mesma viagem existente)
  const divergencias = useMemo(() => {
    if (!viagemExistente) return [] as string[];
    const d: string[] = [];
    if (viagemExistente.motorista_id && motoristaId && viagemExistente.motorista_id !== motoristaId) d.push("motorista");
    if (viagemExistente.municipio_destino && municipioDestino && viagemExistente.municipio_destino.trim().toLowerCase() !== municipioDestino.trim().toLowerCase()) d.push("município");
    return d;
  }, [viagemExistente, motoristaId, municipioDestino]);


  async function save() {
    if (veiculoIncompativel) {
      toast.error(`Necessidade: ${RESTRICAO_VEICULO_LABEL[restricao]}. Selecione um veículo compatível.`);
      return;
    }
    if (veiculoId && excede) {
      toast.error("VEÍCULO LOTADO — selecione outro veículo.");
      return;
    }
    // BLOQUEIO DE SOBREPOSIÇÃO: mesmo veículo + mesma data + horários que se sobrepõem
    // a OUTRA viagem (período diferente). Apenas admin/logística podem sobrescrever.
    if (conflitoHorario) {
      const cs = conflitoHorario.horario_saida?.slice(0, 5) ?? "?";
      const cr = conflitoHorario.horario_retorno_previsto?.slice(0, 5) ?? "?";
      if (!podeForcar) {
        toast.error(
          `Este veículo já possui viagem cadastrada neste período (${cs}–${cr}). ` +
          `Escolha outro horário, outro veículo ou ajuste a viagem existente.`,
        );
        return;
      }
      if (!window.confirm(
        `Sobreposição detectada com viagem ${cs}–${cr}. Deseja continuar mesmo assim?`,
      )) return;
    }
    if (viagemExistente && divergencias.length > 0) {
      if (!podeForcar) {
        toast.error(`Este veículo já está vinculado a uma viagem nesta data com outro ${divergencias.join(", ")}. Use a viagem existente ou peça à logística para criar nova viagem em outro horário.`);
        return;
      }
      const justificativa = window.prompt(
        `Os campos divergem da viagem existente (${divergencias.join(", ")}). Informe a justificativa para sobrescrever:`,
        "",
      );
      if (!justificativa || !justificativa.trim()) {
        toast.error("Justificativa obrigatória para alterar dados da viagem.");
        return;
      }
      const carimbo = `[OVERRIDE LOGÍSTICA] ${new Date().toLocaleString("pt-BR")}: ${justificativa.trim()}`;
      setObs((o) => (o ? `${o}\n${carimbo}` : carimbo));
    }


    setSaving(true);
    try {
      const motoristaNomeEfetivo = motorista?.nome ?? viagemExistente?.motorista_nome ?? (motoristaId ? null : row.motorista_nome ?? null);
      const motoristaTelefoneEfetivo = motorista?.telefone ?? viagemExistente?.motorista_telefone ?? (motoristaId ? null : row.motorista_telefone ?? null);
      await atualizarAgendamento(row.id, {
        veiculo_id: veiculoId || null,
        veiculo: veiculo?.nome ?? null,
        veiculo_placa: veiculo?.placa ?? null,
        motorista_id: motoristaId || null,
        motorista_nome: motoristaNomeEfetivo,
        motorista_telefone: motoristaTelefoneEfetivo,
        horario_saida: horarioSaida || null,
        horario_retorno_previsto: horarioRetorno || null,
        local_saida: localSaida || null,
        municipio_destino: municipioDestino || row.municipio_destino,
        observacao_viagem: obs || null,
        acompanhantes: acomp as never,
        nome_acompanhante: acomp.find((a) => a.nome.trim())?.nome || null,
        necessita_acompanhante: acomp.length > 0,
      });
      toast.success("Logística atualizada (veículo + motorista).");
      onClose();
    } catch (e) { toast.error((e as Error).message); }
    finally { setSaving(false); }
  }

  return (
    <Modal title="Logística — veículo, motorista e horários" onClose={onClose}>
      <div className="p-6 space-y-4 text-sm">
        <p className="text-xs text-muted-foreground">
          Paciente: <strong>{row.nome_paciente}</strong> · {formatBR(row.data_viagem)} · Procedimento {row.horario_procedimento.slice(0, 5)} · {row.municipio_destino} · Ocupa <strong>{lugaresNecessarios} lugar(es)</strong>
        </p>

        {(temMaqueiro(row) || temCuidadosEspeciais(row) || temRestricaoVeiculo(row)) && (
          <div className="rounded-lg border border-warning/50 bg-warning/10 p-3 text-xs space-y-1.5">
            <div className="font-semibold text-warning inline-flex items-center gap-1.5">
              <AlertTriangle className="h-3.5 w-3.5" /> Atenções para este transporte
            </div>
            <ul className="list-disc ml-5 space-y-0.5">
              {temMaqueiro(row) && <li><strong>Necessita de maqueiro</strong> — planejar embarque/desembarque.</li>}
              {temRestricaoVeiculo(row) && (
                <li>Restrição de veículo: <strong>{RESTRICAO_VEICULO_LABEL[getRestricaoVeiculo(row)]}</strong>.</li>
              )}
              {temCuidadosEspeciais(row) && (
                <li>
                  Cuidados especiais informados:
                  <div className="mt-1 rounded border bg-background/60 p-2 whitespace-pre-wrap">{getObservacaoTransporte(row)}</div>
                </li>
              )}
            </ul>
          </div>
        )}


        {viagemExistente && (
          <div className="rounded-lg border border-info/40 bg-info/5 p-3 space-y-2">
            <p className="text-xs flex items-start gap-2">
              <Info className="h-4 w-4 text-info shrink-0 mt-0.5" />
              <span>
                <strong>Viagem existente encontrada.</strong> Motorista, horários e destino foram preenchidos automaticamente para {formatBR(row.data_viagem)}:
                {" "}motorista <strong>{viagemExistente.motorista_nome ?? "—"}</strong>,
                {" "}saída <strong>{viagemExistente.horario_saida ?? "—"}</strong>,
                {" "}retorno <strong>{viagemExistente.horario_retorno_previsto ?? "—"}</strong>,
                {" "}destino <strong>{viagemExistente.municipio_destino ?? "—"}</strong>
                {" "}({viagemExistente.total_pacientes} paciente(s) já vinculado(s)).
              </span>
            </p>
            {viagemExistente.conflito && (
              <p className="text-xs text-warning flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5" /> Atenção: a viagem existente tem registros divergentes — revise antes de confirmar.
              </p>
            )}
            {podeForcar && (
              <label className="flex items-center gap-2 text-[11px] text-muted-foreground">
                <input type="checkbox" checked={destravar} onChange={(e) => setDestravar(e.target.checked)} />
                <Lock className="h-3 w-3" /> Destravar campos (admin/logística) — exigirá justificativa para sobrescrever.
              </label>
            )}
          </div>
        )}

        {conflitoHorario && (
          <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-xs flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 text-destructive shrink-0 mt-0.5" />
            <span>
              <strong>Sobreposição de horário neste veículo.</strong> Já existe viagem cadastrada de{" "}
              <strong>{conflitoHorario.horario_saida?.slice(0, 5)}</strong> às{" "}
              <strong>{conflitoHorario.horario_retorno_previsto?.slice(0, 5)}</strong>{" "}
              em {formatBR(row.data_viagem)}. Escolha outro horário, outro veículo ou ajuste a viagem existente.
            </span>
          </div>
        )}

        {outrasViagens.length > 0 && !viagemExistente && (
          <div className="rounded-lg border bg-muted/30 p-3 text-xs space-y-1">
            <p className="font-semibold flex items-center gap-1.5"><Info className="h-3.5 w-3.5" /> Outras viagens deste veículo em {formatBR(row.data_viagem)}:</p>
            <ul className="list-disc pl-5">
              {outrasViagens.map((v, i) => (
                <li key={i}>
                  <strong>{v.horario_saida}</strong>–<strong>{v.horario_retorno_previsto}</strong>{" "}
                  · {v.pacientes.length} paciente(s)
                </li>
              ))}
            </ul>
            <p className="text-muted-foreground">Você pode criar uma nova viagem em horário diferente sem sobreposição.</p>
          </div>
        )}



        {proximos.length > 0 && (
          <div className="rounded-lg border border-warning/40 bg-warning/5 p-3 text-xs">
            <p className="font-semibold flex items-center gap-1.5 mb-1"><Info className="h-3.5 w-3.5" /> {proximos.length} paciente(s) com destino próximo nesta data — avalie incluir na mesma viagem:</p>
            <ul className="list-disc pl-5 space-y-0.5">
              {proximos.slice(0, 5).map((p, i) => (
                <li key={i}>
                  <strong>{p.agendamento.nome_paciente}</strong> · {p.agendamento.unidade_destino} ({p.agendamento.municipio_destino}) · {p.agendamento.horario_procedimento.slice(0, 5)} — <em>{MOTIVO_LABEL[p.motivo]}</em>
                  {p.agendamento.veiculo_placa ? <> · veículo <strong>{p.agendamento.veiculo_placa}</strong></> : null}
                </li>
              ))}
              {proximos.length > 5 && <li>+{proximos.length - 5} outros…</li>}
            </ul>
          </div>
        )}

        {exigeRestricao && (
          <div className="rounded-lg border border-warning/50 bg-warning/10 p-3 text-xs flex items-start gap-2">
            <Car className="h-4 w-4 text-warning mt-0.5 shrink-0" />
            <span>
              <strong>Necessidade específica: {RESTRICAO_VEICULO_LABEL[restricao]}.</strong>{" "}
              Somente veículos compatíveis podem ser confirmados.
            </span>
          </div>
        )}

        <Lbl label="Veículo cadastrado">
          <select className="i" value={veiculoId} onChange={(e) => setVeiculoId(e.target.value)}>
            <option value="">— Sem veículo —</option>
            {(() => {
              const ativos = veiculos.filter((v) => v.ativo || v.id === veiculoId);
              const permitidos = tiposPermitidosPorRestricao(restricao);
              const ordenados = permitidos
                ? [...ativos].sort((a, b) => {
                    const ca = permitidos.has((a as { tipo?: string }).tipo as TipoVeiculo) ? 0 : 1;
                    const cb = permitidos.has((b as { tipo?: string }).tipo as TipoVeiculo) ? 0 : 1;
                    return ca - cb;
                  })
                : ativos;
              return ordenados.map((v) => {
                const compat = veiculoCompativelComRestricao((v as { tipo?: string }).tipo, restricao);
                return (
                  <option key={v.id} value={v.id}>
                    {compat ? "" : "⚠ "}{v.nome} · {v.placa} · {v.capacidade} lugares{v.ativo ? "" : " (inativo)"}{!compat ? " — incompatível" : ""}
                  </option>
                );
              });
            })()}
          </select>
          {veiculos.length === 0 && (
            <p className="text-[11px] text-warning mt-1">Nenhum veículo cadastrado. Cadastre em <strong>Veículos</strong>.</p>
          )}
          {veiculoIncompativel && (
            <p className="text-[11px] text-destructive mt-1 font-semibold">Veículo incompatível com a necessidade ({RESTRICAO_VEICULO_LABEL[restricao]}).</p>
          )}
          {veiculo && (
            <p className="text-[11px] text-muted-foreground mt-1">
              Veículo: <strong>{veiculo.nome}</strong> · {veiculo.placa} · {veiculo.capacidade} lugares
            </p>
          )}
        </Lbl>

        <fieldset disabled={bloqueado} className={bloqueado ? "opacity-70" : ""}>
          <Lbl label="Motorista (cadastrado)">
            <input
              placeholder="Buscar motorista por nome ou CPF…"
              value={buscaMot}
              onChange={(e) => setBuscaMot(e.target.value)}
              className="i mb-2"
            />
            <select className="i" value={motoristaId} onChange={(e) => setMotoristaId(e.target.value)}>
              <option value="">— Sem motorista —</option>
              {motoristasFiltrados.map((m) => (
                <option key={m.id} value={m.id}>
                  {m.nome}{m.cpf ? ` · CPF ${m.cpf}` : ""}{m.ativo ? "" : " (inativo)"}
                </option>
              ))}
            </select>
            {motoristas.length === 0 && (
              <p className="text-[11px] text-warning mt-1">Nenhum motorista cadastrado. Cadastre em <strong>Motoristas</strong>.</p>
            )}
            {motorista && (
              <p className="text-[11px] text-muted-foreground mt-1">
                Telefone: <strong>{motorista.telefone ?? "—"}</strong>{motorista.cnh ? ` · CNH: ${motorista.cnh}` : ""}
              </p>
            )}
            {!motoristaId && row.motorista_nome && (
              <p className="text-[11px] text-muted-foreground mt-1">
                Motorista anterior (registro antigo): <strong>{row.motorista_nome}</strong>
              </p>
            )}
          </Lbl>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <Lbl label="Horário de saída do veículo">
              <input type="time" className="i" value={horarioSaida} onChange={(e) => setHorarioSaida(e.target.value)} />
            </Lbl>
            <Lbl label="Horário de retorno previsto">
              <input type="time" className="i" value={horarioRetorno} onChange={(e) => setHorarioRetorno(e.target.value)} />
            </Lbl>
          </div>
          <Lbl label="Município de destino da viagem">
            <MunicipioCombobox value={municipioDestino} onChange={setMunicipioDestino} />
          </Lbl>
          <Lbl label="Local de saída do transporte">
            <input className="i" value={localSaida} onChange={(e) => setLocalSaida(e.target.value)} placeholder="Ex.: Garagem da Secretaria de Saúde" />
          </Lbl>
        </fieldset>

        {ocupacao && veiculo && (
          <OcupacaoCard ocupacao={ocupacao} lugaresNecessarios={lugaresNecessarios} excede={excede} />
        )}


        <div className="rounded-lg border bg-muted/30 p-3 space-y-2">
          <div className="flex items-center justify-between text-xs gap-2 flex-wrap">
            <span className="font-semibold">Acompanhantes — identificação (Logística)</span>
            <span className="font-mono">
              {acomp.filter((a) => (a.nome ?? "").trim()).length} de {acomp.length} identificado(s)
            </span>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <label className="text-muted-foreground">Quantidade prevista:</label>
            <select
              className="i !w-auto !h-8"
              value={acomp.length}
              onChange={(e) => {
                const nova = Number(e.target.value);
                const identificadosAtuais = acomp.filter((a) => (a.nome ?? "").trim()).length;
                if (nova < acomp.length) {
                  const perdidos = Math.max(0, identificadosAtuais - nova);
                  if (perdidos > 0) {
                    const ok = window.confirm(
                      `A redução removerá os dados de ${perdidos} acompanhante(s) já identificado(s). Deseja continuar?`,
                    );
                    if (!ok) return;
                  }
                }
                setAcomp((atual) => ajustarQuantidadeAcompanhantes(atual, nova).map((a) => ({ nome: a.nome ?? "", cpf: a.cpf ?? "" })));
              }}
            >
              {[0, 1, 2, 3].map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
            <span className="text-muted-foreground">Ocupação = paciente + {acomp.length} = <strong>{1 + acomp.length}</strong> vaga(s).</span>
          </div>
          {acomp.length === 0 ? (
            <p className="text-xs text-muted-foreground">Sem acompanhantes para este paciente.</p>
          ) : (
            acomp.map((a, i) => (
              <div key={i} className="grid grid-cols-1 md:grid-cols-2 gap-2">
                <div>
                  <label className="block text-[11px] text-muted-foreground mb-1">Acompanhante {i + 1} — Nome</label>
                  <input className="i" value={a.nome} onChange={(e) => setAcomp((s) => s.map((x, idx) => idx === i ? { ...x, nome: e.target.value } : x))} placeholder="Nome completo" />
                </div>
                <div>
                  <label className="block text-[11px] text-muted-foreground mb-1">Acompanhante {i + 1} — CPF</label>
                  <input className="i" value={a.cpf} onChange={(e) => setAcomp((s) => s.map((x, idx) => idx === i ? { ...x, cpf: e.target.value } : x))} placeholder="000.000.000-00" />
                </div>
              </div>
            ))
          )}
        </div>
        <Lbl label="Observação da viagem">
          <textarea className="i min-h-20" value={obs} onChange={(e) => setObs(e.target.value)} />
        </Lbl>
      </div>
      <DialogFooter saving={saving} onSave={save} onClose={onClose} />
    </Modal>
  );
}


function OcupacaoCard({ ocupacao, lugaresNecessarios, excede }: { ocupacao: ReturnType<typeof calcularOcupacao>; lugaresNecessarios: number; excede: boolean }) {
  const pct = Math.min(100, (ocupacao.ocupados / ocupacao.capacidade) * 100);
  return (
    <div className="rounded-lg border bg-muted/30 p-3 space-y-2">
      <div className="flex items-center justify-between text-xs">
        <span>Ocupação atual do veículo na data</span>
        <span className="font-mono font-semibold">{ocupacao.ocupados}/{ocupacao.capacidade} · {ocupacao.restantes} vagas</span>
      </div>
      <div className="h-2 rounded-full bg-background overflow-hidden">
        <div className={`h-full ${ocupacao.alerta === "LOTADO" ? "bg-destructive" : ocupacao.alerta === "POUCAS_VAGAS" ? "bg-warning" : "bg-success"}`} style={{ width: `${pct}%` }} />
      </div>
      {excede ? (
        <p className="text-xs font-bold text-destructive">🚫 VEÍCULO LOTADO — este paciente ocupa {lugaresNecessarios} lugar(es) e não cabem mais.</p>
      ) : ocupacao.alerta === "POUCAS_VAGAS" ? (
        <p className="text-xs font-bold text-warning">⚠ ATENÇÃO: poucas vagas disponíveis</p>
      ) : (
        <p className="text-xs text-success">✓ Há vagas suficientes ({ocupacao.restantes} disponíveis · este paciente ocupa {lugaresNecessarios}).</p>
      )}
    </div>
  );
}

function Modal({ title, children, onClose }: { title: string; children: React.ReactNode; onClose: () => void }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/40 grid place-items-center p-4" onClick={onClose}>
      <div className="bg-card rounded-xl shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <header className="px-6 py-4 border-b flex items-center justify-between">
          <h2 className="font-semibold">{title}</h2>
          <button onClick={onClose} className="p-1 hover:bg-muted rounded"><X className="h-4 w-4" /></button>
        </header>
        {children}
        <style>{`
          .i { width:100%; height:2.25rem; padding:0 0.625rem; border:1px solid var(--color-border); border-radius:0.375rem; font-size:0.875rem; background:var(--color-background); outline:none; }
          textarea.i { padding:0.5rem 0.625rem; height:auto; }
          .i:focus { border-color: var(--color-primary); }
        `}</style>
      </div>
    </div>
  );
}

function DialogFooter({ saving, onSave, onClose }: { saving: boolean; onSave: () => void; onClose: () => void }) {
  return (
    <footer className="px-6 py-4 border-t flex justify-end gap-2">
      <button onClick={onClose} className="h-9 px-4 rounded-lg border text-sm">Cancelar</button>
      <button onClick={onSave} disabled={saving} className="h-9 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold inline-flex items-center gap-2">
        <Save className="h-4 w-4" />{saving ? "Salvando…" : "Salvar"}
      </button>
    </footer>
  );
}

function Lbl({ label, children, full }: { label: string; children: React.ReactNode; full?: boolean }) {
  return (
    <label className={`block ${full ? "md:col-span-2" : ""}`}>
      <span className="block text-xs font-medium text-muted-foreground mb-1">{label}</span>
      {children}
    </label>
  );
}

function formatBR(iso: string) {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}
