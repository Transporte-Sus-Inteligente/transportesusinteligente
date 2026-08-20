import { createFileRoute } from "@tanstack/react-router";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Truck, Calendar, Users, Printer, FileText } from "lucide-react";
import { PageHeader } from "@/components/AppShell";
import { listarAgendamentos } from "@/lib/agendamentos";
import { agruparViagens, type Viagem } from "@/lib/viagens";
import { listarVeiculos } from "@/lib/veiculos";
import { useState, useMemo } from "react";
import { FolhaSaidaPreviewDialog } from "@/components/FolhaSaidaPreviewDialog";
import { formatarDataBR } from "@/lib/exporters";

export const Route = createFileRoute("/relatorios/viagens" as any)({
  component: RelatoriosViagens,
});

function RelatoriosViagens() {
  const qc = useQueryClient();
  const [viagemSelecionada, setViagemSelecionada] = useState<Viagem | null>(null);
  const [folhaSaidaOpen, setFolhaSaidaOpen] = useState(false);
  const [dataFiltro, setDataFiltro] = useState(new Date().toISOString().slice(0, 10));

  const { data: rows = [], isLoading } = useQueryClient().getQueryData(["agendamentos"]) 
    ? { data: useQueryClient().getQueryData(["agendamentos"]) as any[], isLoading: false }
    : { data: [], isLoading: true };

  const viagens = useMemo(() => {
    // Idealmente usaríamos TanStack Query aqui, mas para o dashboard/base já temos cache
    return []; 
  }, [rows]);

  return (
    <>
      <PageHeader 
        title="Relatórios por Viagem" 
        description="Emissão de Folha de Saída e Requerimento de Diárias"
      />
      <div className="p-8">
        <p className="text-muted-foreground">Use a tela <a href="/base" className="text-primary underline">Base de Dados</a> para selecionar agendamentos e gerar os documentos por viagem.</p>
      </div>
    </>
  );
}
