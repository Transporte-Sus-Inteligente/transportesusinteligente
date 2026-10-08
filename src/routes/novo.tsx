import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
import { useEnderecoAutoFill } from "@/hooks/useEnderecoAutoFill";
import { normalizarCEP } from "@/lib/cep";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  criarAgendamento, listarAgendamentos, calcularIdade,
  criarAgendamentosEmLote,
  type AgendamentoInsert, type ComunsBloco, type SessaoBloco,
} from "@/lib/agendamentos";
import {
  buscarPacientes, obterPaciente, upsertPaciente, formatarCPF,
  type Paciente, type PacienteInsert,
} from "@/lib/pacientes";
import { listarVeiculos, lugaresDeAgendamento, RESTRICAO_VEICULO_LABEL, type RestricaoVeiculo } from "@/lib/veiculos";
import { listarMotoristas } from "@/lib/motoristas";
import { ocupacaoDaViagem, viagemDoVeiculoNoPeriodo, localizarViagemPorHorarioPaciente } from "@/lib/viagens";
import { detectarProximidade } from "@/lib/proximidade";
import { PageHeader } from "@/components/AppShell";
import { useAuth } from "@/lib/auth";
import { Save, Plus, Trash2, Search, UserPlus, Check, AlertTriangle, Truck, MapPin, Upload, Zap } from "lucide-react";
import { UnidadeCombobox, MunicipioCombobox } from "@/components/UnidadeCombobox";
import { ImportarAgendamentosDialog } from "@/components/ImportarAgendamentosDialog";
import { LOCAL_EMBARQUE_LABEL, type LocalEmbarque } from "@/lib/localEmbarque";
import { buscarLogradourosCep } from "@/lib/ceps.functions";
import { ConfirmarEnderecoPacienteDialog } from "@/components/ConfirmarEnderecoPacienteDialog";
import { useQueryClient } from "@tanstack/react-query";

const optStr = (s: unknown) => (typeof s === "string" && s ? s : undefined);

