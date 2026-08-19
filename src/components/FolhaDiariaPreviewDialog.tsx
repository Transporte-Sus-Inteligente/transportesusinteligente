
import React, { useState } from "react";
import { type Viagem } from "@/lib/viagens";
import { gerarFolhaDiariaPDF } from "@/lib/folhaDiaria";
import { atualizarDiariaViagem } from "@/lib/diaria";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { FileText, Save, Loader2 } from "lucide-react";

interface Props {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  viagem: Viagem;
}

export function FolhaDiariaPreviewDialog({ open, onOpenChange, viagem }: Props) {
  const qc = useQueryClient();
  const firstPac = viagem.pacientes[0] as any;
  const [possuiDiaria, setPossuiDiaria] = useState(firstPac?.possui_diaria ?? false);
  const [valorDiaria, setValorDiaria] = useState(String(firstPac?.valor_diaria ?? ""));
  const [saving, setSaving] = useState(false);

  const handleSave = async () => {
    try {
      setSaving(true);
      const val = possuiDiaria ? parseFloat(valorDiaria.replace(",", ".")) : null;
      if (possuiDiaria && (val === null || isNaN(val))) {
        toast.error("Informe um valor de diária válido.");
        return;
      }
      await atualizarDiariaViagem(viagem.id, possuiDiaria, val);
      toast.success("Diária atualizada com sucesso.");
      qc.invalidateQueries({ queryKey: ["agendamentos"] });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const handleDownload = async () => {
    const val = possuiDiaria ? parseFloat(valorDiaria.replace(",", ".")) : null;
    const doc = await gerarFolhaDiariaPDF(viagem, val);
    const dataFmt = viagem.data_viagem.split("-").reverse().join("-");
    const placaFmt = (viagem.veiculo_placa || "SEM_PLACA").replace(/-/g, "");
    doc.save(`Folha_Diaria_${dataFmt}_${placaFmt}.pdf`);
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileText className="h-5 w-5 text-primary" />
            Gestão de Diária da Viagem
          </DialogTitle>
        </DialogHeader>

        <div className="py-4 space-y-6">
          <div className="bg-muted/30 p-4 rounded-lg space-y-2 text-sm border">
            <p><strong>Veículo:</strong> {viagem.veiculo_nome} ({viagem.veiculo_placa})</p>
            <p><strong>Motorista:</strong> {viagem.motorista_label}</p>
            <p><strong>Destinos:</strong> {viagem.municipios_destino.join(", ")}</p>
          </div>

          <div className="space-y-4">
            <div className="flex items-center space-x-2">
              <Checkbox 
                id="possui_diaria" 
                checked={possuiDiaria} 
                onCheckedChange={(checked) => setPossuiDiaria(!!checked)} 
              />
              <Label htmlFor="possui_diaria" className="font-semibold cursor-pointer">Possui Diária / Ajuda de Custo</Label>
            </div>

            {possuiDiaria && (
              <div className="space-y-2 animate-in fade-in slide-in-from-top-1 duration-200">
                <Label htmlFor="valor_diaria">Valor da Diária (R$)</Label>
                <Input
                  id="valor_diaria"
                  type="text"
                  placeholder="0,00"
                  value={valorDiaria}
                  onChange={(e) => setValorDiaria(e.target.value)}
                  className="font-mono"
                />
                <p className="text-[10px] text-muted-foreground italic">
                  * O valor será aplicado a todos os pacientes desta viagem para consistência do PDF.
                </p>
              </div>
            )}
          </div>
        </div>

        <DialogFooter className="gap-2">
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            Fechar
          </Button>
          <Button variant="secondary" onClick={handleSave} disabled={saving}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Save className="h-4 w-4 mr-2" />}
            Salvar Dados
          </Button>
          <Button onClick={handleDownload}>
            <FileText className="h-4 w-4 mr-2" />
            Gerar PDF
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
