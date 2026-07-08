import { useMemo, useState } from "react";
import { toast } from "sonner";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from "@/components/ui/select";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription,
} from "@/components/ui/dialog";
import {
  upsertTrechoHemodialise,
  verificarConflitoTrechoHemodialise,
  type TrechoView,
} from "@/lib/hemodialiseTrechos";

type VeiculoMini = { id: string; nome: string; placa: string };
type MotoristaMini = { id: string; nome: string };

export type TrechoIdaDialogProps = {
  open: boolean;
  onOpenChange: (v: boolean) => void;
  agendamento: {
    id: string;
    data_viagem: string;
    programacao_hemodialise_id?: string | null;
    nome_paciente: string | null;
  };
  trecho: TrechoView; // pode ser fallback (trecho_id null) ou definido
  veiculos: VeiculoMini[];
  motoristas: MotoristaMini[];
  onSaved: () => void;
};

export function TrechoIdaDialog({
  open, onOpenChange, agendamento, trecho, veiculos, motoristas, onSaved,
}: TrechoIdaDialogProps) {
  const [veiculoId, setVeiculoId] = useState<string>(trecho.veiculo_id ?? "");
  const [motoristaId, setMotoristaId] = useState<string>(trecho.motorista_id ?? "");
  const [horarioSaida, setHorarioSaida] = useState<string>((trecho.horario_saida ?? "").slice(0, 5));
  const [horarioChegada, setHorarioChegada] = useState<string>((trecho.horario_chegada ?? "").slice(0, 5));
  const [observacao, setObservacao] = useState<string>(trecho.observacao ?? "");
  const [conflito, setConflito] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const veiOptions = useMemo(() => veiculos, [veiculos]);
  const motOptions = useMemo(() => motoristas, [motoristas]);

  async function checarConflito(): Promise<string | null> {
    if (!veiculoId || !horarioSaida || !horarioChegada) return null;
    const rows = await verificarConflitoTrechoHemodialise({
      veiculo_id: veiculoId,
      data: agendamento.data_viagem,
      horario_saida: horarioSaida,
      horario_chegada: horarioChegada,
      ignorar_trecho_id: trecho.trecho_id,
    });
    if (rows.length === 0) return null;
    const r = rows[0];
    return `Este veículo já tem trecho de ${r.conflito_tipo_trecho} de hemodiálise entre ${r.conflito_saida.slice(0,5)} e ${r.conflito_chegada.slice(0,5)}. Verifique antes de salvar.`;
  }

  async function salvar(forcar: boolean) {
    setSaving(true);
    try {
      if (!forcar) {
        const c = await checarConflito();
        if (c) {
          setConflito(c);
          setSaving(false);
          return;
        }
      }
      await upsertTrechoHemodialise({
        agendamento_id: agendamento.id,
        programacao_hemodialise_id: agendamento.programacao_hemodialise_id ?? null,
        tipo_trecho: "ida",
        veiculo_id: veiculoId || null,
        motorista_id: motoristaId || null,
        horario_saida: horarioSaida || null,
        horario_chegada: horarioChegada || null,
        observacao: observacao || null,
        status: "definido",
      });
      toast.success("Trecho de ida atualizado.");
      onSaved();
      onOpenChange(false);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao salvar trecho.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-lg">
        <DialogHeader>
          <DialogTitle>Definir ida — {agendamento.nome_paciente}</DialogTitle>
          <DialogDescription>
            Transporte de ida deste dia. A programação recorrente e o retorno não são afetados.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-3 text-sm">
          <div className="grid grid-cols-2 gap-3">
            <div>
              <Label className="text-xs">Veículo (ida)</Label>
              <Select value={veiculoId || "__none__"} onValueChange={(v) => { setVeiculoId(v === "__none__" ? "" : v); setConflito(null); }}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">— sem veículo —</SelectItem>
                  {veiOptions.map((v) => <SelectItem key={v.id} value={v.id}>{v.nome} · {v.placa}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Motorista (ida)</Label>
              <Select value={motoristaId || "__none__"} onValueChange={(v) => setMotoristaId(v === "__none__" ? "" : v)}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">— sem motorista —</SelectItem>
                  {motOptions.map((m) => <SelectItem key={m.id} value={m.id}>{m.nome}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
            <div>
              <Label className="text-xs">Horário de saída</Label>
              <Input type="time" value={horarioSaida} onChange={(e) => { setHorarioSaida(e.target.value); setConflito(null); }} />
            </div>
            <div>
              <Label className="text-xs">Chegada na clínica</Label>
              <Input type="time" value={horarioChegada} onChange={(e) => { setHorarioChegada(e.target.value); setConflito(null); }} />
            </div>
          </div>
          <div>
            <Label className="text-xs">Observação da ida</Label>
            <Textarea rows={2} value={observacao} onChange={(e) => setObservacao(e.target.value)} />
          </div>

          {conflito && (
            <div className="rounded border border-warning/50 bg-warning/10 text-warning-foreground px-3 py-2 text-xs flex gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0" />
              <div>
                <div className="font-medium">Conflito de veículo</div>
                <div className="mt-0.5">{conflito}</div>
              </div>
            </div>
          )}
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={saving}>Fechar</Button>
          {conflito ? (
            <Button variant="destructive" onClick={() => salvar(true)} disabled={saving}>
              {saving ? "Salvando…" : "Salvar mesmo assim"}
            </Button>
          ) : (
            <Button onClick={() => salvar(false)} disabled={saving}>
              {saving ? "Salvando…" : "Salvar ida"}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
