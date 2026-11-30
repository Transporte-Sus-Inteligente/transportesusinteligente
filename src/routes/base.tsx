import { createFileRoute, Link } from "@tanstack/react-router";
import type { Json } from "@/integrations/supabase/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import React, { useEffect, useMemo, useState, useRef } from "react";
import { cn } from "@/lib/utils";
import { toast } from "sonner";
import {
  atualizarAgendamento, cancelarAgendamento, listarAgendamentos,
  STATUS_LIST, type Agendamento, type StatusAgendamento, getAcompanhantes,
  getStatusIdentificacaoAcompanhantes,
  ajustarQuantidadeAcompanhantes,
  retirarDaViagem, retirarDaViagemEmLote,
} from "@/lib/agendamentos";
import { chaveAgendamentosPeriodo, listarAgendamentosNoPeriodo } from "@/lib/agendamentosPeriodo";
import {
  listarVeiculos, calcularOcupacao, lugaresDeAgendamento, detectarConflitoHorario,
  getRestricaoVeiculo, classificarVeiculoParaRestricao, restricaoEhPrioridade,
  veiculoBloqueadoPorRestricao, prioridadeNaoAtendida, restricaoEhObrigatoria,

  RESTRICAO_VEICULO_LABEL, RESTRICAO_VEICULO_BADGE, motoristaEhObrigatorio,
  TIPO_LABEL, CAPACIDADE_POR_TIPO, type TipoVeiculo, type RestricaoVeiculo,
} from "@/lib/veiculos";
import { listarMotoristas } from "@/lib/motoristas";
import { motoristaPendente, rotuloMotorista } from "@/lib/utilizacoesExtras";

/** Valor sentinela do seletor para o modo operacional PLANTÃO (não é um motorista real). */
const PLANTAO = "__plantao__";
import { exportarExcel, gerarRelatorioPDF } from "@/lib/exporters";
import { exportarMarcacoesAntesLogistica } from "@/lib/exportarMarcacoes";

import { PageHeader } from "@/components/AppShell";
import { StatusBadge } from "@/components/StatusBadge";
import { 
  Download, Pencil, X, Save, Printer, Truck, FileDown, 
  CalendarPlus, AlertTriangle, Info, Lock, Users, 
  ChevronDown, ChevronRight, SlidersHorizontal, Clock, 
  Car, Calendar, ChevronLeft, Search, Filter, MoreHorizontal,
  UserMinus, HeartPulse, Stethoscope, ClipboardList, Upload, AlertCircle, Check, FileSpreadsheet, Trash2, ClipboardCheck
} from "lucide-react";
import { UnidadeCombobox, MunicipioCombobox } from "@/components/UnidadeCombobox";
import { localizarViagemPorHorarioPaciente, viagensDoVeiculoNaData, type ViagemExistente, agruparViagens, type Viagem, parseViagemId } from "@/lib/viagens";
import { FolhaSaidaPreviewDialog } from "@/components/FolhaSaidaPreviewDialog";
import { HistoricoPacienteDialog } from "@/components/HistoricoPacienteDialog";

import { detectarProximidade, MOTIVO_LABEL, type AgendamentoProximo } from "@/lib/proximidade";
import { useAuth } from "@/lib/auth";
import { LoteTransporteDialog } from "@/components/LoteTransporteDialog";
import { ImportarAgendamentosDialog } from "@/components/ImportarAgendamentosDialog";
import {
  temMaqueiro, temCuidadosEspeciais, temRestricaoVeiculo, temComorbidade,
  temAtencaoOperacional, getObservacaoTransporte,
  getComorbidades, temPrioridadeCarroPasseio, obterAlertasOperacionais,
  temNecessidadeVeiculo,
  ALERTA_LABEL
} from "@/lib/alertasOperacionais";
import { AlertasBadges, AlertaBadge, BadgePrioridadeNaoAtendida } from "@/components/AlertasBadges";
import { PlanejarPorVeiculoDialog } from "@/components/PlanejarPorVeiculoDialog";
import { RelatorioApoioLogisticoDialog } from "@/components/RelatorioApoioLogisticoDialog";
import { PacienteDropdown } from "@/components/PacienteDropdown";
import { ExcelColumnFilter } from "@/components/ExcelColumnFilter";
import { exportarAuditoriaDuplicidades } from "@/lib/auditoriaDuplicidades";
import { LimpezaDuplicidadesDialog } from "@/components/LimpezaDuplicidadesDialog";
import { CalendarioOperacional } from "@/components/CalendarioOperacional";
import { LocalEmbarqueMenu } from "@/components/LocalEmbarqueMenu";



