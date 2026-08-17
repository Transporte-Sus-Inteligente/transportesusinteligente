import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { listarAgendamentos, type Agendamento } from "@/lib/agendamentos";
import { AdicionarAgendadosViagemDialog } from "@/components/AdicionarAgendadosViagemDialog";
import { EditarHorariosViagemDialog } from "@/components/EditarHorariosViagemDialog";

import { listarVeiculos, detectarConflitoHorario, lugaresDeAgendamento } from "@/lib/veiculos";
import { listarMotoristas } from "@/lib/motoristas";
import { agruparViagens, ocupacaoDaViagem, type Viagem } from "@/lib/viagens";
import { PageHeader } from "@/components/AppShell";
import { Truck, FileText, Plus, UserPlus, X, Save, AlertTriangle, Users, Pencil, Briefcase, UserCheck, Ban } from "lucide-react";
import { UtilizacaoExtraDialog } from "@/components/UtilizacaoExtraDialog";
import { IdentificarMotoristaDialog } from "@/components/IdentificarMotoristaDialog";
import {
  listarUtilizacoesExtras,
  cancelarUtilizacaoExtra,
  detectarConflitoUtilizacaoExtra,
  mensagemConflitoExtra,
  TIPOS_UTILIZACAO,
  rotuloMotorista,
  hhmm,
  type ModoMotorista,
  type UtilizacaoExtra,
} from "@/lib/utilizacoesExtras";
import { formatarDataBR } from "@/lib/exporters";
import { useAuth } from "@/lib/auth";
import { MunicipioCombobox, UnidadeCombobox } from "@/components/UnidadeCombobox";

export const Route = createFileRoute("/viagens/")({
  head: () => ({
    meta: [
      { title: "Viagens — Transporte de Pacientes" },
      { name: "description", content: "Gestão operacional de viagens: criar viagem, anexar pacientes e acompanhar vagas." },
    ],
  }),
  component: ViagensPage,
});

