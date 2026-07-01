import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { ProgramacaoHemodialiseForm } from "@/components/ProgramacaoHemodialiseForm";
import { PageHeader } from "@/components/AppShell";
import {
  atualizarProgramacaoHemodialise,
  buscarProgramacaoHemodialise,
  inativarProgramacaoHemodialise,
  reativarProgramacaoHemodialise,
} from "@/lib/hemodialise";

export const Route = createFileRoute("/hemodialise/pacientes/$id")({
  head: () => ({ meta: [{ title: "Editar Programação de Hemodiálise" }] }),
  component: EditarProgramacao,
});

function EditarProgramacao() {
  const { id } = Route.useParams();
  const nav = useNavigate();
  const qc = useQueryClient();
  const { data: prog, isLoading } = useQuery({
    queryKey: ["programacao_hemodialise", id],
    queryFn: () => buscarProgramacaoHemodialise(id),
  });

  async function invalidate() {
    await qc.invalidateQueries({ queryKey: ["programacoes_hemodialise"] });
    await qc.invalidateQueries({ queryKey: ["programacao_hemodialise", id] });
  }

  if (isLoading) return <div className="p-10 text-sm text-muted-foreground">Carregando…</div>;
  if (!prog) return <div className="p-10 text-sm text-muted-foreground">Programação não encontrada.</div>;

  return (
    <>
      <PageHeader
        title="Editar Programação"
        description={prog.ativo ? "Programação ativa." : "Programação inativa."}
        actions={
          <div className="flex items-center gap-2">
            {prog.ativo ? (
              <button
                onClick={async () => {
                  if (!confirm("Inativar esta programação? Ela deixará de gerar sessões futuras.")) return;
                  try {
                    await inativarProgramacaoHemodialise(prog.id);
                    toast.success("Programação inativada.");
                    await invalidate();
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : "Erro ao inativar.");
                  }
                }}
                className="h-9 px-3 rounded border text-sm hover:bg-muted"
              >
                Inativar
              </button>
            ) : (
              <button
                onClick={async () => {
                  try {
                    await reativarProgramacaoHemodialise(prog.id);
                    toast.success("Programação reativada.");
                    await invalidate();
                  } catch (err) {
                    toast.error(err instanceof Error ? err.message : "Erro ao reativar.");
                  }
                }}
                className="h-9 px-3 rounded border text-sm hover:bg-muted"
              >
                Reativar
              </button>
            )}
          </div>
        }
      />
      <div className="p-6 max-w-4xl">
        <ProgramacaoHemodialiseForm
          inicial={prog}
          onSubmit={async (dados) => {
            try {
              await atualizarProgramacaoHemodialise(prog.id, dados);
              toast.success("Programação atualizada.");
              await invalidate();
              nav({ to: "/hemodialise/pacientes" });
            } catch (err) {
              toast.error(err instanceof Error ? err.message : "Erro ao salvar.");
            }
          }}
        />
      </div>
    </>
  );
}
