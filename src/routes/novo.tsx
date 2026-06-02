import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  criarAgendamento, listarAgendamentos, STATUS_LIST, RACA_COR_LIST, calcularIdade,
  type AgendamentoInsert, type Acompanhante, type ContatoEmergencia,
} from "@/lib/agendamentos";
import { listarVeiculos, calcularOcupacao, detectarConflitoHorario } from "@/lib/veiculos";
import { PageHeader } from "@/components/AppShell";
import { useAuth } from "@/lib/auth";
import { Save, Plus, Trash2, Truck } from "lucide-react";

export const Route = createFileRoute("/novo")({
  head: () => ({
    meta: [
      { title: "Novo Agendamento — Transporte de Pacientes" },
      { name: "description", content: "Cadastrar um novo agendamento de transporte." },
    ],
  }),
  component: NovoAgendamento,
});

const empty: AgendamentoInsert = {
  nome_paciente: "", cns: "", cpf: "", telefone: "",
  cep: "", logradouro: "", numero: "", bairro: "", cidade: "", estado: "", complemento: "",
  raca_cor: "", data_nascimento: "",
  data_viagem: new Date().toISOString().slice(0, 10),
  horario_procedimento: "08:00",
  horario_saida: null, horario_retorno_previsto: null, local_saida: "",
  municipio_destino: "", unidade_destino: "", procedimento: "",
  unidade_solicitante: "Não informada", necessita_acompanhante: false,
  nome_acompanhante: "", observacoes: "", status: "Agendado",
  acompanhantes: [],
  contato_emergencia: { nome: "", telefone: "", vinculo: "" },
  comorbidades: "", necessidade_especial: false,
};