function ViagensPage() {
  const { isAdmin, isLogistica } = useAuth();
  if (!(isAdmin || isLogistica)) {
    return <div className="p-10 text-sm text-muted-foreground">Acesso restrito à Logística/Administrador.</div>;
  }

  const hoje = new Date().toISOString().slice(0, 10);
  const [data, setData] = useState(hoje);
  const [filtroVeiculo, setFiltroVeiculo] = useState("");
  const [filtroMotorista, setFiltroMotorista] = useState("");
  const [filtroUnidade, setFiltroUnidade] = useState("");
  const [filtroPaciente, setFiltroPaciente] = useState("");
  const [criando, setCriando] = useState(false);
  const [registrandoExtra, setRegistrandoExtra] = useState(false);
  const [editandoExtra, setEditandoExtra] = useState<UtilizacaoExtra | null>(null);
  const [filtroTipoUso, setFiltroTipoUso] = useState<"todos" | "pacientes" | "extra">("todos");
  const [filtroTipoExtra, setFiltroTipoExtra] = useState("");

  const { data: rows = [] } = useQuery({ queryKey: ["agendamentos"], queryFn: listarAgendamentos });
  const { data: veiculos = [] } = useQuery({ queryKey: ["veiculos"], queryFn: listarVeiculos });

  const { data: extras = [] } = useQuery({
    queryKey: ["utilizacoes-extras", data],
    queryFn: () => listarUtilizacoesExtras({ data, incluirCanceladas: true }),
  });

  const { data: viagens = [] } = useQuery({
    queryKey: ["viagens-agrupadas", data, rows, veiculos],
    queryFn: () => agruparViagens(rows.filter((r) => r.data_viagem === data), veiculos),
    enabled: rows.length > 0 && veiculos.length > 0,
  });

  const filtradas = viagens.filter((v) => {
    if (filtroVeiculo && !`${v.veiculo_nome} ${v.veiculo_placa}`.toLowerCase().includes(filtroVeiculo.toLowerCase())) return false;
    if (filtroMotorista && !(v.motorista_nome ?? "").toLowerCase().includes(filtroMotorista.toLowerCase())) return false;
    if (filtroUnidade && !v.pacientes.some((p) => p.unidade_destino.toLowerCase().includes(filtroUnidade.toLowerCase()))) return false;
    if (filtroPaciente && !v.pacientes.some((p) => p.nome_paciente.toLowerCase().includes(filtroPaciente.toLowerCase()))) return false;
    return true;
  });

  const extrasFiltradas = extras.filter((u) => {
    if (filtroTipoUso === "pacientes") return false;
    if (filtroTipoExtra && u.tipo_utilizacao !== filtroTipoExtra) return false;
    const v = veiculos.find((x) => x.id === u.veiculo_id);
    if (filtroVeiculo && !`${v?.nome ?? ""} ${v?.placa ?? ""}`.toLowerCase().includes(filtroVeiculo.toLowerCase())) return false;
    if (filtroMotorista && !rotuloMotorista(u).toLowerCase().includes(filtroMotorista.toLowerCase())) return false;
    if (filtroUnidade || filtroPaciente) return false;
    return true;
  });

  const viagensVisiveis = filtroTipoUso === "extra" ? [] : filtradas;
  const extrasAtivas = extras.filter((u) => u.status !== "cancelada").length;

  return (
    <>
      <PageHeader
        title="Viagens"
        description="Cada viagem = data + veículo + motorista + saída + retorno. Crie a viagem e depois anexe pacientes."
        actions={
          <div className="flex items-center gap-2">
            <input type="date" value={data} onChange={(e) => setData(e.target.value)} className="h-9 px-3 border rounded text-sm" />
            <button
              onClick={() => setCriando(true)}
              className="inline-flex items-center gap-2 h-9 px-3 rounded bg-primary text-primary-foreground text-sm font-semibold"
            >
              <Plus className="h-4 w-4" /> Criar nova viagem
            </button>
            <button
              onClick={() => setRegistrandoExtra(true)}
              className="inline-flex items-center gap-2 h-9 px-3 rounded border text-sm font-semibold"
              title="Uso do veículo que não é transporte de pacientes"
            >
              <Briefcase className="h-4 w-4" /> Registrar utilização extra
            </button>
          </div>
        }
      />
      <div className="p-8 space-y-4">
        <div className="rounded-xl border bg-card p-3 grid grid-cols-1 md:grid-cols-4 gap-2">
          <input placeholder="Veículo / placa" value={filtroVeiculo} onChange={(e) => setFiltroVeiculo(e.target.value)} className="filter" />
          <input placeholder="Motorista" value={filtroMotorista} onChange={(e) => setFiltroMotorista(e.target.value)} className="filter" />
          <input placeholder="Unidade de destino" value={filtroUnidade} onChange={(e) => setFiltroUnidade(e.target.value)} className="filter" />
          <input placeholder="Paciente" value={filtroPaciente} onChange={(e) => setFiltroPaciente(e.target.value)} className="filter" />
          <select value={filtroTipoUso} onChange={(e) => setFiltroTipoUso(e.target.value as typeof filtroTipoUso)} className="filter">
            <option value="todos">Tipo de utilização: todos</option>
            <option value="pacientes">Viagem de pacientes</option>
            <option value="extra">Utilização extra</option>
          </select>
          <select
            value={filtroTipoExtra}
            onChange={(e) => setFiltroTipoExtra(e.target.value)}
            disabled={filtroTipoUso === "pacientes"}
            className="filter"
          >
            <option value="">Utilização extra: todas as finalidades</option>
            {TIPOS_UTILIZACAO.map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="rounded-xl border bg-card p-4">
            <p className="text-xs text-muted-foreground">Viagens de pacientes</p>
            <p className="text-2xl font-bold">{filtradas.length}</p>
          </div>
          <div className="rounded-xl border bg-card p-4">
            <p className="text-xs text-muted-foreground">Utilizações extras</p>
            <p className="text-2xl font-bold">{extrasAtivas}</p>
          </div>
        </div>

        {viagensVisiveis.length === 0 && extrasFiltradas.length === 0 && (
          <div className="rounded-xl border bg-card p-10 text-center text-sm text-muted-foreground">
            Nenhuma viagem cadastrada em {formatarDataBR(data)}. Use <strong>Criar nova viagem</strong> para começar.
          </div>
        )}

        <div className="space-y-3">
          {viagensVisiveis.map((v) => <ViagemCard key={v.id} v={v} rows={rows} />)}
          {extrasFiltradas.map((u) => (
            <UtilizacaoExtraCard
              key={u.id}
              u={u}
              veiculoNome={(() => {
                const v = veiculos.find((x) => x.id === u.veiculo_id);
                return v ? `${v.nome} · ${v.placa}` : "Veículo";
              })()}
              onEditar={() => setEditandoExtra(u)}
            />
          ))}
        </div>

        <style>{`.filter { height:2.25rem; padding:0 0.625rem; border:1px solid var(--color-border); border-radius:0.375rem; font-size:0.8125rem; background:var(--color-background); outline:none; }`}</style>
      </div>

      {criando && <CriarViagemDialog dataInicial={data} onClose={() => setCriando(false)} />}
      {registrandoExtra && <UtilizacaoExtraDialog dataInicial={data} onClose={() => setRegistrandoExtra(false)} />}
      {editandoExtra && <UtilizacaoExtraDialog registro={editandoExtra} onClose={() => setEditandoExtra(null)} />}
    </>
  );
}

function ViagemCard({ v, rows }: { v: Viagem; rows: Agendamento[] }) {
  const [adicionando, setAdicionando] = useState(false);
  const [editandoHorarios, setEditandoHorarios] = useState(false);
  const ocup = v.veiculo

    ? { capacidade: v.veiculo.capacidade, ocupados: v.pacientes.reduce((s, p) => s + lugaresDeAgendamento(p), 0) }
    : null;
  const restantes = ocup ? Math.max(0, ocup.capacidade - ocup.ocupados) : null;
  const lotado = ocup ? ocup.ocupados >= ocup.capacidade : false;

  return (
    <div className="rounded-xl border bg-card overflow-hidden">
      <div className="px-5 py-3 border-b bg-muted/30 flex items-center justify-between gap-3 flex-wrap">
        <div>
          <h3 className="font-semibold flex items-center gap-2">
            <Truck className="h-4 w-4 text-primary" /> {v.veiculo_nome} · <span className="font-mono">{v.veiculo_placa}</span>
          </h3>
          <p className="text-xs text-muted-foreground">
            Saída <strong>{v.horario_saida.slice(0, 5)}</strong> · Retorno <strong>{v.horario_retorno_previsto.slice(0, 5) || "—"}</strong> ·
            {" "}Motorista <strong>{v.motorista_nome || "—"}</strong> ·
            {" "}Destino: {v.unidade_destino_principal} ({v.municipio_destino_principal})
          </p>
          <p className="text-xs text-muted-foreground flex items-center gap-2">
            <Users className="h-3 w-3" /> {v.total_pacientes} paciente(s) · {v.total_acompanhantes_solicitados} acompanhante(s)
            {ocup && (
              <span className={`font-mono ${lotado ? "text-destructive" : restantes! <= 3 ? "text-warning" : "text-success"}`}>
                · {ocup.ocupados}/{ocup.capacidade} vagas ({restantes} restantes)
              </span>
            )}
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => setEditandoHorarios(true)}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded border text-xs"
            title="Editar horários de saída e retorno desta viagem"
          >
            <Pencil className="h-3.5 w-3.5" /> Editar viagem
          </button>

          <button
            onClick={() => setAdicionando(true)}
            disabled={lotado}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded text-xs font-semibold bg-primary text-primary-foreground disabled:bg-muted disabled:text-muted-foreground"
            title={lotado ? "Viagem lotada" : "Adicionar pacientes já agendados a esta viagem"}
          >
            <UserPlus className="h-3.5 w-3.5" /> Adicionar pacientes já agendados
          </button>

          <Link
            to="/viagens/$data/$veiculoId"
            params={{ data: v.data_viagem, veiculoId: v.veiculo_id }}
            search={{ motorista: v.motorista_ref ?? "", saida: v.horario_saida, retorno: v.horario_retorno_previsto }}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded border text-xs"
          >
            <FileText className="h-3.5 w-3.5" /> Relatório
          </Link>
        </div>
      </div>
      {adicionando && (
        <AdicionarAgendadosViagemDialog viagem={v} rows={rows} onClose={() => setAdicionando(false)} />
      )}
      {editandoHorarios && (
        <EditarHorariosViagemDialog viagem={v} rows={rows} onClose={() => setEditandoHorarios(false)} />
      )}
    </div>
  );
}



