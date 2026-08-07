import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { Save, Search, Check, UserPlus, AlertTriangle, Truck, MapPin } from "lucide-react";
import {
  criarAgendamento,
  listarAgendamentosPorTipo,
  calcularIdade,
  type AgendamentoInsert,
} from "@/lib/agendamentos";
import {
  buscarPacientes,
  obterPaciente,
  formatarCPF,
  type Paciente,
} from "@/lib/pacientes";
import { listarVeiculos } from "@/lib/veiculos";
import { listarMotoristas } from "@/lib/motoristas";
import {
  ocupacaoDaViagem,
  viagemDoVeiculoNoPeriodo,
  localizarViagemPorHorarioPaciente,
  detectarConflitoHorario,
} from "@/lib/viagens";
import { detectarProximidade } from "@/lib/proximidade";
import { PageHeader } from "@/components/AppShell";
import { useAuth } from "@/lib/auth";
import { UnidadeCombobox, MunicipioCombobox } from "@/components/UnidadeCombobox";
import {
  TIPOS_ATENDIMENTO_MUNICIPAL,
  TIPO_ATENDIMENTO_MUNICIPAL_LABEL,
  type TipoAtendimentoMunicipal,
} from "@/lib/transporte-municipal";

const MUNICIPIO_PADRAO = "BARRA DO PIRAÍ";
const optStr = (s: unknown) => (typeof s === "string" && s ? s : undefined);

export const Route = createFileRoute("/municipal/novo")({
  validateSearch: (s: Record<string, unknown>) => ({
    paciente: optStr(s.paciente),
    type: optStr(s.type),
  }),
  head: () => ({
    meta: [
      { title: "Nova Marcação Municipal — Barra do Piraí" },
      { name: "description", content: "Marcar atendimento de transporte municipal interno." },
    ],
  }),
  component: MunicipalNovo,
});

