import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { criarAgendamento, STATUS_LIST, type AgendamentoInsert } from "@/lib/agendamentos";
import { PageHeader } from "@/components/AppShell";
import { Save } from "lucide-react";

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
  data_viagem: new Date().toISOString().slice(0, 10),
  horario_procedimento: "08:00",
  horario_saida: "06:00", local_saida: "",
  municipio_destino: "", unidade_destino: "", procedimento: "",
  unidade_solicitante: "", necessita_acompanhante: false,
  nome_acompanhante: "", observacoes: "", status: "Agendado",
};

function NovoAgendamento() {
  const [form, setForm] = useState<AgendamentoInsert>(empty);
  const [saving, setSaving] = useState(false);
  const nav = useNavigate();

  function set<K extends keyof AgendamentoInsert>(k: K, v: AgendamentoInsert[K]) {
    setForm((s) => ({ ...s, [k]: v }));
  }

  async function onSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    try {
      await criarAgendamento(form);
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
          <Field label="Nome do paciente" required>
            <input className="input" required value={form.nome_paciente} onChange={(e) => set("nome_paciente", e.target.value)} />
          </Field>
          <Field label="CNS" required>
            <input className="input" required value={form.cns} onChange={(e) => set("cns", e.target.value)} />
          </Field>
          <Field label="CPF" required>
            <input className="input" required value={form.cpf} onChange={(e) => set("cpf", e.target.value)} />
          </Field>
          <Field label="Telefone" required>
            <input className="input" required value={form.telefone} onChange={(e) => set("telefone", e.target.value)} />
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
          <Field label="Unidade solicitante" required>
            <input className="input" required value={form.unidade_solicitante} onChange={(e) => set("unidade_solicitante", e.target.value)} />
          </Field>
          <Field label="Horário de saída do transporte" required>
            <input type="time" className="input" required value={form.horario_saida ?? ""} onChange={(e) => set("horario_saida", e.target.value)} />
          </Field>
          <Field label="Local de saída do transporte" required full>
            <input className="input" required value={form.local_saida ?? ""} onChange={(e) => set("local_saida", e.target.value)} placeholder="Ex.: Garagem da Secretaria de Saúde" />
          </Field>
        </Section>

        <Section title="Acompanhante e observações">
          <Field label="Necessita acompanhante?">
            <div className="flex items-center gap-4 h-10">
              <label className="flex items-center gap-2 text-sm">
                <input type="radio" checked={form.necessita_acompanhante === true} onChange={() => set("necessita_acompanhante", true)} />
                Sim
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input type="radio" checked={form.necessita_acompanhante === false} onChange={() => set("necessita_acompanhante", false)} />
                Não
              </label>
            </div>
          </Field>
          <Field label="Nome do acompanhante">
            <input className="input" value={form.nome_acompanhante ?? ""} disabled={!form.necessita_acompanhante}
              onChange={(e) => set("nome_acompanhante", e.target.value)} />
          </Field>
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
          <button type="button" onClick={() => setForm(empty)} className="btn-ghost">Limpar</button>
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