export const Route = createFileRoute("/novo")({
  validateSearch: (s: Record<string, unknown>) => ({
    paciente: optStr(s.paciente),
    viagem_data: optStr(s.viagem_data),
    viagem_veiculo: optStr(s.viagem_veiculo),
    viagem_motorista: optStr(s.viagem_motorista),
    viagem_saida: optStr(s.viagem_saida),
    viagem_retorno: optStr(s.viagem_retorno),
    viagem_municipio: optStr(s.viagem_municipio),
    viagem_unidade: optStr(s.viagem_unidade),
    viagem_local_saida: optStr(s.viagem_local_saida),
    viagem_obs: optStr(s.viagem_obs),
    type: optStr(s.type),
  }),
  head: () => ({
    meta: [
      { title: "Novo Agendamento — Transporte de Pacientes" },
      { name: "description", content: "Cadastrar um novo agendamento de transporte." },
      { property: "og:title", content: "Novo Agendamento — Transporte de Pacientes" },
      { property: "og:description", content: "Cadastrar um novo agendamento de transporte." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: NovoAgendamento,
});


type LinhaAgenda = {
  id: string;
  data_viagem: string;
  horario_procedimento: string;
  procedimento: string;
  unidade_destino: string;
  municipio_destino: string;
  acompanhantes: 0 | 1 | 2 | 3;
  restricao_veiculo: RestricaoVeiculo;
  necessita_maqueiro: boolean;
  /** Obrigatório na marcação: "" significa ainda não selecionado. */
  local_embarque: LocalEmbarque | "";
  observacoes: string;
  observacoes_transporte: string;
  telefone_viagem: string;
  ponto_referencia_embarque: string;
};

function novaLinha(): LinhaAgenda {
  return {
    id: crypto.randomUUID(),
    data_viagem: new Date().toISOString().slice(0, 10),
    horario_procedimento: "08:00",
    procedimento: "",
    unidade_destino: "",
    municipio_destino: "",
    acompanhantes: 0,
    restricao_veiculo: "sem_restricao",
    necessita_maqueiro: false,
    local_embarque: "",
    observacoes: "",
    observacoes_transporte: "",
    telefone_viagem: "",
    ponto_referencia_embarque: "",
  };
}

function NovoAgendamento() {
  const { isAdmin, isLogistica } = useAuth();
  const podeVerAcompDetalhes = isAdmin || isLogistica;
  const podeDefinirLocalEmbarque = isAdmin || isLogistica;
  const nav = useNavigate();
  const search = Route.useSearch();

  const temContextoViagem = !!(search.viagem_data && search.viagem_veiculo && search.viagem_saida && search.viagem_retorno);

  const [paciente, setPaciente] = useState<Paciente | null>(null);
  const [pacienteParaConfirmar, setPacienteParaConfirmar] = useState<Paciente | null>(null);
  const [modo, setModo] = useState<"unico" | "bloco">("unico");
  const [linhas, setLinhas] = useState<LinhaAgenda[]>(() => {
    const base = novaLinha();
    if (temContextoViagem) {
      return [{
        ...base,
        data_viagem: search.viagem_data!,
        horario_procedimento: search.viagem_saida!,
        municipio_destino: search.viagem_municipio ?? "",
        unidade_destino: search.viagem_unidade ?? "",
      }];
    }
    return [base];
  });
  const [saving, setSaving] = useState(false);
  const [novoPaciente, setNovoPaciente] = useState<PacienteInsert | null>(null);
  const [voucherId, setVoucherId] = useState<string | null>(null);
  const [importOpen, setImportOpen] = useState(false);
  const qc = useQueryClient();
  // No modo "anexar a viagem existente" o bloco não faz sentido — forçar único.
  const modoEfetivo: "unico" | "bloco" = temContextoViagem ? "unico" : modo;

  // Pré-carrega paciente vindo via query param
  useEffect(() => {
    if (!search.paciente || paciente?.id === search.paciente) return;
    void obterPaciente(search.paciente).then((p) => { if (p) setPaciente(p); });
  }, [search.paciente, paciente?.id]);

  const { data: todos = [] } = useQuery({ queryKey: ["agendamentos"], queryFn: listarAgendamentos });
  const { data: veiculos = [] } = useQuery({ queryKey: ["veiculos"], queryFn: listarVeiculos, enabled: temContextoViagem });
  const { data: motoristas = [] } = useQuery({ queryKey: ["motoristas"], queryFn: listarMotoristas, enabled: temContextoViagem });

  const veiculoCtx = temContextoViagem ? veiculos.find((v) => v.id === search.viagem_veiculo) ?? null : null;

  // Localiza a viagem existente. Primeiro tenta período EXATO (saída+retorno da URL).
  // Se não achar, faz fallback por INTERVALO: usa o horário do procedimento da 1ª linha
  // e verifica se cai dentro de alguma viagem do veículo na data — assim conseguimos
  // reaproveitar dados mesmo quando os horários da URL não batem exatamente com o
  // período cadastrado (ex.: 07:00 vs 07:00:00, ou intervalo levemente diferente).
  const primeiraLinha = linhas[0];
  const viagemExistente = useMemo(() => {
    if (!temContextoViagem) return null;
    const exata = viagemDoVeiculoNoPeriodo(
      todos,
      search.viagem_veiculo!,
      search.viagem_data!,
      search.viagem_saida!,
      search.viagem_retorno!,
    );
    if (exata) return exata;
    const horarioRef = primeiraLinha?.horario_procedimento || search.viagem_saida!;
    return localizarViagemPorHorarioPaciente(
      todos,
      search.viagem_veiculo!,
      search.viagem_data!,
      horarioRef,
      {
        municipio_destino: search.viagem_municipio ?? primeiraLinha?.municipio_destino ?? null,
        unidade_destino: search.viagem_unidade ?? primeiraLinha?.unidade_destino ?? null,
      },
    );
  }, [temContextoViagem, todos, search.viagem_veiculo, search.viagem_data, search.viagem_saida, search.viagem_retorno, search.viagem_municipio, search.viagem_unidade, primeiraLinha?.horario_procedimento, primeiraLinha?.municipio_destino, primeiraLinha?.unidade_destino]);

  // Valores efetivos: URL > viagem existente. Aceita "07:00" e "07:00:00" como iguais
  // (viagemDoVeiculoNoPeriodo já normaliza via hhmm).
  const motoristaIdEfetivo = (search.viagem_motorista || viagemExistente?.motorista_id) ?? "";
  const motoristaCtx = temContextoViagem
    ? motoristas.find((m) => m.id === motoristaIdEfetivo) ?? null
    : null;
  const motoristaNomeEfetivo = motoristaCtx?.nome ?? viagemExistente?.motorista_nome ?? null;
  const motoristaTelEfetivo = motoristaCtx?.telefone ?? viagemExistente?.motorista_telefone ?? null;
  const municipioEfetivo = search.viagem_municipio ?? viagemExistente?.municipio_destino ?? "";
  const unidadeEfetiva = search.viagem_unidade ?? viagemExistente?.unidade_destino ?? "";
  const localSaidaEfetivo = search.viagem_local_saida ?? viagemExistente?.local_saida ?? null;
  const obsViagemEfetiva = search.viagem_obs ?? viagemExistente?.observacao_viagem ?? null;
  const saidaEfetiva = viagemExistente?.horario_saida ?? search.viagem_saida!;
  const retornoEfetivo = viagemExistente?.horario_retorno_previsto ?? search.viagem_retorno!;

  // Quando a viagem existente é descoberta, preencher município/unidade da primeira linha
  // se ainda estiverem vazios (não sobrescreve o que o usuário já digitou).
  useEffect(() => {
    if (!temContextoViagem || !viagemExistente) return;
    setLinhas((prev) => {
      if (prev.length === 0) return prev;
      const [first, ...rest] = prev;
      const patch: Partial<LinhaAgenda> = {};
      if (!first.municipio_destino && viagemExistente.municipio_destino) patch.municipio_destino = viagemExistente.municipio_destino;
      if (!first.unidade_destino && viagemExistente.unidade_destino) patch.unidade_destino = viagemExistente.unidade_destino;
      if (Object.keys(patch).length === 0) return prev;
      return [{ ...first, ...patch }, ...rest];
    });
  }, [temContextoViagem, viagemExistente?.municipio_destino, viagemExistente?.unidade_destino]);

  const ocupViagem = useMemo(() => {
    if (!temContextoViagem || !veiculoCtx) return null;
    return ocupacaoDaViagem(
      veiculoCtx, todos,
      search.viagem_data!, search.viagem_veiculo!,
      saidaEfetiva, retornoEfetivo,
    );
  }, [temContextoViagem, veiculoCtx, todos, search.viagem_data, search.viagem_veiculo, saidaEfetiva, retornoEfetivo]);

  // Conflito: mesmo paciente já agendado em alguma das datas
  const conflitosDatas = useMemo(() => {
    if (!paciente) return new Set<string>();
    const set = new Set<string>();
    for (const l of linhas) {
      const conflito = todos.some((a) => a.cpf === paciente.cpf && a.data_viagem === l.data_viagem && a.status !== "Cancelado");
      if (conflito) set.add(l.data_viagem);
    }
    return set;
  }, [paciente, linhas, todos]);

  function updateLinha(id: string, patch: Partial<LinhaAgenda>) {
    setLinhas((s) => s.map((l) => (l.id === id ? { ...l, ...patch } : l)));
  }
  function removerLinha(id: string) {
    setLinhas((s) => (s.length <= 1 ? s : s.filter((l) => l.id !== id)));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!paciente) { toast.error("Selecione ou cadastre um paciente."); return; }
    if (linhas.length === 0) { toast.error("Adicione pelo menos uma data/horário."); return; }
    for (const l of linhas) {
      if (!l.data_viagem || !l.horario_procedimento || !l.procedimento.trim() || !l.unidade_destino.trim() || !l.municipio_destino.trim()) {
        toast.error("Preencha data, horário, procedimento, município e unidade em todas as linhas.");
        return;
      }
    }
    if (temContextoViagem && ocupViagem) {
      const necessarios = 1 + (linhas[0]?.acompanhantes ?? 0);
      if (ocupViagem.ocupados + necessarios > ocupViagem.capacidade) {
        toast.error(`Viagem lotada — restam ${ocupViagem.restantes} vaga(s), paciente ocupa ${necessarios}.`);
        return;
      }
    }
    setSaving(true);
    try {
      const idade = calcularIdade(paciente.data_nascimento);
      const idsCriados: string[] = [];
      for (let i = 0; i < linhas.length; i++) {
        const l = linhas[i];
        const acompPlaceholders = Array.from({ length: l.acompanhantes }, () => ({ nome: "", cpf: "", telefone: "", vinculo: "", observacao: "" }));
        const anexar = temContextoViagem && i === 0;
        const payload = {
          nome_paciente: paciente.nome,
          cpf: paciente.cpf,
          cns: paciente.cns,
          telefone: paciente.telefone ?? "",
          cep: paciente.cep,
          logradouro: paciente.logradouro,
          numero: paciente.numero,
          complemento: paciente.complemento,
          bairro: paciente.bairro,
          cidade: paciente.cidade,
          estado: paciente.estado,
          data_nascimento: paciente.data_nascimento,
          idade,
          comorbidades: paciente.comorbidades,
          data_viagem: l.data_viagem,
          horario_procedimento: l.horario_procedimento,
          municipio_destino: l.municipio_destino,
          unidade_destino: l.unidade_destino,
          procedimento: l.procedimento,
          unidade_solicitante: "Não informada",
          necessita_acompanhante: l.acompanhantes > 0,
          acompanhantes: acompPlaceholders as never,
          observacoes: l.observacoes || null,
          restricao_veiculo: l.restricao_veiculo,
          necessita_maqueiro: l.necessita_maqueiro,
          local_embarque: l.local_embarque || null,
          observacoes_comorbidades_transporte: l.observacoes_transporte.trim() || null,
          telefone_viagem: l.telefone_viagem.trim() || null,
          ponto_referencia_embarque: l.ponto_referencia_embarque.trim() || null,
          status: anexar || podeVerAcompDetalhes ? "Agendado" : "Aguardando logistica",
          paciente_id: paciente.id,
          ...(anexar ? {
            veiculo_id: search.viagem_veiculo!,
            veiculo: veiculoCtx?.nome ?? null,
            veiculo_placa: veiculoCtx?.placa ?? null,
            motorista_id: motoristaIdEfetivo || null,
            motorista_nome: motoristaNomeEfetivo,
            motorista_telefone: motoristaTelEfetivo,
            horario_saida: saidaEfetiva,
            horario_retorno_previsto: retornoEfetivo,
            local_saida: localSaidaEfetivo,
            observacao_viagem: obsViagemEfetiva,
          } : {}),
        } as AgendamentoInsert & { paciente_id: string; observacoes_comorbidades_transporte?: string | null };
        const criado = await criarAgendamento(payload);
        idsCriados.push(criado.id);
      }
      toast.success(`${linhas.length} agendamento(s) salvo(s) para ${paciente.nome}.`);
      setVoucherId(idsCriados[0] ?? null);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar");
    } finally {
      setSaving(false);
    }
  }


  return (
    <>
      <PageHeader 
        title="Novo Agendamento" 
        description="Busque um paciente cadastrado e adicione uma ou mais datas." 
        actions={
          <div className="flex gap-2">
            <Link
              to="/agendar-guiado"
              className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold"
            >
              <Zap className="h-4 w-4" /> Agendamento Guiado
            </Link>
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-lg border text-sm font-semibold hover:bg-muted"
            >
              <Upload className="h-4 w-4" /> Importar planilha
            </button>
          </div>
        }
      />
      {pacienteParaConfirmar && (
        <ConfirmarEnderecoPacienteDialog
          paciente={pacienteParaConfirmar}
          open
          onClose={() => setPacienteParaConfirmar(null)}
          onConfirm={(p) => {
            setPaciente(p);
            setPacienteParaConfirmar(null);
          }}
        />
      )}

      <ImportarAgendamentosDialog 
        open={importOpen} 
        onOpenChange={setImportOpen} 
        onImportado={() => qc.invalidateQueries({ queryKey: ["agendamentos"] })} 
      />

      {voucherId && (
        <div className="mx-8 mt-6 max-w-5xl rounded-xl border border-success/40 bg-success/10 p-4 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="font-semibold text-success">Agendamento salvo com sucesso.</p>
            <p className="text-xs text-muted-foreground">O voucher está disponível para impressão desta marcação.</p>
          </div>
          <div className="flex gap-2">
            <Link
              to="/voucher/$id"
              params={{ id: voucherId }}
              className="inline-flex items-center justify-center h-10 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold"
            >
              Imprimir voucher
            </Link>
            <button
              type="button"
              onClick={() => nav({ to: temContextoViagem ? "/viagens" : "/agenda" })}
              className="h-10 px-4 rounded-lg border text-sm font-semibold hover:bg-muted"
            >
              Concluir
            </button>
          </div>
        </div>
      )}

      <form onSubmit={onSubmit} className="p-8 space-y-6 max-w-5xl">
        {temContextoViagem && (
          <div className="rounded-xl border border-info/40 bg-info/5 p-4 text-sm flex items-start gap-3">
            <Truck className="h-5 w-5 text-info shrink-0 mt-0.5" />
            <div className="flex-1 space-y-1">
              <p className="font-semibold">Anexando paciente a viagem existente</p>
              {viagemExistente && (
                <p className="text-[11px] text-info">
                  Viagem existente encontrada. Motorista, horários e destino foram preenchidos automaticamente.
                </p>
              )}
              <p className="text-xs text-muted-foreground">
                {search.viagem_data!.split("-").reverse().join("/")} ·{" "}
                <strong>{veiculoCtx?.nome ?? "Veículo"}</strong> {veiculoCtx?.placa ? <span className="font-mono">({veiculoCtx.placa})</span> : null} ·{" "}
                Motorista <strong>{motoristaNomeEfetivo ?? "—"}</strong>{motoristaTelEfetivo ? <> (<span className="font-mono">{motoristaTelEfetivo}</span>)</> : null} ·{" "}
                Saída <strong>{saidaEfetiva}</strong> → Retorno <strong>{retornoEfetivo}</strong> ·{" "}
                Destino <strong>{unidadeEfetiva || "—"}</strong> ({municipioEfetivo || "—"})
                {localSaidaEfetivo ? <> · Local de saída <strong>{localSaidaEfetivo}</strong></> : null}
              </p>
              {ocupViagem && (
                <p className={`text-xs font-mono ${ocupViagem.lotado ? "text-destructive" : ocupViagem.restantes <= 3 ? "text-warning" : "text-success"}`}>
                  Vagas: {ocupViagem.ocupados}/{ocupViagem.capacidade} ocupadas · {ocupViagem.restantes} restantes
                  {paciente && (() => {
                    const necessarios = 1 + (linhas[0]?.acompanhantes ?? 0);
                    const cabe = ocupViagem.ocupados + necessarios <= ocupViagem.capacidade;
                    return <> · este paciente ocupa {necessarios} {cabe ? "✓" : "✗ não cabe"}</>;
                  })()}
                </p>
              )}
              <Link to="/viagens" className="text-xs text-primary underline">Cancelar e voltar a Viagens</Link>
            </div>
          </div>
        )}

        {!paciente ? (
          <Section title="1. Buscar paciente">
            <div className="md:col-span-2">
              <BuscaPaciente
                onSelect={(p) => setPacienteParaConfirmar(p)}
                onCriarNovo={(termo) => setNovoPaciente({ ...vazioPaciente(), nome: termo })}
              />
            </div>
          </Section>
        ) : (
          <Section title="1. Paciente selecionado">
            <div className="md:col-span-2 rounded-lg border bg-muted/40 p-4">
              <div className="flex items-start justify-between gap-3">
                <div className="space-y-1 text-sm">
                  <div className="font-semibold text-base">{paciente.nome}</div>
                  <div className="text-muted-foreground flex flex-wrap gap-x-4">
                    <span>CPF: <span className="font-mono">{formatarCPF(paciente.cpf)}</span></span>
                    {paciente.cns && <span>CNS: <span className="font-mono">{paciente.cns}</span></span>}
                    {paciente.telefone && <span>Tel.: {paciente.telefone}</span>}
                    {paciente.cidade && <span>{paciente.cidade}{paciente.bairro ? ` · ${paciente.bairro}` : ""}</span>}
                  </div>
                  {paciente.comorbidades && (
                    <div className="inline-flex items-center gap-1 rounded-full bg-warning/15 text-warning-foreground border border-warning/30 px-2 py-0.5 text-xs">
                      <AlertTriangle className="h-3 w-3" /> Comorbidade: {paciente.comorbidades}
                    </div>
                  )}
                </div>
                <div className="flex flex-col gap-1">
                  <button type="button" onClick={() => setNovoPaciente({ ...paciente })} className="text-xs px-2 py-1 rounded border hover:bg-muted">Editar dados</button>
                  <button type="button" onClick={() => setPaciente(null)} className="text-xs px-2 py-1 rounded border hover:bg-muted">Trocar paciente</button>
                </div>
              </div>
            </div>
          </Section>
        )}

        {paciente && !temContextoViagem && (
          <div className="rounded-xl border bg-card p-4 flex flex-wrap items-center gap-3 text-sm">
            <span className="font-semibold text-primary">Tipo de lançamento:</span>
            <div className="inline-flex rounded-lg border overflow-hidden">
              <button
                type="button"
                onClick={() => setModo("unico")}
                className={`px-3 h-9 text-xs font-semibold ${modoEfetivo === "unico" ? "bg-primary text-primary-foreground" : "bg-transparent hover:bg-muted"}`}
              >Agendamento único</button>
              <button
                type="button"
                onClick={() => setModo("bloco")}
                className={`px-3 h-9 text-xs font-semibold border-l ${modoEfetivo === "bloco" ? "bg-primary text-primary-foreground" : "bg-transparent hover:bg-muted"}`}
              >Marcação em bloco</button>
            </div>
            <span className="text-[11px] text-muted-foreground">
              {modoEfetivo === "bloco"
                ? "Preencha unidade/procedimento uma vez e liste todas as datas/horários."
                : "Fluxo padrão: uma ou mais datas independentes."}
            </span>
          </div>
        )}

        {modoEfetivo === "bloco" && paciente ? (
          <BlocoForm
            paciente={paciente}
            podeVerAcompDetalhes={podeVerAcompDetalhes}
            agendamentosExistentes={todos}
            onDone={() => nav({ to: "/agenda" })}
          />
        ) : (
        <Section title="2. Datas e horários do agendamento">
          <div className="md:col-span-2 space-y-3">
            {linhas.map((l, idx) => (
              <div key={l.id} className="rounded-lg border bg-card p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold text-primary">Data #{idx + 1}</span>
                  {conflitosDatas.has(l.data_viagem) && (
                    <span className="inline-flex items-center gap-1 text-xs text-warning"><AlertTriangle className="h-3 w-3" /> Paciente já tem viagem nesse dia.</span>
                  )}
                  {linhas.length > 1 && (
                    <button type="button" onClick={() => removerLinha(l.id)} className="text-destructive text-xs inline-flex items-center gap-1 hover:underline ml-auto">
                      <Trash2 className="h-3.5 w-3.5" /> Remover
                    </button>
                  )}
                </div>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
                  <input type="date" required className="inp" value={l.data_viagem} onChange={(e) => updateLinha(l.id, { data_viagem: e.target.value })} />
                  <input type="time" required className="inp" value={l.horario_procedimento} onChange={(e) => updateLinha(l.id, { horario_procedimento: e.target.value })} />
                  <select className="inp" value={l.acompanhantes} onChange={(e) => updateLinha(l.id, { acompanhantes: Number(e.target.value) as LinhaAgenda["acompanhantes"] })}>
                    <option value={0}>0 acompanhante</option>
                    <option value={1}>1 acompanhante</option>
                    <option value={2}>2 acompanhantes</option>
                    <option value={3}>3 acompanhantes</option>
                  </select>
                  <input required className="inp md:col-span-3" placeholder="Procedimento (ex.: Consulta, Exame, Retorno)" value={l.procedimento} onChange={(e) => updateLinha(l.id, { procedimento: e.target.value })} />
                  <MunicipioCombobox
                    required
                    value={l.municipio_destino}
                    onChange={(m) => {
                      const patch: Partial<LinhaAgenda> = { municipio_destino: m };
                      if (l.municipio_destino && m && l.municipio_destino !== m) {
                        patch.unidade_destino = "";
                      }
                      updateLinha(l.id, patch);
                    }}
                    placeholder="Município de realização"
                  />
                  <div className="md:col-span-2">
                    <UnidadeCombobox
                      required
                      value={l.unidade_destino}
                      municipio={l.municipio_destino}
                      onChange={(nome, u) => updateLinha(l.id, { unidade_destino: nome, municipio_destino: u?.municipio ?? l.municipio_destino })}
                      placeholder="Unidade de realização"
                    />
                  </div>
                  <input className="inp md:col-span-3" placeholder="Observações desta data (opcional)" value={l.observacoes} onChange={(e) => updateLinha(l.id, { observacoes: e.target.value })} />
                  <label className="md:col-span-3 block">
                    <span className="block text-[11px] font-medium text-muted-foreground mb-1">Telefone para contato na viagem</span>
                    <input
                      className="inp"
                      value={l.telefone_viagem}
                      placeholder={paciente?.telefone || "Usar telefone do paciente"}
                      onChange={(e) => updateLinha(l.id, { telefone_viagem: e.target.value })}
                    />
                    <span className="block text-[11px] text-muted-foreground mt-1">
                      Se vazio, será usado o telefone principal do paciente.
                    </span>
                  </label>
                  <label className="md:col-span-3 block">
                    <span className="block text-[11px] font-medium text-muted-foreground mb-1">Ponto de referência</span>
                    <input
                      className="inp"
                      value={l.ponto_referencia_embarque}
                      placeholder="Ex.: casa ao lado da Igreja Batista"
                      onChange={(e) => updateLinha(l.id, { ponto_referencia_embarque: e.target.value })}
                    />
                  </label>
                  <label className="md:col-span-3 block">
                    <span className="block text-[11px] font-medium text-muted-foreground mb-1">Necessidade de veículo</span>
                    <select
                      className="inp"
                      value={l.restricao_veiculo}
                      onChange={(e) => updateLinha(l.id, { restricao_veiculo: e.target.value as RestricaoVeiculo })}
                    >
                      <option value="sem_restricao">{RESTRICAO_VEICULO_LABEL.sem_restricao}</option>
                      <option value="carro_passeio">{RESTRICAO_VEICULO_LABEL.carro_passeio}</option>
                      <option value="ambulancia">{RESTRICAO_VEICULO_LABEL.ambulancia}</option>
                      <option value="carro_passeio_ou_ambulancia">{RESTRICAO_VEICULO_LABEL.carro_passeio_ou_ambulancia}</option>
                    </select>
                    <span className="block text-[11px] text-muted-foreground mt-1">
                      Informe somente quando houver exigência específica para o transporte deste paciente.
                    </span>
                  </label>
                  {podeDefinirLocalEmbarque && (
                    <div className="md:col-span-3">
                      <span className="block text-[11px] font-medium text-muted-foreground mb-1">Local de embarque</span>
                      <div className="flex flex-wrap gap-2">
                        {(["praca", "polo"] as const).map((opt) => (
                          <label
                            key={opt}
                            className={`inline-flex items-center gap-2 rounded-md border px-3 py-2 text-sm cursor-pointer ${l.local_embarque === opt ? "border-primary bg-primary/10 font-semibold" : "bg-muted/30"}`}
                          >
                            <input
                              type="radio"
                              name={`local_embarque_${l.id}`}
                              checked={l.local_embarque === opt}
                              onChange={() => updateLinha(l.id, { local_embarque: opt })}
                            />
                            <span>{LOCAL_EMBARQUE_LABEL[opt]}</span>
                          </label>
                        ))}
                        {l.local_embarque && (
                          <button
                            type="button"
                            className="rounded-md border px-3 py-2 text-sm hover:bg-muted"
                            onClick={() => updateLinha(l.id, { local_embarque: "" })}
                          >
                            Limpar seleção
                          </button>
                        )}
                      </div>
                      <span className="block text-[11px] text-muted-foreground mt-1">
                        Sem seleção, o embarque será no endereço residencial.
                      </span>
                    </div>
                  )}
                  <label className="md:col-span-3 inline-flex items-center gap-2 rounded-md border bg-muted/30 px-3 py-2 text-sm">
                    <input
                      type="checkbox"
                      checked={l.necessita_maqueiro}
                      onChange={(e) => updateLinha(l.id, { necessita_maqueiro: e.target.checked })}
                    />
                    <span>Necessita <strong>maqueiro</strong> para embarque/desembarque</span>
                  </label>
                  <label className="md:col-span-3 block">
                    <span className="block text-[11px] font-medium text-muted-foreground mb-1">
                      Comorbidades ou cuidados relevantes para o transporte
                    </span>
                    <textarea
                      className="inp min-h-16"
                      style={{ height: "auto", padding: "0.5rem 0.75rem" }}
                      maxLength={1000}
                      value={l.observacoes_transporte}
                      onChange={(e) => updateLinha(l.id, { observacoes_transporte: e.target.value })}
                      placeholder="Ex.: dificuldade para caminhar, oxigenoterapia, risco de queda, mobilidade reduzida…"
                    />
                    <span className="block text-[11px] text-muted-foreground mt-1">
                      Informe somente situações que possam influenciar o veículo, o embarque, o tempo de permanência ou a associação com outros pacientes. Não substitui prontuário.
                      {" "}
                      <span className="font-mono">{l.observacoes_transporte.length}/1000</span>
                    </span>
                  </label>
                </div>
                <ProximidadeAlerta
                  data={l.data_viagem}
                  unidade={l.unidade_destino}
                  municipio={l.municipio_destino}
                  cep={paciente?.cep ?? null}
                  bairro={paciente?.bairro ?? null}
                />
              </div>
            ))}
            <button type="button" onClick={() => setLinhas((s) => [...s, novaLinha()])} className="inline-flex items-center gap-2 text-sm text-primary hover:underline">
              <Plus className="h-4 w-4" /> Adicionar nova data/horário
            </button>
            {!podeVerAcompDetalhes && (
              <p className="text-[11px] text-muted-foreground">
                Nome e CPF dos acompanhantes serão preenchidos pela equipe de Logística.
              </p>
            )}
          </div>
        </Section>
        )}

        {modoEfetivo === "unico" && (
        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={() => { setPaciente(null); setLinhas([novaLinha()]); }} className="btn-ghost">Limpar</button>
          <button type="submit" disabled={saving || !paciente} className="btn-primary">
            <Save className="h-4 w-4" /> {saving ? "Salvando…" : `Salvar ${linhas.length > 1 ? `${linhas.length} agendamentos` : "agendamento"}`}
          </button>
        </div>
        )}

        <style>{`
          .inp { width:100%; height:2.5rem; padding:0 0.75rem; border:1px solid var(--color-border); border-radius:0.5rem; background:var(--color-card); font-size:0.875rem; outline:none; }
          .inp:focus { border-color: var(--color-primary); box-shadow: 0 0 0 3px color-mix(in oklab, var(--color-primary) 18%, transparent); }
          .btn-primary { display:inline-flex; align-items:center; gap:0.5rem; height:2.5rem; padding:0 1.25rem; background:var(--color-primary); color:var(--color-primary-foreground); border-radius:0.5rem; font-size:0.875rem; font-weight:600; }
          .btn-primary:hover { opacity:.92; } .btn-primary:disabled { opacity:.5; }
          .btn-ghost { display:inline-flex; align-items:center; height:2.5rem; padding:0 1rem; border:1px solid var(--color-border); border-radius:0.5rem; font-size:0.875rem; }
          .btn-ghost:hover { background: var(--color-muted); }
        `}</style>
      </form>

      {novoPaciente && (
        <CadastroRapidoPaciente
          value={novoPaciente}
          onClose={() => setNovoPaciente(null)}
          onSaved={(p) => { setPaciente(p); setNovoPaciente(null); }}
        />
      )}
    </>
  );
}

function vazioPaciente(): PacienteInsert {
  return { nome: "", cpf: "", cns: "", data_nascimento: null, telefone: "", cep: "", logradouro: "", numero: "", complemento: "", bairro: "", cidade: "", estado: "", comorbidades: "", observacoes: "" };
}

function BuscaPaciente({ onSelect, onCriarNovo }: { onSelect: (p: Paciente) => void; onCriarNovo: (termo: string) => void }) {
  const [termo, setTermo] = useState("");
  const [debounced, setDebounced] = useState("");
  const timer = useRef<number | null>(null);

  useEffect(() => {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = window.setTimeout(() => setDebounced(termo), 250);
  }, [termo]);

  const { data: resultados = [], isFetching } = useQuery({
    queryKey: ["buscar-paciente", debounced],
    queryFn: () => buscarPacientes(debounced),
    enabled: debounced.trim().length >= 2,
  });

  return (
    <div className="space-y-2">
      <div className="flex items-center gap-2 rounded-lg border bg-card px-3 h-12">
        <Search className="h-4 w-4 text-muted-foreground" />
        <input
          autoFocus
          value={termo}
          onChange={(e) => setTermo(e.target.value)}
          placeholder="Buscar por nome, CPF ou Cartão SUS…"
          className="flex-1 bg-transparent outline-none text-sm"
        />
        <button type="button" onClick={() => onCriarNovo(termo)} className="inline-flex items-center gap-1 text-xs px-3 h-8 rounded bg-primary text-primary-foreground">
          <UserPlus className="h-3.5 w-3.5" /> Cadastrar novo
        </button>
      </div>
      {debounced.length >= 2 && (
        <div className="rounded-lg border bg-card overflow-hidden">
          {isFetching && <div className="px-3 py-2 text-xs text-muted-foreground">Buscando…</div>}
          {!isFetching && resultados.length === 0 && (
            <div className="px-3 py-3 text-sm text-muted-foreground">
              Nenhum paciente encontrado. <button type="button" onClick={() => onCriarNovo(termo)} className="text-primary underline">Cadastrar novo</button>
            </div>
          )}
          {resultados.map((p) => (
            <button
              type="button"
              key={p.id}
              onClick={() => onSelect(p)}
              className="w-full text-left px-3 py-2 border-t first:border-t-0 hover:bg-muted/50 flex items-center gap-3"
            >
              <Check className="h-3.5 w-3.5 text-muted-foreground" />
              <div className="flex-1">
                <div className="text-sm font-medium">{p.nome}</div>
                <div className="text-xs text-muted-foreground">
                  CPF {formatarCPF(p.cpf)}{p.cns ? ` · CNS ${p.cns}` : ""}{p.telefone ? ` · ${p.telefone}` : ""}{p.cidade ? ` · ${p.cidade}` : ""}
                </div>
              </div>
              {p.comorbidades && <span className="text-[10px] text-warning">⚠ comorbidade</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function CadastroRapidoPaciente({ value, onClose, onSaved }: { value: PacienteInsert; onClose: () => void; onSaved: (p: Paciente) => void }) {
  const [v, setV] = useState(value);
  const [saving, setSaving] = useState(false);
  const [sugestoesLogradouro, setSugestoesLogradouro] = useState<Array<{
    cep: string | null;
    logradouro: string | null;
    bairro: string | null;
    municipio: string | null;
    uf: string | null;
  }>>([]);
  const { buscarEndereco, loading: buscandoCep } = useEnderecoAutoFill();

  function up<K extends keyof PacienteInsert>(k: K, val: PacienteInsert[K]) {
    setV((s: any) => ({ ...s, [k]: val }));
  }

  useEffect(() => {
    const cep = normalizarCEP(v.cep);
    if (cep.length === 8) {
      const timer = setTimeout(async () => {
        const res = await buscarEndereco(cep);
        if (res) {
          setV(s => ({
            ...s,
            logradouro: res.logradouro || s.logradouro,
            bairro: res.bairro || s.bairro,
            cidade: res.cidade || s.cidade,
            estado: res.estado || s.estado,
          }));
          if (res.origem === "local") {
            toast.success("Endereço preenchido via base interna oficial.");
          }
        }
      }, 500);
      return () => clearTimeout(timer);
    }
  }, [v.cep]);

  useEffect(() => {
    const termo = String(v.logradouro ?? "").trim();

    if (termo.length < 3) {
      setSugestoesLogradouro([]);
      return;
    }

    const timer = window.setTimeout(async () => {
      try {
        const rows = await buscarLogradourosCep({
          data: {
            logradouro: termo,
            municipio: v.cidade || null,
          },
        });
        setSugestoesLogradouro(rows);
      } catch (error) {
        console.error("Erro ao buscar CEP pelo logradouro:", error);
        setSugestoesLogradouro([]);
      }
    }, 350);

    return () => window.clearTimeout(timer);
  }, [v.logradouro, v.cidade]);

  function selecionarSugestaoLogradouro(s: (typeof sugestoesLogradouro)[number]) {
    setV((atual) => ({
      ...atual,
      cep: s.cep,
      logradouro: s.logradouro,
      bairro: s.bairro,
      cidade: s.municipio,
      estado: s.uf,
    }));
    setSugestoesLogradouro([]);
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    const cepDigits = String(v.cep ?? "").replace(/\D/g, "");
    if (cepDigits.length > 0 && cepDigits.length !== 8) {
      toast.error("Informe um CEP válido com 8 dígitos.");
      return;
    }
    setSaving(true);
    try {
      const p = await upsertPaciente({ ...v, cep: cepDigits || null });
      toast.success("Paciente salvo.");
      onSaved(p);
    } catch (err) {
      toast.error((err as Error).message);
    } finally {
      setSaving(false);
    }
  }
  const cepDisplay = (() => {
    const d = String(v.cep ?? "").replace(/\D/g, "").slice(0, 8);
    return d.length <= 5 ? d : `${d.slice(0, 5)}-${d.slice(5)}`;
  })();
  return (
    <div className="fixed inset-0 bg-black/40 grid place-items-center z-50 p-4" onClick={onClose}>
      <div className="bg-card rounded-xl border shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-auto" onClick={(e) => e.stopPropagation()}>
        <div className="px-6 py-4 border-b">
          <h2 className="font-semibold">Cadastrar paciente</h2>
          <p className="text-xs text-muted-foreground">Será salvo na Base de Pacientes para reuso.</p>
        </div>
        <form onSubmit={salvar} className="p-6 grid grid-cols-1 md:grid-cols-2 gap-3">
          <L label="Nome *" full><input required className="cinp" value={v.nome ?? ""} onChange={(e) => up("nome", e.target.value)} /></L>
          <L label="CPF *"><input required className="cinp" value={v.cpf ?? ""} onChange={(e) => up("cpf", e.target.value)} /></L>
          <L label="Cartão SUS"><input className="cinp" value={v.cns ?? ""} onChange={(e) => up("cns", e.target.value)} /></L>
          <L label="Telefone"><input className="cinp" value={v.telefone ?? ""} onChange={(e) => up("telefone", e.target.value)} /></L>
          <L label="Data de nascimento"><input type="date" className="cinp" value={v.data_nascimento ?? ""} onChange={(e) => up("data_nascimento", e.target.value || null)} /></L>
          <L label="CEP">
            <input
              className="cinp"
              placeholder="00000-000"
              value={cepDisplay}
              inputMode="numeric"
              onChange={(e) => up("cep", e.target.value.replace(/\D/g, "").slice(0, 8))}
            />
          </L>
          <L label="Logradouro" full>
            <>
              <input
                className="cinp"
                value={v.logradouro ?? ""}
                onChange={(e) => up("logradouro", e.target.value)}
              />
              {sugestoesLogradouro.length > 0 && (
                <div className="mt-1 rounded-lg border bg-card overflow-hidden">
                  {sugestoesLogradouro.map((s, i) => (
                    <button
                      key={`${s.cep}-${i}`}
                      type="button"
                      onClick={() => selecionarSugestaoLogradouro(s)}
                      className="w-full text-left px-3 py-2 border-t first:border-t-0 hover:bg-muted"
                    >
                      <div className="text-sm font-medium">
                        {s.logradouro || "Logradouro"}
                      </div>
                      <div className="text-xs text-muted-foreground">
                        {s.bairro || "—"} · {s.municipio || "—"} · CEP {s.cep || "—"}
                      </div>
                    </button>
                  ))}
                </div>
              )}
            </>
          </L>
          <L label="Número"><input className="cinp" value={v.numero ?? ""} onChange={(e) => up("numero", e.target.value)} /></L>
          <L label="Complemento"><input className="cinp" value={v.complemento ?? ""} onChange={(e) => up("complemento", e.target.value)} /></L>
          <L label="Bairro"><input className="cinp" value={v.bairro ?? ""} onChange={(e) => up("bairro", e.target.value)} /></L>
          <L label="Cidade"><input className="cinp" value={v.cidade ?? ""} onChange={(e) => up("cidade", e.target.value)} /></L>
          <L label="Comorbidades" full><textarea className="cinp min-h-16" value={v.comorbidades ?? ""} onChange={(e) => up("comorbidades", e.target.value)} /></L>
          <div className="md:col-span-2 flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="h-10 px-4 rounded border text-sm">Cancelar</button>
            <button type="submit" disabled={saving} className="h-10 px-4 rounded bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-60">{saving ? "Salvando…" : "Salvar paciente"}</button>
          </div>
          <style>{`.cinp{width:100%;height:2.5rem;padding:0 .75rem;border:1px solid var(--color-border);border-radius:.5rem;background:var(--color-card);font-size:.875rem;} textarea.cinp{padding:.5rem .75rem;height:auto;}`}</style>
        </form>
      </div>
    </div>
  );
}

function L({ label, full, children }: { label: string; full?: boolean; children: React.ReactNode }) {
  return <label className={`block ${full ? "md:col-span-2" : ""}`}><span className="block text-xs font-medium text-muted-foreground mb-1">{label}</span>{children}</label>;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="rounded-xl border bg-card p-6">
      <legend className="px-2 text-sm font-semibold text-primary">{title}</legend>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-2">{children}</div>
    </fieldset>
  );
}

function ProximidadeAlerta({ data, unidade, municipio, cep, bairro }: {
  data: string; unidade: string; municipio: string; cep: string | null; bairro: string | null;
}) {
  const ativo = !!data && (!!unidade.trim() || !!municipio.trim() || !!(cep ?? "").trim());
  const { data: proximos = [] } = useQuery({
    queryKey: ["proximidade-novo", data, unidade, municipio, cep, bairro],
    queryFn: () => detectarProximidade({
      data_viagem: data,
      unidade_destino: unidade || null,
      municipio_destino: municipio || null,
      bairro_destino: bairro,
      cep_destino: cep,
    }),
    enabled: ativo,
  });
  if (!ativo || proximos.length === 0) return null;
  const top = proximos.slice(0, 4);
  return (
    <div className="mt-1 rounded-md border border-info/40 bg-info/5 p-2 text-xs">
      <div className="flex items-center gap-1 font-medium text-info">
        <MapPin className="h-3.5 w-3.5" /> Existem pacientes ou destinos próximos nesta data.
      </div>
      <ul className="mt-1 space-y-0.5 text-muted-foreground">
        {top.map((p) => (
          <li key={p.agendamento.id}>
            • {p.agendamento.nome_paciente} · {p.agendamento.unidade_destino} ({p.agendamento.municipio_destino}) — {p.motivo.replace("_", " ").toLowerCase()}
          </li>
        ))}
        {proximos.length > top.length && <li>… e mais {proximos.length - top.length}.</li>}
      </ul>
    </div>
  );
}


// ============================================================
// Marcação em bloco
// ============================================================

type BlocoComuns = {
  procedimento: string;
  municipio_destino: string;
  unidade_destino: string;
  tipo_transporte: "intermunicipal" | "municipal";
  restricao_veiculo: RestricaoVeiculo;
  necessita_maqueiro: boolean;
  /** Obrigatório na marcação: "" significa ainda não selecionado. */
  local_embarque: LocalEmbarque | "";
  acompanhantes: 0 | 1 | 2 | 3;
  observacoes: string;
  observacoes_transporte: string;
  telefone_viagem: string;
  ponto_referencia_embarque: string;
};

function comunsVazio(): BlocoComuns {
  return {
    procedimento: "",
    municipio_destino: "",
    unidade_destino: "",
    tipo_transporte: "intermunicipal",
    restricao_veiculo: "sem_restricao",
    necessita_maqueiro: false,
    local_embarque: "",
    acompanhantes: 0,
    observacoes: "",
    observacoes_transporte: "",
    telefone_viagem: "",
    ponto_referencia_embarque: "",
  };
}

function BlocoForm({
  paciente,
  podeVerAcompDetalhes,
  agendamentosExistentes,
  onDone,
}: {
  paciente: Paciente;
  podeVerAcompDetalhes: boolean;
  agendamentosExistentes: Array<{ cpf: string; data_viagem: string; horario_procedimento: string; unidade_destino: string; status: string }>;
  onDone: () => void;
}) {
  const [comuns, setComuns] = useState<BlocoComuns>(comunsVazio);
  const [sessoes, setSessoes] = useState<SessaoBloco[]>([{ data_viagem: new Date().toISOString().slice(0, 10), horario_procedimento: "08:00" }]);
  const [preview, setPreview] = useState(false);
  const [saving, setSaving] = useState(false);
  const [seqAberto, setSeqAberto] = useState(false);
  const [horarioTodos, setHorarioTodos] = useState("08:00");

  function up<K extends keyof BlocoComuns>(k: K, v: BlocoComuns[K]) {
    setComuns((s) => ({ ...s, [k]: v }));
  }
  function upSessao(i: number, patch: Partial<SessaoBloco>) {
    setSessoes((s) => s.map((x, idx) => (idx === i ? { ...x, ...patch } : x)));
  }
  function addSessao() {
    const ultima = sessoes[sessoes.length - 1];
    setSessoes((s) => [...s, { data_viagem: ultima?.data_viagem ?? "", horario_procedimento: ultima?.horario_procedimento ?? "08:00" }]);
  }
  function duplicarUltima() {
    const u = sessoes[sessoes.length - 1];
    if (!u) return addSessao();
    setSessoes((s) => [...s, { ...u }]);
  }
  function removerSessao(i: number) {
    setSessoes((s) => (s.length <= 1 ? s : s.filter((_, idx) => idx !== i)));
  }
  function aplicarHorarioTodos() {
    if (!/^\d{2}:\d{2}/.test(horarioTodos)) return;
    setSessoes((s) => s.map((x) => ({ ...x, horario_procedimento: horarioTodos })));
    toast.success(`Horário ${horarioTodos} aplicado a todas as sessões.`);
  }
  function ordenar() {
    setSessoes((s) => [...s].sort((a, b) => (a.data_viagem + a.horario_procedimento).localeCompare(b.data_viagem + b.horario_procedimento)));
  }
  function limpar() {
    setSessoes([{ data_viagem: new Date().toISOString().slice(0, 10), horario_procedimento: "08:00" }]);
  }

  // Validação por linha e detecção de duplicidades (interno + banco).
  const chavesInternas = useMemo(() => {
    const m = new Map<string, number[]>();
    sessoes.forEach((s, idx) => {
      const k = `${s.data_viagem}|${s.horario_procedimento}`;
      const arr = m.get(k) ?? [];
      arr.push(idx);
      m.set(k, arr);
    });
    return m;
  }, [sessoes]);

  const dupBanco = useMemo(() => {
    if (!comuns.unidade_destino || !paciente.cpf) return new Set<number>();
    const set = new Set<number>();
    sessoes.forEach((s, idx) => {
      const hit = agendamentosExistentes.some(
        (a) =>
          a.cpf === paciente.cpf &&
          a.unidade_destino === comuns.unidade_destino &&
          a.data_viagem === s.data_viagem &&
          String(a.horario_procedimento).slice(0, 5) === s.horario_procedimento.slice(0, 5) &&
          a.status !== "Cancelado",
      );
      if (hit) set.add(idx);
    });
    return set;
  }, [sessoes, agendamentosExistentes, paciente.cpf, comuns.unidade_destino]);

  const problemas: string[] = [];
  const linhasInvalidas = new Set<number>();
  const linhasDupInterno = new Set<number>();
  sessoes.forEach((s, idx) => {
    if (!s.data_viagem || !s.horario_procedimento) { problemas.push(`Linha ${idx + 1}: data/horário vazio.`); linhasInvalidas.add(idx); }
  });
  for (const [k, idxs] of chavesInternas) {
    if (idxs.length > 1) {
      problemas.push(`Sessões idênticas dentro do bloco: ${k.replace("|", " ")} (linhas ${idxs.map((i) => i + 1).join(", ")}).`);
      idxs.forEach((i) => linhasDupInterno.add(i));
    }
  }
  if (!comuns.procedimento.trim()) problemas.push("Procedimento é obrigatório.");
  if (!comuns.municipio_destino.trim()) problemas.push("Município é obrigatório.");
  if (!comuns.unidade_destino.trim()) problemas.push("Unidade é obrigatória.");

  // Classificação por linha — usada por prévia, tabela e payload.
  type Situacao = "nova" | "existente" | "duplicada_bloco" | "invalida";
  const situacoes: Situacao[] = sessoes.map((_, idx) => {
    if (linhasInvalidas.has(idx)) return "invalida";
    if (linhasDupInterno.has(idx)) return "duplicada_bloco";
    if (dupBanco.has(idx)) return "existente";
    return "nova";
  });
  const totalAnalisadas = sessoes.length;
  const totalNovas = situacoes.filter((s) => s === "nova").length;
  const totalExistentes = situacoes.filter((s) => s === "existente").length;
  const totalDupBloco = situacoes.filter((s) => s === "duplicada_bloco").length;
  const totalInvalidas = situacoes.filter((s) => s === "invalida").length;

  // Duplicidades internas e linhas inválidas exigem correção antes de confirmar.
  // Sessões já existentes no banco são apenas ignoradas (Opção B) — não bloqueiam.
  const podeConfirmar =
    problemas.length === 0 && totalDupBloco === 0 && totalInvalidas === 0;

  function textoBotaoConfirmar(): string {
    if (totalNovas === 0) return "Nenhum novo agendamento";
    if (totalNovas === 1) return "Criar 1 novo agendamento";
    if (totalExistentes > 0) return `Criar ${totalNovas} novos agendamentos`;
    return `Criar ${totalNovas} agendamentos`;
  }

  async function salvarBloco() {
    if (saving) return;
    setSaving(true);
    try {
      // Envia SOMENTE as sessões classificadas como novas.
      const sessoesNovas = sessoes.filter((_, idx) => situacoes[idx] === "nova");
      if (sessoesNovas.length === 0) {
        toast.info("Nenhum novo agendamento foi identificado neste bloco.");
        setSaving(false);
        return;
      }
      const acompPlaceholders = Array.from({ length: comuns.acompanhantes }, () => ({ nome: "", cpf: "", telefone: "", vinculo: "", observacao: "" }));
      const payloadComuns = {
        nome_paciente: paciente.nome,
        cpf: paciente.cpf,
        cns: paciente.cns,
        telefone: paciente.telefone ?? "",
        cep: paciente.cep,
        logradouro: paciente.logradouro,
        numero: paciente.numero,
        complemento: paciente.complemento,
        bairro: paciente.bairro,
        cidade: paciente.cidade,
        estado: paciente.estado,
        data_nascimento: paciente.data_nascimento,
        idade: null,
        comorbidades: paciente.comorbidades,
        municipio_destino: comuns.municipio_destino,
        unidade_destino: comuns.unidade_destino,
        procedimento: comuns.procedimento,
        tipo_transporte: comuns.tipo_transporte,
        unidade_solicitante: "Não informada",
        necessita_acompanhante: comuns.acompanhantes > 0,
        acompanhantes: acompPlaceholders as never,
        observacoes: comuns.observacoes || null,
        restricao_veiculo: comuns.restricao_veiculo,
        necessita_maqueiro: comuns.necessita_maqueiro,
        observacoes_comorbidades_transporte: comuns.observacoes_transporte.trim() || null,
        telefone_viagem: comuns.telefone_viagem.trim() || null,
        ponto_referencia_embarque: comuns.ponto_referencia_embarque.trim() || null,
        local_embarque: comuns.local_embarque || null,
        status: podeVerAcompDetalhes ? "Agendado" : "Aguardando logistica",
        paciente_id: paciente.id,
      } as ComunsBloco & { observacoes_comorbidades_transporte?: string | null };

      // ignorarDuplicadasSilenciosamente mantido como defesa em profundidade.
      const r = await criarAgendamentosEmLote(payloadComuns, sessoesNovas, { ignorarDuplicadasSilenciosamente: true });
      const criados = r.criados.length;
      const jaExistiam = totalExistentes + r.ignoradas_duplicadas.length;
      if (criados > 0) {
        toast.success(
          `${criados} novo(s) agendamento(s) criado(s) com sucesso.` +
            (jaExistiam > 0 ? ` ${jaExistiam} sessão(ões) já existia(m) e não foi(ram) recriada(s).` : ""),
        );
        setPreview(false);
        onDone();
      } else {
        toast.info("Nenhum agendamento criado (todas as sessões já existiam).");
      }
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao criar bloco.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <fieldset className="rounded-xl border bg-card p-6">
        <legend className="px-2 text-sm font-semibold text-primary">2. Marcação em bloco — dados comuns</legend>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-2">
          <label className="md:col-span-2 block">
            <span className="block text-[11px] font-medium text-muted-foreground mb-1">Procedimento *</span>
            <input required className="inp" value={comuns.procedimento} onChange={(e) => up("procedimento", e.target.value)} placeholder="Ex.: Radioterapia, Hemodiálise, Consulta oncológica" />
          </label>
          <label className="block">
            <span className="block text-[11px] font-medium text-muted-foreground mb-1">Município *</span>
            <MunicipioCombobox required value={comuns.municipio_destino} onChange={(m) => { const upd: Partial<BlocoComuns> = { municipio_destino: m }; if (comuns.municipio_destino && m && comuns.municipio_destino !== m) upd.unidade_destino = ""; setComuns((s) => ({ ...s, ...upd })); }} placeholder="Município" />
          </label>
          <label className="block">
            <span className="block text-[11px] font-medium text-muted-foreground mb-1">Unidade *</span>
            <UnidadeCombobox required value={comuns.unidade_destino} municipio={comuns.municipio_destino} onChange={(nome, u) => setComuns((s) => ({ ...s, unidade_destino: nome, municipio_destino: u?.municipio ?? s.municipio_destino }))} placeholder="Unidade" />
          </label>
          <label className="block">
            <span className="block text-[11px] font-medium text-muted-foreground mb-1">Tipo de transporte</span>
            <select className="inp" value={comuns.tipo_transporte} onChange={(e) => up("tipo_transporte", e.target.value as BlocoComuns["tipo_transporte"])}>
              <option value="intermunicipal">Intermunicipal</option>
              <option value="municipal">Municipal</option>
            </select>
          </label>
          <label className="block">
            <span className="block text-[11px] font-medium text-muted-foreground mb-1">Acompanhantes</span>
            <select className="inp" value={comuns.acompanhantes} onChange={(e) => up("acompanhantes", Number(e.target.value) as BlocoComuns["acompanhantes"])}>
              <option value={0}>0 acompanhante</option>
              <option value={1}>1 acompanhante</option>
              <option value={2}>2 acompanhantes</option>
              <option value={3}>3 acompanhantes</option>
            </select>
          </label>
          <label className="md:col-span-2 block">
            <span className="block text-[11px] font-medium text-muted-foreground mb-1">Necessidade de veículo</span>
            <select className="inp" value={comuns.restricao_veiculo} onChange={(e) => up("restricao_veiculo", e.target.value as RestricaoVeiculo)}>
              <option value="sem_restricao">{RESTRICAO_VEICULO_LABEL.sem_restricao}</option>
              <option value="carro_passeio">{RESTRICAO_VEICULO_LABEL.carro_passeio}</option>
              <option value="ambulancia">{RESTRICAO_VEICULO_LABEL.ambulancia}</option>
              <option value="carro_passeio_ou_ambulancia">{RESTRICAO_VEICULO_LABEL.carro_passeio_ou_ambulancia}</option>
            </select>
          </label>
          <label className="md:col-span-2 inline-flex items-center gap-2 rounded-md border bg-muted/30 px-3 py-2 text-sm">
            <input type="checkbox" checked={comuns.necessita_maqueiro} onChange={(e) => up("necessita_maqueiro", e.target.checked)} />
            <span>Necessita <strong>maqueiro</strong> para embarque/desembarque</span>
          </label>
          <label className="md:col-span-2 block">
            <span className="block text-[11px] font-medium text-muted-foreground mb-1">Telefone para contato na viagem</span>
            <input
              className="inp"
              value={comuns.telefone_viagem}
              placeholder={paciente.telefone || "Usar telefone do paciente"}
              onChange={(e) => up("telefone_viagem", e.target.value)}
            />
          </label>
          <label className="md:col-span-2 block">
            <span className="block text-[11px] font-medium text-muted-foreground mb-1">Ponto de referência</span>
            <input
              className="inp"
              value={comuns.ponto_referencia_embarque}
              placeholder="Ex.: casa ao lado da Igreja Batista"
              onChange={(e) => up("ponto_referencia_embarque", e.target.value)}
            />
          </label>
          <label className="md:col-span-2 block">
            <span className="block text-[11px] font-medium text-muted-foreground mb-1">Observações comuns</span>
            <input className="inp" value={comuns.observacoes} onChange={(e) => up("observacoes", e.target.value)} placeholder="Observações aplicadas a todas as sessões (opcional)" />
          </label>
          <label className="md:col-span-2 block">
            <span className="block text-[11px] font-medium text-muted-foreground mb-1">Comorbidades ou cuidados relevantes para o transporte</span>
            <textarea
              className="inp"
              style={{ height: "auto", minHeight: "4rem", padding: "0.5rem 0.75rem" }}
              maxLength={1000}
              value={comuns.observacoes_transporte}
              onChange={(e) => up("observacoes_transporte", e.target.value)}
              placeholder="Ex.: dificuldade para caminhar, oxigenoterapia, risco de queda…"
            />
            <span className="block text-[11px] text-muted-foreground mt-1">
              Aplicado a todas as sessões do bloco. Cada sessão poderá ser editada individualmente depois.
              {" "}<span className="font-mono">{comuns.observacoes_transporte.length}/1000</span>
            </span>
          </label>
        </div>
      </fieldset>

      <fieldset className="rounded-xl border bg-card p-6">
        <legend className="px-2 text-sm font-semibold text-primary">3. Datas e horários das sessões</legend>
        <div className="mt-2 space-y-3">
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="rounded bg-muted px-2 py-1 font-mono">{totalAnalisadas} linhas analisadas</span>
            <span className="rounded bg-success/15 text-success px-2 py-1 font-mono">{totalNovas} novas sessões</span>
            <span className={`rounded px-2 py-1 font-mono ${totalExistentes > 0 ? "bg-warning/15 text-warning" : "bg-muted text-muted-foreground"}`}>{totalExistentes} sessões já existentes</span>
            {totalDupBloco > 0 && <span className="rounded bg-destructive/15 text-destructive px-2 py-1 font-mono">{totalDupBloco} duplicadas no bloco</span>}
            {totalInvalidas > 0 && <span className="rounded bg-destructive/15 text-destructive px-2 py-1 font-mono">{totalInvalidas} inválidas</span>}
            <button type="button" onClick={addSessao} className="px-2 h-8 rounded border hover:bg-muted inline-flex items-center gap-1"><Plus className="h-3 w-3" /> Adicionar data</button>
            <button type="button" onClick={duplicarUltima} className="px-2 h-8 rounded border hover:bg-muted">Duplicar última</button>
            <button type="button" onClick={ordenar} className="px-2 h-8 rounded border hover:bg-muted">Ordenar por data</button>
            <button type="button" onClick={() => setSeqAberto((v) => !v)} className="px-2 h-8 rounded border hover:bg-muted">Gerar sequência</button>
            <button type="button" onClick={limpar} className="px-2 h-8 rounded border hover:bg-muted text-destructive">Limpar</button>
            <div className="inline-flex items-center gap-1 border rounded px-2 h-8">
              <input type="time" className="bg-transparent outline-none text-xs w-20" value={horarioTodos} onChange={(e) => setHorarioTodos(e.target.value)} />
              <button type="button" onClick={aplicarHorarioTodos} className="text-xs text-primary font-semibold">aplicar a todas</button>
            </div>
          </div>

          {totalExistentes > 0 && (
            <div className="rounded-md border border-warning/40 bg-warning/10 text-warning-foreground px-3 py-2 text-xs space-y-0.5">
              <div className="font-semibold text-warning">As sessões já existentes não serão recriadas. Somente as novas serão incluídas.</div>
              <div className="text-muted-foreground">Nenhum agendamento existente será alterado ou sobrescrito.</div>
            </div>
          )}

          {seqAberto && (
            <GerarSequencia
              onGerar={(novas) => { setSessoes(novas); setSeqAberto(false); }}
              onCancelar={() => setSeqAberto(false)}
            />
          )}

          <div className="rounded-lg border overflow-hidden">
            <table className="w-full text-sm">
              <thead className="bg-muted text-xs">
                <tr>
                  <th className="text-left px-3 py-2 w-14">Sessão</th>
                  <th className="text-left px-3 py-2">Data</th>
                  <th className="text-left px-3 py-2">Horário</th>
                  <th className="text-left px-3 py-2">Status</th>
                  <th className="px-3 py-2 w-16"></th>
                </tr>
              </thead>
              <tbody>
                {sessoes.map((s, i) => {
                  const sit = situacoes[i];
                  const rowCls =
                    sit === "invalida" ? "bg-destructive/10"
                    : sit === "duplicada_bloco" ? "bg-destructive/5"
                    : sit === "existente" ? "bg-warning/5 opacity-70"
                    : "";
                  return (
                    <tr key={i} className={`border-t ${rowCls}`}>
                      <td className="px-3 py-2 font-mono text-xs">{i + 1}</td>
                      <td className="px-3 py-2"><input type="date" className="inp h-9" value={s.data_viagem} onChange={(e) => upSessao(i, { data_viagem: e.target.value })} /></td>
                      <td className="px-3 py-2"><input type="time" className="inp h-9" value={s.horario_procedimento} onChange={(e) => upSessao(i, { horario_procedimento: e.target.value })} /></td>
                      <td className="px-3 py-2 text-xs">
                        {sit === "invalida" ? (
                          <span className="inline-flex items-center gap-1 rounded bg-destructive/15 text-destructive px-2 py-0.5 font-semibold"><AlertTriangle className="h-3 w-3" /> Inválida</span>
                        ) : sit === "duplicada_bloco" ? (
                          <span className="inline-flex items-center gap-1 rounded bg-destructive/15 text-destructive px-2 py-0.5 font-semibold"><AlertTriangle className="h-3 w-3" /> Duplicada no bloco</span>
                        ) : sit === "existente" ? (
                          <span className="inline-flex flex-col gap-0.5">
                            <span className="inline-flex items-center gap-1 rounded bg-warning/15 text-warning px-2 py-0.5 font-semibold w-fit"><AlertTriangle className="h-3 w-3" /> Já existente</span>
                            <span className="text-[10px] text-muted-foreground">Não será recriada</span>
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 rounded bg-success/15 text-success px-2 py-0.5 font-semibold">Nova sessão</span>
                        )}
                      </td>
                      <td className="px-3 py-2 text-right">
                        {sessoes.length > 1 && (
                          <button type="button" onClick={() => removerSessao(i)} className="text-destructive text-xs inline-flex items-center gap-1 hover:underline">
                            <Trash2 className="h-3 w-3" /> Remover
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {problemas.length > 0 && (
            <ul className="text-xs text-destructive space-y-0.5">
              {problemas.map((p, i) => <li key={i}>• {p}</li>)}
            </ul>
          )}
        </div>
      </fieldset>

      <div className="flex flex-col items-end gap-1 pt-2">
        <div className="flex gap-3">
          <button type="button" onClick={onDone} className="btn-ghost">Cancelar</button>
          <button
            type="button"
            disabled={!podeConfirmar || totalNovas === 0}
            onClick={() => setPreview(true)}
            className="btn-primary"
          >
            <Save className="h-4 w-4" /> Revisar e confirmar ({totalNovas})
          </button>
        </div>
        <div className="text-[11px] text-muted-foreground">
          {totalNovas === 0
            ? "Todas as sessões informadas já estão cadastradas."
            : `${totalNovas} agendamento(s) serão criado(s)${totalExistentes > 0 ? ` · ${totalExistentes} sessão(ões) já existente(s) serão ignorada(s)` : ""}`}
        </div>
      </div>

      {preview && (
        <div className="fixed inset-0 z-50 bg-black/50 grid place-items-center p-4" onClick={() => !saving && setPreview(false)}>
          <div className="bg-card rounded-xl border shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-auto" onClick={(e) => e.stopPropagation()}>
            <div className="px-6 py-4 border-b">
              <h2 className="font-semibold">Confirmar marcação em bloco</h2>
              <p className="text-xs text-muted-foreground">
                {totalNovas === 0
                  ? "Nenhum novo agendamento foi identificado neste bloco."
                  : `${totalNovas} novo(s) agendamento(s) serão criado(s).`}
                {totalExistentes > 0 && ` ${totalExistentes} sessão(ões) já existente(s) será(ão) ignorada(s).`}
              </p>
            </div>
            <div className="p-6 space-y-4 text-sm">
              <div className="rounded border p-3 bg-muted/30 space-y-1">
                <div><strong>Paciente:</strong> {paciente.nome} · <span className="font-mono">{formatarCPF(paciente.cpf)}</span></div>
                <div><strong>Município/Unidade:</strong> {comuns.municipio_destino} · {comuns.unidade_destino}</div>
                <div><strong>Procedimento:</strong> {comuns.procedimento}</div>
                <div><strong>Transporte:</strong> {comuns.tipo_transporte} · Restrição: {RESTRICAO_VEICULO_LABEL[comuns.restricao_veiculo]}</div>
                <div><strong>Acompanhantes:</strong> {comuns.acompanhantes}</div>
              </div>

              <div className="flex flex-wrap gap-2 text-xs">
                <span className="rounded bg-muted px-2 py-1 font-mono">{totalAnalisadas} linhas analisadas</span>
                <span className="rounded bg-success/15 text-success px-2 py-1 font-mono">{totalNovas} novas sessões</span>
                <span className={`rounded px-2 py-1 font-mono ${totalExistentes > 0 ? "bg-warning/15 text-warning" : "bg-muted text-muted-foreground"}`}>{totalExistentes} sessões já existentes</span>
              </div>

              {totalExistentes > 0 && (
                <div className="rounded-md border border-warning/40 bg-warning/10 px-3 py-2 text-xs space-y-0.5">
                  <div className="font-semibold text-warning">As sessões já existentes não serão recriadas. Somente as novas serão incluídas.</div>
                  <div className="text-muted-foreground">Nenhum agendamento existente será alterado ou sobrescrito.</div>
                </div>
              )}

              <div>
                <div className="text-xs text-muted-foreground mb-1">
                  1ª: {sessoes[0]?.data_viagem.split("-").reverse().join("/")} · última: {sessoes[sessoes.length - 1]?.data_viagem.split("-").reverse().join("/")}
                </div>
                <ul className="max-h-48 overflow-auto text-xs font-mono space-y-0.5 border rounded p-2">
                  {sessoes.map((s, i) => {
                    const sit = situacoes[i];
                    return (
                      <li key={i} className={`flex items-center justify-between gap-2 ${sit === "existente" ? "opacity-60" : ""}`}>
                        <span>{i + 1}. {s.data_viagem.split("-").reverse().join("/")} {s.horario_procedimento}</span>
                        <span className={
                          sit === "nova" ? "text-success"
                          : sit === "existente" ? "text-warning"
                          : "text-destructive"
                        }>
                          {sit === "nova" ? "Nova"
                            : sit === "existente" ? "Já existente"
                            : sit === "duplicada_bloco" ? "Duplicada no bloco"
                            : "Inválida"}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              </div>
            </div>
            <div className="px-6 py-4 border-t flex justify-end gap-2">
              <button type="button" disabled={saving} onClick={() => setPreview(false)} className="btn-ghost">Voltar</button>
              <button type="button" disabled={saving || totalNovas === 0} onClick={() => salvarBloco()} className="btn-primary">
                {saving ? "Criando…" : textoBotaoConfirmar()}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function GerarSequencia({ onGerar, onCancelar }: { onGerar: (s: SessaoBloco[]) => void; onCancelar: () => void }) {
  const [ini, setIni] = useState(new Date().toISOString().slice(0, 10));
  const [fim, setFim] = useState(new Date().toISOString().slice(0, 10));
  const [hora, setHora] = useState("08:00");
  const [dias, setDias] = useState<number[]>([1, 2, 3, 4, 5]); // seg-sex
  const DIAS = ["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"];
  function toggleDia(d: number) {
    setDias((s) => (s.includes(d) ? s.filter((x) => x !== d) : [...s, d].sort()));
  }
  function gerar() {
    const a = new Date(ini + "T00:00:00");
    const b = new Date(fim + "T00:00:00");
    if (isNaN(a.getTime()) || isNaN(b.getTime()) || a > b) { toast.error("Intervalo inválido."); return; }
    const out: SessaoBloco[] = [];
    for (let d = new Date(a); d <= b; d.setDate(d.getDate() + 1)) {
      if (dias.includes(d.getDay())) out.push({ data_viagem: d.toISOString().slice(0, 10), horario_procedimento: hora });
    }
    if (out.length === 0) { toast.error("Nenhuma data gerada para os dias selecionados."); return; }
    onGerar(out);
  }
  return (
    <div className="rounded-lg border p-3 bg-muted/40 space-y-2 text-xs">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2">
        <label>De<input type="date" className="inp h-9" value={ini} onChange={(e) => setIni(e.target.value)} /></label>
        <label>Até<input type="date" className="inp h-9" value={fim} onChange={(e) => setFim(e.target.value)} /></label>
        <label>Horário<input type="time" className="inp h-9" value={hora} onChange={(e) => setHora(e.target.value)} /></label>
      </div>
      <div className="flex flex-wrap gap-1">
        {DIAS.map((d, i) => (
          <button key={i} type="button" onClick={() => toggleDia(i)} className={`px-2 h-7 rounded border text-xs ${dias.includes(i) ? "bg-primary text-primary-foreground" : ""}`}>{d}</button>
        ))}
      </div>
      <div className="flex justify-end gap-2">
        <button type="button" onClick={onCancelar} className="px-3 h-8 rounded border">Cancelar</button>
        <button type="button" onClick={gerar} className="px-3 h-8 rounded bg-primary text-primary-foreground font-semibold">Gerar datas</button>
      </div>
    </div>
  );
}
