import { useEffect, useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Save, Search, UserPlus, AlertTriangle } from "lucide-react";
import { Link } from "@tanstack/react-router";
import {
  DIAS_SEMANA,
  MUNICIPIOS_HEMODIALISE,
  type MunicipioHemodialise,
  type ProgramacaoHemodialise,
  type ProgramacaoHemodialiseInsert,
} from "@/lib/hemodialise";
import { buscarPacientes, obterPaciente, formatarCPF, type Paciente } from "@/lib/pacientes";
import { listarVeiculos } from "@/lib/veiculos";
import { listarMotoristas } from "@/lib/motoristas";
import { UnidadeCombobox } from "@/components/UnidadeCombobox";
import type { Unidade } from "@/lib/unidades";

type Acompanhante = { nome: string; telefone?: string; vinculo?: string };

export type ProgramacaoFormValues = Omit<ProgramacaoHemodialiseInsert, "criado_por" | "criado_por_user_id">;

export function ProgramacaoHemodialiseForm({
  inicial,
  onSubmit,
}: {
  inicial?: ProgramacaoHemodialise;
  onSubmit: (dados: ProgramacaoFormValues) => Promise<void>;
}) {
  const [paciente, setPaciente] = useState<Paciente | null>(null);
  const [pacienteId, setPacienteId] = useState<string>(inicial?.paciente_id ?? "");
  const [municipio, setMunicipio] = useState<MunicipioHemodialise>(
    (inicial?.municipio_clinica as MunicipioHemodialise) ?? "Barra do Piraí",
  );
  const [unidadeClinica, setUnidadeClinica] = useState<string>(inicial?.unidade_clinica ?? "");
  const [unidadeSaudeId, setUnidadeSaudeId] = useState<string>(inicial?.unidade_saude_id ?? "");
  const [dias, setDias] = useState<number[]>(inicial?.dias_semana ?? []);
  const [horarioSessao, setHorarioSessao] = useState<string>(inicial?.horario_sessao?.slice(0, 5) ?? "07:00");
  const [horarioSaida, setHorarioSaida] = useState<string>(inicial?.horario_saida?.slice(0, 5) ?? "");
  const [horarioRetorno, setHorarioRetorno] = useState<string>(inicial?.horario_retorno_previsto?.slice(0, 5) ?? "");
  const [veiculoId, setVeiculoId] = useState<string>(inicial?.veiculo_id ?? "");
  const [motoristaId, setMotoristaId] = useState<string>(inicial?.motorista_id ?? "");
  const acompInicial = Array.isArray(inicial?.acompanhante) ? (inicial!.acompanhante as unknown as Acompanhante[]) : [];
  const [acompanhantes, setAcompanhantes] = useState<Acompanhante[]>(acompInicial);
  const [dataInicio, setDataInicio] = useState<string>(inicial?.data_inicio ?? new Date().toISOString().slice(0, 10));
  const [dataFim, setDataFim] = useState<string>(inicial?.data_fim ?? "");
  const [observacoes, setObservacoes] = useState<string>(inicial?.observacoes ?? "");
  const [necessitaMaqueiro, setNecessitaMaqueiro] = useState<boolean>(Boolean((inicial as { necessita_maqueiro?: boolean } | undefined)?.necessita_maqueiro));
  const [ativo, setAtivo] = useState<boolean>(inicial?.ativo ?? true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!pacienteId || paciente?.id === pacienteId) return;
    void obterPaciente(pacienteId).then((p) => { if (p) setPaciente(p); });
  }, [pacienteId, paciente?.id]);

  const { data: veiculos = [] } = useQuery({ queryKey: ["veiculos"], queryFn: listarVeiculos });
  const { data: motoristas = [] } = useQuery({ queryKey: ["motoristas"], queryFn: listarMotoristas });

  function toggleDia(d: number) {
    setDias((prev) => (prev.includes(d) ? prev.filter((x) => x !== d) : [...prev, d].sort((a, b) => a - b)));
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!pacienteId) return alert("Selecione um paciente.");
    if (!municipio) return alert("Selecione o município da clínica.");
    if (dias.length === 0) return alert("Selecione ao menos um dia da semana.");
    if (!horarioSessao) return alert("Informe o horário da sessão.");
    if (!dataInicio) return alert("Informe a data de início.");
    if (dataFim && dataFim < dataInicio) return alert("Data fim não pode ser antes da data início.");

    setSaving(true);
    try {
      await onSubmit({
        paciente_id: pacienteId,
        municipio_clinica: municipio,
        unidade_clinica: unidadeClinica || null,
        unidade_saude_id: unidadeSaudeId || null,
        dias_semana: dias,
        horario_sessao: horarioSessao,
        horario_saida: horarioSaida || null,
        horario_retorno_previsto: horarioRetorno || null,
        veiculo_id: veiculoId || null,
        motorista_id: motoristaId || null,
        acompanhante: acompanhantes.length ? (acompanhantes as never) : null,
        data_inicio: dataInicio,
        data_fim: dataFim || null,
        observacoes: observacoes || null,
        ativo,
        necessita_maqueiro: necessitaMaqueiro,
      } as ProgramacaoFormValues);
    } finally {
      setSaving(false);
    }
  }

  return (
    <form onSubmit={submit} className="space-y-6">
      {/* Paciente */}
      <fieldset className="rounded-xl border bg-card p-5">
        <legend className="px-2 text-sm font-semibold text-primary">Paciente *</legend>
        {!paciente ? (
          <BuscaPaciente onSelect={(p) => { setPaciente(p); setPacienteId(p.id); }} />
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
            {!inicial && (
              <button type="button" onClick={() => { setPaciente(null); setPacienteId(""); }} className="text-xs px-2 py-1 rounded border hover:bg-muted">Trocar</button>
            )}
          </div>
        )}
      </fieldset>

      {/* Clínica */}
      <fieldset className="rounded-xl border bg-card p-5">
        <legend className="px-2 text-sm font-semibold text-primary">Clínica de hemodiálise *</legend>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-2">
          <L label="Município *">
            <select className="inp" value={municipio} onChange={(e) => setMunicipio(e.target.value as MunicipioHemodialise)}>
              {MUNICIPIOS_HEMODIALISE.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
          </L>
          <L label="Unidade / clínica" full>
            <input className="inp" value={unidadeClinica} onChange={(e) => setUnidadeClinica(e.target.value)} placeholder="Nome da clínica (livre)" />
          </L>
          <L label="Unidade de saúde cadastrada (opcional)" full>
            <UnidadeCombobox
              value=""
              municipio={municipio}
              onChange={(_nome: string, u?: Unidade) => setUnidadeSaudeId(u?.id ?? "")}
              placeholder={unidadeSaudeId ? "Selecionada" : "Vincular a uma unidade cadastrada…"}
            />
          </L>
        </div>
      </fieldset>

      {/* Recorrência */}
      <fieldset className="rounded-xl border bg-card p-5">
        <legend className="px-2 text-sm font-semibold text-primary">Recorrência semanal *</legend>
        <div className="flex flex-wrap gap-2 mt-2">
          {DIAS_SEMANA.map((d) => {
            const sel = dias.includes(d.valor);
            return (
              <button
                type="button"
                key={d.valor}
                onClick={() => toggleDia(d.valor)}
                className={`px-3 h-9 rounded-md border text-sm ${sel ? "bg-primary text-primary-foreground border-primary" : "hover:bg-muted/50"}`}
              >
                {d.longo}
              </button>
            );
          })}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-4">
          <L label="Horário da sessão *"><input type="time" required className="inp" value={horarioSessao} onChange={(e) => setHorarioSessao(e.target.value)} /></L>
          <L label="Horário de saída"><input type="time" className="inp" value={horarioSaida} onChange={(e) => setHorarioSaida(e.target.value)} /></L>
          <L label="Retorno previsto"><input type="time" className="inp" value={horarioRetorno} onChange={(e) => setHorarioRetorno(e.target.value)} /></L>
        </div>
      </fieldset>

      {/* Veículo e motorista */}
      <fieldset className="rounded-xl border bg-card p-5">
        <legend className="px-2 text-sm font-semibold text-primary">Veículo / motorista sugeridos</legend>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-2">
          <L label="Veículo">
            <select className="inp" value={veiculoId} onChange={(e) => setVeiculoId(e.target.value)}>
              <option value="">— sem veículo fixo —</option>
              {veiculos.filter((v) => v.ativo).map((v) => (
                <option key={v.id} value={v.id}>{v.nome} · {v.placa} · {v.capacidade} lugares</option>
              ))}
            </select>
          </L>
          <L label="Motorista">
            <select className="inp" value={motoristaId} onChange={(e) => setMotoristaId(e.target.value)}>
              <option value="">— sem motorista fixo —</option>
              {motoristas.filter((m) => m.ativo).map((m) => (
                <option key={m.id} value={m.id}>{m.nome}</option>
              ))}
            </select>
          </L>
        </div>
      </fieldset>

      {/* Acompanhante */}
      <fieldset className="rounded-xl border bg-card p-5">
        <legend className="px-2 text-sm font-semibold text-primary">Acompanhante</legend>
        <AcompList itens={acompanhantes} onChange={setAcompanhantes} />
      </fieldset>

      {/* Vigência */}
      <fieldset className="rounded-xl border bg-card p-5">
        <legend className="px-2 text-sm font-semibold text-primary">Vigência</legend>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mt-2">
          <L label="Data de início *"><input type="date" required className="inp" value={dataInicio} onChange={(e) => setDataInicio(e.target.value)} /></L>
          <L label="Data de fim (opcional)"><input type="date" className="inp" value={dataFim} onChange={(e) => setDataFim(e.target.value)} /></L>
          <L label="Status">
            <label className="inp inline-flex items-center gap-2">
              <input type="checkbox" checked={ativo} onChange={(e) => setAtivo(e.target.checked)} />
              <span className="text-sm">{ativo ? "Ativa" : "Inativa"}</span>
            </label>
          </L>
          <L label="Maqueiro" full>
            <label className="inp inline-flex items-center gap-2">
              <input type="checkbox" checked={necessitaMaqueiro} onChange={(e) => setNecessitaMaqueiro(e.target.checked)} />
              <span className="text-sm">Necessita <strong>maqueiro</strong> para embarque/desembarque</span>
            </label>
          </L>
          <L label="Observações" full>
            <textarea className="inp min-h-16" value={observacoes} onChange={(e) => setObservacoes(e.target.value)} />
          </L>
        </div>
      </fieldset>

      <div className="flex items-center justify-end gap-3">
        <Link to="/hemodialise/pacientes" className="h-10 px-4 rounded border text-sm grid place-items-center">Cancelar</Link>
        <button type="submit" disabled={saving} className="h-10 px-5 rounded bg-primary text-primary-foreground text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-60">
          <Save className="h-4 w-4" /> {saving ? "Salvando…" : "Salvar programação"}
        </button>
      </div>

      <style>{`.inp{width:100%;height:2.25rem;padding:0 .625rem;border:1px solid var(--color-border);border-radius:.375rem;background:var(--color-background);font-size:.875rem;outline:none;} textarea.inp{padding:.5rem .625rem;height:auto;} .inp:focus{border-color:var(--color-primary);}`}</style>
    </form>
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

function AcompList({ itens, onChange }: { itens: Acompanhante[]; onChange: (v: Acompanhante[]) => void }) {
  function add() { onChange([...itens, { nome: "" }]); }
  function upd(i: number, patch: Partial<Acompanhante>) {
    onChange(itens.map((x, idx) => (idx === i ? { ...x, ...patch } : x)));
  }
  function rm(i: number) { onChange(itens.filter((_, idx) => idx !== i)); }
  return (
    <div className="space-y-2 mt-2">
      {itens.length === 0 && <p className="text-xs text-muted-foreground">Nenhum acompanhante cadastrado.</p>}
      {itens.map((a, i) => (
        <div key={i} className="grid grid-cols-1 md:grid-cols-4 gap-2">
          <input className="inp md:col-span-2" placeholder="Nome" value={a.nome} onChange={(e) => upd(i, { nome: e.target.value })} />
          <input className="inp" placeholder="Telefone" value={a.telefone ?? ""} onChange={(e) => upd(i, { telefone: e.target.value })} />
          <div className="flex gap-2">
            <input className="inp flex-1" placeholder="Vínculo" value={a.vinculo ?? ""} onChange={(e) => upd(i, { vinculo: e.target.value })} />
            <button type="button" onClick={() => rm(i)} className="h-9 px-3 rounded border text-xs hover:bg-muted">Remover</button>
          </div>
        </div>
      ))}
      <button type="button" onClick={add} className="h-8 px-3 rounded border text-xs hover:bg-muted">+ acompanhante</button>
    </div>
  );
}

function BuscaPaciente({ onSelect }: { onSelect: (p: Paciente) => void }) {
  const [termo, setTermo] = useState("");
  const [debounced, setDebounced] = useState("");
  useEffect(() => { const t = setTimeout(() => setDebounced(termo), 250); return () => clearTimeout(t); }, [termo]);
  const { data: resultados = [], isFetching } = useQuery({
    queryKey: ["buscar-pacientes-hemodialise", debounced],
    queryFn: () => buscarPacientes(debounced),
    enabled: debounced.length >= 2,
  });
  const lista = useMemo(() => resultados, [resultados]);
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
        <Link to="/pacientes" className="inline-flex items-center gap-1 text-xs px-2 h-7 rounded border hover:bg-muted" title="Cadastrar paciente">
          <UserPlus className="h-3 w-3" /> Cadastrar
        </Link>
      </div>
      {debounced.length >= 2 && (
        <div className="rounded-lg border bg-card overflow-hidden">
          {isFetching && <div className="px-3 py-2 text-xs text-muted-foreground">Buscando…</div>}
          {!isFetching && lista.length === 0 && (
            <div className="px-3 py-2 text-xs text-muted-foreground">Nenhum paciente encontrado.</div>
          )}
          {lista.map((p) => (
            <button
              type="button"
              key={p.id}
              onClick={() => onSelect(p)}
              className="w-full text-left px-3 py-2 hover:bg-muted/50 border-t first:border-t-0 text-sm"
            >
              <div className="font-medium">{p.nome}</div>
              <div className="text-[11px] text-muted-foreground">
                CPF {formatarCPF(p.cpf)}{p.telefone ? ` · ${p.telefone}` : ""}{p.bairro ? ` · ${p.bairro}` : ""}
              </div>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
