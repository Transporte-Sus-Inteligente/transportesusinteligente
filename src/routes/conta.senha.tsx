import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/AppShell";
import { useAuth } from "@/lib/auth";
import { KeyRound, ShieldCheck } from "lucide-react";

export const Route = createFileRoute("/conta/senha")({
  head: () => ({ meta: [{ title: "Alterar senha — Minha conta" }] }),
  component: AlterarSenhaPage,
});

function AlterarSenhaPage() {
  const { session, profile } = useAuth();
  const nav = useNavigate();
  const [atual, setAtual] = useState("");
  const [nova, setNova] = useState("");
  const [conf, setConf] = useState("");
  const [busy, setBusy] = useState(false);

  if (!session) {
    return (
      <div className="p-8">
        <div className="rounded-xl border bg-card p-8 text-center text-sm text-muted-foreground">
          Faça login para alterar sua senha.
        </div>
      </div>
    );
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (nova.length < 8) return toast.error("A nova senha deve ter ao menos 8 caracteres.");
    if (nova !== conf) return toast.error("A confirmação não coincide com a nova senha.");
    if (!profile?.email) return toast.error("Perfil sem e-mail.");

    setBusy(true);
    // Reautentica para confirmar a senha atual
    const { error: signErr } = await supabase.auth.signInWithPassword({
      email: profile.email,
      password: atual,
    });
    if (signErr) {
      setBusy(false);
      return toast.error("Senha atual incorreta.");
    }

    const { error } = await supabase.auth.updateUser({ password: nova });
    setBusy(false);
    if (error) return toast.error(error.message);
    toast.success("Senha atualizada com sucesso.");
    setAtual(""); setNova(""); setConf("");
    nav({ to: "/" });
  }

  return (
    <>
      <PageHeader title="Alterar senha" description="Defina uma nova senha para sua conta." />
      <div className="p-8">
        <form onSubmit={submit} className="max-w-md space-y-4 rounded-xl border bg-card p-6">
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <ShieldCheck className="h-4 w-4" />
            <span>Conta: <strong className="text-foreground">{profile?.email}</strong></span>
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">Senha atual</label>
            <input type="password" value={atual} onChange={(e) => setAtual(e.target.value)} required
              className="w-full h-10 px-3 rounded-md border bg-background text-sm" />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">Nova senha (mín. 8 caracteres)</label>
            <input type="password" value={nova} onChange={(e) => setNova(e.target.value)} required minLength={8}
              className="w-full h-10 px-3 rounded-md border bg-background text-sm" />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium">Confirmar nova senha</label>
            <input type="password" value={conf} onChange={(e) => setConf(e.target.value)} required minLength={8}
              className="w-full h-10 px-3 rounded-md border bg-background text-sm" />
          </div>
          <button type="submit" disabled={busy}
            className="w-full inline-flex items-center justify-center gap-2 h-10 rounded-md bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-50">
            <KeyRound className="h-4 w-4" /> {busy ? "Salvando…" : "Alterar senha"}
          </button>
        </form>
      </div>
    </>
  );
}
