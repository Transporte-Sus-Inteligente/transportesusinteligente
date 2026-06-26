import { createFileRoute, Outlet } from "@tanstack/react-router";
import { useAuth } from "@/lib/auth";

export const Route = createFileRoute("/municipal")({
  head: () => ({
    meta: [
      { title: "Transporte Municipal — Barra do Piraí" },
      { name: "description", content: "Módulo de transporte municipal interno de Barra do Piraí." },
    ],
  }),
  component: MunicipalLayout,
});

function MunicipalLayout() {
  const { isAprovado, isAdmin, isLogistica, isMarcacao } = useAuth();
  const podeAcessar = isAprovado && (isAdmin || isLogistica || isMarcacao);
  if (!podeAcessar) {
    return (
      <div className="p-10 text-sm text-muted-foreground">
        Acesso restrito a Administrador, Logística e Marcação.
      </div>
    );
  }
  return <Outlet />;
}
