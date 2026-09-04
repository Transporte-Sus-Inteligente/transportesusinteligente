import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Truck, Users, MapPin, CalendarPlus, XCircle } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/AppShell";
import { listarAgendamentosPorTipo, cancelarAgendamento, type Agendamento } from "@/lib/agendamentos";
import { listarVeiculos, lugaresDeAgendamento } from "@/lib/veiculos";
import { agruparViagens, type Viagem } from "@/lib/viagens";
import { useAuth } from "@/lib/auth";
import {
  TIPO_ATENDIMENTO_MUNICIPAL_LABEL,
  isTipoAtendimentoMunicipal,
} from "@/lib/transporte-municipal";
import { formatarDataBR } from "@/lib/exporters";


export const Route = createFileRoute("/municipal/viagens")({
  head: () => ({
    meta: [
      { title: "Viagens Municipais — Barra do Piraí" },
      { name: "description", content: "Viagens internas do transporte municipal." },
    ],
  }),
  component: MunicipalViagens,
});

function MunicipalViagens() {
  const hoje = new Date().toISOString().slice(0, 10);
  const [data, setData] = useState(hoje);

  const { data: rows = [] } = useQuery({
    queryKey: ["agendamentos", "municipal"],
    queryFn: () => listarAgendamentosPorTipo("municipal"),
  });
  const { data: veiculos = [] } = useQuery({ queryKey: ["veiculos"], queryFn: listarVeiculos });

  // Agendamentos municipais SEM veículo (ainda aguardando logística)
  const semVeiculo = rows.filter((r) => r.data_viagem === data && r.status !== "Cancelado" && !r.veiculo_id);

  const { data: viagens = [] } = useQuery({
    queryKey: ["viagens-municipais-agrupadas", data, rows, veiculos],
    queryFn: () => agruparViagens(rows.filter((r) => r.data_viagem === data), veiculos),
    enabled: rows.length > 0 && veiculos.length > 0,
  });

  return (
    <>
      <PageHeader
        title="Viagens Municipais"
        description="Veículos, motoristas, horários, bairros e ocupação do transporte interno."
        actions={
          <div className="flex items-center gap-2">
            <input type="date" value={data} onChange={(e) => setData(e.target.value)} className="h-9 px-3 border rounded text-sm" />
            <Link to="/municipal/novo" search={{ type: 'municipal', paciente: undefined }} className="inline-flex items-center gap-2 h-9 px-3 rounded bg-primary text-primary-foreground text-sm font-semibold">
              <CalendarPlus className="h-4 w-4" /> Nova marcação
            </Link>
          </div>
        }
      />

      <div className="p-8 space-y-4">
        {viagens.length === 0 && semVeiculo.length === 0 && (
          <div className="rounded-xl border bg-card p-10 text-center text-sm text-muted-foreground">
            Sem viagens ou marcações municipais em {formatarDataBR(data)}.
          </div>
        )}

        {viagens.map((v) => <ViagemMunicipalCard key={v.id} v={v} />)}

        {semVeiculo.length > 0 && (
          <div className="rounded-xl border bg-card overflow-hidden">
            <div className="px-5 py-3 border-b bg-muted/30">
              <h3 className="font-semibold text-sm">Aguardando logística ({semVeiculo.length})</h3>
              <p className="text-xs text-muted-foreground">Marcações municipais sem veículo atribuído.</p>
            </div>
            <ul className="divide-y text-sm">
              {semVeiculo.map((p) => (
                <li key={p.id} className="px-5 py-3 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-medium">{p.nome_paciente}</div>
                    <div className="text-xs text-muted-foreground">
                      {p.horario_procedimento.slice(0, 5)} · {p.unidade_destino} ({p.bairro ?? p.municipio_destino})
                      {isTipoAtendimentoMunicipal(p.tipo_atendimento_municipal) && (
                        <> · <span className="inline-flex items-center rounded bg-primary/10 text-primary px-1.5 py-0.5 text-[10px] font-medium uppercase">
                          {TIPO_ATENDIMENTO_MUNICIPAL_LABEL[p.tipo_atendimento_municipal]}
                        </span></>
                      )}
                    </div>
                  </div>
                  <CancelarMarcacaoButton agendamento={p} />
                </li>
              ))}

            </ul>
          </div>
        )}
      </div>
    </>
  );
}

