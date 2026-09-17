import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PageHeader } from "@/components/AppShell";
import { getAcompanhantes, type Agendamento } from "@/lib/agendamentos";
import { formatarDataBR } from "@/lib/exporters";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/agendados-do-dia")({
  head: () => ({
    meta: [{ title: "Agendados do dia" }],
  }),
  component: AgendadosDoDia,
});

type AgendamentoCriado = Agendamento & {
  criado_por_user_id?: string | null;
  criado_por?: string | null;
};

type ProfileLookup = {
  user_id: string;
  nome: string;
};

function inicioDoDiaUTC(data: string) {
  // O banco armazena created_at em UTC; 03:00Z corresponde à meia-noite no Brasil.
  return `${data}T03:00:00.000Z`;
}

function fimDoDiaUTC(data: string) {
  const proximo = new Date(`${data}T12:00:00.000Z`);
  proximo.setUTCDate(proximo.getUTCDate() + 1);
  return `${proximo.toISOString().slice(0, 10)}T02:59:59.999Z`;
}

async function buscarAgendamentosCriadosEm(data: string) {
  const PAGE = 1000;
  const registros: AgendamentoCriado[] = [];

  for (let from = 0; ; from += PAGE) {
    const { data: lote, error } = await supabase
      .from("agendamentos")
      .select("*")
      .gte("created_at", inicioDoDiaUTC(data))
      .lte("created_at", fimDoDiaUTC(data))
      .order("created_at", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + PAGE - 1);

    if (error) throw error;
    registros.push(...((lote ?? []) as AgendamentoCriado[]));
    if ((lote ?? []).length < PAGE) break;
  }

  const userIds = Array.from(
    new Set(
      registros
        .map((r) => r.criado_por_user_id)
        .filter((id): id is string => !!id),
    ),
  );

  const nomes = new Map<string, string>();
  if (userIds.length > 0) {
    const { data: profiles, error } = await supabase
      .from("profiles")
      .select("user_id, nome")
      .in("user_id", userIds);

    if (error) throw error;
    for (const profile of (profiles ?? []) as ProfileLookup[]) {
      nomes.set(profile.user_id, profile.nome);
    }
  }

  return registros.map((registro) => ({
    registro,
    profissional:
      (registro.criado_por_user_id
        ? nomes.get(registro.criado_por_user_id)
        : null) ||
      registro.criado_por ||
      "Não identificado",
  }));
}

function AgendadosDoDia() {
  const hoje = new Date().toLocaleDateString("en-CA");
  const [data, setData] = useState(hoje);

  const { data: resultado = [], isLoading, isError } = useQuery({
    queryKey: ["agendados-do-dia", data],
    queryFn: () => buscarAgendamentosCriadosEm(data),
  });

  return (
    <>
      <PageHeader
        title="Agendados do dia"
        description="Marcações cadastradas na data selecionada."
        actions={
          <div className="flex items-center gap-2">
            <label htmlFor="data-marcacao" className="text-sm text-muted-foreground">
              Data da marcação
            </label>
            <Input
              id="data-marcacao"
              type="date"
              value={data}
              onChange={(event) => setData(event.target.value)}
              className="w-auto"
            />
          </div>
        }
      />

      <main className="p-4 md:p-8">
        {isLoading && (
          <p className="text-sm text-muted-foreground">Carregando marcações…</p>
        )}

        {isError && (
          <p className="text-sm text-destructive">
            Não foi possível carregar as marcações desta data.
          </p>
        )}

        {!isLoading && !isError && resultado.length === 0 && (
          <div className="rounded-xl border bg-card p-8 text-center text-sm text-muted-foreground">
            Nenhuma marcação cadastrada nesta data.
          </div>
        )}

        {!isLoading && !isError && resultado.length > 0 && (
          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full min-w-[900px] text-sm">
              <thead className="bg-muted/50 text-left text-xs text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">Paciente</th>
                  <th className="px-4 py-3">Procedimento</th>
                  <th className="px-4 py-3">Destino / unidade</th>
                  <th className="px-4 py-3">Município</th>
                  <th className="px-4 py-3">Acomp.</th>
                  <th className="px-4 py-3">Agendado por</th>
                  <th className="px-4 py-3">Cadastrado às</th>
                  <th className="px-4 py-3 text-right">Ação</th>
                </tr>
              </thead>
              <tbody>
                {resultado.map(({ registro, profissional }) => {
                  const criadoEm = new Date(registro.created_at);

                  return (
                    <tr key={registro.id} className="border-t align-top">
                      <td className="px-4 py-3 font-semibold">
                        {registro.nome_paciente}
                      </td>
                      <td className="px-4 py-3">
                        {formatarDataBR(registro.data_viagem)} ·{" "}
                        {registro.horario_procedimento.slice(0, 5)}
                      </td>
                      <td className="px-4 py-3">
                        {registro.unidade_destino}
                      </td>
                      <td className="px-4 py-3">
                        {registro.municipio_destino}
                      </td>
                      <td className="px-4 py-3 tabular-nums">
                        {getAcompanhantes(registro).length}
                      </td>
                      <td className="px-4 py-3">{profissional}</td>
                      <td className="px-4 py-3 tabular-nums">
                        {criadoEm.toLocaleTimeString("pt-BR", {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button asChild size="sm" variant="outline">
                          <Link
                            to="/voucher/$id"
                            params={{ id: registro.id }}
                          >
                            <Printer className="h-4 w-4" />
                            Imprimir voucher
                          </Link>
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </main>
    </>
  );
}