import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, Clock, X } from "lucide-react";
import {
  atualizarHorariosDaViagem,
  detectarConflitoEdicaoViagem,
  type Agendamento,
} from "@/lib/agendamentos";
import { usaMotoristaExterno } from "@/lib/veiculos";
import { formatarDataBR } from "@/lib/exporters";
import type { Viagem } from "@/lib/viagens";

export interface EditarHorariosViagemDialogProps {
  viagem: Viagem;
  rows: Agendamento[];
  onClose: () => void;
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export function EditarHorariosViagemDialog({ viagem, rows, onClose }: EditarHorariosViagemDialogProps) {
  const qc = useQueryClient();
  const [saida, setSaida] = useState((viagem.horario_saida ?? "").slice(0, 5));
  const [retorno, setRetorno] = useState((viagem.horario_retorno_previsto ?? "").slice(0, 5));
  const [semRetorno, setSemRetorno] = useState(!viagem.horario_retorno_previsto);
  const [confirmando, setConfirmando] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [conflito, setConflito] = useState<string | null>(null);

  const ids = viagem.pacientes.map((p) => p.id);
  const externo = usaMotoristaExterno(viagem.veiculo?.tipo);

  function validar(): boolean {
    setConflito(null);
    if (!HHMM.test(saida)) {
      toast.error("Informe o horário de saída no formato HH:mm.");
      return false;
    }
    if (!semRetorno && !HHMM.test(retorno)) {
      toast.error("Informe o horário de retorno no formato HH:mm.");
      return false;
    }
    if (!semRetorno && retorno <= saida) {
      toast.error("O horário de retorno não pode ser anterior ao horário de saída.");
      return false;
    }
    const c = detectarConflitoEdicaoViagem({
      data: viagem.data_viagem,
      veiculo_id: viagem.veiculo_id,
      motorista_id: viagem.motorista_ref?.startsWith("id:") ? viagem.motorista_ref.slice(3) : null,
      validarMotorista: !externo,
      saida,
      retorno: semRetorno ? null : retorno,
      idsDaViagem: ids,
      agendamentos: rows,
    });
    if (c) {
      setConflito(
        c.tipo === "veiculo"
          ? `Conflito de utilização do veículo: este veículo já possui outra viagem entre ${c.saida.slice(0, 5)} e ${c.retorno.slice(0, 5)}.`
          : `Conflito de motorista: este motorista já possui outra viagem entre ${c.saida.slice(0, 5)} e ${c.retorno.slice(0, 5)}.`,
      );
      return false;
    }
    return true;
  }

  async function salvar() {
    if (!validar()) return;
    setSalvando(true);
    try {
      const n = await atualizarHorariosDaViagem(ids, {
        horario_saida: saida,
        horario_retorno_previsto: semRetorno ? null : retorno,
      });
      await qc.invalidateQueries({ queryKey: ["agendamentos"] });
      toast.success(`Horários atualizados em ${n} agendamento(s) desta viagem.`);
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao atualizar horários.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 grid place-items-center p-4" onClick={onClose}>
      <div className="bg-card rounded-xl shadow-xl w-full max-w-md" onClick={(e) => e.stopPropagation()}>
        <header className="px-5 py-4 border-b flex items-start justify-between gap-3">
          <div>
            <h2 className="font-semibold flex items-center gap-2">
              <Clock className="h-4 w-4 text-primary" /> Editar horários da viagem
            </h2>
            <p className="text-xs text-muted-foreground mt-1">
              Data <strong>{formatarDataBR(viagem.data_viagem)}</strong> · Veículo{" "}
              <strong>{viagem.veiculo_nome}</strong> · Destino{" "}
              <strong>{viagem.municipio_destino_principal}</strong>
            </p>
            <p className="text-xs text-muted-foreground">
              Não altera o horário de atendimento dos pacientes.
            </p>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-muted rounded"><X className="h-4 w-4" /></button>
        </header>

        {confirmando ? (
          <div className="p-5 space-y-2 text-sm">
            <p>Esta viagem possui <strong>{ids.length} paciente(s)</strong> associado(s).</p>
            <p className="text-muted-foreground text-xs">
              A alteração de horário será aplicada à viagem inteira. Nenhum paciente será retirado
              e nenhum horário de atendimento será alterado.
            </p>
          </div>
        ) : (
          <div className="p-5 space-y-3 text-sm">
            <label className="block">
              <span className="block text-xs font-medium text-muted-foreground mb-1">Horário de saída</span>
              <input type="time" className="h-9 w-full px-2 border rounded" value={saida}
                onChange={(e) => { setSaida(e.target.value); setConflito(null); }} />
            </label>
            <label className="block">
              <span className="block text-xs font-medium text-muted-foreground mb-1">Horário de retorno</span>
              <input type="time" className="h-9 w-full px-2 border rounded disabled:opacity-50" value={retorno}
                disabled={semRetorno}
                onChange={(e) => { setRetorno(e.target.value); setConflito(null); }} />
            </label>
            <label className="flex items-center gap-2 text-xs">
              <input type="checkbox" checked={semRetorno}
                onChange={(e) => { setSemRetorno(e.target.checked); setConflito(null); }} />
              Retorno não definido
            </label>

            {conflito && (
              <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-xs flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 text-destructive shrink-0 mt-0.5" />
                <span>{conflito}</span>
              </div>
            )}
          </div>
        )}

        <footer className="px-5 py-4 border-t flex justify-end gap-2">
          <button onClick={confirmando ? () => setConfirmando(false) : onClose}
            className="h-9 px-4 rounded-lg border text-sm">Cancelar</button>
          {confirmando ? (
            <button onClick={salvar} disabled={salvando}
              className="h-9 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-50">
              {salvando ? "Salvando…" : "Confirmar alteração"}
            </button>
          ) : (
            <button onClick={() => { if (validar()) setConfirmando(true); }}
              className="h-9 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold">
              Salvar alterações
            </button>
          )}
        </footer>
      </div>
    </div>
  );
}