function MunicipalNovo() {
  const { isAdmin, isLogistica } = useAuth();
  const podeVerDetalhes = isAdmin || isLogistica;
  const nav = useNavigate();
  const search = Route.useSearch();

  const hoje = new Date().toISOString().slice(0, 10);
  const [paciente, setPaciente] = useState<Paciente | null>(null);
  const [tipoAtendimento, setTipoAtendimento] = useState<TipoAtendimentoMunicipal | "">("");
  const [data, setData] = useState(hoje);
  const [horario, setHorario] = useState("08:00");
  const [procedimento, setProcedimento] = useState("");
  const [municipio, setMunicipio] = useState(MUNICIPIO_PADRAO);
  const [unidade, setUnidade] = useState("");
  const [acompanhantes, setAcompanhantes] = useState<0 | 1 | 2 | 3>(0);
  const [necessitaMaqueiro, setNecessitaMaqueiro] = useState(false);
  const [observacoes, setObservacoes] = useState("");
  const [observacoesTransporte, setObservacoesTransporte] = useState("");

  // Opcional: anexar a uma viagem municipal já existente (mesmo veículo/horário)
  const [veiculoId, setVeiculoId] = useState("");
  const [motoristaId, setMotoristaId] = useState("");
  const [saida, setSaida] = useState("");
  const [retorno, setRetorno] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!search.paciente || paciente?.id === search.paciente) return;
    void obterPaciente(search.paciente).then((p) => { if (p) setPaciente(p); });
  }, [search.paciente, paciente?.id]);

  const { data: agendamentosMun = [] } = useQuery({
    queryKey: ["agendamentos", "municipal"],
    queryFn: () => listarAgendamentosPorTipo("municipal"),
  });
  const { data: veiculos = [] } = useQuery({ queryKey: ["veiculos"], queryFn: listarVeiculos });
  const { data: motoristas = [] } = useQuery({ queryKey: ["motoristas"], queryFn: listarMotoristas });

  const veiculo = veiculos.find((v) => v.id === veiculoId) ?? null;

  // Localiza viagem municipal compatível (mesmo veículo + data + horário do procedimento dentro do período)
  const viagemExistente = useMemo(() => {
    if (!veiculoId || !data) return null;
    if (saida && retorno) {
      const exata = viagemDoVeiculoNoPeriodo(agendamentosMun, veiculoId, data, saida, retorno);
      if (exata) return exata;
    }
    return localizarViagemPorHorarioPaciente(agendamentosMun, veiculoId, data, horario, {
      municipio_destino: municipio,
      unidade_destino: unidade,
      veiculo,
    });
  }, [agendamentosMun, veiculoId, data, saida, retorno, horario, municipio, unidade, veiculo]);

  const saidaEfetiva = viagemExistente?.horario_saida ?? saida;
  const retornoEfetivo = viagemExistente?.horario_retorno_previsto ?? retorno;
  const motoristaIdEfetivo = motoristaId || viagemExistente?.motorista_id || "";
  const motoristaCtx = motoristas.find((m) => m.id === motoristaIdEfetivo) ?? null;

  const conflito = useMemo(() => {
    if (!veiculoId || !saida || !retorno || viagemExistente) return null;
    return detectarConflitoHorario(veiculoId, data, saida, retorno, null, agendamentosMun);
  }, [veiculoId, data, saida, retorno, viagemExistente, agendamentosMun]);

  const ocup = useMemo(() => {
    if (!veiculo || !saidaEfetiva || !retornoEfetivo) return null;
    return ocupacaoDaViagem(veiculo, agendamentosMun, data, veiculoId, saidaEfetiva, retornoEfetivo);
  }, [veiculo, agendamentosMun, data, veiculoId, saidaEfetiva, retornoEfetivo]);

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!paciente) return toast.error("Selecione um paciente.");
    if (!tipoAtendimento) return toast.error("Selecione o tipo de atendimento.");
    if (!procedimento.trim()) return toast.error("Informe o procedimento / motivo.");
    if (!unidade.trim() || !municipio.trim()) return toast.error("Informe município e unidade de destino.");
    if (veiculoId && (!saidaEfetiva || !retornoEfetivo)) {
      return toast.error("Informe saída e retorno do veículo (ou deixe veículo em branco).");
    }
    if (conflito) {
      return toast.error(`Conflito: veículo já tem viagem ${conflito.horario_saida?.slice(0,5)}–${conflito.horario_retorno_previsto?.slice(0,5)}.`);
    }
    if (ocup) {
      const necessarios = 1 + acompanhantes;
      if (ocup.ocupados + necessarios > ocup.capacidade) {
        return toast.error(`Viagem lotada — restam ${ocup.restantes} vaga(s).`);
      }
    }

    setSaving(true);
    try {
      const idade = calcularIdade(paciente.data_nascimento);
      const acompPlaceholders = Array.from({ length: acompanhantes }, () => ({ nome: "", cpf: "", telefone: "", vinculo: "", observacao: "" }));
      const anexar = !!veiculoId;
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
        data_viagem: data,
        horario_procedimento: horario,
        municipio_destino: municipio,
        unidade_destino: unidade,
        procedimento,
        unidade_solicitante: "Transporte Municipal",
        necessita_acompanhante: acompanhantes > 0,
        acompanhantes: acompPlaceholders as never,
        observacoes: observacoes || null,
        necessita_maqueiro: necessitaMaqueiro,
        observacoes_comorbidades_transporte: observacoesTransporte.trim() || null,
        status: anexar || podeVerDetalhes ? "Agendado" : "Aguardando logistica",
        paciente_id: paciente.id,
        tipo_transporte: "municipal",
        tipo_atendimento_municipal: tipoAtendimento,
        ...(anexar ? {
          veiculo_id: veiculoId,
          veiculo: veiculo?.nome ?? null,
          veiculo_placa: veiculo?.placa ?? null,
          motorista_id: motoristaIdEfetivo || null,
          motorista_nome: motoristaCtx?.nome ?? viagemExistente?.motorista_nome ?? null,
          motorista_telefone: motoristaCtx?.telefone ?? viagemExistente?.motorista_telefone ?? null,
          horario_saida: saidaEfetiva,
          horario_retorno_previsto: retornoEfetivo,
        } : {}),
      } as AgendamentoInsert & { paciente_id: string; observacoes_comorbidades_transporte?: string | null };
      await criarAgendamento(payload);
      toast.success(`Marcação municipal salva para ${paciente.nome}.`);
      nav({ to: "/municipal/viagens" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <PageHeader
        title="Nova Marcação Municipal"
        description="Transporte interno de Barra do Piraí. Selecione o tipo de atendimento, paciente e destino."
      />
      <form onSubmit={onSubmit} className="p-8 space-y-6 max-w-5xl">
        {/* Tipo de atendimento — TOPO */}
        <fieldset className="rounded-xl border bg-card p-5">
          <legend className="px-2 text-sm font-semibold text-primary">Tipo de atendimento *</legend>
          <div className="flex flex-wrap gap-2 mt-2">
            {TIPOS_ATENDIMENTO_MUNICIPAL.map((t) => (
              <button
                type="button"
                key={t}
                onClick={() => setTipoAtendimento(t)}
                className={`px-3 h-9 rounded-md border text-sm transition-colors ${tipoAtendimento === t ? "bg-primary text-primary-foreground border-primary" : "hover:bg-muted/50"}`}
              >
                {TIPO_ATENDIMENTO_MUNICIPAL_LABEL[t]}
              </button>
            ))}
          </div>
        </fieldset>

        {/* Paciente */}
        <fieldset className="rounded-xl border bg-card p-5">
          <legend className="px-2 text-sm font-semibold text-primary">Paciente *</legend>
          {!paciente ? (
            <BuscaPaciente onSelect={setPaciente} />
          ) : (
            <div className="mt-2 rounded-lg border bg-muted/30 p-3 flex items-start justify-between gap-3">
              <div className="text-sm">
                <div className="font-semibold">{paciente.nome}</div>
                <div className="text-xs text-muted-foreground">
                  CPF {formatarCPF(paciente.cpf)}{paciente.telefone ? ` · ${paciente.telefone}` : ""}{paciente.bairro ? ` · ${paciente.bairro}` : ""}
                </div>
                {paciente.comorbidades && (
                  <div className="mt-1 inline-flex items-center gap-1 rounded-full bg-warning/15 border border-warning/30 px-2 py-0.5 text-xs">
                    <AlertTriangle className="h-3 w-3" /> {paciente.comorbidades}
                  </div>
                )}
              </div>
              <button type="button" onClick={() => setPaciente(null)} className="text-xs px-2 py-1 rounded border hover:bg-muted">Trocar</button>
            </div>
          )}
        </fieldset>

        {/* Atendimento */}
        <fieldset className="rounded-xl border bg-card p-5">
          <legend className="px-2 text-sm font-semibold text-primary">Atendimento</legend>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-2">
            <L label="Data *"><input type="date" required className="inp" value={data} onChange={(e) => setData(e.target.value)} /></L>
            <L label="Horário *"><input type="time" required className="inp" value={horario} onChange={(e) => setHorario(e.target.value)} /></L>
            <L label="Acompanhantes">
              <select className="inp" value={acompanhantes} onChange={(e) => setAcompanhantes(Number(e.target.value) as 0 | 1 | 2 | 3)}>
                <option value={0}>0 acompanhante</option>
                <option value={1}>1 acompanhante</option>
                <option value={2}>2 acompanhantes</option>
                <option value={3}>3 acompanhantes</option>
              </select>
            </L>
            <L label="Procedimento / motivo *" full>
              <input required className="inp" value={procedimento} onChange={(e) => setProcedimento(e.target.value)} placeholder="Ex.: Troca de curativo, consulta clínica, fisioterapia…" />
            </L>
            <L label="Município de destino *">
              <MunicipioCombobox value={municipio} onChange={setMunicipio} />
              <p className="text-[11px] text-muted-foreground mt-1">Padrão: Barra do Piraí. Outros municípios são permitidos.</p>
            </L>
            <L label="Unidade de destino *">
              <UnidadeCombobox
                value={unidade}
                municipio={municipio}
                onChange={(nome, u) => { setUnidade(nome); if (u?.municipio) setMunicipio(u.municipio); }}
              />
            </L>
            <L label="Observações" full>
              <textarea className="inp min-h-16" value={observacoes} onChange={(e) => setObservacoes(e.target.value)} />
            </L>
            <L label="Maqueiro" full>
              <label className="inline-flex items-center gap-2 rounded-md border bg-muted/30 px-3 py-2 text-sm">
                <input type="checkbox" checked={necessitaMaqueiro} onChange={(e) => setNecessitaMaqueiro(e.target.checked)} />
                <span>Necessita <strong>maqueiro</strong> para embarque/desembarque</span>
              </label>
            </L>
            <L label="Comorbidades ou cuidados relevantes para o transporte" full>
              <textarea
                className="inp min-h-16"
                maxLength={1000}
                value={observacoesTransporte}
                onChange={(e) => setObservacoesTransporte(e.target.value)}
                placeholder="Ex.: dificuldade para caminhar, oxigenoterapia, risco de queda…"
              />
              <span className="block text-[11px] text-muted-foreground mt-1">
                Informe somente cuidados que impactam veículo, embarque, tempo de permanência ou associação com outros pacientes. <span className="font-mono">{observacoesTransporte.length}/1000</span>
              </span>
            </L>
          </div>

          <ProximidadeAlerta
            data={data}
            unidade={unidade}
            municipio={municipio}
            cep={paciente?.cep ?? null}
            bairro={paciente?.bairro ?? null}
          />
        </fieldset>

        {/* Veículo (opcional) */}
        <fieldset className="rounded-xl border bg-card p-5">
          <legend className="px-2 text-sm font-semibold text-primary">Veículo (opcional)</legend>
          <p className="text-xs text-muted-foreground mt-1">
            Vincule veículo + horário para anexar este paciente a uma viagem municipal. Em branco, fica aguardando logística.
          </p>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-3">
            <L label="Veículo">
              <select className="inp" value={veiculoId} onChange={(e) => setVeiculoId(e.target.value)}>
                <option value="">— sem veículo —</option>
                {veiculos.filter((v) => v.ativo).map((v) => (
                  <option key={v.id} value={v.id}>{v.nome} · {v.placa} · {v.capacidade} lugares</option>
                ))}
              </select>
            </L>
            <L label="Saída"><input type="time" className="inp" value={saida} onChange={(e) => setSaida(e.target.value)} disabled={!veiculoId} /></L>
            <L label="Retorno previsto"><input type="time" className="inp" value={retorno} onChange={(e) => setRetorno(e.target.value)} disabled={!veiculoId} /></L>
            <L label="Motorista" full>
              <select className="inp" value={motoristaId} onChange={(e) => setMotoristaId(e.target.value)} disabled={!veiculoId}>
                <option value="">— {viagemExistente?.motorista_nome ? `usar ${viagemExistente.motorista_nome} (viagem existente)` : "selecionar motorista"} —</option>
                {motoristas.filter((m) => m.ativo).map((m) => (
                  <option key={m.id} value={m.id}>{m.nome}{m.cpf ? ` · CPF ${m.cpf}` : ""}</option>
                ))}
              </select>
            </L>
          </div>

          {viagemExistente && veiculoId && (
            <div className="mt-3 rounded-md border border-info/40 bg-info/5 p-2 text-xs flex items-start gap-2">
              <Truck className="h-4 w-4 text-info shrink-0 mt-0.5" />
              <span>
                Viagem municipal já existe ({saidaEfetiva?.slice(0,5)}–{retornoEfetivo?.slice(0,5)}) — motorista, saída e retorno serão reaproveitados.
                {ocup && <> Ocupação: <strong>{ocup.ocupados}/{ocup.capacidade}</strong> ({ocup.restantes} restantes).</>}
              </span>
            </div>
          )}
          {conflito && (
            <div className="mt-3 rounded-md border border-destructive/40 bg-destructive/5 p-2 text-xs flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 text-destructive shrink-0 mt-0.5" />
              <span>Conflito: este veículo já tem viagem {conflito.horario_saida?.slice(0,5)}–{conflito.horario_retorno_previsto?.slice(0,5)} nesta data.</span>
            </div>
          )}
        </fieldset>

        <div className="flex items-center justify-end gap-3">
          <Link to="/municipal" className="h-10 px-4 rounded border text-sm grid place-items-center">Cancelar</Link>
          <button type="submit" disabled={saving} className="h-10 px-5 rounded bg-primary text-primary-foreground text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-60">
            <Save className="h-4 w-4" /> {saving ? "Salvando…" : "Salvar marcação"}
          </button>
        </div>

        <style>{`.inp{width:100%;height:2.25rem;padding:0 .625rem;border:1px solid var(--color-border);border-radius:.375rem;background:var(--color-background);font-size:.875rem;outline:none;} textarea.inp{padding:.5rem .625rem;height:auto;} .inp:focus{border-color:var(--color-primary);}`}</style>
      </form>
    </>
  );
}