function ViagemMunicipalCard({ v }: { v: Viagem }) {
  const ocup = v.veiculo
    ? { capacidade: v.veiculo.capacidade, ocupados: v.pacientes.reduce((s, p) => s + lugaresDeAgendamento(p), 0) }
    : null;
  const restantes = ocup ? Math.max(0, ocup.capacidade - ocup.ocupados) : null;
  const lotado = ocup ? ocup.ocupados >= ocup.capacidade : false;

  // tipos de atendimento presentes na viagem
  const tipos = new Set<string>();
  const bairros = new Set<string>();
  for (const p of v.pacientes) {
    if (isTipoAtendimentoMunicipal(p.tipo_atendimento_municipal)) tipos.add(p.tipo_atendimento_municipal);
    if (p.bairro) bairros.add(p.bairro);
  }

  return (
    <div className="rounded-xl border bg-card overflow-hidden">
      <div className="px-5 py-3 border-b bg-muted/30 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold flex items-center gap-2">
            <Truck className="h-4 w-4 text-primary" /> {v.veiculo_nome} · <span className="font-mono">{v.veiculo_placa}</span>
          </h3>
          <p className="text-xs text-muted-foreground">
            Saída <strong>{v.horario_saida.slice(0, 5)}</strong> · Retorno <strong>{v.horario_retorno_previsto.slice(0, 5) || "—"}</strong> ·
            {" "}Motorista <strong>{v.motorista_nome || "—"}</strong>
          </p>
          <p className="text-xs text-muted-foreground flex flex-wrap items-center gap-x-3 gap-y-1 mt-0.5">
            <span className="inline-flex items-center gap-1"><MapPin className="h-3 w-3" /> {v.unidade_destino_principal}</span>
            {bairros.size > 0 && <span>Bairros: {[...bairros].join(", ")}</span>}
            {tipos.size > 0 && (
              <span className="flex flex-wrap gap-1">
                {[...tipos].map((t) => (
                  <span key={t} className="inline-flex items-center rounded bg-primary/10 text-primary px-1.5 py-0.5 text-[10px] font-medium uppercase">
                    {TIPO_ATENDIMENTO_MUNICIPAL_LABEL[t as never] ?? t}
                  </span>
                ))}
              </span>
            )}
          </p>
          <p className="text-xs text-muted-foreground flex items-center gap-2 mt-0.5">
            <Users className="h-3 w-3" /> {v.total_pacientes} paciente(s)
            {ocup && (
              <span className={`font-mono ${lotado ? "text-destructive" : restantes! <= 3 ? "text-warning" : "text-success"}`}>
                · {ocup.ocupados}/{ocup.capacidade} vagas ({restantes} restantes)
              </span>
            )}
          </p>
        </div>
      </div>

      <ul className="divide-y text-sm">
        {v.pacientes.map((p) => (
          <li key={p.id} className="px-5 py-2 flex items-center justify-between gap-3">
            <div>
              <div className="font-medium">{p.nome_paciente}</div>
              <div className="text-xs text-muted-foreground">
                {p.horario_procedimento.slice(0, 5)} · {p.unidade_destino}
                {p.bairro ? ` · ${p.bairro}` : ""}
                {isTipoAtendimentoMunicipal(p.tipo_atendimento_municipal) && (
                  <> · {TIPO_ATENDIMENTO_MUNICIPAL_LABEL[p.tipo_atendimento_municipal]}</>
                )}
              </div>
            </div>
            <CancelarMarcacaoButton agendamento={p} />
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Cancelamento reutilizando exatamente o fluxo padrão do sistema
 * (`cancelarAgendamento` → status "Cancelado" + histórico, sem exclusão).
 */
function CancelarMarcacaoButton({ agendamento }: { agendamento: Agendamento }) {
  const { isAprovado, isAdmin, isLogistica, isMarcacao } = useAuth();
  const qc = useQueryClient();
  const [salvando, setSalvando] = useState(false);

  const podeCancelar = isAprovado && (isAdmin || isLogistica || isMarcacao);
  if (!podeCancelar || agendamento.status === "Cancelado") return null;

  async function cancelar() {
    const motivo = window.prompt(
      `Cancelar a marcação de ${agendamento.nome_paciente}?\n\nInforme o motivo (opcional):`,
      "",
    );
    if (motivo === null) return; // usuário desistiu
    setSalvando(true);
    try {
      await cancelarAgendamento(agendamento.id, motivo.trim() || undefined);
      await qc.invalidateQueries({ queryKey: ["agendamentos"] });
      await qc.invalidateQueries({ queryKey: ["viagens-municipais-agrupadas"] });
      toast.success("Marcação cancelada.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível cancelar a marcação.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <button
      type="button"
      onClick={cancelar}
      disabled={salvando}
      className="inline-flex items-center gap-1.5 h-8 px-2.5 rounded border text-xs font-medium text-destructive hover:bg-destructive/10 disabled:opacity-50"
    >
      <XCircle className="h-3.5 w-3.5" /> {salvando ? "Cancelando..." : "Cancelar marcação"}
    </button>
  );
}

