import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { X, Save, AlertTriangle } from "lucide-react";
import { listarVeiculos, usaMotoristaExterno } from "@/lib/veiculos";
import { listarMotoristas } from "@/lib/motoristas";
import { listarAgendamentos } from "@/lib/agendamentos";
import { MunicipioCombobox } from "@/components/UnidadeCombobox";
import {
  TIPOS_UTILIZACAO,
  criarUtilizacaoExtra,
  atualizarUtilizacaoExtra,
  detectarConflitoUtilizacaoExtra,
  detectarConflitoComViagens,
  listarUtilizacoesExtras,
  mensagemConflitoExtra,
  type ModoMotorista,
  type UtilizacaoExtra,
} from "@/lib/utilizacoesExtras";

type Props = {
  dataInicial?: string;
  veiculoInicial?: string;
  registro?: UtilizacaoExtra | null;
  onClose: () => void;
};

/** Formulário de UTILIZAÇÃO EXTRA. Nunca cria paciente, agendamento ou procedimento. */
export function UtilizacaoExtraDialog({ dataInicial, veiculoInicial, registro, onClose }: Props) {
  const qc = useQueryClient();
  const { data: veiculos = [] } = useQuery({ queryKey: ["veiculos"], queryFn: listarVeiculos });
  const { data: motoristas = [] } = useQuery({ queryKey: ["motoristas"], queryFn: listarMotoristas });
  const { data: agendamentos = [] } = useQuery({ queryKey: ["agendamentos"], queryFn: listarAgendamentos });
  const { data: extras = [] } = useQuery({
    queryKey: ["utilizacoes-extras-todas"],
    queryFn: () => listarUtilizacoesExtras({ incluirCanceladas: true }),
  });

  const [data, setData] = useState(registro?.data_utilizacao ?? dataInicial ?? new Date().toISOString().slice(0, 10));
  const [veiculoId, setVeiculoId] = useState(registro?.veiculo_id ?? veiculoInicial ?? "");
  const [modo, setModo] = useState<ModoMotorista>((registro?.modo_motorista as ModoMotorista) ?? "motorista_definido");
  const [motoristaId, setMotoristaId] = useState(registro?.motorista_id ?? "");
  const [saida, setSaida] = useState((registro?.hora_saida ?? "08:00").slice(0, 5));
  const [retorno, setRetorno] = useState((registro?.hora_retorno ?? "12:00").slice(0, 5));
  const [tipo, setTipo] = useState<string>(registro?.tipo_utilizacao ?? TIPOS_UTILIZACAO[0]);
  const [finalidade, setFinalidade] = useState(registro?.finalidade ?? "");
  const [destino, setDestino] = useState(registro?.destino ?? "");
  const [municipio, setMunicipio] = useState(registro?.municipio ?? "");
  const [solicitante, setSolicitante] = useState(registro?.solicitante ?? "");
  const [obs, setObs] = useState(registro?.observacoes ?? "");
  const [salvando, setSalvando] = useState(false);

  const veiculo = veiculos.find((v) => v.id === veiculoId) ?? null;
  const externoPermitido = usaMotoristaExterno(veiculo?.tipo);

  const conflitoExtra = useMemo(
    () => (veiculoId ? detectarConflitoUtilizacaoExtra(veiculoId, data, saida, retorno, registro?.id ?? null, extras) : null),
    [veiculoId, data, saida, retorno, extras, registro?.id],
  );
  const conflitoViagem = useMemo(
    () => (veiculoId ? detectarConflitoComViagens(veiculoId, data, saida, retorno, agendamentos) : null),
    [veiculoId, data, saida, retorno, agendamentos],
  );

  async function salvar() {
    setSalvando(true);
    try {
      const mot = motoristas.find((m) => m.id === motoristaId) ?? null;
      const form = {
        data_utilizacao: data,
        veiculo_id: veiculoId,
        modo_motorista: modo,
        motorista_id: modo === "motorista_definido" ? motoristaId || null : null,
        motorista_nome: modo === "motorista_definido" ? mot?.nome ?? null : null,
        hora_saida: saida,
        hora_retorno: retorno,
        tipo_utilizacao: tipo,
        finalidade,
        destino,
        municipio,
        solicitante,
        observacoes: obs,
      };
      if (registro) await atualizarUtilizacaoExtra(registro.id, form);
      else await criarUtilizacaoExtra(form);
      toast.success(registro ? "Utilização extra atualizada." : "Utilização extra registrada.");
      qc.invalidateQueries({ queryKey: ["utilizacoes-extras"] });
      qc.invalidateQueries({ queryKey: ["utilizacoes-extras-todas"] });
      qc.invalidateQueries({ queryKey: ["veiculo-utilizacoes-extras"] });
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSalvando(false);
    }
  }

  const bloqueado = !!conflitoExtra || !!conflitoViagem;

  return (
    <div className="fixed inset-0 z-50 bg-black/40 grid place-items-center p-4" onClick={onClose}>
      <div className="bg-card rounded-xl shadow-xl max-w-2xl w-full max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
        <header className="px-6 py-4 border-b flex items-center justify-between">
          <div>
            <h2 className="font-semibold">{registro ? "Editar utilização extra" : "Registrar utilização extra"}</h2>
            <p className="text-xs text-muted-foreground">
              Uso da frota que não é transporte de pacientes. Não cria paciente, agendamento nem procedimento.
            </p>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-muted rounded"><X className="h-4 w-4" /></button>
        </header>

        <div className="p-6 space-y-3 text-sm">
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <L label="Data"><input type="date" className="ue" value={data} onChange={(e) => setData(e.target.value)} /></L>
            <L label="Horário de saída"><input type="time" className="ue" value={saida} onChange={(e) => setSaida(e.target.value)} /></L>
            <L label="Retorno previsto"><input type="time" className="ue" value={retorno} onChange={(e) => setRetorno(e.target.value)} /></L>
          </div>

          <L label="Veículo">
            <select className="ue" value={veiculoId} onChange={(e) => setVeiculoId(e.target.value)}>
              <option value="">— Selecione o veículo —</option>
              {veiculos.filter((v) => v.ativo || v.id === veiculoId).map((v) => (
                <option key={v.id} value={v.id}>{v.nome} · {v.placa}</option>
              ))}
            </select>
          </L>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <L label="Condução">
              <select className="ue" value={modo} onChange={(e) => setModo(e.target.value as ModoMotorista)}>
                <option value="motorista_definido">Motorista definido</option>
                <option value="plantao">PLANTÃO (definido conforme o plantão)</option>
                {externoPermitido && <option value="motorista_externo">Motorista externo</option>}
              </select>
            </L>
            <L label="Motorista">
              <select
                className="ue"
                value={motoristaId}
                disabled={modo !== "motorista_definido"}
                onChange={(e) => setMotoristaId(e.target.value)}
              >
                <option value="">{modo === "plantao" ? "PLANTÃO" : modo === "motorista_externo" ? "Motorista externo" : "— Selecione o motorista —"}</option>
                {motoristas.filter((m) => m.ativo).map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
              </select>
            </L>
          </div>

          <L label="Tipo de utilização">
            <select className="ue" value={tipo} onChange={(e) => setTipo(e.target.value)}>
              {TIPOS_UTILIZACAO.map((t) => <option key={t} value={t}>{t}</option>)}
            </select>
          </L>

          <L label="Finalidade / descrição">
            <input className="ue" value={finalidade} onChange={(e) => setFinalidade(e.target.value)} placeholder="Ex.: Transporte de conselheiros para reunião do Conselho Municipal de Saúde." />
          </L>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <L label="Destino">
              <input className="ue" value={destino} onChange={(e) => setDestino(e.target.value)} placeholder="Ex.: Prefeitura Municipal" />
            </L>
            <L label="Município"><MunicipioCombobox value={municipio} onChange={setMunicipio} /></L>
          </div>

          <L label="Solicitante (opcional)">
            <input className="ue" value={solicitante} onChange={(e) => setSolicitante(e.target.value)} placeholder="Ex.: Conselho Municipal de Saúde" />
          </L>
          <L label="Observações (opcional)">
            <textarea className="ue min-h-16" value={obs} onChange={(e) => setObs(e.target.value)} />
          </L>

          {conflitoExtra && (
            <Alerta>{mensagemConflitoExtra(conflitoExtra)}</Alerta>
          )}
          {conflitoViagem && (
            <Alerta>
              O veículo possui uma viagem de pacientes entre {conflitoViagem.saida} e {conflitoViagem.retorno}.
            </Alerta>
          )}
        </div>

        <footer className="px-6 py-4 border-t flex justify-end gap-2">
          <button onClick={onClose} className="h-9 px-4 rounded-lg border text-sm">Cancelar</button>
          <button
            onClick={salvar}
            disabled={bloqueado || salvando}
            className="h-9 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50"
          >
            <Save className="h-4 w-4" /> {salvando ? "Salvando…" : "Salvar utilização"}
          </button>
        </footer>

        <style>{`
          .ue { width:100%; height:2.25rem; padding:0 0.625rem; border:1px solid var(--color-border); border-radius:0.375rem; font-size:0.875rem; background:var(--color-background); outline:none; }
          textarea.ue { padding:0.5rem 0.625rem; height:auto; }
          .ue:disabled { opacity:0.6; }
          .ue:focus { border-color: var(--color-primary); }
        `}</style>
      </div>
    </div>
  );
}

function Alerta({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-xs flex items-start gap-2">
      <AlertTriangle className="h-4 w-4 text-destructive shrink-0 mt-0.5" />
      <span>{children}</span>
    </div>
  );
}

function L({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="block text-xs font-medium text-muted-foreground mb-1">{label}</span>
      {children}
    </label>
  );
}
