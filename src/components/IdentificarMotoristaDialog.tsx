import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { X, UserCheck, AlertTriangle } from "lucide-react";
import { listarMotoristas } from "@/lib/motoristas";
import {
  detectarConflitoEdicaoViagem,
  identificarMotoristaDaViagem,
  type Agendamento,
} from "@/lib/agendamentos";
import type { Viagem } from "@/lib/viagens";

/** Converte uma viagem em PLANTÃO para um motorista nominal, preservando
 *  pacientes, veículo, horários e destinos (nenhuma viagem é recriada). */
export function IdentificarMotoristaDialog({
  viagem,
  rows,
  onClose,
}: {
  viagem: Viagem;
  rows: Agendamento[];
  onClose: () => void;
}) {
  const qc = useQueryClient();
  const { data: motoristas = [] } = useQuery({ queryKey: ["motoristas"], queryFn: listarMotoristas });
  const [motoristaId, setMotoristaId] = useState("");
  const [salvando, setSalvando] = useState(false);

  const ids = useMemo(() => viagem.pacientes.map((p) => p.id), [viagem.pacientes]);

  const conflito = useMemo(() => {
    if (!motoristaId) return null;
    return detectarConflitoEdicaoViagem({
      data: viagem.data_viagem,
      veiculo_id: viagem.veiculo_id,
      motorista_id: motoristaId,
      validarMotorista: true,
      saida: viagem.horario_saida,
      retorno: viagem.horario_retorno_previsto || null,
      idsDaViagem: ids,
      agendamentos: rows,
    });
  }, [motoristaId, viagem, ids, rows]);

  const conflitoMotorista = conflito?.tipo === "motorista" ? conflito : null;

  async function salvar() {
    const mot = motoristas.find((m) => m.id === motoristaId);
    if (!mot) {
      toast.error("Selecione o motorista que realizou a viagem.");
      return;
    }
    if (conflitoMotorista) {
      toast.error(
        `Este motorista já está em outra viagem ${conflitoMotorista.saida.slice(0, 5)}–${conflitoMotorista.retorno.slice(0, 5)} nesta data.`,
      );
      return;
    }
    setSalvando(true);
    try {
      const n = await identificarMotoristaDaViagem(ids, { id: mot.id, nome: mot.nome, telefone: mot.telefone });
      toast.success(`Motorista ${mot.nome} identificado em ${n} agendamento(s) da viagem.`);
      qc.invalidateQueries({ queryKey: ["agendamentos"] });
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 grid place-items-center p-4" onClick={onClose}>
      <div className="bg-card rounded-xl shadow-xl max-w-lg w-full" onClick={(e) => e.stopPropagation()}>
        <header className="px-6 py-4 border-b flex items-center justify-between">
          <div>
            <h2 className="font-semibold">Identificar motorista</h2>
            <p className="text-xs text-muted-foreground">
              Viagem em PLANTÃO · {viagem.veiculo_nome} · {viagem.horario_saida.slice(0, 5)}–
              {viagem.horario_retorno_previsto.slice(0, 5) || "—"} · {viagem.total_pacientes} paciente(s)
            </p>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-muted rounded"><X className="h-4 w-4" /></button>
        </header>

        <div className="p-6 space-y-3 text-sm">
          <label className="block">
            <span className="block text-xs font-medium text-muted-foreground mb-1">Motorista que realizou a viagem</span>
            <select
              className="w-full h-9 px-2.5 rounded-md border bg-background text-sm"
              value={motoristaId}
              onChange={(e) => setMotoristaId(e.target.value)}
            >
              <option value="">— Selecione o motorista —</option>
              {motoristas.filter((m) => m.ativo).map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
            </select>
          </label>

          <p className="text-xs text-muted-foreground">
            A mesma viagem é preservada: pacientes, veículo, horários e destinos permanecem inalterados.
          </p>

          {conflitoMotorista && (
            <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-xs flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 text-destructive shrink-0 mt-0.5" />
              <span>
                Conflito: este motorista já está em outra viagem{" "}
                <strong>{conflitoMotorista.saida.slice(0, 5)}–{conflitoMotorista.retorno.slice(0, 5)}</strong> nesta data.
              </span>
            </div>
          )}
        </div>

        <footer className="px-6 py-4 border-t flex justify-end gap-2">
          <button onClick={onClose} className="h-9 px-4 rounded-lg border text-sm">Cancelar</button>
          <button
            onClick={salvar}
            disabled={!motoristaId || !!conflitoMotorista || salvando}
            className="h-9 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50"
          >
            <UserCheck className="h-4 w-4" /> {salvando ? "Salvando…" : "Confirmar motorista"}
          </button>
        </footer>
      </div>
    </div>
  );
}