import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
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
  validateSearch: (search: Record<string, unknown>) => {
    const raw = typeof search.data === "string" ? search.data : "";
    // Aceita apenas ISO yyyy-MM-dd; qualquer outro valor é descartado.
    return { data: /^\d{4}-\d{2}-\d{2}$/.test(raw) ? raw : undefined };
  },
  head: () => ({
    meta: [
      { title: "Base de Dados — Transporte de Pacientes" },
      { name: "description", content: "Tabela completa com todos os agendamentos registrados." },
      { property: "og:title", content: "Base de Dados — Transporte de Pacientes" },
      { property: "og:description", content: "Organização diária dos agendamentos e da logística de transporte de pacientes." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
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
  // Somente Admin/Logística executam operações logísticas (frota, motorista, retirada de viagem).
  const { isAdmin: baseIsAdmin, isLogistica: baseIsLogistica } = useAuth();
  const podeLogistica = baseIsAdmin || baseIsLogistica;

  // Data selecionada persistida na URL (?data=yyyy-MM-dd) — recarregar/compartilhar mantém o dia.
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  // Padrão inicial: amanhã (fuso local) — a logística prepara o dia seguinte.
  const amanhaISO = () => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  };
  const data = search.data ?? amanhaISO();
  // Todos os tipos do dia: contadores e capacidade não podem perder outros transportes.
  // O filtro de tipo continua local, como antes; a chave identifica seu universo "todos".
  const { data: rows = [] } = useQuery({
    queryKey: chaveAgendamentosPeriodo("base", data, data, "todos"),
    queryFn: () => listarAgendamentosNoPeriodo(data, data, "todos"),
  });
  const setData = (d: string) => {
    navigate({ to: ".", search: (prev) => ({ ...prev, data: d }) });
  };

  const [aba, setAba] = useState<"pendentes" | "alocados" | "todos">("pendentes");
  
  // Limpar filtros de coluna ao trocar de aba para garantir que as opções do dropdown 
  // e as linhas exibidas correspondam ao universo da aba atual.
  useEffect(() => {
    setFiltrosMun(new Set());
    setFiltrosHor(new Set());
    setFiltrosUni(new Set());
    setFiltrosSit(new Set());
    setFiltrosBai(new Set());
    setFiltrosPac(new Set());
  }, [aba]);

  // Filtros tipo Excel (Sets de valores selecionados)
  const [filtrosMun, setFiltrosMun] = useState<Set<string>>(new Set());
  const [filtrosHor, setFiltrosHor] = useState<Set<string>>(new Set());
  const [filtrosUni, setFiltrosUni] = useState<Set<string>>(new Set());
  const [filtrosSit, setFiltrosSit] = useState<Set<string>>(new Set());
  const [filtrosBai, setFiltrosBai] = useState<Set<string>>(new Set());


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
  const [dataAtualizada, setDataAtualizada] = useState(0); // Força refresh visual se necessário
  const [maisFiltros, setMaisFiltros] = useState(false);
  const [editing, setEditing] = useState<Agendamento | null>(null);
  // Consulta histórica por paciente (somente leitura) — não interfere na agenda diária.
  const [historicoOpen, setHistoricoOpen] = useState(false);
  const [transp, setTransp] = useState<Agendamento | null>(null);
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  // Alvo(s) da desassociação logística ("Retirar da viagem").
  const [retirarAlvo, setRetirarAlvo] = useState<Agendamento[] | null>(null);

  const [loteOpen, setLoteOpen] = useState(false);
  const [limpezaOpen, setLimpezaOpen] = useState(false);
  const [folhaSaidaOpen, setFolhaSaidaOpen] = useState(false);

  const [viagemSelecionada, setViagemSelecionada] = useState<Viagem | null>(null);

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

  const [ordenacao, setOrdenacao] = useState<{ coluna: "horario" | "paciente"; direcao: "asc" | "desc" }>({
    coluna: "paciente",
    direcao: "asc"
  });
  const [filtrosPac, setFiltrosPac] = useState<Set<string>>(new Set());

  const filtered = useMemo(() => {
    let arr = rows.filter((r) => {
      // 1. Data (Obrigatório por ser a única separação)
      if (data && r.data_viagem !== data) return false;

      // 2. Abas (Pendentes / Alocados / Todos)
      const temTransporte = !!(r.veiculo_id || r.veiculo_placa);
      const motoristaFaltando = motoristaPendente(r);
      
      if (aba === "pendentes" && (temTransporte && !motoristaFaltando)) return false;
      if (aba === "alocados" && (!temTransporte || motoristaFaltando)) return false;
      if (r.status === "Cancelado") return false;

      // 3. Filtros Excel (Sets)
      if (filtrosMun.size > 0 && !filtrosMun.has(r.municipio_destino || "")) return false;
      if (filtrosHor.size > 0 && !filtrosHor.has((r.horario_procedimento || "").slice(0, 5))) return false;
      if (filtrosUni.size > 0 && !filtrosUni.has(r.unidade_destino || "")) return false;
      const bairroExibido = r.bairro || (r as any).bairro_base || "Não informado";
      if (filtrosBai.size > 0 && !filtrosBai.has(bairroExibido)) return false;
      if (filtrosPac.size > 0 && !filtrosPac.has(r.paciente_id || "")) return false;

      const situacaoAg = !temTransporte ? "sem_veiculo" : (!motoristaPendente(r) ? "completo" : "sem_motorista");
      if (filtrosSit.size > 0 && !filtrosSit.has(situacaoAg)) return false;

      const alocado = temTransporte && !motoristaPendente(r);
      if (filtrosSit.size > 0) {
        // Mapeamento para as novas situações solicitadas
        const matched = Array.from(filtrosSit).some(val => {
          if (val === "em_aberto") return !alocado;
          if (val === "sem_veiculo") return !temTransporte;
          if (val === "sem_motorista") return motoristaPendente(r);
          if (val === "somente_veiculo") return temTransporte && motoristaPendente(r);
          if (val === "somente_motorista") return !temTransporte && (!!r.motorista_id || !!r.motorista_nome);
          if (val === "alocado") return alocado;
          return true; // "todos" ou outros
        });
        if (!matched) return false;
      }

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

      if (ordenacao.coluna === "horario") {
        const cmp = (a.horario_procedimento ?? "").localeCompare(b.horario_procedimento ?? "");
        if (cmp !== 0) return ordenacao.direcao === "asc" ? cmp : -cmp;
      }

      // Padrão ou se coluna for paciente
      const cmpNome = (a.nome_paciente ?? "").localeCompare(b.nome_paciente ?? "", "pt-BR");
      if (cmpNome !== 0) return ordenacao.direcao === "asc" ? cmpNome : -cmpNome;

      // Fallbacks se nomes iguais
      return (
        (a.horario_procedimento ?? "").localeCompare(b.horario_procedimento ?? "") ||
        (a.municipio_destino ?? "").localeCompare(b.municipio_destino ?? "", "pt-BR") ||
        (a.unidade_destino ?? "").localeCompare(b.unidade_destino ?? "", "pt-BR")
      );
    });
  }, [rows, data, aba, filtrosMun, filtrosHor, filtrosUni, filtrosSit, filtrosBai, filtrosPac, paciente, procedimento, tipoFiltro, status, faixaPax, restricao, maqueiroFiltro, cuidadosFiltro, atencaoFiltro, atencoesPrimeiro, ordenacao]);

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
        description={`Organização operacional — ${filtered.length} agendamento${filtered.length === 1 ? "" : "s"}`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Link to="/novo" search={{ type: 'intermunicipal', paciente: undefined, viagem_data: undefined, viagem_veiculo: undefined, viagem_motorista: undefined, viagem_saida: undefined, viagem_retorno: undefined, viagem_municipio: undefined, viagem_unidade: undefined, viagem_local_saida: undefined, viagem_obs: undefined }} className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90">
              <CalendarPlus className="h-4 w-4" /> Novo
            </Link>
            {podeLogistica && (
              <button
                type="button"
                onClick={() => { setPlanejarSeed(null); setPlanejarPorVeiculoOpen(true); }}
                className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-info text-info-foreground text-sm font-semibold hover:opacity-90"
              >
                <Truck className="h-4 w-4" /> Planejar por veículo
              </button>
            )}
            <button
              type="button"
              onClick={() => setHistoricoOpen(true)}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-lg border text-sm font-semibold hover:bg-muted"
              title="Consultar todos os agendamentos de um paciente"
            >
              <Search className="h-4 w-4" /> Histórico do paciente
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
              onClick={async () => {
                try {
                  await exportarMarcacoesAntesLogistica();
                  toast.success("Extração concluída com dados atualizados do banco.");
                } catch (e) {
                  toast.error(`Erro ao extrair marcações: ${(e as Error).message}`);
                }
              }}
              title="Exporta TODOS os agendamentos de hoje em diante (um único arquivo), antes da definição de veículo e motorista"
              className="inline-flex items-center gap-2 h-10 px-4 rounded-lg border border-success/30 text-success text-sm font-semibold hover:bg-success/10"
            >
              <Download className="h-4 w-4" /> Excel — Marcações antes da logística
            </button>

            <button
              onClick={() => gerarRelatorioPDF(filtered, data || new Date().toISOString().slice(0, 10))}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-lg border text-sm font-semibold hover:bg-muted"
            >
              <FileDown className="h-4 w-4" /> PDF
            </button>
            <button
              onClick={async () => {
                const toastId = toast.loading("Gerando auditoria de duplicidades...");
                try {
                  const res = await exportarAuditoriaDuplicidades();
                  toast.success(`Exportação concluída! ${res.pacientes} pacientes e ${res.agendamentos} agendamentos.`, { id: toastId });
                } catch (e) {
                  toast.error("Erro ao exportar auditoria: " + (e as Error).message, { id: toastId });
                }
              }}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-lg border-2 border-warning text-warning-foreground bg-warning/5 text-sm font-semibold hover:bg-warning/10"
              title="Exporta todos os pacientes com agendamentos para auditoria de duplicidades"
            >
              <FileSpreadsheet className="h-4 w-4" /> Auditoria
            </button>
            {baseIsAdmin && (
              <button
                onClick={() => setLimpezaOpen(true)}
                className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-warning/10 text-warning text-sm font-semibold hover:bg-warning/20 border border-warning/20"
                title="Limpeza de duplicidades da importação de 10/08"
              >
                <Trash2 className="h-4 w-4" /> Limpeza
              </button>
            )}
            {selecionados.size > 0 && (
              <button
                onClick={async () => {
                  const items = rows.filter(r => selecionados.has(r.id));
                  const veiculosList = (qc.getQueryData(["veiculos"]) as any[]) || [];
                  const vgs = await agruparViagens(items, veiculosList);
                  if (vgs.length > 1) {
                    toast.error("Selecione apenas agendamentos de uma mesma viagem para gerar a folha.");
                    return;
                  }
                  if (vgs.length === 0) {
                    toast.error("Nenhuma viagem identificada nos selecionados.");
                    return;
                  }
                  setViagemSelecionada(vgs[0]);
                  setFolhaSaidaOpen(true);
                }}
                className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 shadow-sm"
              >
                <Printer className="h-4 w-4" /> Gerar documentos ({selecionados.size})
              </button>
            )}
          </div>

        }
      />


      <div className="p-8 space-y-6 pb-28">
        {viagemSelecionada && (
          <FolhaSaidaPreviewDialog 
            open={folhaSaidaOpen} 
            onOpenChange={setFolhaSaidaOpen} 
            viagem={viagemSelecionada} 
          />
        )}
        {/* Navegação entre datas */}
        <DateNavigator 
          data={data} 
          onDateChange={setData} 
          agendamentos={rows}
        />

        {/* Abas de Visualização */}
        <div className="flex items-center justify-between gap-4">
          <Tabs value={aba} onValueChange={(v) => setAba(v as any)} className="w-full sm:w-auto">
            <TabsList className="bg-muted/50 p-1">
              <TabsTrigger value="pendentes" className="text-xs h-8 data-[state=active]:bg-background data-[state=active]:shadow-sm">
                Pendentes
                <span className="ml-2 px-1.5 py-0.5 rounded-full bg-warning/15 text-warning font-bold text-[10px]">
                  {rows.filter(r => {
                    if (r.data_viagem !== data || r.status === "Cancelado") return false;
                    const temTransporte = !!(r.veiculo_id || r.veiculo_placa);
                    if (!temTransporte) return true;
                    return motoristaPendente(r);
                  }).length}
                </span>
              </TabsTrigger>
              <TabsTrigger value="alocados" className="text-xs h-8 data-[state=active]:bg-background data-[state=active]:shadow-sm">
                Alocados
                <span className="ml-2 px-1.5 py-0.5 rounded-full bg-success/15 text-success font-bold text-[10px]">
                  {rows.filter(r => {
                    if (r.data_viagem !== data || r.status === "Cancelado") return false;
                    const temTransporte = !!(r.veiculo_id || r.veiculo_placa);
                    if (!temTransporte) return false;
                    return !motoristaPendente(r);
                  }).length}
                </span>
              </TabsTrigger>
              <TabsTrigger value="todos" className="text-xs h-8 data-[state=active]:bg-background data-[state=active]:shadow-sm">
                Todos
                <span className="ml-2 px-1.5 py-0.5 rounded-full bg-muted-foreground/15 text-muted-foreground font-bold text-[10px]">
                  {rows.filter(r => r.data_viagem === data && r.status !== "Cancelado").length}
                </span>
              </TabsTrigger>
            </TabsList>
          </Tabs>

          <div className="flex items-center gap-2">
            <PacienteDropdown
              pacientes={rows.filter(r => {
                if (r.data_viagem !== data || r.status === "Cancelado") return false;
                if (filtrosMun.size > 0 && !filtrosMun.has(r.municipio_destino || "")) return false;
                if (filtrosHor.size > 0 && !filtrosHor.has((r.horario_procedimento || "").slice(0, 5))) return false;
                if (filtrosUni.size > 0 && !filtrosUni.has(r.unidade_destino || "")) return false;
                const bairroExibido = r.bairro || (r as any).bairro_base || "Não informado";
                if (filtrosBai.size > 0 && !filtrosBai.has(bairroExibido)) return false;
                return true;
              })}
              selecionados={filtrosPac}
              onToggle={(id) => {
                setFiltrosPac(s => {
                  const n = new Set(s);
                  if (n.has(id)) n.delete(id); else n.add(id);
                  return n;
                });
              }}
              onLimpar={() => setFiltrosPac(new Set())}
              onSelecionarVisiveis={(ids) => setFiltrosPac(new Set(ids))}
            />
            <div className="h-9 px-3 rounded-md border bg-card flex items-center gap-2 focus-within:ring-1 focus-within:ring-primary focus-within:border-primary">
              <Search className="h-3.5 w-3.5 text-muted-foreground" />
              <input 
                placeholder="Pesquisar na tabela..." 
                value={paciente} 
                onChange={(e) => setPaciente(e.target.value)}
                className="bg-transparent border-none outline-none text-xs w-40 sm:w-64"
              />
              {paciente && (
                <button onClick={() => setPaciente("")} className="p-0.5 hover:bg-muted rounded">
                  <X className="h-3 w-3 text-muted-foreground" />
                </button>
              )}
            </div>
            <button
              onClick={() => setMaisFiltros(!maisFiltros)}
              className={cn(
                "h-9 px-3 rounded-md border text-xs font-semibold flex items-center gap-2 hover:bg-muted transition-colors",
                maisFiltros ? "bg-muted border-primary/30" : "bg-card"
              )}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              {maisFiltros ? "Menos filtros" : "Mais filtros"}
            </button>
          </div>
        </div>

        {/* Mais filtros expansível */}
        {maisFiltros && (
          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-3 p-4 rounded-xl border bg-muted/20 animate-in fade-in slide-in-from-top-2">
            <div className="space-y-1">
              <span className="text-[10px] font-bold uppercase text-muted-foreground px-1">Procedimento</span>
              <input value={procedimento} onChange={(e) => setProcedimento(e.target.value)} placeholder="Ex: Hemodiálise" className="filter w-full" />
            </div>
            <div className="space-y-1">
              <span className="text-[10px] font-bold uppercase text-muted-foreground px-1">Tipo de Transporte</span>
              <select value={tipoFiltro} onChange={(e) => setTipoFiltro(e.target.value as any)} className="filter w-full">
                <option value="">Todos os tipos</option>
                <option value="intermunicipal">Intermunicipal</option>
                <option value="municipal">Municipal</option>
                <option value="hemodialise">Hemodiálise</option>
              </select>
            </div>
            <div className="space-y-1">
              <span className="text-[10px] font-bold uppercase text-muted-foreground px-1">Passageiros</span>
              <select value={faixaPax} onChange={(e) => setFaixaPax(e.target.value as any)} className="filter w-full">
                <option value="">Qualquer quantidade</option>
                <option value="1">1 passageiro</option>
                <option value="2">2 passageiros</option>
                <option value="3+">3 ou mais</option>
              </select>
            </div>
            <div className="space-y-1">
              <span className="text-[10px] font-bold uppercase text-muted-foreground px-1">Restrição de Veículo</span>
              <select value={restricao} onChange={(e) => setRestricao(e.target.value as any)} className="filter w-full">
                <option value="">Todas as restrições</option>
                <option value="sem_restricao">Sem restrição</option>
                <option value="carro_passeio">Prioridade passeio</option>
                <option value="ambulancia">Ambulância</option>
                <option value="carro_passeio_ou_ambulancia">Passeio ou Ambulância</option>
              </select>
            </div>
            <div className="space-y-1">
              <span className="text-[10px] font-bold uppercase text-muted-foreground px-1">Atenção</span>
              <select value={atencaoFiltro} onChange={(e) => setAtencaoFiltro(e.target.value as any)} className="filter w-full">
                <option value="">Todos</option>
                <option value="sim">Com atenção</option>
                <option value="nao">Sem atenção</option>
              </select>
            </div>
            <div className="flex items-end pb-1.5">
              <button
                onClick={() => { setProcedimento(""); setTipoFiltro(""); setFaixaPax(""); setRestricao(""); setAtencaoFiltro(""); }}
                className="text-xs text-primary hover:underline px-2"
              >
                Limpar extras
              </button>
            </div>
          </div>
        )}

        {/* Tabela Única da Data */}
        <DataFlatTable 
          rows={filtered}
          originalRows={rows.filter(r => r.data_viagem === data)}
          aba={aba}
          selecionados={selecionados}
          onToggleSel={toggleSel}
          setSelecionados={setSelecionados}
          onEditar={setEditing}
          onDefinirTransporte={setTransp}
          onCancelar={onCancel}
          onRetirar={(r) => setRetirarAlvo([r])}
          podeLogistica={podeLogistica}

          filtros={{
            mun: { value: filtrosMun, setter: setFiltrosMun },
            hor: { value: filtrosHor, setter: setFiltrosHor },
            uni: { value: filtrosUni, setter: setFiltrosUni },
            sit: { value: filtrosSit, setter: setFiltrosSit },
            bai: { value: filtrosBai, setter: setFiltrosBai },
            pac: { value: filtrosPac, setter: setFiltrosPac }
          }}
          ordenacao={ordenacao}
          onSetOrdenacao={setOrdenacao}
        />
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
              {podeLogistica && jaCom > 0 && (
                <button
                  onClick={() => setRetirarAlvo(sel.filter((p) => p.veiculo_id || p.veiculo_placa))}
                  className="h-9 px-4 rounded border border-destructive/40 text-destructive text-sm font-semibold inline-flex items-center gap-2 hover:bg-destructive/10"
                >
                  <UserMinus className="h-4 w-4" /> Retirar da viagem ({jaCom})
                </button>
              )}
              {podeLogistica && (
                <button
                  onClick={() => setLoteOpen(true)}
                  className="h-9 px-4 rounded bg-primary text-primary-foreground text-sm font-semibold inline-flex items-center gap-2 hover:opacity-90"
                >
                  <Truck className="h-4 w-4" /> Definir transporte em lote
                </button>
              )}
              <button
                onClick={async () => {
                  const items = filtered.filter(r => selecionados.has(r.id));
                  const veiculosList = (qc.getQueryData(["veiculos"]) as any[]) || [];
                  const vgs = await agruparViagens(items, veiculosList);
                  
                  if (vgs.length === 0) {
                    toast.error("Nenhuma viagem identificada nos selecionados.");
                    return;
                  }

                  if (vgs.length > 1) {
                    toast.error("Selecione apenas agendamentos de uma mesma viagem para imprimir.");
                    return;
                  }
                  
                  const v = vgs[0];
                  setViagemSelecionada(v);
                  setFolhaSaidaOpen(true);
                }}
                className="h-9 px-4 rounded border border-primary/40 text-primary text-sm font-semibold inline-flex items-center gap-2 hover:bg-primary/5"
              >
                <ClipboardList className="h-4 w-4" /> Gerar documentos ({selecionados.size})
              </button>
            </div>

          </div>
        );
      })()}

      {retirarAlvo && (
        <RetirarViagemDialog
          pacientes={retirarAlvo}
          onClose={() => setRetirarAlvo(null)}
          onDone={(idsOk) => {
            setRetirarAlvo(null);
            setSelecionados((prev) => {
              const n = new Set(prev);
              idsOk.forEach((id) => n.delete(id));
              return n;
            });
            qc.invalidateQueries({ queryKey: ["agendamentos"] });
          }}
        />
      )}

      <HistoricoPacienteDialog
        open={historicoOpen}
        onOpenChange={setHistoricoOpen}
        onAbrirAgendamento={(row) => { setHistoricoOpen(false); setEditing(row); }}
      />

      {editing && <EditDialog row={editing} rows={rows} onClose={() => { setEditing(null); qc.invalidateQueries({ queryKey: ["agendamentos"] }); }} />}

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

      <LimpezaDuplicidadesDialog 
        open={limpezaOpen} 
        onOpenChange={setLimpezaOpen} 
      />


      <LimpezaDuplicidadesDialog 
        open={limpezaOpen} 
        onOpenChange={setLimpezaOpen} 
      />


      <style>{`
        .filter { height:2.25rem; padding:0 0.625rem; border:1px solid var(--color-border); border-radius:0.375rem; font-size:0.8125rem; background:var(--color-background); outline:none; }
        .filter:focus { border-color: var(--color-primary); box-shadow: 0 0 0 2px color-mix(in oklab, var(--color-primary) 15%, transparent); }
      `}</style>
    </>
  );
}





