import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useEffect } from "react";
import { useAuth } from "@/lib/auth";
import { Hourglass, LogOut } from "lucide-react";

export const Route = createFileRoute("/pendente")({
  head: () => ({ meta: [{ title: "Aguardando aprovação" }] }),
  component: PendentePage,
});

function PendentePage() {
  const { profile, session, isAprovado, signOut, loading } = useAuth();
  const nav = useNavigate();
  useEffect(() => {
    if (loading) return;
    if (!session) nav({ to: "/login" });
    else if (isAprovado) nav({ to: "/" });
  }, [loading, session, isAprovado, nav]);

  return (
    <div className="min-h-screen grid place-items-center bg-background p-6">
      <div className="max-w-md w-full rounded-2xl border bg-card p-8 text-center space-y-4 shadow-sm">
        <div className="mx-auto h-14 w-14 rounded-full bg-warning/15 grid place-items-center">
          <Hourglass className="h-6 w-6 text-warning" />
        </div>
        <h1 className="text-lg font-bold">
          {profile?.status === "negado" ? "Acesso negado" : "Aguardando aprovação"}
        </h1>
        <p className="text-sm text-muted-foreground">
          {profile?.status === "negado"
            ? "Sua solicitação de acesso foi negada. Entre em contato com o administrador."
            : "Seu cadastro está aguardando aprovação do Administrador Geral. Você receberá acesso assim que for aprovado."}
        </p>
        <div className="text-xs text-muted-foreground border-t pt-3">
          Conectado como <strong>{profile?.email}</strong>
        </div>
        <button onClick={() => { void signOut().then(() => nav({ to: "/login" })); }} className="inline-flex items-center gap-2 h-9 px-4 rounded-md border text-sm hover:bg-muted">
          <LogOut className="h-4 w-4" /> Sair
        </button>
      </div>
    </div>
  );
}
