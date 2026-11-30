import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Calendar, FileText } from "lucide-react";
import { toast } from "sonner";
import { chaveAgendamentosPeriodo, listarAgendamentosNoPeriodo } from "@/lib/agendamentosPeriodo";
import { listarMotoristas } from "@/lib/motoristas";
import { listarVeiculos } from "@/lib/veiculos";
import {
  agruparDiariasMotoristas,
  gerarFolhaDiariaMotorista,
  gerarFolhasDiariasMotoristas,
  type DiariaMotorista,
} from "@/lib/diariasMotoristas";
import { PageHeader } from "@/components/AppShell";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export const Route = createFileRoute("/diarias")({
  head: () => ({
    meta: [
      { title: "Diárias — Transporte de Pacientes" },
      { name: "description", content: "Preparação das diárias dos motoristas." },
      { property: "og:title", content: "Diárias — Transporte de Pacientes" },
      { property: "og:description", content: "Preparação das diárias dos motoristas." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: DiariasPage,
});

function amanhaISO() {
  const data = new Date();
  data.setDate(data.getDate() + 1);
  return `${data.getFullYear()}-${String(data.getMonth() + 1).padStart(2, "0")}-${String(data.getDate()).padStart(2, "0")}`;
}

function moedaParaNumero(valor: string) {
  const limpo = valor.replace(/[^\d,.-]/g, "").replace(/\./g, "").replace(",", ".");
  const numero = Number(limpo);
  return Number.isFinite(numero) ? numero : 0;
}

function DiariasPage() {
  const [data, setData] = useState(amanhaISO);
  const [preferencias, setPreferencias] = useState<Record<string, { sim: boolean; valor: string }>>(() => {
    try {
      return JSON.parse(localStorage.getItem("diarias-motoristas") ?? "{}");
    } catch {
      return {};
    }
  });

  const { data: agendamentos = [], isLoading } = useQuery({
    queryKey: chaveAgendamentosPeriodo("diarias", data, data, "intermunicipal"),
    queryFn: () => listarAgendamentosNoPeriodo(data, data, "intermunicipal"),
  });
  const { data: motoristas = [] } = useQuery({
    queryKey: ["motoristas"],
    queryFn: listarMotoristas,
  });
  const { data: veiculos = [] } = useQuery({
    queryKey: ["veiculos"],
    queryFn: listarVeiculos,
  });

  const diarias = useMemo(
    () => agruparDiariasMotoristas(agendamentos, motoristas, veiculos, data),
    [agendamentos, motoristas, veiculos, data],
  );

  function salvarPreferencias(next: typeof preferencias) {
    setPreferencias(next);
    localStorage.setItem("diarias-motoristas", JSON.stringify(next));
  }

  function atualizar(chave: string, patch: Partial<{ sim: boolean; valor: string }>) {
    salvarPreferencias({
      ...preferencias,
      [chave]: {
        sim: preferencias[chave]?.sim ?? false,
        valor: preferencias[chave]?.valor ?? "",
        ...patch,
      },
    });
  }

  const selecionadas = diarias
    .map((diaria) => ({
      diaria: {
        ...diaria,
        valor: moedaParaNumero(preferencias[diaria.chave]?.valor ?? ""),
      },
      valor: moedaParaNumero(preferencias[diaria.chave]?.valor ?? ""),
    }))
    .filter(({ diaria }) => preferencias[diaria.chave]?.sim && diaria.valor > 0);

  return (
    <>
      <PageHeader
        title="Diárias"
        description="Prepare as diárias dos motoristas com viagem programada para a data selecionada."
        actions={
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-muted-foreground" />
            <Input
              type="date"
              value={data}
              onChange={(event) => setData(event.target.value)}
              className="w-auto"
              aria-label="Data das diárias"
            />
          </div>
        }
      />

      <div className="p-4 md:p-8 space-y-6">
        <div className="rounded-xl border bg-card p-4 flex flex-wrap items-end justify-between gap-4">
          <div>
            <Label htmlFor="data-diarias">Data da viagem</Label>
            <p id="data-diarias" className="mt-1 text-sm font-semibold">
              {new Date(`${data}T12:00:00`).toLocaleDateString("pt-BR")}
            </p>
          </div>
          <Button
            disabled={selecionadas.length === 0}
            onClick={() => gerarFolhasDiariasMotoristas(selecionadas)}
            className="gap-2"
          >
            <FileText className="h-4 w-4" />
            Gerar todas as diárias ({selecionadas.length})
          </Button>
        </div>

        {isLoading ? (
          <div className="rounded-xl border bg-card p-8 text-center text-sm text-muted-foreground">
            Carregando viagens…
          </div>
        ) : diarias.length === 0 ? (
          <div className="rounded-xl border border-dashed bg-card p-10 text-center text-sm text-muted-foreground">
            Nenhum motorista nominal com viagem e veículo na data selecionada.
          </div>
        ) : (
          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full min-w-[920px] text-sm">
              <thead className="border-b bg-muted/40">
                <tr className="text-left text-xs uppercase tracking-wide text-muted-foreground">
                  <th className="px-4 py-3">Motorista</th>
                  <th className="px-4 py-3">Matrícula</th>
                  <th className="px-4 py-3">Veículo</th>
                  <th className="px-4 py-3">Placa</th>
                  <th className="px-4 py-3">Município(s) / destino(s)</th>
                  <th className="px-4 py-3">Diária?</th>
                  <th className="px-4 py-3">Valor da diária</th>
                  <th className="px-4 py-3 text-right">Ação</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {diarias.map((diaria) => {
                  const preferencia = preferencias[diaria.chave] ?? { sim: false, valor: "" };
                  return (
                    <tr key={diaria.chave} className="align-middle">
                      <td className="px-4 py-3 font-semibold">{diaria.motoristaNome}</td>
                      <td className="px-4 py-3">{diaria.matricula || "—"}</td>
                      <td className="px-4 py-3">{diaria.veiculoNome}</td>
                      <td className="px-4 py-3 font-mono">{diaria.placa}</td>
                      <td className="px-4 py-3">
                        <div className="max-w-[280px] space-y-0.5">
                          {diaria.destinos.map((destino) => <div key={destino}>{destino}</div>)}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <select
                          className="h-9 rounded-md border border-input bg-background px-3 text-sm"
                          value={preferencia.sim ? "Sim" : "Não"}
                          onChange={(event) => {
                            const sim = event.target.value === "Sim";
                            atualizar(diaria.chave, { sim });
                          }}
                          aria-label={`Diária para ${diaria.motoristaNome}`}
                        >
                          <option>Não</option>
                          <option>Sim</option>
                        </select>
                      </td>
                      <td className="px-4 py-3">
                        <Input
                          type="text"
                          inputMode="decimal"
                          placeholder="R$ 0,00"
                          value={preferencia.valor}
                          disabled={!preferencia.sim}
                          onChange={(event) => atualizar(diaria.chave, { valor: event.target.value })}
                          className="w-32"
                          aria-label={`Valor da diária para ${diaria.motoristaNome}`}
                        />
                      </td>
                      <td className="px-4 py-3 text-right">
                        <Button
                          variant="outline"
                          size="sm"
                          disabled={!preferencia.sim || moedaParaNumero(preferencia.valor) <= 0}
                          onClick={() => {
                            const valor = moedaParaNumero(preferencia.valor);
                            if (valor <= 0) {
                              toast.error("Informe um valor de diária maior que zero.");
                              return;
                            }
                            gerarFolhaDiariaMotorista(
                              { ...diaria, valor },
                              valor,
                            );
                          }}
                          className="gap-2"
                        >
                          <FileText className="h-4 w-4" />
                          Gerar PDF
                        </Button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </>
  );
}