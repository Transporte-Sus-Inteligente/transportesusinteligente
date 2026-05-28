import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import { Heart, UserPlus } from "lucide-react";

export const Route = createFileRoute("/signup")({
  head: () => ({ meta: [{ title: "Solicitar acesso — Transporte de Pacientes" }] }),
  component: SignupPage,
});

function SignupPage() {
  const nav = useNavigate();
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [busy, setBusy] = useState(false);

  async function cadastrar(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.auth.signUp({
      email, password: senha,
      options: { data: { nome }, emailRedirectTo: window.location.origin },
    });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success("Solicitação enviada! Aguarde aprovação do administrador.");
    nav({ to: "/pendente" });
  }

  async function google() {
    setBusy(true);
    const r = await lovable.auth.signInWithOAuth("google", { redirect_uri: window.location.origin });
    if (r.error) { toast.error(r.error.message ?? "Falha no Google"); setBusy(false); }
  }

  return (
    <div className="min-h-screen grid place-items-center bg-background p-6">
      <div className="w-full max-w-md rounded-2xl border bg-card shadow-sm p-8 space-y-5">
        <div className="flex items-center gap-3">
          <div className="h-10 w-10 rounded-lg bg-accent grid place-items-center"><Heart className="h-5 w-5 text-accent-foreground" /></div>
          <div>
            <h1 className="font-bold text-lg">Solicitar acesso</h1>
            <p className="text-xs text-muted-foreground">Aguardará aprovação do administrador</p>
          </div>
        </div>
        <form onSubmit={cadastrar} className="space-y-3">
          <Lbl label="Nome completo"><input required className="i" value={nome} onChange={(e) => setNome(e.target.value)} /></Lbl>
          <Lbl label="E-mail"><input type="email" required className="i" value={email} onChange={(e) => setEmail(e.target.value)} /></Lbl>
          <Lbl label="Senha"><input type="password" required minLength={6} className="i" value={senha} onChange={(e) => setSenha(e.target.value)} /></Lbl>
          <button type="submit" disabled={busy} className="w-full h-10 rounded-md bg-primary text-primary-foreground text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60">
            <UserPlus className="h-4 w-4" /> Solicitar
          </button>
        </form>
        <div className="flex items-center gap-2 text-[11px] text-muted-foreground"><div className="flex-1 h-px bg-border" /> ou <div className="flex-1 h-px bg-border" /></div>
        <button onClick={google} disabled={busy} className="w-full h-10 rounded-md border bg-background text-sm font-medium hover:bg-muted">Continuar com Google</button>
        <p className="text-xs text-center text-muted-foreground">Já tem conta? <Link to="/login" className="text-primary font-medium hover:underline">Entrar</Link></p>
        <style>{`.i{width:100%;height:2.5rem;padding:0 .75rem;border:1px solid var(--color-border);border-radius:.375rem;background:var(--color-background);font-size:.875rem;outline:none}`}</style>
      </div>
    </div>
  );
}

function Lbl({ label, children }: { label: string; children: React.ReactNode }) {
  return (<label className="block"><span className="block text-xs font-medium text-muted-foreground mb-1">{label}</span>{children}</label>);
}
