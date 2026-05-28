import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { lovable } from "@/integrations/lovable/index";
import { useAuth } from "@/lib/auth";
import { Heart, LogIn } from "lucide-react";

export const Route = createFileRoute("/login")({
  head: () => ({ meta: [{ title: "Entrar — Transporte de Pacientes" }] }),
  component: LoginPage,
});

function LoginPage() {
  const nav = useNavigate();
  const { session, profile, loading } = useAuth();
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (loading) return;
    if (session && profile?.status === "aprovado" && profile.ativo) nav({ to: "/" });
    else if (session) nav({ to: "/pendente" });
  }, [loading, session, profile, nav]);

  async function entrar(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
    setBusy(false);
    if (error) { toast.error(error.message); return; }
    toast.success("Bem-vindo!");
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
            <h1 className="font-bold text-lg">Transporte de Pacientes</h1>
            <p className="text-xs text-muted-foreground">Secretaria Municipal de Saúde</p>
          </div>
        </div>
        <form onSubmit={entrar} className="space-y-3">
          <label className="block text-sm">
            <span className="block text-xs font-medium text-muted-foreground mb-1">E-mail</span>
            <input type="email" required className="w-full h-10 px-3 rounded-md border bg-background text-sm" value={email} onChange={(e) => setEmail(e.target.value)} />
          </label>
          <label className="block text-sm">
            <span className="block text-xs font-medium text-muted-foreground mb-1">Senha</span>
            <input type="password" required className="w-full h-10 px-3 rounded-md border bg-background text-sm" value={senha} onChange={(e) => setSenha(e.target.value)} />
          </label>
          <button type="submit" disabled={busy} className="w-full h-10 rounded-md bg-primary text-primary-foreground text-sm font-semibold inline-flex items-center justify-center gap-2 disabled:opacity-60">
            <LogIn className="h-4 w-4" /> Entrar
          </button>
        </form>
        <div className="flex items-center gap-2 text-[11px] text-muted-foreground">
          <div className="flex-1 h-px bg-border" /> ou <div className="flex-1 h-px bg-border" />
        </div>
        <button onClick={google} disabled={busy} className="w-full h-10 rounded-md border bg-background text-sm font-medium hover:bg-muted">
          Continuar com Google
        </button>
        <p className="text-xs text-center text-muted-foreground">
          Não tem conta? <Link to="/signup" className="text-primary font-medium hover:underline">Solicitar acesso</Link>
        </p>
      </div>
    </div>
  );
}
