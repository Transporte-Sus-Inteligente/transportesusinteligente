import React, { useState, useEffect } from "react";
import { type Viagem } from "@/lib/viagens";
import { gerarFolhaDiariaPDF } from "@/lib/folhaDiaria";
import { atualizarDiariaViagem } from "@/lib/diaria.functions";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { useAuth } from "@/lib/auth";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
  DialogDescription,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { FileText, Save, Loader2, Download, AlertCircle } from "lucide-react";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  viagem: Viagem;
}

export function FolhaDiariaPreviewDialog({ open, onOpenChange, viagem }: Props) {
  const qc = useQueryClient();
  const { user } = useAuth();
  
  const agendamentoReferencia = viagem.pacientes?.[0];
  
  const [possuiDiaria, setPossuiDiaria] = useState(agendamentoReferencia?.possui_diaria || false);
  const [valorDiaria, setValorDiaria] = useState<string>(
    agendamentoReferencia?.valor_diaria?.toString() || ""
  );
  const [kmInicial, setKmInicial] = useState<string>(agendamentoReferencia?.km_inicial?.toString() || "");
  const [kmFinal, setKmFinal] = useState<string>(agendamentoReferencia?.km_final?.toString() || "");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (open && agendamentoReferencia) {
      setPossuiDiaria(agendamentoReferencia.possui_diaria || false);
      setValorDiaria(agendamentoReferencia.valor_diaria?.toString() || "");
      setKmInicial(agendamentoReferencia.km_inicial?.toString() || "");
      setKmFinal(agendamentoReferencia.km_final?.toString() || "");
    }
  }, [open, agendamentoReferencia]);

  const handleSave = async () => {
    if (!viagem.pacientes?.length) return;
    
    setSaving(true);
    try {
      const ids = viagem.pacientes.map(p => p.id);
      const valorNum = valorDiaria ? parseFloat(valorDiaria.replace(",", ".")) : null;
      const kmIniNum = kmInicial ? parseFloat(kmInicial.replace(",", ".")) : null;
      const kmFinNum = kmFinal ? parseFloat(kmFinal.replace(",", ".")) : null;

      if (possuiDiaria && (valorNum === null || valorNum <= 0)) {
        toast.error("O valor da diária deve ser maior que zero.");
        setSaving(false);
        return;
      }
      
      await atualizarDiariaViagem({
        ids,
        possuiDiaria,
        valorDiaria: valorNum,
        kmInicial: kmIniNum,
        kmFinal: kmFinNum,
        usuario: user?.email || "admin"
      } as any);
      
      await qc.invalidateQueries({ queryKey: ["agendamentos"] });
      toast.success("Diária atualizada com sucesso!");
    } catch (error) {
      console.error(error);
      toast.error("Erro ao salvar diária.");
    } finally {
      setSaving(false);
    }
  };

  const handleDownload = async () => {
    try {
      const valorNum = valorDiaria ? parseFloat(valorDiaria.replace(",", ".")) : null;
      const kmIniNum = kmInicial ? parseFloat(kmInicial.replace(",", ".")) : null;
      const kmFinNum = kmFinal ? parseFloat(kmFinal.replace(",", ".")) : null;
      
      const doc = await gerarFolhaDiariaPDF(viagem, valorNum, { inicial: kmIniNum, final: kmFinNum });
      doc.save(`Folha_Diaria_${viagem.motorista_nome || "Externo"}_${viagem.data_viagem}.pdf`);
      onOpenChange(false);
    } catch (error) {
      console.error(error);
      toast.error("Erro ao gerar PDF.");
    }
  };

  const isPlantao = viagem.motorista_nome === "PLANTÃO";

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-primary" />
            Configurar Diária da Viagem
          </DialogTitle>
          <DialogDescription>
            Gerencie o pagamento de diária ou ajuda de custo para esta viagem.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-6 py-4">
          <div className="rounded-lg border bg-muted/20 p-3 text-xs space-y-1">
            <p><strong>Motorista:</strong> {viagem.motorista_nome} {viagem.motorista_matricula ? `(Mat: ${viagem.motorista_matricula})` : ""}</p>
            <p><strong>Veículo:</strong> {viagem.veiculo_nome} ({viagem.veiculo_placa})</p>
            <p><strong>Destino:</strong> {viagem.municipio_destino_principal} - {viagem.unidade_destino_principal}</p>
            <p><strong>Horários:</strong> Saída {viagem.horario_saida.slice(0, 5)} | Retorno {viagem.horario_retorno_previsto.slice(0, 5)}</p>
          </div>

          {isPlantao && (
            <div className="flex items-center gap-2 p-3 bg-amber-50 text-amber-800 rounded-lg text-sm border border-amber-200">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>Motoristas em modo <strong>PLANTÃO</strong> geralmente não recebem diária avulsa por viagem.</span>
            </div>
          )}

          <div className="flex items-start space-x-3 space-y-0">
            <Checkbox 
              id="possui_diaria" 
              checked={possuiDiaria} 
              onCheckedChange={(checked) => setPossuiDiaria(!!checked)}
            />
            <div className="grid gap-1.5 leading-none">
              <Label htmlFor="possui_diaria" className="font-semibold cursor-pointer">
                Habilitar Diária / Ajuda de Custo
              </Label>
              <p className="text-xs text-muted-foreground">
                Marque para incluir este motorista na lista de pagamentos do dia.
              </p>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="valor_diaria">Valor da Diária (R$)</Label>
            <Input
              id="valor_diaria"
              type="text"
              placeholder="Ex: 50,00"
              value={valorDiaria}
              onChange={(e) => setValorDiaria(e.target.value)}
              disabled={!possuiDiaria}
            />
          </div>

          <div className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="km_inicial">KM Inicial</Label>
                <Input
                  id="km_inicial"
                  type="text"
                  placeholder="Ex: 10500,5"
                  value={kmInicial}
                  onChange={(e) => setKmInicial(e.target.value)}
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="km_final">KM Final</Label>
                <Input
                  id="km_final"
                  type="text"
                  placeholder="Ex: 10650,2"
                  value={kmFinal}
                  onChange={(e) => setKmFinal(e.target.value)}
                />
              </div>
            </div>
            
            {kmInicial && kmFinal && (
              <div className="bg-primary/5 border border-primary/20 rounded p-2 text-center">
                <p className="text-xs text-muted-foreground uppercase tracking-wider font-semibold">Distância Percorrida</p>
                <p className="text-lg font-bold text-primary">
                  {(parseFloat(kmFinal.replace(",", ".")) - parseFloat(kmInicial.replace(",", "."))).toFixed(1).replace(".", ",")} KM
                </p>
              </div>
            )}
          </div>
        </div>

        <DialogFooter className="gap-2 sm:gap-0">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Voltar
          </Button>
          <Button onClick={handleSave} disabled={saving} className="gap-2">
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
            Salvar
          </Button>
          <Button onClick={handleDownload} className="gap-2 bg-primary">
            <Download className="h-4 w-4" />
            PDF Diária
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
