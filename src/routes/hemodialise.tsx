import { createFileRoute, Outlet } from "@tanstack/react-router";
import { useAuth } from "@/lib/auth";

export const Route = createFileRoute("/hemodialise")({
  head: () => ({
    meta: [
      { title: "Hemodiálise — Transporte" },
      { name: "description", content: "Programações recorrentes de transporte de hemodiálise." },
    ],
  }),
  component: HemodialiseLayout,
});

function HemodialiseLayout() {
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
