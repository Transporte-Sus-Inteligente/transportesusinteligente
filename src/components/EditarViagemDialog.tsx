import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { AlertTriangle, Clock, Truck, X, CheckCircle2 } from "lucide-react";
import {
  alterarRecursosDaViagem,
  atualizarHorariosDaViagem,
  detectarConflitoEdicaoViagem,
  listarAgendamentos,
  MOTIVOS_ALTERACAO_VIAGEM,
  type Agendamento,
} from "@/lib/agendamentos";
import { listarVeiculos, usaMotoristaExterno, RESTRICAO_VEICULO_LABEL, TIPO_LABEL } from "@/lib/veiculos";
import { listarMotoristas } from "@/lib/motoristas";
import { listarUtilizacoesExtras } from "@/lib/utilizacoesExtras";
import {
  avaliarVeiculosParaTroca,
  conflitoMotoristaNoPeriodo,
  listarIndisponibilidadesNaData,
  passageirosDaViagem,
  restricoesDaViagem,
  type ContextoTroca,
} from "@/lib/trocaViagem";
import { formatarDataBR } from "@/lib/exporters";
import type { Viagem } from "@/lib/viagens";

export interface EditarViagemDialogProps {
  viagem: Viagem;
  rows: Agendamento[];
  onClose: () => void;
}

const HHMM = /^([01]\d|2[0-3]):[0-5]\d$/;

export function EditarViagemDialog({ viagem, rows, onClose }: EditarViagemDialogProps) {
  const [aba, setAba] = useState<"horarios" | "recursos">("horarios");

  return (
    <div className="fixed inset-0 z-50 bg-black/40 grid place-items-center p-4" onClick={onClose}>
      <div
        className="bg-card rounded-xl shadow-xl w-full max-w-2xl max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="px-5 py-4 border-b flex items-start justify-between gap-3">
          <div>
            <h2 className="font-semibold">Editar viagem</h2>
            <p className="text-xs text-muted-foreground mt-1">
              Data <strong>{formatarDataBR(viagem.data_viagem)}</strong> · Veículo{" "}
              <strong>{viagem.veiculo_nome}</strong> · Motorista <strong>{viagem.motorista_label}</strong> · Destino{" "}
              <strong>{viagem.municipio_destino_principal}</strong>
            </p>
            <p className="text-xs text-muted-foreground">
              Não altera pacientes, horário de atendimento, unidade nem destino.
            </p>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-muted rounded" aria-label="Fechar">
            <X className="h-4 w-4" />
          </button>
        </header>

        <nav className="px-5 pt-3 flex gap-2 border-b">
          {([
            ["horarios", "Horários", Clock],
            ["recursos", "Veículo e motorista", Truck],
          ] as const).map(([key, label, Icon]) => (
            <button
              key={key}
              onClick={() => setAba(key)}
              className={`inline-flex items-center gap-1.5 px-3 py-2 text-sm rounded-t-lg border-b-2 ${
                aba === key ? "border-primary font-semibold text-foreground" : "border-transparent text-muted-foreground"
              }`}
            >
              <Icon className="h-3.5 w-3.5" /> {label}
            </button>
          ))}
        </nav>

        <div className="overflow-y-auto">
          {aba === "horarios" ? (
            <AbaHorarios viagem={viagem} rows={rows} onClose={onClose} />
          ) : (
            <AbaRecursos viagem={viagem} onClose={onClose} />
          )}
        </div>
      </div>
    </div>
  );
}