function EditDialog({ row, onClose, rows }: { row: Agendamento; onClose: () => void; rows: Agendamento[] }) {
  const [form, setForm] = useState<Agendamento>(row);
  const [saving, setSaving] = useState(false);
  const acompAtuais = useMemo(() => getAcompanhantes(form), [form]);
  const [qtdAcomp, setQtdAcomp] = useState<number>(acompAtuais.length);
  const identificados = acompAtuais.filter((a) => (a.nome ?? "").trim()).length;

  function set<K extends keyof Agendamento>(k: K, v: Agendamento[K]) {
    setForm((s: any) => ({ ...s, [k]: v }));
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
      
      // Validação de capacidade se a quantidade de passageiros aumentou e já há viagem
      if (novaLista.length > acompAtuais.length && row.veiculo_id && row.veiculo_placa) {
        let rowsDaData = rows;
        // O histórico pode abrir um agendamento de outro dia: consultar seu universo completo.
        if (row.data_viagem !== rows[0]?.data_viagem) {
          try {
            rowsDaData = await listarAgendamentosNoPeriodo(row.data_viagem, row.data_viagem, "todos");
          } catch (e) {
            toast.error((e as Error).message);
            return;
          }
        }
        const agendamentosDaViagem = rowsDaData.filter(r =>
          r.veiculo_id === row.veiculo_id && 
          r.data_viagem === row.data_viagem && 
          r.status !== "Cancelado"
        );
        const cap = CAPACIDADE_POR_TIPO[(row as any).veiculo_tipo as TipoVeiculo] || 0;
        const ocupacaoAtual = agendamentosDaViagem.reduce((s: number, r: Agendamento) => s + (r.id === row.id ? (1 + acompAtuais.length) : lugaresDeAgendamento(r)), 0);
        const novaOcupacao = ocupacaoAtual + (novaLista.length - acompAtuais.length);
        
        if (cap > 0 && novaOcupacao > cap) {
          toast.error(`A alteração adicionaria passageiros acima da capacidade do veículo (${novaOcupacao}/${cap}).`);
          setSaving(false);
          return;
        }
      }

      setSaving(true);
      try {
        // Enviar SOMENTE campos editáveis no modal e existentes no schema de 'agendamentos'.
        const patch: Record<string, unknown> = {
          status: form.status,
          acompanhantes: novaLista as Json,
          necessita_acompanhante: novaLista.length > 0,
          nome_acompanhante: novaLista.find((a) => (a.nome ?? "").trim())?.nome ?? null,
          observacoes: form.observacoes,
          necessidade_especial: form.necessidade_especial,
          necessita_maqueiro: form.necessita_maqueiro,
          restricao_veiculo: form.restricao_veiculo,
          observacoes_comorbidades_transporte: form.observacoes_comorbidades_transporte,
          // Campos cadastrais/endereço/viagem editáveis no formulário
          nome_paciente: form.nome_paciente,
          telefone: form.telefone,
          cpf: form.cpf,
          cns: form.cns,
          data_nascimento: form.data_nascimento || null,
          cep: form.cep,
          logradouro: form.logradouro,
          numero: form.numero,
          bairro: form.bairro,
          cidade: form.cidade,
          estado: form.estado,
          complemento: form.complemento,
          data_viagem: form.data_viagem,
          horario_procedimento: form.horario_procedimento,
          municipio_destino: form.municipio_destino,
          unidade_destino: form.unidade_destino,
          procedimento: form.procedimento,
        };
        await atualizarAgendamento(row.id, patch as never);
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
              setForm((s: any) => ({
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
            onChange={(nome, u) => setForm((s: any) => ({ ...s, unidade_destino: nome, municipio_destino: u?.municipio ?? s.municipio_destino }))}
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
            onChange={(e) => setForm((s: any) => ({ ...s, restricao_veiculo: e.target.value } as typeof s))}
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
              onChange={(e) => setForm((s: any) => ({ ...s, necessita_maqueiro: e.target.checked } as typeof s))}
            />
            <span>Necessita <strong>maqueiro</strong> para embarque/desembarque</span>
          </label>
        </Lbl>
        <Lbl label="Comorbidades ou cuidados relevantes para o transporte" full>
          <textarea
            className="i min-h-20"
            maxLength={1000}
            value={(form as { observacoes_comorbidades_transporte?: string | null }).observacoes_comorbidades_transporte ?? ""}
            onChange={(e) => setForm((s: any) => ({ ...s, observacoes_comorbidades_transporte: e.target.value } as typeof s))}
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
  const qc = useQueryClient();
  const { isAdmin, isLogistica } = useAuth();
  const podeForcar = isAdmin || isLogistica;
  const { data: veiculos = [] } = useQuery({ queryKey: ["veiculos"], queryFn: listarVeiculos });
  const { data: motoristas = [] } = useQuery({ queryKey: ["motoristas"], queryFn: listarMotoristas });
  const { data: todos = [] } = useQuery({ queryKey: ["agendamentos"], queryFn: listarAgendamentos });
  const [veiculoId, setVeiculoId] = useState<string>(row.veiculo_id ?? "");
  const [motoristaId, setMotoristaId] = useState<string>(
    row.modo_motorista === "plantao" ? PLANTAO : (row.motorista_id ?? ""),
  );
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
    if (viagemExistente.modo_motorista === "plantao") setMotoristaId(PLANTAO);
    else if (viagemExistente.motorista_id) setMotoristaId(viagemExistente.motorista_id);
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
  const exigeRestricao = restricaoEhObrigatoria(restricao);
  // PRIORIDADE (carro_passeio) NUNCA bloqueia: Van é permitida.
  const veiculoIncompativel = !!veiculo && veiculoBloqueadoPorRestricao((veiculo as { tipo?: string }).tipo, restricao);
  const prioridadePendente = !!veiculo && prioridadeNaoAtendida((veiculo as { tipo?: string }).tipo, restricao);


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
      setObs((o: any) => (o ? `${o}\n${carimbo}` : carimbo));
    }


    setSaving(true);
    try {
      const plantao = motoristaId === PLANTAO;
      const exigeMotorista = motoristaEhObrigatorio(veiculo?.tipo);
      const motoristaNomeEfetivo = plantao
        ? null
        : motorista?.nome ?? viagemExistente?.motorista_nome ?? (motoristaId ? null : row.motorista_nome ?? null);
      const motoristaTelefoneEfetivo = plantao
        ? null
        : motorista?.telefone ?? viagemExistente?.motorista_telefone ?? (motoristaId ? null : row.motorista_telefone ?? null);
      await atualizarAgendamento(row.id, {
        veiculo_id: veiculoId || null,
        veiculo: veiculo?.nome ?? null,
        veiculo_placa: veiculo?.placa ?? null,
        motorista_id: plantao ? null : (motoristaId || null),
        motorista_nome: motoristaNomeEfetivo,
        motorista_telefone: motoristaTelefoneEfetivo,
        modo_motorista: !exigeMotorista ? "motorista_externo" : plantao ? "plantao" : "motorista_definido",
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
      // Fonte de verdade única: Invalidação global do cache TanStack Query.
      // Isso força o refetch imediato e sincroniza todos os componentes dependentes (dropdowns, listas, KPIs).
      await qc.invalidateQueries({ queryKey: ["agendamentos"] });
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

        {restricaoEhPrioridade(restricao) && (
          <div className="rounded-lg border border-primary/40 bg-primary/10 p-3 text-xs flex items-start gap-2">
            <Car className="h-4 w-4 text-primary mt-0.5 shrink-0" />
            <span>
              <strong>Prioridade: carro de passeio.</strong>{" "}
              Preferência operacional — Van também é permitida.
            </span>
          </div>
        )}

        <Lbl label="Veículo cadastrado">
          <select className="i" value={veiculoId} onChange={(e) => setVeiculoId(e.target.value)}>
            <option value="">— Sem veículo —</option>
            {(() => {
              const ativos = veiculos.filter((v) => v.ativo || v.id === veiculoId);
              // Ordena por classificação central: recomendado → permitido → bloqueado.
              const peso: Record<string, number> = { recomendado: 0, permitido: 1, bloqueado: 2 };
              const ordenados = [...ativos].sort(
                (a, b) =>
                  peso[classificarVeiculoParaRestricao((a as { tipo?: string }).tipo, restricao)] -
                  peso[classificarVeiculoParaRestricao((b as { tipo?: string }).tipo, restricao)],
              );
              return ordenados.map((v) => {
                const cls = classificarVeiculoParaRestricao((v as { tipo?: string }).tipo, restricao);
                const sufixo =
                  cls === "bloqueado" ? " — incompatível"
                  : cls === "recomendado" && restricao !== "sem_restricao" ? " — recomendado"
                  : "";
                return (
                  <option key={v.id} value={v.id}>
                    {cls === "bloqueado" ? "⚠ " : ""}{v.nome} · {v.placa} · {v.capacidade} lugares{v.ativo ? "" : " (inativo)"}{sufixo}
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
          {prioridadePendente && !veiculoIncompativel && (
            <p className="text-[11px] text-muted-foreground mt-1">Prioridade por carro de passeio não atendida — transporte permitido.</p>
          )}

          {veiculo && (
            <p className="text-[11px] text-muted-foreground mt-1">
              Veículo: <strong>{veiculo.nome}</strong> · {veiculo.placa} · {veiculo.capacidade} lugares
            </p>
          )}
        </Lbl>

        <fieldset disabled={bloqueado} className={bloqueado ? "opacity-70" : ""}>
          {motoristaEhObrigatorio(veiculo?.tipo) ? (
            <Lbl label="Motorista (cadastrado)">
              <input
                placeholder="Buscar motorista por nome ou CPF…"
                value={buscaMot}
                onChange={(e) => setBuscaMot(e.target.value)}
                className="i mb-2"
              />
              <select className="i" value={motoristaId} onChange={(e) => setMotoristaId(e.target.value)}>
                <option value="">— Sem motorista —</option>
                <option value={PLANTAO}>PLANTÃO (motorista definido conforme o plantão)</option>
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
          ) : veiculo ? (
            <div className="rounded-lg border border-info/40 bg-info/10 p-3 text-xs flex items-start gap-2 mb-4">
              <Info className="h-4 w-4 text-info shrink-0 mt-0.5" />
              <span>
                <strong>Motorista Externo:</strong> Para veículos do tipo <strong>{TIPO_LABEL[veiculo.tipo as TipoVeiculo]}</strong>, o motorista é fornecido pela empresa externa contratada. Não é necessário alocar motorista da Secretaria.
              </span>
            </div>
          ) : null}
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

/**
 * Componente de Navegação entre Datas
 */
function DateNavigator({ data, onDateChange, agendamentos }: { 
  data: string; 
  onDateChange: (d: string) => void;
  agendamentos: Agendamento[];
}) {
  const [calendarOpen, setCalendarOpen] = useState(false);
  const scrollRef = useRef<HTMLDivElement>(null);
  // A lista histórica de datas só é necessária ao abrir este controle, nunca na abertura da Base.
  const { data: historico = [] } = useQuery({
    queryKey: ["agendamentos", "base", "datas", "todos"],
    queryFn: listarAgendamentos,
    enabled: calendarOpen,
  });

  // Datas únicas que possuem agendamentos
  const datasComAgendamentos = useMemo(() => {
    const set = new Set(historico.map(a => a.data_viagem));
    return Array.from(set).sort();
  }, [historico]);

  // Resumo para uma data específica
  const getResumoData = (d: string) => {
    const source = d === data ? agendamentos : historico;
    const list = source.filter(a => a.data_viagem === d && a.status !== "Cancelado");
    const pax = list.reduce((s, a) => s + lugaresDeAgendamento(a), 0);
    const alocados = list.filter(a => a.veiculo_id || a.veiculo_placa).length;
    const pendentes = list.length - alocados;
    return { total: list.length, pax, alocados, pendentes };
  };

  const currentResumo = getResumoData(data);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-4">
        <div className="flex items-center gap-2">
          <Calendar className="h-5 w-5 text-primary" />
          <h2 className="text-xl font-bold tracking-tight">
            {format(parseISO(data), "EEEE, d 'de' MMMM", { locale: ptBR })}
          </h2>
          <div className="flex items-center border rounded-lg bg-card overflow-hidden ml-4">
            <button 
              onClick={() => onDateChange(format(subDays(parseISO(data), 1), "yyyy-MM-dd"))}
              className="p-2 hover:bg-muted border-r transition-colors"
              title="Data Anterior"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <button 
              onClick={() => {
                onDateChange(new Date().toISOString().slice(0, 10));
              }}
              className="px-3 py-1.5 text-xs font-semibold hover:bg-muted transition-colors border-r"
            >
              Hoje
            </button>
            <button 
              onClick={() => onDateChange(format(addDays(parseISO(data), 1), "yyyy-MM-dd"))}
              className="p-2 hover:bg-muted transition-colors"
              title="Próxima Data"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
          
          <div className="ml-2">
            <CalendarioOperacional value={data} onChange={onDateChange} />
          </div>

          <button
            onClick={() => setCalendarOpen(!calendarOpen)}
            className={cn(
              "h-9 px-3 rounded-md border text-xs font-semibold flex items-center gap-2 hover:bg-muted transition-colors ml-2",
              calendarOpen ? "bg-muted" : "bg-card"
            )}
          >
            <Calendar className="h-3.5 w-3.5" />
            Datas com agendamentos
          </button>

        </div>

        <div className="hidden md:flex items-center gap-6 text-xs text-muted-foreground bg-card border rounded-xl px-4 py-2">
          <div className="flex flex-col">
            <span className="font-bold text-foreground text-sm">{currentResumo.total}</span>
            <span>agendamentos</span>
          </div>
          <div className="w-px h-8 bg-border" />
          <div className="flex flex-col">
            <span className="font-bold text-primary text-sm">{currentResumo.pax}</span>
            <span>passageiros</span>
          </div>
          <div className="w-px h-8 bg-border" />
          <div className="flex flex-col">
            <span className="font-bold text-warning text-sm">{currentResumo.pendentes}</span>
            <span>pendentes</span>
          </div>
          <div className="w-px h-8 bg-border" />
          <div className="flex flex-col">
            <span className="font-bold text-success text-sm">{currentResumo.alocados}</span>
            <span>alocados</span>
          </div>
        </div>
      </div>

      {calendarOpen && (
        <div className="relative animate-in fade-in slide-in-from-top-4 duration-300">
          <div 
            ref={scrollRef}
            className="flex gap-3 overflow-x-auto pb-4 pt-1 px-1 scrollbar-hide"
          >
            {datasComAgendamentos.map((d) => {
              const res = getResumoData(d);
              const ativo = d === data;
              return (
                <button
                  key={d}
                  onClick={() => onDateChange(d)}
                  className={cn(
                    "flex-shrink-0 w-32 p-3 rounded-xl border text-left transition-all",
                    ativo 
                      ? "ring-2 ring-primary border-primary bg-primary/5 shadow-md" 
                      : "bg-card hover:border-primary/40"
                  )}
                >
                  <div className="text-[10px] font-bold uppercase text-muted-foreground mb-1">
                    {format(parseISO(d), "EEE", { locale: ptBR })}
                  </div>
                  <div className="text-lg font-bold mb-2">
                    {format(parseISO(d), "dd/MM")}
                  </div>
                  <div className="space-y-1">
                    <div className="flex items-center justify-between text-[10px]">
                      <span>Pend:</span>
                      <span className={res.pendentes > 0 ? "font-bold text-warning" : "text-muted-foreground"}>
                        {res.pendentes}
                      </span>
                    </div>
                    <div className="w-full h-1 bg-muted rounded-full overflow-hidden">
                      <div 
                        className="h-full bg-success" 
                        style={{ width: `${(res.alocados / Math.max(1, res.total)) * 100}%` }} 
                      />
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

/**
 * Tabela Plana Única por Data
 */
function DataFlatTable({ 
  rows, 
  originalRows,
  aba,
  selecionados, 
  onToggleSel, 
  setSelecionados,
  onEditar,
  onDefinirTransporte,
  onCancelar,
  onRetirar,
  podeLogistica,
  filtros,
  ordenacao,
  onSetOrdenacao
}: { 
  rows: Agendamento[]; 
  originalRows: Agendamento[];
  aba: "pendentes" | "alocados" | "todos";
  selecionados: Set<string>; 
  onToggleSel: (id: string) => void;
  setSelecionados: React.Dispatch<React.SetStateAction<Set<string>>>;
  onEditar: (r: Agendamento) => void;
  onDefinirTransporte: (r: Agendamento) => void;
  onCancelar: (r: Agendamento) => void;
  onRetirar: (r: Agendamento) => void;
  /** Habilita ações exclusivas da Logística (definir transporte / retirar da viagem). */
  podeLogistica: boolean;
  filtros: {
    mun: { value: Set<string>; setter: (s: Set<string>) => void };
    hor: { value: Set<string>; setter: (s: Set<string>) => void };
    uni: { value: Set<string>; setter: (s: Set<string>) => void };
    sit: { value: Set<string>; setter: (s: Set<string>) => void };
    bai: { value: Set<string>; setter: (s: Set<string>) => void };
    pac: { value: Set<string>; setter: (s: Set<string>) => void };
  };
  ordenacao: { coluna: "horario" | "paciente"; direcao: "asc" | "desc" };
  onSetOrdenacao: (v: { coluna: "horario" | "paciente"; direcao: "asc" | "desc" }) => void;
}) {
  // Opções para os filtros baseadas no que está visível na aba (respeitando a lógica da aba)
  const rowsAba = useMemo(() => {
    return originalRows.filter((r) => {
      const temTransporte = !!(r.veiculo_id || r.veiculo_placa);
      const motoristaFaltando = motoristaPendente(r);
      
      if (aba === "pendentes" && (temTransporte && !motoristaFaltando)) return false;
      if (aba === "alocados" && (!temTransporte || motoristaFaltando)) return false;
      if (r.status === "Cancelado") return false;
      return true;
    });
  }, [originalRows, aba]);

  const optionsMun = useMemo(() => Array.from(new Set(rowsAba.map(r => r.municipio_destino || ""))), [rowsAba]);
  const optionsHor = useMemo(() => {
    const rawHours = Array.from(new Set(rowsAba.map(r => (r.horario_procedimento || "").slice(0, 5)))).sort();
    
    const antes05 = rawHours.filter(h => h < "05:00");
    const turno1 = rawHours.filter(h => h >= "05:00" && h <= "11:55");
    const turno2 = rawHours.filter(h => h >= "12:00" && h <= "18:00");
    const turno3 = rawHours.filter(h => h > "18:00");

    const result: string[] = [];
    if (antes05.length > 0) {
      result.push("Antes das 05:00");
      result.push(...antes05);
    }
    if (turno1.length > 0) {
      result.push("Turno 01 — 05:00 às 11:55");
      result.push(...turno1);
    }
    if (turno2.length > 0) {
      result.push("Turno 02 — 12:00 às 18:00");
      result.push(...turno2);
    }
    if (turno3.length > 0) {
      result.push("Turno 03 — 18:01 às 23:59");
      result.push(...turno3);
    }
    return result;
  }, [originalRows]);

  const onApplyHor = (values: Set<string>) => {
    const finalValues = new Set<string>();
    values.forEach(v => {
      if (v === "Antes das 05:00") {
        optionsHor.filter(h => !h.includes("Turno") && !h.includes("Antes") && h < "05:00").forEach(h => finalValues.add(h));
      } else if (v === "Turno 01 — 05:00 às 11:55") {
        optionsHor.filter(h => !h.includes("Turno") && !h.includes("Antes") && h >= "05:00" && h <= "11:55").forEach(h => finalValues.add(h));
      } else if (v === "Turno 02 — 12:00 às 18:00") {
        optionsHor.filter(h => !h.includes("Turno") && !h.includes("Antes") && h >= "12:00" && h <= "18:00").forEach(h => finalValues.add(h));
      } else if (v === "Turno 03 — 18:01 às 23:59") {
        optionsHor.filter(h => !h.includes("Turno") && !h.includes("Antes") && h > "18:00").forEach(h => finalValues.add(h));
      } else if (!v.includes("Turno") && !v.includes("Antes")) {
        finalValues.add(v);
      }
    });
    filtros.hor.setter(finalValues);
  };
  const optionsUni = useMemo(() => {
    // Filtro de unidades dependente do município selecionado
    if (filtros.mun.value.size > 0) {
      return Array.from(new Set(rowsAba.filter(r => filtros.mun.value.has(r.municipio_destino || "")).map(r => r.unidade_destino || "")));
    }
    return Array.from(new Set(rowsAba.map(r => r.unidade_destino || "")));
  }, [rowsAba, filtros.mun.value]);

  const optionsBai = useMemo(() => Array.from(new Set(rowsAba.map(r => r.bairro || "Não informado"))), [rowsAba]);
  
  const optionsSit = [
    { label: "Em aberto", value: "em_aberto" },
    { label: "Sem veículo", value: "sem_veiculo" },
    { label: "Sem motorista", value: "sem_motorista" },
    { label: "Somente com veículo", value: "somente_veiculo" },
    { label: "Somente com motorista", value: "somente_motorista" },
    { label: "Alocado", value: "alocado" },
    { label: "Todos", value: "todos" },
  ];

  function toggleAll() {
    if (selecionados.size === rows.length) {
      setSelecionados(new Set());
    } else {
      setSelecionados(new Set(rows.map(r => r.id)));
    }
  }

  const allSelected = rows.length > 0 && selecionados.size === rows.length;
  const someSelected = selecionados.size > 0 && selecionados.size < rows.length;

  if (originalRows.length === 0) {
    return (
      <div className="rounded-2xl border-2 border-dashed p-12 text-center bg-muted/5">
        <Calendar className="h-8 w-8 text-muted-foreground mx-auto mb-4" />
        <p className="text-muted-foreground">Nenhum agendamento para esta data.</p>
      </div>
    );
  }

  if (rows.length === 0) {
    return (
      <div className="rounded-2xl border-2 border-dashed p-12 text-center bg-muted/5">
        <Filter className="h-8 w-8 text-muted-foreground mx-auto mb-4" />
        <p className="text-muted-foreground">Nenhum resultado para os filtros selecionados.</p>
        <button 
          onClick={() => {
            filtros.mun.setter(new Set());
            filtros.hor.setter(new Set());
            filtros.uni.setter(new Set());
            filtros.sit.setter(new Set());
          }}
          className="mt-4 text-primary font-semibold hover:underline"
        >
          Limpar todos os filtros de coluna
        </button>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border bg-card shadow-sm overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-xs border-collapse">
          <thead className="bg-muted/30 border-b">
            <tr className="text-left text-[10px] uppercase tracking-wider text-muted-foreground font-bold">
              <th className="w-10 px-4 py-3">
                <input 
                  type="checkbox" 
                  checked={allSelected} 
                  ref={el => { if (el) el.indeterminate = someSelected; }}
                  onChange={toggleAll}
                  className="rounded border-input"
                />
              </th>
              <th 
                className="w-24 px-2 py-3 cursor-pointer hover:bg-muted/50 transition-colors"
                onClick={() => {
                  onSetOrdenacao({
                    coluna: "horario",
                    direcao: ordenacao.coluna === "horario" && ordenacao.direcao === "asc" ? "desc" : "asc"
                  });
                }}
              >
                <div className="flex items-center gap-1">
                  Horário
                  {ordenacao.coluna === "horario" && (
                    ordenacao.direcao === "asc" ? <ChevronRight className="h-3 w-3 rotate-270" /> : <ChevronRight className="h-3 w-3 rotate-90" />
                  )}
                  <ExcelColumnFilter 
                    label="Horário"
                    options={optionsHor}
                    selectedValues={filtros.hor.value}
                    onApply={onApplyHor}
                    onClear={() => filtros.hor.setter(new Set())}
                    renderItem={(opt, toggle, isSelected) => {
                      const isTurno = opt.startsWith("Turno") || opt.startsWith("Antes");
                      return (
                        <button
                          key={opt}
                          onClick={toggle}
                          className={cn(
                            "w-full flex items-center gap-2 px-2 py-1.5 text-xs hover:bg-muted rounded-sm text-left",
                            isTurno ? "font-bold bg-muted/50 my-1" : "pl-6"
                          )}
                        >
                          <div className={cn(
                            "w-4 h-4 rounded border flex items-center justify-center",
                            isSelected ? "bg-primary border-primary text-primary-foreground" : "border-input"
                          )}>
                            {isSelected && <Check className="h-3 w-3" />}
                          </div>
                          <span className="truncate">{opt}</span>
                        </button>
                      );
                    }}
                  />
                </div>
              </th>
              <th 
                className="px-2 py-3 cursor-pointer hover:bg-muted/50 transition-colors"
                onClick={() => {
                  onSetOrdenacao({
                    coluna: "paciente",
                    direcao: ordenacao.coluna === "paciente" && ordenacao.direcao === "asc" ? "desc" : "asc"
                  });
                }}
              >
                <div className="flex items-center gap-1">
                  Paciente
                  {ordenacao.coluna === "paciente" && (
                    ordenacao.direcao === "asc" ? <ChevronRight className="h-3 w-3 rotate-270" /> : <ChevronRight className="h-3 w-3 rotate-90" />
                  )}
                  <ExcelColumnFilter 
                    label="Paciente"
                    options={Array.from(new Set(rowsAba.map(r => r.nome_paciente))).sort((a,b) => a.localeCompare(b, "pt-BR"))}
                    selectedValues={new Set(Array.from(filtros.pac.value).map(id => rowsAba.find(r => r.paciente_id === id)?.nome_paciente || ""))}
                    onApply={(nomes) => {
                      const ids = new Set(rowsAba.filter(r => nomes.has(r.nome_paciente)).map(r => r.paciente_id).filter(Boolean) as string[]);
                      filtros.pac.setter(ids);
                    }}
                    onClear={() => filtros.pac.setter(new Set())}
                  />
                </div>
              </th>
              <th className="w-32 px-2 py-3">
                <div className="flex items-center gap-1">
                  Bairro
                  <ExcelColumnFilter 
                    label="Bairro"
                    options={optionsBai}
                    selectedValues={filtros.bai.value}
                    onApply={filtros.bai.setter}
                    onClear={() => filtros.bai.setter(new Set())}
                  />
                </div>
              </th>
              <th className="w-32 px-2 py-3">
                <div className="flex items-center gap-1">
                  Município
                  <ExcelColumnFilter 
                    label="Município"
                    options={optionsMun}
                    selectedValues={filtros.mun.value}
                    onApply={filtros.mun.setter}
                    onClear={() => filtros.mun.setter(new Set())}
                  />
                </div>
              </th>
              <th className="w-40 px-2 py-3">
                <div className="flex items-center gap-1">
                  Unidade
                  <ExcelColumnFilter 
                    label="Unidade"
                    options={optionsUni}
                    selectedValues={filtros.uni.value}
                    onApply={filtros.uni.setter}
                    onClear={() => filtros.uni.setter(new Set())}
                  />
                </div>
              </th>
              <th className="w-20 px-2 py-3 text-center">Pax</th>
              <th className="w-40 px-2 py-3">Atenção</th>
              <th className="w-48 px-2 py-3">Transporte</th>
              <th className="w-32 px-2 py-3">
                <div className="flex items-center gap-1">
                  Situação
                  <ExcelColumnFilter 
                    label="Situação"
                    options={optionsSit.map(o => o.label)}
                    selectedValues={new Set(Array.from(filtros.sit.value).map(v => optionsSit.find(o => o.value === v)?.label || ""))}
                    onApply={(labels) => {
                      const values = new Set(Array.from(labels).map(l => optionsSit.find(o => o.label === l)?.value || "").filter(Boolean));
                      filtros.sit.setter(values);
                    }}
                    onClear={() => filtros.sit.setter(new Set())}
                  />
                </div>
              </th>
              <th className="w-16 px-4 py-3 text-right">Ações</th>
            </tr>
          </thead>
          <tbody className="divide-y">
            {rows.map((r) => {
              const temTransporte = !!(r.veiculo_id || r.veiculo_placa);
              const pax = lugaresDeAgendamento(r);
              const cancelado = r.status === "Cancelado";
              
              return (
                <tr 
                  key={r.id} 
                  data-row-id={r.id}
                  className={cn(
                    "hover:bg-muted/30 transition-colors",
                    cancelado && "opacity-50 grayscale bg-muted/10",
                    selecionados.has(r.id) && "bg-primary/5"
                  )}
                >
                  <td className="px-4 py-3">
                    <input 
                      type="checkbox" 
                      checked={selecionados.has(r.id)} 
                      onChange={() => onToggleSel(r.id)}
                      className="rounded border-input"
                      disabled={cancelado}
                    />
                  </td>
                  <td className="px-2 py-3 font-mono font-medium text-primary">
                    {(r.horario_procedimento || "").slice(0, 5)}
                  </td>
                  <td className="px-2 py-3">
                    <TooltipProvider>
                      <Tooltip>
                        <TooltipTrigger asChild>
                          <div className="flex flex-col cursor-help">
                            <span className="font-semibold text-foreground flex items-center gap-1 group">
                              {r.nome_paciente}
                              {temAtencaoOperacional(r) && <AlertCircle className="h-3 w-3 text-warning shrink-0 opacity-70 group-hover:opacity-100 transition-opacity" />}
                            </span>
                            <span className="text-[10px] text-muted-foreground truncate max-w-[120px]">{r.procedimento}</span>
                          </div>
                        </TooltipTrigger>
                        <TooltipContent className="max-w-[280px] p-4 space-y-4 bg-card text-foreground border shadow-xl z-[100]" side="right" sideOffset={10}>
                          <header className="flex items-center gap-2 border-b pb-2">
                            <Info className="h-4 w-4 text-primary" />
                            <h4 className="font-bold text-sm tracking-tight">Informações importantes</h4>
                          </header>
                          
                          {(!temComorbidade(r) && !temCuidadosEspeciais(r) && !r.observacoes && !temNecessidadeVeiculo(r) && !temMaqueiro(r)) ? (
                            <p className="text-[11px] text-muted-foreground italic text-center py-2">Nenhuma comorbidade ou observação relevante informada.</p>
                          ) : (
                            <div className="space-y-4">
                              {temComorbidade(r) && (
                                <div className="space-y-1">
                                  <span className="block text-[10px] font-bold text-muted-foreground uppercase tracking-widest flex items-center gap-1.5">
                                    <div className="w-1.5 h-1.5 rounded-full bg-alerta-comorbidade" />
                                    Comorbidades do paciente
                                  </span>
                                  <p className="text-[11px] leading-relaxed bg-muted/30 p-2 rounded-md border border-muted/50 whitespace-pre-wrap">{getComorbidades(r)}</p>
                                </div>
                              )}
                              {temCuidadosEspeciais(r) && (
                                <div className="space-y-1">
                                  <span className="block text-[10px] font-bold text-muted-foreground uppercase tracking-widest flex items-center gap-1.5">
                                    <div className="w-1.5 h-1.5 rounded-full bg-alerta-cuidado" />
                                    Cuidados para o transporte
                                  </span>
                                  <p className="text-[11px] leading-relaxed bg-muted/30 p-2 rounded-md border border-muted/50 whitespace-pre-wrap">{getObservacaoTransporte(r)}</p>
                                </div>
                              )}
                              {r.observacoes && (
                                <div className="space-y-1">
                                  <span className="block text-[10px] font-bold text-muted-foreground uppercase tracking-widest flex items-center gap-1.5">
                                    <div className="w-1.5 h-1.5 rounded-full bg-primary" />
                                    Observações do agendamento
                                  </span>
                                  <p className="text-[11px] leading-relaxed bg-muted/30 p-2 rounded-md border border-muted/50 whitespace-pre-wrap">{r.observacoes}</p>
                                </div>
                              )}
                              {(temNecessidadeVeiculo(r) || temMaqueiro(r)) && (
                                <div className="space-y-1">
                                  <span className="block text-[10px] font-bold text-muted-foreground uppercase tracking-widest">Necessidades operacionais</span>
                                  <div className="flex flex-wrap gap-1.5 mt-1.5">
                                    {temMaqueiro(r) && (
                                      <span className="bg-alerta-maqueiro/15 text-alerta-maqueiro text-[9px] px-2 py-0.5 rounded-full font-bold border border-alerta-maqueiro/20">
                                        Maqueiro
                                      </span>
                                    )}
                                    {temNecessidadeVeiculo(r) && (
                                      <span className="bg-primary/10 text-primary text-[9px] px-2 py-0.5 rounded-full font-bold border border-primary/20">
                                        {RESTRICAO_VEICULO_LABEL[getRestricaoVeiculo(r)]}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </TooltipContent>
                      </Tooltip>
                    </TooltipProvider>
                  </td>
                  <td className="px-2 py-3 text-muted-foreground uppercase text-[10px] font-bold">
                    {r.bairro || (r as any).bairro_base || "Não informado"}
                  </td>
                  <td className="px-2 py-3 text-muted-foreground uppercase text-[10px] font-bold">
                    {r.municipio_destino}
                  </td>
                  <td className="px-2 py-3 text-muted-foreground truncate max-w-[160px]">
                    {r.unidade_destino}
                  </td>
                  <td className="px-2 py-3 text-center">
                    <span className={cn(
                      "inline-flex items-center justify-center min-w-5 h-5 px-1 rounded bg-muted text-[10px] font-bold",
                      pax > 1 && "bg-primary/10 text-primary border border-primary/20"
                    )}>
                      {pax}
                    </span>
                  </td>
                  <td className="px-2 py-3">
                    {temAtencaoOperacional(r) && <AlertasBadges row={r} size="sm" className="max-w-[150px]" />}
                  </td>
                  <td className="px-2 py-3">
                    {temTransporte ? (
                      <div className="flex flex-col gap-0.5">
                        <div className="flex items-center gap-1.5 text-success font-medium">
                          <Truck className="h-3 w-3" />
                          <span className="truncate max-w-[100px]">{r.veiculo || r.veiculo_placa}</span>
                        </div>
                        {rotuloMotorista(r) !== "—" && (
                          <div className="flex items-center gap-1.5 text-muted-foreground text-[10px]">
                            <Users className="h-3 w-3" />
                            <span className="truncate max-w-[100px]">{rotuloMotorista(r)}</span>
                          </div>
                        )}
                      </div>
                    ) : (
                      <span className="text-warning text-[10px] font-bold uppercase flex items-center gap-1">
                        <AlertTriangle className="h-3 w-3" /> Sem veículo
                      </span>
                    )}
                    {podeLogistica && !cancelado && (
                      <div className="mt-1.5">
                        <LocalEmbarqueMenu
                          agendamentoId={r.id}
                          valor={r.local_embarque}
                        />
                      </div>
                    )}
                  </td>
                  <td className="px-2 py-3">
                    {!temTransporte ? (
                      <span className="px-2 py-0.5 rounded-full bg-warning/10 text-warning text-[9px] font-bold uppercase border border-warning/20">Em aberto</span>
                    ) : (!motoristaPendente(r) ? (
                      <span className="px-2 py-0.5 rounded-full bg-success/10 text-success text-[9px] font-bold uppercase border border-success/20">Alocado</span>
                    ) : (
                      <span className="px-2 py-0.5 rounded-full bg-info/10 text-info text-[9px] font-bold uppercase border border-info/20">Em aberto</span>
                    ))}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="flex items-center justify-end gap-1">
                      {podeLogistica && (
                        <button 
                          onClick={() => onDefinirTransporte(r)}
                          className="p-1.5 hover:bg-muted rounded text-primary transition-colors"
                          title="Definir Transporte"
                        >
                          <Truck className="h-4 w-4" />
                        </button>
                      )}
                      <button 
                        onClick={() => onEditar(r)}
                        className="p-1.5 hover:bg-muted rounded text-muted-foreground transition-colors"
                        title="Editar Agendamento"
                      >
                        <Pencil className="h-4 w-4" />
                      </button>
                      {podeLogistica && temTransporte && (
                        <button
                          onClick={() => onRetirar(r)}
                          className="p-1.5 hover:bg-destructive/10 rounded text-destructive transition-colors"
                          title="Retirar da viagem (mantém o agendamento)"
                        >
                          <UserMinus className="h-4 w-4" />
                        </button>
                      )}
                      <button 
                        onClick={() => onCancelar(r)}
                        className="p-1.5 hover:bg-muted rounded text-destructive transition-colors"
                        title="Cancelar"
                      >
                        <X className="h-4 w-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}

/**
 * Confirmação de desassociação logística.
 * Retira o paciente do veículo/viagem SEM excluir o agendamento.
 */
function RetirarViagemDialog({
  pacientes,
  onClose,
  onDone,
}: {
  pacientes: Agendamento[];
  onClose: () => void;
  onDone: (idsOk: string[]) => void;
}) {
  const qc = useQueryClient();
  const [salvando, setSalvando] = useState(false);
  const lote = pacientes.length > 1;

  async function confirmar() {
    if (salvando) return;
    setSalvando(true);
    try {
      if (lote) {
        const res = await retirarDaViagemEmLote(
          pacientes.map((p) => ({ id: p.id, nome_paciente: p.nome_paciente })),
        );
        if (res.ok.length > 0) toast.success(`${res.ok.length} paciente(s) retirado(s) da viagem.`);
        if (res.erros.length > 0) toast.error(`Falha em ${res.erros.length}: ${res.erros[0]?.mensagem ?? ""}`);
        // Forçar atualização do cache global
        await qc.invalidateQueries({ queryKey: ["agendamentos"] });
        onDone(res.ok);
      } else {
        const p = pacientes[0]!;
        await retirarDaViagem(p.id);
        // Forçar atualização do cache global
        await qc.invalidateQueries({ queryKey: ["agendamentos"] });
        toast.success(`${p.nome_paciente} retirado(a) da viagem. Agendamento mantido.`);
        onDone([p.id]);
      }
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
      <div className="bg-card border rounded-xl shadow-xl w-full max-w-lg">
        <div className="px-5 py-4 border-b flex items-center gap-2">
          <UserMinus className="h-4 w-4 text-destructive" />
          <h3 className="font-semibold text-sm">Retirar da viagem</h3>
        </div>
        <div className="px-5 py-4 space-y-3 text-sm">
          <p>
            {lote
              ? `Confirmar a retirada de ${pacientes.length} paciente(s) da viagem?`
              : `Retirar ${pacientes[0]?.nome_paciente} da viagem?`}
          </p>
          <p className="text-xs text-muted-foreground">
            O agendamento <strong>não será excluído</strong>: apenas o veículo, o motorista e os
            horários de saída/retorno serão removidos. O paciente volta para a lista
            "Em aberto" e poderá ser alocado em outra viagem.
          </p>
          <ul className="max-h-40 overflow-auto rounded border divide-y text-xs">
            {pacientes.map((p) => (
              <li key={p.id} className="px-3 py-2 flex items-center justify-between gap-2">
                <span className="font-medium">{p.nome_paciente}</span>
                <span className="text-muted-foreground">
                  {p.veiculo ?? p.veiculo_placa ?? "—"}
                  {p.horario_saida ? ` · saída ${p.horario_saida.slice(0, 5)}` : ""}
                </span>
              </li>
            ))}
          </ul>
        </div>
        <div className="px-5 py-3 border-t flex justify-end gap-2">
          <button onClick={onClose} disabled={salvando} className="h-9 px-3 rounded border text-sm">
            Cancelar
          </button>
          <button
            onClick={confirmar}
            disabled={salvando}
            className="h-9 px-4 rounded bg-destructive text-destructive-foreground text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-60"
          >
            <UserMinus className="h-4 w-4" /> {salvando ? "Retirando..." : "Retirar da viagem"}
          </button>
        </div>
      </div>
    </div>
  );
}
