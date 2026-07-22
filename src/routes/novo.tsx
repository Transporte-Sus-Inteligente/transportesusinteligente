import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useRef, useState } from "react";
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
import { Save, Plus, Trash2, Search, UserPlus, Check, AlertTriangle, Truck, MapPin } from "lucide-react";
import { UnidadeCombobox, MunicipioCombobox } from "@/components/UnidadeCombobox";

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
  }),
  head: () => ({
    meta: [
      { title: "Novo Agendamento — Transporte de Pacientes" },
      { name: "description", content: "Cadastrar um novo agendamento de transporte." },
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
  observacoes: string;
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
    observacoes: "",
  };
}

function NovoAgendamento() {
  const { isAdmin, isLogistica } = useAuth();
  const podeVerAcompDetalhes = isAdmin || isLogistica;
  const nav = useNavigate();
  const search = Route.useSearch();

  const temContextoViagem = !!(search.viagem_data && search.viagem_veiculo && search.viagem_saida && search.viagem_retorno);

  const [paciente, setPaciente] = useState<Paciente | null>(null);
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
      for (let i = 0; i < linhas.length; i++) {
        const l = linhas[i];
        const acompPlaceholders = Array.from({ length: l.acompanhantes }, () => ({ nome: "", cpf: "", telefone: "", vinculo: "", observacao: "" }));
        const anexar = temContextoViagem && i === 0;
        const payload: AgendamentoInsert = {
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
        } as AgendamentoInsert & { paciente_id: string };
        await criarAgendamento(payload);
      }
      toast.success(`${linhas.length} agendamento(s) salvo(s) para ${paciente.nome}.`);
      nav({ to: temContextoViagem ? "/viagens" : "/agenda" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar");
    } finally {
      setSaving(false);
    }
  }


  return (
    <>
      <PageHeader title="Novo Agendamento" description="Busque um paciente cadastrado e adicione uma ou mais datas." />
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
                onSelect={(p) => setPaciente(p)}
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
  function up<K extends keyof PacienteInsert>(k: K, val: PacienteInsert[K]) {
    setV((s) => ({ ...s, [k]: val }));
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
          <L label="Logradouro" full><input className="cinp" value={v.logradouro ?? ""} onChange={(e) => up("logradouro", e.target.value)} /></L>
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