// ------------------------------------------------------------
// ABA 1 — Horários de saída e retorno
// ------------------------------------------------------------
function AbaHorarios({ viagem, rows, onClose }: EditarViagemDialogProps) {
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
      validarMotorista: !externo && viagem.modo_motorista !== "plantao",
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
    <>
      {confirmando ? (
        <div className="p-5 space-y-2 text-sm">
          <p>
            Esta viagem possui <strong>{ids.length} paciente(s)</strong> associado(s).
          </p>
          <p className="text-muted-foreground text-xs">
            A alteração de horário será aplicada à viagem inteira. Nenhum paciente será retirado e nenhum horário de
            atendimento será alterado.
          </p>
        </div>
      ) : (
        <div className="p-5 space-y-3 text-sm">
          <label className="block">
            <span className="block text-xs font-medium text-muted-foreground mb-1">Horário de saída</span>
            <input
              type="time"
              className="h-9 w-full px-2 border rounded"
              value={saida}
              onChange={(e) => {
                setSaida(e.target.value);
                setConflito(null);
              }}
            />
          </label>
          <label className="block">
            <span className="block text-xs font-medium text-muted-foreground mb-1">Horário de retorno</span>
            <input
              type="time"
              className="h-9 w-full px-2 border rounded disabled:opacity-50"
              value={retorno}
              disabled={semRetorno}
              onChange={(e) => {
                setRetorno(e.target.value);
                setConflito(null);
              }}
            />
          </label>
          <label className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={semRetorno}
              onChange={(e) => {
                setSemRetorno(e.target.checked);
                setConflito(null);
              }}
            />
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
        <button
          onClick={confirmando ? () => setConfirmando(false) : onClose}
          className="h-9 px-4 rounded-lg border text-sm"
        >
          Cancelar
        </button>
        {confirmando ? (
          <button
            onClick={salvar}
            disabled={salvando}
            className="h-9 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-50"
          >
            {salvando ? "Salvando…" : "Confirmar alteração"}
          </button>
        ) : (
          <button
            onClick={() => {
              if (validar()) setConfirmando(true);
            }}
            className="h-9 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold"
          >
            Salvar alterações
          </button>
        )}
      </footer>
    </>
  );
}

// ------------------------------------------------------------
// ABA 2 — Troca de veículo e motorista (mesma viagem, mesmos pacientes)
// ------------------------------------------------------------
function AbaRecursos({ viagem, onClose }: { viagem: Viagem; onClose: () => void }) {
  const qc = useQueryClient();
  const ids = viagem.pacientes.map((p) => p.id);

  const { data: veiculos = [] } = useQuery({ queryKey: ["veiculos"], queryFn: listarVeiculos });
  const { data: motoristas = [] } = useQuery({ queryKey: ["motoristas"], queryFn: listarMotoristas });
  const { data: agendamentos = [] } = useQuery({ queryKey: ["agendamentos"], queryFn: listarAgendamentos });
  const { data: extras = [] } = useQuery({
    queryKey: ["utilizacoes-extras", viagem.data_viagem],
    queryFn: () => listarUtilizacoesExtras({ data: viagem.data_viagem, incluirCanceladas: true }),
  });
  const { data: indisponibilidades = [] } = useQuery({
    queryKey: ["veiculo-indisponibilidades", viagem.data_viagem],
    queryFn: () => listarIndisponibilidadesNaData(viagem.data_viagem),
  });

  const [veiculoId, setVeiculoId] = useState(viagem.veiculo_id);
  const [modo, setModo] = useState<"motorista_definido" | "plantao">(
    viagem.modo_motorista === "plantao" ? "plantao" : "motorista_definido",
  );
  const [motoristaId, setMotoristaId] = useState(viagem.motorista_id ?? "");
  const [motivo, setMotivo] = useState<string>("");
  const [motivoOutro, setMotivoOutro] = useState("");
  const [confirmando, setConfirmando] = useState(false);
  const [salvando, setSalvando] = useState(false);

  const passageiros = useMemo(() => passageirosDaViagem(viagem.pacientes), [viagem.pacientes]);
  const restricoes = useMemo(() => restricoesDaViagem(viagem.pacientes), [viagem.pacientes]);

  const ctx: ContextoTroca = useMemo(
    () => ({
      data: viagem.data_viagem,
      saida: viagem.horario_saida,
      retorno: viagem.horario_retorno_previsto || null,
      idsDaViagem: ids,
      passageiros,
      restricoes,
      veiculoAtualId: viagem.veiculo_id,
    }),
    [viagem, ids, passageiros, restricoes],
  );

  const avaliacoes = useMemo(
    () => avaliarVeiculosParaTroca(veiculos, ctx, agendamentos, extras, indisponibilidades),
    [veiculos, ctx, agendamentos, extras, indisponibilidades],
  );
  const disponiveis = avaliacoes.filter((a) => a.disponivel);
  const bloqueados = avaliacoes.filter((a) => !a.disponivel);
  const selecionado = avaliacoes.find((a) => a.veiculo.id === veiculoId) ?? null;
  const externo = usaMotoristaExterno(selecionado?.veiculo.tipo);

  const conflitoMotorista = useMemo(() => {
    if (externo || modo !== "motorista_definido" || !motoristaId) return null;
    if (motoristaId === viagem.motorista_id && veiculoId === viagem.veiculo_id) return null;
    return conflitoMotoristaNoPeriodo(motoristaId, ctx, agendamentos, extras);
  }, [externo, modo, motoristaId, veiculoId, viagem, ctx, agendamentos, extras]);

  const restricoesResumo = useMemo(() => {
    const set = new Set(restricoes.filter((r) => r !== "sem_restricao"));
    return [...set].map((r) => RESTRICAO_VEICULO_LABEL[r]);
  }, [restricoes]);

  const motivoFinal = motivo === "Outro" ? motivoOutro.trim() : motivo;
  const houveAlteracao =
    veiculoId !== viagem.veiculo_id ||
    modo !== (viagem.modo_motorista === "plantao" ? "plantao" : "motorista_definido") ||
    (modo === "motorista_definido" && !externo && motoristaId !== (viagem.motorista_id ?? ""));

  function validar(): boolean {
    if (!veiculoId) {
      toast.error("Selecione o veículo da viagem.");
      return false;
    }
    if (!selecionado?.disponivel) {
      toast.error(selecionado?.motivo ?? "Veículo indisponível para este período.");
      return false;
    }
    if (!externo && modo === "motorista_definido" && !motoristaId) {
      toast.error("Selecione o motorista ou marque a viagem como PLANTÃO.");
      return false;
    }
    if (conflitoMotorista) {
      toast.error(
        `Motorista já possui outra utilização entre ${conflitoMotorista.saida} e ${conflitoMotorista.retorno}.`,
      );
      return false;
    }
    if (!motivoFinal) {
      toast.error("Informe o motivo da alteração da viagem.");
      return false;
    }
    if (!houveAlteracao) {
      toast.error("Nenhuma alteração de veículo ou motorista foi feita.");
      return false;
    }
    return true;
  }

  async function salvar() {
    if (!validar() || !selecionado) return;
    setSalvando(true);
    try {
      const mot = motoristas.find((m) => m.id === motoristaId) ?? null;
      const usaPlantao = !externo && modo === "plantao";
      const n = await alterarRecursosDaViagem(
        ids,
        {
          veiculo_id: selecionado.veiculo.id,
          veiculo: selecionado.veiculo.nome,
          veiculo_placa: selecionado.veiculo.placa,
          motorista_id: externo || usaPlantao ? null : (mot?.id ?? null),
          motorista_nome: externo
            ? (selecionado.veiculo.motorista_nome ?? null)
            : usaPlantao
              ? null
              : (mot?.nome ?? null),
          motorista_telefone: externo
            ? (selecionado.veiculo.motorista_telefone ?? null)
            : usaPlantao
              ? null
              : (mot?.telefone ?? null),
          modo_motorista: externo ? "motorista_externo" : usaPlantao ? "plantao" : "motorista_definido",
        },
        motivoFinal,
      );
      await qc.invalidateQueries({ queryKey: ["agendamentos"] });
      toast.success(`Viagem atualizada em ${n} agendamento(s). Nenhum paciente foi retirado.`);
      onClose();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Falha ao alterar a viagem.");
    } finally {
      setSalvando(false);
    }
  }

  if (confirmando) {
    return (
      <>
        <div className="p-5 space-y-2 text-sm">
          <p>
            A viagem passará para <strong>{selecionado?.veiculo.nome}</strong> ·{" "}
            <span className="font-mono">{selecionado?.veiculo.placa}</span> com motorista{" "}
            <strong>
              {externo
                ? (selecionado?.veiculo.motorista_nome ?? "Motorista externo")
                : modo === "plantao"
                  ? "PLANTÃO"
                  : (motoristas.find((m) => m.id === motoristaId)?.nome ?? "—")}
            </strong>
            .
          </p>
          <p>
            Serão atualizados <strong>{ids.length} agendamento(s)</strong> · {passageiros} passageiro(s).
          </p>
          <p className="text-muted-foreground text-xs">
            Os pacientes permanecem na viagem. Horários de atendimento, unidade e destino não mudam. Motivo:{" "}
            <strong>{motivoFinal}</strong>
          </p>
        </div>
        <footer className="px-5 py-4 border-t flex justify-end gap-2">
          <button onClick={() => setConfirmando(false)} className="h-9 px-4 rounded-lg border text-sm">
            Voltar
          </button>
          <button
            onClick={salvar}
            disabled={salvando}
            className="h-9 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-50"
          >
            {salvando ? "Salvando…" : "Confirmar alteração"}
          </button>
        </footer>
      </>
    );
  }

  return (
    <>
      <div className="p-5 space-y-4 text-sm">
        <div className="rounded-lg border bg-muted/30 p-3 text-xs space-y-1">
          <p>
            Período da viagem: <strong>{viagem.horario_saida.slice(0, 5)}</strong> às{" "}
            <strong>{viagem.horario_retorno_previsto.slice(0, 5) || "—"}</strong>
          </p>
          <p>
            Ocupação necessária: <strong>{passageiros}</strong> lugar(es) ({viagem.total_pacientes} paciente(s) +{" "}
            {viagem.total_acompanhantes_solicitados} acompanhante(s))
          </p>
          {restricoesResumo.length > 0 && (
            <p>
              Necessidades de transporte: <strong>{restricoesResumo.join(", ")}</strong>
            </p>
          )}
        </div>

        <label className="block">
          <span className="block text-xs font-medium text-muted-foreground mb-1">Veículo disponível no período</span>
          <select
            value={veiculoId}
            onChange={(e) => setVeiculoId(e.target.value)}
            className="h-9 w-full px-2 border rounded bg-background"
          >
            <option value="">Selecione…</option>
            {disponiveis.map((a) => (
              <option key={a.veiculo.id} value={a.veiculo.id}>
                {a.veiculo.nome} · {a.veiculo.placa} · {TIPO_LABEL[a.veiculo.tipo as keyof typeof TIPO_LABEL] ?? a.veiculo.tipo} ·{" "}
                {a.veiculo.capacidade} lugares{a.atual ? " (atual)" : ""}
              </option>
            ))}
          </select>
        </label>

        {selecionado?.aviso && (
          <div className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 text-warning shrink-0 mt-0.5" />
            <span>{selecionado.aviso}</span>
          </div>
        )}

        {externo ? (
          <div className="rounded-lg border bg-muted/30 p-3 text-xs flex items-start gap-2">
            <CheckCircle2 className="h-4 w-4 text-success shrink-0 mt-0.5" />
            <span>
              Este tipo de veículo utiliza motorista externo (fornecido pela empresa). Não é necessário selecionar
              motorista do quadro.
            </span>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block">
              <span className="block text-xs font-medium text-muted-foreground mb-1">Motorista</span>
              <select
                value={modo === "plantao" ? "plantao" : motoristaId}
                onChange={(e) => {
                  if (e.target.value === "plantao") {
                    setModo("plantao");
                    setMotoristaId("");
                  } else {
                    setModo("motorista_definido");
                    setMotoristaId(e.target.value);
                  }
                }}
                className="h-9 w-full px-2 border rounded bg-background"
              >
                <option value="">Selecione…</option>
                <option value="plantao">PLANTÃO (identificar depois)</option>
                {motoristas
                  .filter((m) => m.ativo)
                  .map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.nome}
                    </option>
                  ))}
              </select>
            </label>
            {conflitoMotorista && (
              <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-xs flex items-start gap-2">
                <AlertTriangle className="h-4 w-4 text-destructive shrink-0 mt-0.5" />
                <span>
                  Motorista já possui outra utilização entre {conflitoMotorista.saida} e {conflitoMotorista.retorno}.
                </span>
              </div>
            )}
          </div>
        )}

        <label className="block">
          <span className="block text-xs font-medium text-muted-foreground mb-1">Motivo da alteração</span>
          <select
            value={motivo}
            onChange={(e) => setMotivo(e.target.value)}
            className="h-9 w-full px-2 border rounded bg-background"
          >
            <option value="">Selecione…</option>
            {MOTIVOS_ALTERACAO_VIAGEM.map((m) => (
              <option key={m} value={m}>
                {m}
              </option>
            ))}
            <option value="Outro">Outro (descrever)</option>
          </select>
        </label>
        {motivo === "Outro" && (
          <input
            value={motivoOutro}
            onChange={(e) => setMotivoOutro(e.target.value)}
            placeholder="Descreva o motivo da alteração"
            className="h-9 w-full px-2 border rounded bg-background"
          />
        )}

        {bloqueados.length > 0 && (
          <details className="rounded-lg border p-3 text-xs">
            <summary className="cursor-pointer font-semibold text-muted-foreground">
              Veículos indisponíveis neste período ({bloqueados.length})
            </summary>
            <ul className="mt-2 space-y-1">
              {bloqueados.map((a) => (
                <li key={a.veiculo.id} className="flex items-start gap-2">
                  <Ban />
                  <span>
                    <strong>{a.veiculo.nome}</strong> · {a.veiculo.placa} — {a.motivo}
                  </span>
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>

      <footer className="px-5 py-4 border-t flex justify-end gap-2">
        <button onClick={onClose} className="h-9 px-4 rounded-lg border text-sm">
          Cancelar
        </button>
        <button
          onClick={() => {
            if (validar()) setConfirmando(true);
          }}
          className="h-9 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold"
        >
          Alterar veículo/motorista
        </button>
      </footer>
    </>
  );
}

function Ban() {
  return <AlertTriangle className="h-3.5 w-3.5 text-destructive shrink-0 mt-0.5" />;
}