function NovoAgendamento() {
  const { isAdmin, isLogistica } = useAuth();
  const podeVerVeiculo = isAdmin || isLogistica;
  const [form, setForm] = useState<AgendamentoInsert>(empty);
  const [acomp, setAcomp] = useState<Acompanhante[]>([]);
  const [emerg, setEmerg] = useState<ContatoEmergencia>({ nome: "", telefone: "", vinculo: "" });
  const [saving, setSaving] = useState(false);
  const nav = useNavigate();
  const { data: veiculos = [] } = useQuery({ queryKey: ["veiculos"], queryFn: listarVeiculos, enabled: podeVerVeiculo });
  const { data: todos = [] } = useQuery({ queryKey: ["agendamentos"], queryFn: listarAgendamentos });

  const idade = useMemo(() => calcularIdade(form.data_nascimento), [form.data_nascimento]);

  const veiculo = veiculos.find((v) => v.id === form.veiculo_id) ?? null;
  const lugaresNecessarios = 1 + acomp.filter((a) => a.nome.trim()).length;
  const ocupacao = useMemo(() => {
    if (!veiculo) return null;
    const lista = todos.filter((a) => a.veiculo_id === veiculo.id && a.data_viagem === form.data_viagem);
    return calcularOcupacao(veiculo, lista);
  }, [veiculo, todos, form.data_viagem]);
  const excede = !!ocupacao && (ocupacao.ocupados + lugaresNecessarios) > ocupacao.capacidade;
  const conflito = useMemo(() => {
    if (!form.veiculo_id) return null;
    return detectarConflitoHorario(form.veiculo_id, form.data_viagem, form.horario_saida, form.horario_retorno_previsto, null, todos);
  }, [form.veiculo_id, form.data_viagem, form.horario_saida, form.horario_retorno_previsto, todos]);
  function set<K extends keyof AgendamentoInsert>(k: K, v: AgendamentoInsert[K]) {
    setForm((s) => ({ ...s, [k]: v }));
  }

  function addAcompanhante() {
    if (acomp.length >= 3) return;
    setAcomp((s) => [...s, { nome: "", cpf: "", telefone: "", vinculo: "", observacao: "" }]);
  }
  function updateAcomp(i: number, patch: Partial<Acompanhante>) {
    setAcomp((s) => s.map((a, idx) => idx === i ? { ...a, ...patch } : a));
  }
  function removeAcomp(i: number) {
    setAcomp((s) => s.filter((_, idx) => idx !== i));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!form.cpf?.trim()) { toast.error("CPF é obrigatório."); return; }
    if (form.veiculo_id && excede) {
      toast.error("VEÍCULO LOTADO — selecione outro veículo.");
      return;
    }
    if (conflito) {
      toast.error(`CONFLITO DE HORÁRIO — veículo em uso entre ${conflito.horario_saida?.slice(0,5)} e ${conflito.horario_retorno_previsto?.slice(0,5)}.`);
      return;
    }
    setSaving(true);
    try {
      const acompanhantesPayload = acomp.map((a) => ({
        nome: (a.nome ?? "").trim(),
        cpf: (a.cpf ?? "").trim(),
        telefone: (a.telefone ?? "").trim(),
        vinculo: (a.vinculo ?? "").trim(),
        observacao: (a.observacao ?? "").trim(),
      }));
      const payload: AgendamentoInsert = {
        ...form,
        cns: form.cns?.trim() || null,
        acompanhantes: acompanhantesPayload as never,
        contato_emergencia: emerg.nome.trim() ? (emerg as never) : null,
        necessita_acompanhante: acompanhantesPayload.length > 0,
        nome_acompanhante: acompanhantesPayload.find((a) => a.nome)?.nome || null,
        raca_cor: form.raca_cor || null,
        data_nascimento: form.data_nascimento || null,
        veiculo: veiculo?.nome ?? form.veiculo ?? null,
        veiculo_placa: veiculo?.placa ?? form.veiculo_placa ?? null,
        motorista_nome: veiculo?.motorista_nome ?? form.motorista_nome ?? null,
        motorista_telefone: veiculo?.motorista_telefone ?? form.motorista_telefone ?? null,
      };
      await criarAgendamento(payload);
      toast.success("Agendamento salvo com sucesso!");
      nav({ to: "/agenda" });
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Erro ao salvar");
    } finally {
      setSaving(false);
    }
  }

  return (
    <>
      <PageHeader title="Novo Agendamento" description="Preencha os dados do paciente e da viagem." />
      <form onSubmit={onSubmit} className="p-8 space-y-6 max-w-5xl">
        <Section title="Dados do paciente">
          <Field label="Nome do paciente" required full>
            <input className="input" required value={form.nome_paciente} onChange={(e) => set("nome_paciente", e.target.value)} />
          </Field>
          <Field label="CPF" required>
            <input className="input" required value={form.cpf} onChange={(e) => set("cpf", e.target.value)} />
          </Field>
          <Field label="CNS (opcional)">
            <input className="input" value={form.cns ?? ""} onChange={(e) => set("cns", e.target.value)} />
          </Field>
          <Field label="Telefone" required>
            <input className="input" required value={form.telefone} onChange={(e) => set("telefone", e.target.value)} />
          </Field>
          <Field label="CEP">
            <input
              className="input"
              value={form.cep ?? ""}
              onChange={(e) => set("cep", e.target.value)}
              onBlur={async (e) => {
                const cep = e.target.value.replace(/\D/g, "");
                if (cep.length !== 8) return;
                try {
                  const res = await fetch(`https://viacep.com.br/ws/${cep}/json/`);
                  const j = await res.json();
                  if (j.erro) { toast.error("CEP não encontrado."); return; }
                  setForm((s) => ({
                    ...s,
                    cep: `${cep.slice(0,5)}-${cep.slice(5)}`,
                    logradouro: j.logradouro || s.logradouro,
                    bairro: j.bairro || s.bairro,
                    cidade: j.localidade || s.cidade,
                    estado: j.uf || s.estado,
                    complemento: s.complemento || j.complemento || "",
                  }));
                  toast.success("Endereço preenchido pelo CEP.");
                } catch {
                  toast.error("Falha ao consultar CEP.");
                }
              }}
              placeholder="00000-000"
            />
          </Field>
          <Field label="Logradouro">
            <input className="input" value={form.logradouro ?? ""} onChange={(e) => set("logradouro", e.target.value)} />
          </Field>
          <Field label="Número">
            <input className="input" value={form.numero ?? ""} onChange={(e) => set("numero", e.target.value)} />
          </Field>
          <Field label="Bairro">
            <input className="input" value={form.bairro ?? ""} onChange={(e) => set("bairro", e.target.value)} />
          </Field>
          <Field label="Cidade">
            <input className="input" value={form.cidade ?? ""} onChange={(e) => set("cidade", e.target.value)} />
          </Field>
          <Field label="Estado">
            <input className="input" value={form.estado ?? ""} onChange={(e) => set("estado", e.target.value)} placeholder="Ex.: RJ" />
          </Field>
          <Field label="Complemento" full>
            <input className="input" value={form.complemento ?? ""} onChange={(e) => set("complemento", e.target.value)} placeholder="Apto, bloco, sala…" />
          </Field>
          <Field label="Data de nascimento">
            <input type="date" className="input" value={form.data_nascimento ?? ""} onChange={(e) => set("data_nascimento", e.target.value)} />
          </Field>
          <Field label="Idade (calculada)">
            <input className="input bg-muted/60" value={idade !== null ? `${idade} anos` : "—"} readOnly />
          </Field>
          <Field label="Raça/Cor" full>
            <select className="input" value={form.raca_cor ?? ""} onChange={(e) => set("raca_cor", e.target.value)}>
              <option value="">— selecione —</option>
              {RACA_COR_LIST.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </Field>
        </Section>

        <Section title="Contato de emergência">
          <Field label="Nome do contato">
            <input className="input" value={emerg.nome} onChange={(e) => setEmerg((s) => ({ ...s, nome: e.target.value }))} />
          </Field>
          <Field label="Telefone">
            <input className="input" value={emerg.telefone} onChange={(e) => setEmerg((s) => ({ ...s, telefone: e.target.value }))} />
          </Field>
          <Field label="Grau de parentesco / vínculo" full>
            <input className="input" value={emerg.vinculo ?? ""} onChange={(e) => setEmerg((s) => ({ ...s, vinculo: e.target.value }))} placeholder="Ex.: Filho(a), Cônjuge, Amigo(a)" />
          </Field>
        </Section>

        <Section title="Viagem e procedimento">
          <Field label="Data da viagem" required>
            <input type="date" className="input" required value={form.data_viagem} onChange={(e) => set("data_viagem", e.target.value)} />
          </Field>
          <Field label="Horário do procedimento" required>
            <input type="time" className="input" required value={form.horario_procedimento} onChange={(e) => set("horario_procedimento", e.target.value)} />
          </Field>
          <Field label="Município de destino" required>
            <input className="input" required value={form.municipio_destino} onChange={(e) => set("municipio_destino", e.target.value)} />
          </Field>
          <Field label="Unidade de destino" required>
            <input className="input" required value={form.unidade_destino} onChange={(e) => set("unidade_destino", e.target.value)} />
          </Field>
          <Field label="Procedimento" required>
            <input className="input" required value={form.procedimento} onChange={(e) => set("procedimento", e.target.value)} />
          </Field>
          {podeVerVeiculo && (
            <>
              <Field label="Horário de saída do transporte">
                <input type="time" className="input" value={form.horario_saida ?? ""} onChange={(e) => set("horario_saida", e.target.value)} />
              </Field>
              <Field label="Horário de retorno previsto">
                <input type="time" className="input" value={form.horario_retorno_previsto ?? ""} onChange={(e) => set("horario_retorno_previsto", e.target.value)} />
              </Field>
              <Field label="Local de saída do transporte" full>
                <input className="input" value={form.local_saida ?? ""} onChange={(e) => set("local_saida", e.target.value)} placeholder="Ex.: Garagem da Secretaria de Saúde" />
              </Field>
            </>
          )}

          <Field label="Comorbidades / condição especial" full>
            <textarea className="input min-h-20" value={form.comorbidades ?? ""} onChange={(e) => set("comorbidades", e.target.value)} placeholder="Ex.: hipertensão, diabetes, mobilidade reduzida…" />
          </Field>
          <Field label="" full>
            <label className="inline-flex items-center gap-2 text-sm">
              <input type="checkbox" checked={form.necessidade_especial ?? false} onChange={(e) => set("necessidade_especial", e.target.checked)} />
              Paciente com necessidade especial de transporte
            </label>
          </Field>
        </Section>


        <Section title="Acompanhantes (até 3)">
          <Field label="Quantidade de acompanhantes" full>
            <select
              className="input"
              value={acomp.length}
              onChange={(e) => {
                const n = Number(e.target.value);
                setAcomp((prev) => {
                  const out = prev.slice(0, n);
                  while (out.length < n) out.push({ nome: "", cpf: "", telefone: "", vinculo: "", observacao: "" });
                  return out;
                });
              }}
            >
              <option value={0}>0 acompanhante</option>
              <option value={1}>1 acompanhante</option>
              <option value={2}>2 acompanhantes</option>
              <option value={3}>3 acompanhantes</option>
            </select>
            {!podeVerVeiculo && (
              <p className="text-[11px] text-muted-foreground mt-1">
                Nome e CPF dos acompanhantes serão preenchidos pela equipe de Logística.
              </p>
            )}
          </Field>

          {podeVerVeiculo && acomp.length > 0 && (
            <div className="md:col-span-2 space-y-3">
              {acomp.map((a, i) => (
                <div key={i} className="rounded-lg border bg-muted/30 p-3 space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-xs font-semibold text-primary">Acompanhante {i + 1}</span>
                    <button type="button" onClick={() => removeAcomp(i)} className="text-destructive text-xs inline-flex items-center gap-1 hover:underline">
                      <Trash2 className="h-3.5 w-3.5" /> Remover
                    </button>
                  </div>
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                    <input className="input" placeholder="Nome completo" value={a.nome} onChange={(e) => updateAcomp(i, { nome: e.target.value })} />
                    <input className="input" placeholder="CPF" value={a.cpf ?? ""} onChange={(e) => updateAcomp(i, { cpf: e.target.value })} />
                    <input className="input" placeholder="Telefone" value={a.telefone ?? ""} onChange={(e) => updateAcomp(i, { telefone: e.target.value })} />
                    <input className="input" placeholder="Vínculo / parentesco" value={a.vinculo ?? ""} onChange={(e) => updateAcomp(i, { vinculo: e.target.value })} />
                    <input className="input md:col-span-2" placeholder="Observação" value={a.observacao ?? ""} onChange={(e) => updateAcomp(i, { observacao: e.target.value })} />
                  </div>
                </div>
              ))}
              {acomp.length < 3 && (
                <button type="button" onClick={addAcompanhante} className="inline-flex items-center gap-2 text-sm text-primary hover:underline">
                  <Plus className="h-4 w-4" /> Adicionar acompanhante
                </button>
              )}
            </div>
          )}
        </Section>

        {podeVerVeiculo && <Section title="Veículo (opcional)">
          <Field label="Selecionar veículo cadastrado" full>
            <select className="input" value={form.veiculo_id ?? ""} onChange={(e) => set("veiculo_id", e.target.value || null)}>
              <option value="">— Sem veículo —</option>
              {veiculos.filter((v) => v.ativo).map((v) => (
                <option key={v.id} value={v.id}>{v.nome} · {v.placa} · {v.capacidade} lugares</option>
              ))}
            </select>
            {veiculos.length === 0 && (
              <p className="text-[11px] text-warning mt-1">Nenhum veículo cadastrado. Cadastre em <strong>Veículos</strong>.</p>
            )}
          </Field>
          {veiculo && ocupacao && (
            <div className="md:col-span-2 rounded-lg border bg-muted/30 p-3 space-y-2">
              <div className="flex items-center gap-2 text-xs">
                <Truck className="h-4 w-4 text-primary" />
                <span>Ocupação do veículo em {form.data_viagem.split("-").reverse().join("/")} · este paciente ocupa <strong>{lugaresNecessarios} lugar(es)</strong></span>
                <span className="ml-auto font-mono font-semibold">{ocupacao.ocupados}/{ocupacao.capacidade} · {ocupacao.restantes} vagas</span>
              </div>
              <div className="h-2 rounded-full bg-background overflow-hidden">
                <div className={`h-full ${ocupacao.alerta === "LOTADO" ? "bg-destructive" : ocupacao.alerta === "POUCAS_VAGAS" ? "bg-warning" : "bg-success"}`} style={{ width: `${Math.min(100, (ocupacao.ocupados / ocupacao.capacidade) * 100)}%` }} />
              </div>
              {excede ? (
                <p className="text-xs font-bold text-destructive">🚫 VEÍCULO LOTADO — selecione outro veículo.</p>
              ) : ocupacao.alerta === "POUCAS_VAGAS" ? (
                <p className="text-xs font-bold text-warning">⚠ ATENÇÃO: poucas vagas disponíveis</p>
              ) : null}
            </div>
          )}
        </Section>}




        <Section title="Status e observações">
          <Field label="Status do agendamento">
            <select className="input" value={form.status ?? "Agendado"} onChange={(e) => set("status", e.target.value as never)}>
              {STATUS_LIST.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </Field>
          <Field label="Observações" full>
            <textarea className="input min-h-24" value={form.observacoes ?? ""} onChange={(e) => set("observacoes", e.target.value)} />
          </Field>
        </Section>

        <div className="flex justify-end gap-3 pt-2">
          <button type="button" onClick={() => { setForm(empty); setAcomp([]); setEmerg({ nome:"", telefone:"", vinculo:"" }); }} className="btn-ghost">Limpar</button>
          <button type="submit" disabled={saving} className="btn-primary">
            <Save className="h-4 w-4" /> {saving ? "Salvando…" : "Salvar Agendamento"}
          </button>
        </div>

        <style>{`
          .input { width:100%; height:2.5rem; padding:0 0.75rem; border:1px solid var(--color-border); border-radius:0.5rem; background:var(--color-card); font-size:0.875rem; outline:none; transition:border-color .15s, box-shadow .15s; }
          .input:focus { border-color: var(--color-primary); box-shadow: 0 0 0 3px color-mix(in oklab, var(--color-primary) 18%, transparent); }
          textarea.input { padding:0.5rem 0.75rem; height:auto; }
          .btn-primary { display:inline-flex; align-items:center; gap:0.5rem; height:2.5rem; padding:0 1.25rem; background:var(--color-primary); color:var(--color-primary-foreground); border-radius:0.5rem; font-size:0.875rem; font-weight:600; }
          .btn-primary:hover { opacity:.92; }
          .btn-primary:disabled { opacity:.6; }
          .btn-ghost { display:inline-flex; align-items:center; height:2.5rem; padding:0 1rem; border:1px solid var(--color-border); border-radius:0.5rem; font-size:0.875rem; }
          .btn-ghost:hover { background: var(--color-muted); }
        `}</style>
      </form>
    </>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <fieldset className="rounded-xl border bg-card p-6">
      <legend className="px-2 text-sm font-semibold text-primary">{title}</legend>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4 mt-2">{children}</div>
    </fieldset>
  );
}

function Field({ label, children, required, full }: { label: string; children: React.ReactNode; required?: boolean; full?: boolean }) {
  return (
    <label className={`block ${full ? "md:col-span-2" : ""}`}>
      <span className="block text-xs font-medium text-muted-foreground mb-1.5">
        {label} {required && <span className="text-destructive">*</span>}
      </span>
      {children}
    </label>
  );
}
