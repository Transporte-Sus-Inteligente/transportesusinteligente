import { createFileRoute, Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { listarAgendamentos } from "@/lib/agendamentos";
import { listarVeiculos } from "@/lib/veiculos";
import { agruparViagens, type Viagem } from "@/lib/viagens";
import { PageHeader } from "@/components/AppShell";
import { Truck, FileText } from "lucide-react";
import { formatarDataBR } from "@/lib/exporters";
import { useAuth } from "@/lib/auth";

export const Route = createFileRoute("/viagens/")({
  head: () => ({
    meta: [
      { title: "Viagens — Transporte de Pacientes" },
      { name: "description", content: "Relatório por viagem: agrupa pacientes por veículo, motorista e horário de saída." },
    ],
  }),
  component: ViagensPage,
});

function ViagensPage() {
  const { isAdmin, isLogistica } = useAuth();
  if (!(isAdmin || isLogistica)) {
    return <div className="p-10 text-sm text-muted-foreground">Acesso restrito à Logística/Administrador.</div>;
  }

  const hoje = new Date().toISOString().slice(0, 10);
  const [data, setData] = useState(hoje);
  const [filtroVeiculo, setFiltroVeiculo] = useState("");
  const [filtroMotorista, setFiltroMotorista] = useState("");
  const [filtroUnidade, setFiltroUnidade] = useState("");
  const [filtroPaciente, setFiltroPaciente] = useState("");

  const { data: rows = [] } = useQuery({ queryKey: ["agendamentos"], queryFn: listarAgendamentos });
  const { data: veiculos = [] } = useQuery({ queryKey: ["veiculos"], queryFn: listarVeiculos });

  const viagens = useMemo(() => {
    const noDia = rows.filter((r) => r.data_viagem === data);
    return agruparViagens(noDia, veiculos);
  }, [rows, veiculos, data]);

  const filtradas = viagens.filter((v) => {
    if (filtroVeiculo && !`${v.veiculo_nome} ${v.veiculo_placa}`.toLowerCase().includes(filtroVeiculo.toLowerCase())) return false;
    if (filtroMotorista && !(v.motorista_nome ?? "").toLowerCase().includes(filtroMotorista.toLowerCase())) return false;
    if (filtroUnidade && !v.pacientes.some((p) => p.unidade_destino.toLowerCase().includes(filtroUnidade.toLowerCase()))) return false;
    if (filtroPaciente && !v.pacientes.some((p) => p.nome_paciente.toLowerCase().includes(filtroPaciente.toLowerCase()))) return false;
    return true;
  });

  return (
    <>
      <PageHeader
        title="Relatórios por Viagem"
        description="Cada viagem é uma combinação única de data + veículo + motorista + horário de saída."
        actions={
          <input type="date" value={data} onChange={(e) => setData(e.target.value)} className="h-9 px-3 border rounded text-sm" />
        }
      />
      <div className="p-8 space-y-4">
        <div className="rounded-xl border bg-card p-3 grid grid-cols-1 md:grid-cols-4 gap-2">
          <input placeholder="Veículo / placa" value={filtroVeiculo} onChange={(e) => setFiltroVeiculo(e.target.value)} className="filter" />
          <input placeholder="Motorista" value={filtroMotorista} onChange={(e) => setFiltroMotorista(e.target.value)} className="filter" />
          <input placeholder="Unidade de destino" value={filtroUnidade} onChange={(e) => setFiltroUnidade(e.target.value)} className="filter" />
          <input placeholder="Paciente" value={filtroPaciente} onChange={(e) => setFiltroPaciente(e.target.value)} className="filter" />
        </div>

        {filtradas.length === 0 && (
          <div className="rounded-xl border bg-card p-10 text-center text-sm text-muted-foreground">
            Nenhuma viagem com veículo, motorista e horário de saída definidos em {formatarDataBR(data)}.
          </div>
        )}

        <div className="space-y-3">
          {filtradas.map((v) => <ViagemCard key={v.id} v={v} />)}
        </div>

        <style>{`.filter { height:2.25rem; padding:0 0.625rem; border:1px solid var(--color-border); border-radius:0.375rem; font-size:0.8125rem; background:var(--color-background); outline:none; }`}</style>
      </div>
    </>
  );
}

function ViagemCard({ v }: { v: Viagem }) {
  return (
    <div className="rounded-xl border bg-card overflow-hidden">
      <div className="px-5 py-3 border-b bg-muted/30 flex items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold flex items-center gap-2"><Truck className="h-4 w-4 text-primary" /> {v.veiculo_nome} · <span className="font-mono">{v.veiculo_placa}</span></h3>
          <p className="text-xs text-muted-foreground">
            Saída <strong>{v.horario_saida.slice(0, 5)}</strong> · Motorista <strong>{v.motorista_nome || "—"}</strong> · Destino: {v.unidade_destino_principal} ({v.municipio_destino_principal})
          </p>
          <p className="text-xs text-muted-foreground">{v.total_pacientes} paciente(s) · {v.total_acompanhantes_solicitados} acompanhante(s) solicitado(s)</p>
        </div>
        <Link
          to="/viagens/$data/$veiculoId"
          params={{ data: v.data_viagem, veiculoId: v.veiculo_id }}
          search={{ motorista: v.motorista_ref ?? "", saida: v.horario_saida, retorno: v.horario_retorno_previsto }}
          className="inline-flex items-center gap-1.5 h-9 px-3 rounded bg-primary text-primary-foreground text-xs"
        >
          <FileText className="h-3.5 w-3.5" /> Gerar relatório da viagem
        </Link>
      </div>
    </div>
  );
}