function CriarViagemDialog({ dataInicial, onClose }: { dataInicial: string; onClose: () => void }) {
  const { data: veiculos = [] } = useQuery({ queryKey: ["veiculos"], queryFn: listarVeiculos });
  const { data: motoristas = [] } = useQuery({ queryKey: ["motoristas"], queryFn: listarMotoristas });
  const { data: agendamentos = [] } = useQuery({ queryKey: ["agendamentos"], queryFn: listarAgendamentos });

  const [data, setData] = useState(dataInicial);
  const [veiculoId, setVeiculoId] = useState("");
  const [motoristaId, setMotoristaId] = useState("");
  const [saida, setSaida] = useState("06:00");
  const [retorno, setRetorno] = useState("18:00");
  const [municipio, setMunicipio] = useState("");
  const [unidade, setUnidade] = useState("");
  const [localSaida, setLocalSaida] = useState("");
  const [obs, setObs] = useState("");
  // Viagem "vazia" apenas para selecionar agendamentos já existentes (nenhum INSERT).
  const [viagemNova, setViagemNova] = useState<Viagem | null>(null);

  const conflito = useMemo(
    () => (veiculoId && saida && retorno ? detectarConflitoHorario(veiculoId, data, saida, retorno, null, agendamentos) : null),
    [veiculoId, data, saida, retorno, agendamentos],
  );

  function avancar() {
    if (!data || !veiculoId || !motoristaId || !saida || !retorno || !municipio || !unidade) {
      toast.error("Preencha data, veículo, motorista, horários e destino.");
      return;
    }
    if (saida >= retorno) {
      toast.error("Horário de retorno deve ser maior que o de saída.");
      return;
    }
    if (conflito) {
      toast.error(
        `Conflito: este veículo já tem viagem ${conflito.horario_saida?.slice(0, 5)}–${conflito.horario_retorno_previsto?.slice(0, 5)} nesta data.`,
      );
      return;
    }
    const veic = veiculos.find((v) => v.id === veiculoId) ?? null;
    const mot = motoristas.find((m) => m.id === motoristaId) ?? null;
    setViagemNova({
      id: `${data}|${veiculoId}|id:${motoristaId}|${saida}|${retorno}`,
      data_viagem: data,
      veiculo_id: veiculoId,
      motorista_ref: `id:${motoristaId}`,
      motorista_nome: mot?.nome ?? "",
      horario_saida: saida,
      horario_retorno_previsto: retorno,
      veiculo: veic,
      veiculo_nome: veic?.nome ?? "Veículo",
      veiculo_placa: veic?.placa ?? "—",
      motorista_telefone: mot?.telefone ?? "",
      unidade_destino_principal: unidade,
      municipio_destino_principal: municipio,
      pacientes: [],
      total_pacientes: 0,
      total_acompanhantes_solicitados: 0,
    });
  }


  const veiculo = veiculos.find((v) => v.id === veiculoId);

  if (viagemNova) {
    return (
      <AdicionarAgendadosViagemDialog
        viagem={viagemNova}
        rows={agendamentos}
        motoristaId={motoristaId}
        localSaida={localSaida || null}
        observacaoViagem={obs || null}
        onClose={onClose}
      />
    );
  }

  return (

    <div className="fixed inset-0 z-50 bg-black/40 grid place-items-center p-4" onClick={onClose}>
      <div className="bg-card rounded-xl shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <header className="px-6 py-4 border-b flex items-center justify-between">
          <div>
            <h2 className="font-semibold">Criar nova viagem</h2>
            <p className="text-xs text-muted-foreground">Defina veículo, motorista, horários e destino. Depois selecione pacientes que já possuem agendamento nessa data e município.</p>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-muted rounded"><X className="h-4 w-4" /></button>
        </header>
        <div className="p-6 space-y-3 text-sm">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <L label="Data"><input type="date" className="i" value={data} onChange={(e) => setData(e.target.value)} /></L>
            <L label="Saída"><input type="time" className="i" value={saida} onChange={(e) => setSaida(e.target.value)} /></L>
            <L label="Retorno previsto"><input type="time" className="i" value={retorno} onChange={(e) => setRetorno(e.target.value)} /></L>
          </div>
          <L label="Veículo">
            <select className="i" value={veiculoId} onChange={(e) => setVeiculoId(e.target.value)}>
              <option value="">— Selecione o veículo —</option>
              {veiculos.filter((v) => v.ativo).map((v) => (
                <option key={v.id} value={v.id}>{v.nome} · {v.placa} · {v.capacidade} lugares</option>
              ))}
            </select>
            {veiculo && (
              <p className="text-[11px] text-muted-foreground mt-1">
                {veiculo.nome} · {veiculo.placa} · capacidade {veiculo.capacidade}
              </p>
            )}
          </L>
          <L label="Motorista">
            <select className="i" value={motoristaId} onChange={(e) => setMotoristaId(e.target.value)}>
              <option value="">— Selecione o motorista —</option>
              {motoristas.filter((m) => m.ativo).map((m) => (
                <option key={m.id} value={m.id}>{m.nome}{m.cpf ? ` · CPF ${m.cpf}` : ""}</option>
              ))}
            </select>
          </L>
          <L label="Município de destino">
            <MunicipioCombobox value={municipio} onChange={setMunicipio} />
          </L>
          <L label="Unidade / endereço de destino">
            <UnidadeCombobox
              value={unidade}
              municipio={municipio}
              onChange={(nome, u) => { setUnidade(nome); if (u?.municipio) setMunicipio(u.municipio); }}
            />
          </L>
          <L label="Local de saída do transporte">
            <input className="i" value={localSaida} onChange={(e) => setLocalSaida(e.target.value)} placeholder="Ex.: Garagem da Secretaria de Saúde" />
          </L>
          <L label="Observação da viagem">
            <textarea className="i min-h-16" value={obs} onChange={(e) => setObs(e.target.value)} />
          </L>

          {conflito && (
            <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-xs flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 text-destructive shrink-0 mt-0.5" />
              <span>
                <strong>Sobreposição:</strong> este veículo já tem viagem{" "}
                <strong>{conflito.horario_saida?.slice(0, 5)}–{conflito.horario_retorno_previsto?.slice(0, 5)}</strong>{" "}
                em {formatarDataBR(data)}. Ajuste os horários ou escolha outro veículo.
              </span>
            </div>
          )}
        </div>
        <footer className="px-6 py-4 border-t flex justify-end gap-2">
          <button onClick={onClose} className="h-9 px-4 rounded-lg border text-sm">Cancelar</button>
          <button onClick={avancar} disabled={!!conflito} className="h-9 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50">
            <Save className="h-4 w-4" /> Selecionar pacientes já agendados
          </button>
        </footer>
        <style>{`
          .i { width:100%; height:2.25rem; padding:0 0.625rem; border:1px solid var(--color-border); border-radius:0.375rem; font-size:0.875rem; background:var(--color-background); outline:none; }
          textarea.i { padding:0.5rem 0.625rem; height:auto; }
          .i:focus { border-color: var(--color-primary); }
        `}</style>
      </div>
    </div>
  );
}

function L({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-xs font-medium text-muted-foreground mb-1">{label}</span>
      {children}
    </label>
  );
}
