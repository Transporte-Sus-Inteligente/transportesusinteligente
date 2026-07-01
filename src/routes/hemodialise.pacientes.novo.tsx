import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { toast } from "sonner";
import { ProgramacaoHemodialiseForm } from "@/components/ProgramacaoHemodialiseForm";
import { PageHeader } from "@/components/AppShell";
import { criarProgramacaoHemodialise } from "@/lib/hemodialise";

export const Route = createFileRoute("/hemodialise/pacientes/novo")({
  head: () => ({ meta: [{ title: "Nova Programação de Hemodiálise" }] }),
  component: NovaProgramacao,
});

function NovaProgramacao() {
  const nav = useNavigate();
  return (
    <>
      <PageHeader title="Nova Programação de Hemodiálise" description="Cadastro de programa recorrente do paciente." />
      <div className="p-6 max-w-4xl">
        <ProgramacaoHemodialiseForm
          onSubmit={async (dados) => {
            try {
              await criarProgramacaoHemodialise(dados);
              toast.success("Programação cadastrada.");
              nav({ to: "/hemodialise/pacientes" });
            } catch (err) {
              toast.error(err instanceof Error ? err.message : "Erro ao salvar programação.");
            }
          }}
        />
      </div>
    </>
  );
}
