import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { X, Save, Truck, AlertTriangle } from "lucide-react";
import {
  atualizarAgendamento,
  getAcompanhantes,
  type Agendamento,
} from "@/lib/agendamentos";
import {
  listarVeiculos, lugaresDeAgendamento,
  getRestricaoVeiculo, intersecaoRestricoes, veiculoCompativelComRestricao,
  RESTRICAO_VEICULO_LABEL,
} from "@/lib/veiculos";
import { listarMotoristas } from "@/lib/motoristas";
import { MunicipioCombobox } from "@/components/UnidadeCombobox";
import { resumirAlertasDoLote, temAtencaoOperacional, obterAlertasOperacionais, ALERTA_LABEL, getObservacaoTransporte } from "@/lib/alertasOperacionais";
import { HeartPulse, Stethoscope } from "lucide-react";

type Props = {
  pacientes: Agendamento[];
  onClose: () => void;
  onDone?: () => void;
};

/**
 * Atribuição em lote de veículo/motorista para vários agendamentos.
 * Não altera dados clínicos (paciente, CPF, data, horário do procedimento,
 * município, unidade, status). Apenas campos operacionais de transporte.
 * Toda alteração passa por `atualizarAgendamento`, preservando auditoria.
 */
export function LoteTransporteDialog({ pacientes, onClose, onDone }: Props) {
  const { data: veiculos = [] } = useQuery({ queryKey: ["veiculos"], queryFn: listarVeiculos });
  const { data: motoristas = [] } = useQuery({ queryKey: ["motoristas"], queryFn: listarMotoristas });

  const [veiculoId, setVeiculoId] = useState("");
  const [motoristaId, setMotoristaId] = useState("");
  const [horarioSaida, setHorarioSaida] = useState("");
  const [horarioRetorno, setHorarioRetorno] = useState("");
  const [localSaida, setLocalSaida] = useState("");
  const [municipioDestino, setMunicipioDestino] = useState("");
  const [obs, setObs] = useState("");
  const [substituir, setSubstituir] = useState(false);
  const [revisaoConfirmada, setRevisaoConfirmada] = useState(false);
  const [saving, setSaving] = useState(false);

  const veiculo = veiculos.find((v) => v.id === veiculoId) ?? null;
  const motorista = motoristas.find((m) => m.id === motoristaId) ?? null;

  const selecionaveis = useMemo(
    () => pacientes.filter((p) => p.status !== "Cancelado"),
    [pacientes],
  );
  const cancelados = pacientes.length - selecionaveis.length;

  const totalPacientes = selecionaveis.length;
  const totalAcomp = useMemo(
    () => selecionaveis.reduce((s, p) => s + getAcompanhantes(p).length, 0),
    [selecionaveis],
  );
  const ocupacaoNec = useMemo(
    () => selecionaveis.reduce((s, p) => s + lugaresDeAgendamento(p), 0),
    [selecionaveis],
  );

  const jaComVeiculo = selecionaveis.filter((p) => p.veiculo_id || p.veiculo_placa);
  const excedeCapacidade = !!veiculo && ocupacaoNec > veiculo.capacidade;
  const precisaConfirmarSubstituir = jaComVeiculo.length > 0 && !substituir;

  const restricoesLote = useMemo(
    () => selecionaveis.map((p) => getRestricaoVeiculo(p)),
    [selecionaveis],
  );
  const intersec = useMemo(() => intersecaoRestricoes(restricoesLote), [restricoesLote]);
  const loteTemRestricao = restricoesLote.some((r) => r !== "sem_restricao");
  const veiculoIncompativelLote =
    !!veiculo && !intersec.incompativel && !veiculoCompativelComRestricao((veiculo as { tipo?: string }).tipo, intersec.restricao);

  const resumoAlertas = useMemo(() => resumirAlertasDoLote(selecionaveis), [selecionaveis]);
  const pacientesComAlerta = useMemo(
    () => selecionaveis.filter(temAtencaoOperacional),
    [selecionaveis],
  );
  const exigeRevisaoAlertas = resumoAlertas.comAtencao > 0;

  async function salvar() {
    if (!veiculoId) return toast.error("Selecione um veículo.");
    if (!veiculo) return toast.error("Veículo inválido.");
    if (intersec.incompativel) {
      return toast.error(
        "O lote contém necessidades incompatíveis: há pacientes exclusivos para carro de passeio e pacientes exclusivos para ambulância. Separe a seleção em dois transportes.",
      );
    }
    if (veiculoIncompativelLote) {
      return toast.error(
        `Necessidade do lote: ${RESTRICAO_VEICULO_LABEL[intersec.restricao]}. O veículo escolhido não atende.`,
      );
    }
    if (excedeCapacidade) {
      return toast.error(
        `Ocupação (${ocupacaoNec}) excede a capacidade do veículo (${veiculo.capacidade}).`,
      );
    }
    if (precisaConfirmarSubstituir) {
      return toast.error(
        `${jaComVeiculo.length} paciente(s) já têm veículo. Marque a opção "Substituir" para prosseguir.`,
      );
    }
    if (selecionaveis.length === 0) return toast.error("Nenhum paciente elegível.");
    if (exigeRevisaoAlertas && !revisaoConfirmada) {
      return toast.error("Confirme que revisou as atenções operacionais do lote antes de aplicar.");
    }

    setSaving(true);
    let ok = 0;
    const erros: string[] = [];
    try {
      for (const p of selecionaveis) {
        try {
          await atualizarAgendamento(p.id, {
            veiculo_id: veiculoId,
            veiculo: veiculo.nome,
            veiculo_placa: veiculo.placa,
            motorista_id: motoristaId || null,
            motorista_nome: motorista?.nome ?? null,
            motorista_telefone: motorista?.telefone ?? null,
            horario_saida: horarioSaida || null,
            horario_retorno_previsto: horarioRetorno || null,
            local_saida: localSaida || null,
            municipio_destino: municipioDestino || p.municipio_destino,
            observacao_viagem: obs || null,
          });
          ok++;
        } catch (e) {
          erros.push(`${p.nome_paciente}: ${(e as Error).message}`);
        }
      }
      if (ok > 0) {
        toast.success(
          `${ok} paciente(s) vinculado(s) ao veículo ${veiculo.placa}${motorista ? ` com motorista ${motorista.nome}` : ""}.`,
        );
      }
      if (erros.length > 0) {
        toast.error(`Falhas: ${erros.slice(0, 3).join(" | ")}${erros.length > 3 ? "…" : ""}`);
      }
      onDone?.();
      if (erros.length === 0) onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 grid place-items-center p-4" onClick={onClose}>
      <div
        className="bg-card rounded-xl shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="px-6 py-4 border-b flex items-center justify-between">
          <h2 className="font-semibold flex items-center gap-2">
            <Truck className="h-4 w-4 text-primary" /> Atribuir veículo em lote
          </h2>
          <button onClick={onClose} className="p-1 hover:bg-muted rounded">
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="p-6 space-y-4 text-sm">
          <div className="rounded-lg border bg-muted/30 p-3 text-xs space-y-1">
            <div>
              <strong>{totalPacientes}</strong> paciente(s) selecionado(s)
              {cancelados > 0 && (
                <span className="text-muted-foreground"> · {cancelados} cancelado(s) ignorado(s)</span>
              )}
            </div>
            <div>
              <strong>{totalAcomp}</strong> acompanhante(s)
            </div>
            <div>
              Ocupação necessária:{" "}
              <strong className="font-mono">{ocupacaoNec}</strong>
              {veiculo && (
                <>
                  {" "}/ <span className="font-mono">{veiculo.capacidade}</span>{" "}
                  {excedeCapacidade ? (
                    <span className="text-destructive font-semibold">EXCEDE CAPACIDADE</span>
                  ) : (
                    <span className="text-success font-semibold">ok</span>
                  )}
                </>
              )}
            </div>
          </div>

          {exigeRevisaoAlertas && (
            <div className="rounded-lg border border-warning/50 bg-warning/10 p-3 text-xs space-y-2">
              <div className="font-semibold text-warning inline-flex items-center gap-1.5">
                <AlertTriangle className="h-3.5 w-3.5" /> Atenções do lote
              </div>
              <div className="flex flex-wrap gap-x-4 gap-y-1">
                <span><strong>{resumoAlertas.comAtencao}</strong> paciente(s) com atenção</span>
                {resumoAlertas.comMaqueiro > 0 && (
                  <span className="inline-flex items-center gap-1"><HeartPulse className="h-3 w-3" /> {resumoAlertas.comMaqueiro} maqueiro</span>
                )}
                {resumoAlertas.comCuidados > 0 && (
                  <span className="inline-flex items-center gap-1"><Stethoscope className="h-3 w-3" /> {resumoAlertas.comCuidados} cuidados</span>
                )}
                {resumoAlertas.comRestricao > 0 && (
                  <span>{resumoAlertas.comRestricao} restrição de veículo</span>
                )}
                {resumoAlertas.comAcompPendente > 0 && (
                  <span>{resumoAlertas.comAcompPendente} acomp. pendente</span>
                )}
              </div>
              <ul className="max-h-40 overflow-y-auto space-y-1 pr-1">
                {pacientesComAlerta.map((p) => {
                  const tags = obterAlertasOperacionais(p);
                  const obs = getObservacaoTransporte(p);
                  return (
                    <li key={p.id} className="rounded bg-background/60 border p-1.5">
                      <div className="font-semibold">{p.nome_paciente}</div>
                      <div className="text-[10px] text-muted-foreground flex flex-wrap gap-1 mt-0.5">
                        {tags.map((t) => (
                          <span key={t} className="px-1.5 py-0.5 rounded bg-warning/20 text-warning border border-warning/30">
                            {ALERTA_LABEL[t]}
                          </span>
                        ))}
                      </div>
                      {obs && <div className="text-[10px] mt-1 whitespace-pre-wrap">{obs}</div>}
                    </li>
                  );
                })}
              </ul>
              <label className="inline-flex items-center gap-2 font-semibold">
                <input
                  type="checkbox"
                  checked={revisaoConfirmada}
                  onChange={(e) => setRevisaoConfirmada(e.target.checked)}
                />
                Revisei todas as atenções acima e confirmo o veículo/motorista escolhidos.
              </label>
            </div>
          )}


          <label className="block">
            <span className="block text-xs font-medium text-muted-foreground mb-1">Veículo *</span>
            <select
              className="lote-i"
              value={veiculoId}
              onChange={(e) => setVeiculoId(e.target.value)}
            >
              <option value="">— Selecione —</option>
              {veiculos
                .filter((v) => v.ativo)
                .map((v) => (
                  <option key={v.id} value={v.id}>
                    {v.nome} · {v.placa} ({v.capacidade} lug.)
                  </option>
                ))}
            </select>
          </label>

          <label className="block">
            <span className="block text-xs font-medium text-muted-foreground mb-1">Motorista</span>
            <select
              className="lote-i"
              value={motoristaId}
              onChange={(e) => setMotoristaId(e.target.value)}
            >
              <option value="">— Sem motorista —</option>
              {motoristas
                .filter((m) => m.ativo)
                .map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.nome}
                    {m.telefone ? ` · ${m.telefone}` : ""}
                  </option>
                ))}
            </select>
          </label>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <label className="block">
              <span className="block text-xs font-medium text-muted-foreground mb-1">Horário de saída</span>
              <input
                type="time"
                className="lote-i"
                value={horarioSaida}
                onChange={(e) => setHorarioSaida(e.target.value)}
              />
            </label>
            <label className="block">
              <span className="block text-xs font-medium text-muted-foreground mb-1">
                Horário de retorno previsto
              </span>
              <input
                type="time"
                className="lote-i"
                value={horarioRetorno}
                onChange={(e) => setHorarioRetorno(e.target.value)}
              />
            </label>
          </div>

          <label className="block">
            <span className="block text-xs font-medium text-muted-foreground mb-1">
              Município de destino (opcional)
            </span>
            <MunicipioCombobox value={municipioDestino} onChange={setMunicipioDestino} />
          </label>

          <label className="block">
            <span className="block text-xs font-medium text-muted-foreground mb-1">Local de saída</span>
            <input
              className="lote-i"
              value={localSaida}
              onChange={(e) => setLocalSaida(e.target.value)}
              placeholder="Ex.: Garagem da Secretaria de Saúde"
            />
          </label>

          <label className="block">
            <span className="block text-xs font-medium text-muted-foreground mb-1">Observação da viagem</span>
            <textarea
              className="lote-i min-h-20"
              value={obs}
              onChange={(e) => setObs(e.target.value)}
            />
          </label>

          {jaComVeiculo.length > 0 && (
            <div className="rounded-lg border border-warning/40 bg-warning/10 p-3 text-xs flex items-start gap-2">
              <AlertTriangle className="h-4 w-4 text-warning shrink-0 mt-0.5" />
              <div className="space-y-1">
                <div>
                  <strong>{jaComVeiculo.length}</strong> paciente(s) já possuem veículo definido.
                </div>
                <label className="inline-flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={substituir}
                    onChange={(e) => setSubstituir(e.target.checked)}
                  />
                  Substituir veículo/motorista destes pacientes
                </label>
              </div>
            </div>
          )}

          {(loteTemRestricao || intersec.incompativel) && (
            <div className={`rounded-lg border p-3 text-xs flex items-start gap-2 ${intersec.incompativel || veiculoIncompativelLote ? "border-destructive/50 bg-destructive/10" : "border-warning/40 bg-warning/10"}`}>
              <AlertTriangle className={`h-4 w-4 shrink-0 mt-0.5 ${intersec.incompativel || veiculoIncompativelLote ? "text-destructive" : "text-warning"}`} />
              <div className="space-y-1">
                {intersec.incompativel ? (
                  <div className="font-semibold">
                    O lote contém necessidades incompatíveis: há pacientes exclusivos para carro de passeio e pacientes exclusivos para ambulância. Separe a seleção em dois transportes.
                  </div>
                ) : (
                  <>
                    <div>
                      Necessidade do lote (interseção): <strong>{RESTRICAO_VEICULO_LABEL[intersec.restricao]}</strong>.
                    </div>
                    {veiculoIncompativelLote && (
                      <div className="font-semibold text-destructive">Veículo atual é incompatível — confirmação bloqueada.</div>
                    )}
                  </>
                )}
              </div>
            </div>
          )}
        </div>

        <footer className="px-6 py-4 border-t flex justify-end gap-2">
          <button onClick={onClose} className="h-9 px-4 rounded-lg border text-sm">
            Cancelar
          </button>
          <button
            onClick={salvar}
            disabled={saving || excedeCapacidade || !veiculoId || veiculoIncompativelLote || intersec.incompativel || (exigeRevisaoAlertas && !revisaoConfirmada)}
            className="h-9 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50"
          >
            <Save className="h-4 w-4" />
            {saving ? "Aplicando…" : `Aplicar a ${totalPacientes} paciente(s)`}
          </button>
        </footer>

        <style>{`
          .lote-i { width:100%; height:2.25rem; padding:0 0.625rem; border:1px solid var(--color-border); border-radius:0.375rem; font-size:0.875rem; background:var(--color-background); outline:none; }
          textarea.lote-i { padding:0.5rem 0.625rem; height:auto; }
          .lote-i:focus { border-color: var(--color-primary); }
        `}</style>
      </div>
    </div>
  );
}
