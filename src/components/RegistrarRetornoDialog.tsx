import { useState } from "react";
import { format } from "date-fns";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { registrarRetorno } from "@/lib/historicoOperacional";

export interface RegistrarRetornoDialogProps {
  intercorrenciaId: string;
  onClose: () => void;
  onSaved: () => void;
}

export function RegistrarRetornoDialog({ intercorrenciaId, onClose, onSaved }: RegistrarRetornoDialogProps) {
  const [data, setData] = useState(() => format(new Date(), "yyyy-MM-dd"));
  const [hora, setHora] = useState(() => format(new Date(), "HH:mm"));
  const [observacao, setObservacao] = useState("");
  const [saving, setSaving] = useState(false);

  async function salvar(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      await registrarRetorno(intercorrenciaId, {
        data_retorno: data,
        hora_retorno: hora,
        observacao_retorno: observacao.trim() || null,
      });
      toast.success("Retorno registrado com sucesso.");
      onSaved();
    } catch (error) {
      const detalhe = error instanceof Error ? error.message
        : typeof error === "object" && error !== null && "message" in error ? String(error.message) : "Tente novamente.";
      toast.error(`Erro ao registrar retorno: ${detalhe}`);
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <DialogContent className="z-[60] max-w-md" aria-describedby={undefined}>
        <DialogHeader><DialogTitle>Registrar Retorno</DialogTitle></DialogHeader>
        <form onSubmit={salvar} className="space-y-4">
          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="retorno-data">Data do retorno</Label>
              <Input id="retorno-data" type="date" value={data} onChange={(event) => setData(event.target.value)} required disabled={saving} />
            </div>
            <div className="space-y-2">
              <Label htmlFor="retorno-hora">Hora do retorno</Label>
              <Input id="retorno-hora" type="time" value={hora} onChange={(event) => setHora(event.target.value)} required disabled={saving} />
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="retorno-observacao">Observação do retorno (opcional)</Label>
            <Textarea id="retorno-observacao" value={observacao} onChange={(event) => setObservacao(event.target.value)} disabled={saving} />
          </div>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={saving}>Cancelar</Button>
            <Button type="submit" disabled={saving}>{saving ? "Salvando…" : "Confirmar retorno"}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}