function L({ label, full, children }: { label: string; full?: boolean; children: React.ReactNode }) {
  return (
    <label className={`block ${full ? "md:col-span-3" : ""}`}>
      <span className="block text-xs font-medium text-muted-foreground mb-1">{label}</span>
      {children}
    </label>
  );
}

function BuscaPaciente({ onSelect }: { onSelect: (p: Paciente) => void }) {
  const [termo, setTermo] = useState("");
  const [debounced, setDebounced] = useState("");
  useEffect(() => { const t = setTimeout(() => setDebounced(termo), 250); return () => clearTimeout(t); }, [termo]);
  const { data: resultados = [], isFetching } = useQuery({
    queryKey: ["buscar-pacientes-municipal", debounced],
    queryFn: () => buscarPacientes(debounced),
    enabled: debounced.length >= 2,
  });
  return (
    <div className="space-y-2 mt-2">
      <div className="flex items-center gap-2 rounded-lg border bg-card px-3 h-11">
        <Search className="h-4 w-4 text-muted-foreground" />
        <input
          autoFocus
          value={termo}
          onChange={(e) => setTermo(e.target.value)}
          placeholder="Buscar por nome, CPF ou Cartão SUS…"
          className="flex-1 bg-transparent outline-none text-sm"
        />
        <Link
          to="/pacientes"
          className="inline-flex items-center gap-1 text-xs px-2 h-7 rounded border hover:bg-muted"
          title="Cadastrar paciente"
        >
          <UserPlus className="h-3 w-3" /> Cadastrar
        </Link>
      </div>
      {debounced.length >= 2 && (
        <div className="rounded-lg border bg-card overflow-hidden">
          {isFetching && <div className="px-3 py-2 text-xs text-muted-foreground">Buscando…</div>}
          {!isFetching && resultados.length === 0 && (
            <div className="px-3 py-3 text-sm text-muted-foreground">Nenhum paciente encontrado.</div>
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
                  CPF {formatarCPF(p.cpf)}{p.telefone ? ` · ${p.telefone}` : ""}{p.bairro ? ` · ${p.bairro}` : ""}
                </div>
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function ProximidadeAlerta({ data, unidade, municipio, cep, bairro }: {
  data: string; unidade: string; municipio: string; cep: string | null; bairro: string | null;
}) {
  const ativo = !!data && (!!unidade.trim() || !!municipio.trim());
  const { data: proximos = [] } = useQuery({
    queryKey: ["proximidade-municipal", data, unidade, municipio, cep, bairro],
    queryFn: () => detectarProximidade({
      data_viagem: data,
      unidade_destino: unidade || null,
      municipio_destino: municipio || null,
      bairro_destino: bairro,
      cep_destino: cep,
      tipo_transporte: "municipal",
    }),
    enabled: ativo,
  });
  if (!ativo || proximos.length === 0) return null;
  const top = proximos.slice(0, 4);
  return (
    <div className="mt-3 rounded-md border border-info/40 bg-info/5 p-2 text-xs">
      <div className="flex items-center gap-1 font-medium text-info">
        <MapPin className="h-3.5 w-3.5" /> Pacientes municipais próximos nesta data.
      </div>
      <ul className="mt-1 space-y-0.5 text-muted-foreground">
        {top.map((p) => (
          <li key={p.agendamento.id}>
            • {p.agendamento.nome_paciente} · {p.agendamento.unidade_destino} ({p.agendamento.bairro ?? "—"}) — {p.motivo.replace("_", " ").toLowerCase()}
          </li>
        ))}
        {proximos.length > top.length && <li>… e mais {proximos.length - top.length}.</li>}
      </ul>
    </div>
  );
}
