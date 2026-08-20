import React from "react";
import { Button } from "@/components/ui/button";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { type Viagem } from "@/lib/viagens";
import { gerarFolhaSaidaPDF } from "@/lib/folhaSaida";
import { gerarFolhaDiariaPDF, adicionarFolhaDiariaAoDocumento } from "@/lib/folhaDiaria";
import { AlertTriangle, Download, FileText, Users, Truck, Calendar, FileStack } from "lucide-react";
import { formatarDataBR } from "@/lib/exporters";
import { getAcompanhantes } from "@/lib/agendamentos";

interface FolhaSaidaPreviewDialogProps {
  viagem: Viagem;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function FolhaSaidaPreviewDialog({ viagem, open, onOpenChange }: FolhaSaidaPreviewDialogProps) {
  const totalPassageiros = (viagem.pacientes || []).reduce((s, r) => s + 1 + getAcompanhantes(r).length, 0);
  const capacidade = viagem.veiculo?.capacidade ?? 0;
  const excedido = capacidade > 0 && totalPassageiros > capacidade;

  const handleGerar = async () => {
    await gerarFolhaSaidaPDF(viagem);
    onOpenChange(false);
  };

  const handleGerarConjunto = async () => {
    const agendamentoRef = viagem.pacientes?.[0];
    const possuiDiaria = agendamentoRef?.possui_diaria || false;
    const valorDiaria = agendamentoRef?.valor_diaria || null;
    
    let doc = await gerarFolhaSaidaPDF(viagem);
    
    if (possuiDiaria) {
      await adicionarFolhaDiariaAoDocumento(doc, viagem, valorDiaria);
    }
    
    const dataFmt = viagem.data_viagem.split("-").reverse().join("-");
    const placaFmt = (viagem.veiculo_placa || "SEM_PLACA").replace(/-/g, "").toUpperCase();
    const motFmt = (viagem.motorista_nome || "EXTERNO").replace(/\s+/g, "_").toUpperCase();
    
    doc.save(`Folha_Completa_${dataFmt}_${placaFmt}_${motFmt}.pdf`);
    onOpenChange(false);
  };

  return (
    <AlertDialog open={open} onOpenChange={onOpenChange}>
      <AlertDialogContent className="max-w-2xl">
        <AlertDialogHeader>
          <AlertDialogTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-primary" />
            Pré-visualizar Folha de Saída
          </AlertDialogTitle>
          <AlertDialogDescription>
            Confira os dados operacionais da viagem antes de gerar o documento oficial.
          </AlertDialogDescription>
        </AlertDialogHeader>

        <div className="space-y-4 py-4">
          <div className="grid grid-cols-2 gap-4 text-sm">
            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground uppercase">Motorista</label>
              <div className="flex items-center gap-2 font-medium">
                <Users className="h-4 w-4 opacity-70" />
                {viagem.motorista_nome || "MOTORISTA EXTERNO"}
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground uppercase">Veículo / Placa</label>
              <div className="flex items-center gap-2 font-medium">
                <Truck className="h-4 w-4 opacity-70" />
                {viagem.veiculo_nome} · {viagem.veiculo_placa || "—"}
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground uppercase">Data / Saída</label>
              <div className="flex items-center gap-2 font-medium">
                <Calendar className="h-4 w-4 opacity-70" />
                {formatarDataBR(viagem.data_viagem)} às {viagem.horario_saida.slice(0, 5)}
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-xs font-semibold text-muted-foreground uppercase">Passageiros</label>
              <div className={`flex items-center gap-2 font-bold ${excedido ? "text-destructive" : "text-foreground"}`}>
                <Users className="h-4 w-4 opacity-70" />
                {totalPassageiros} / {capacidade || "—"} lugares
              </div>
            </div>
          </div>

          <div className="border rounded-lg overflow-hidden bg-muted/30">
            <div className="bg-muted px-3 py-1.5 text-[10px] font-bold uppercase tracking-wider">
              Destinos principais
            </div>
            <div className="p-3 text-xs space-y-1">
              <div><strong>Unidade:</strong> {viagem.unidade_destino_principal}</div>
              <div><strong>Cidade:</strong> {viagem.municipio_destino_principal}</div>
            </div>
          </div>

          {excedido && (
            <div className="rounded-lg border border-destructive/50 bg-destructive/5 p-3 flex items-start gap-3 text-xs text-destructive">
              <AlertTriangle className="h-5 w-5 shrink-0" />
              <div>
                <strong className="block text-sm mb-1">Capacidade Excedida</strong>
                A viagem possui {totalPassageiros} passageiros, mas o veículo suporta apenas {capacidade}. 
                Confirme se deseja gerar o documento mesmo com a superlotação.
              </div>
            </div>
          )}

          <div className="text-[10px] text-muted-foreground italic px-1">
            * O documento será gerado em formato A4 Paisagem, ocultando dados sensíveis como CPF e CNS conforme protocolo de proteção de dados.
          </div>
        </div>

        <AlertDialogFooter>
          <AlertDialogCancel>Voltar</AlertDialogCancel>
          <Button variant="outline" onClick={handleGerar} className="gap-2">
            <Download className="h-4 w-4" />
            Apenas Saída
          </Button>
          <AlertDialogAction onClick={handleGerarConjunto} className="gap-2 bg-primary">
            <FileStack className="h-4 w-4" />
            Folha Completa {viagem.pacientes?.[0]?.possui_diaria ? "(Saída + Diária)" : "(Apenas Saída)"}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
