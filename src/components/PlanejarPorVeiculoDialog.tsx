import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { X, Save, Truck, AlertTriangle, ArrowLeft, ArrowRight, Users, ClipboardList } from "lucide-react";
import {
  atualizarAgendamento, getAcompanhantes, listarAgendamentos,
  getStatusIdentificacaoAcompanhantes, type Agendamento,
} from "@/lib/agendamentos";
import {
  listarVeiculos, lugaresDeAgendamento, getRestricaoVeiculo,
  intersecaoRestricoesObrigatorias, veiculoCompativelComRestricao,
  veiculoBloqueadoPorRestricao, isCarroPasseio, restricaoEhPrioridade,
  motoristaEhObrigatorio, RESTRICAO_VEICULO_LABEL, TIPO_LABEL,
  type Veiculo, type TipoVeiculo,
} from "@/lib/veiculos";
import { listarMotoristas } from "@/lib/motoristas";

/** Sentinela do seletor para o modo operacional PLANTÃO (não cria motorista fictício). */
const PLANTAO = "__plantao__";
import {
  temAtencaoOperacional, temMaqueiro, temCuidadosEspeciais, temComorbidade,
  getComorbidades, getObservacaoTransporte,
} from "@/lib/alertasOperacionais";
import { AlertasBadges } from "@/components/AlertasBadges";
import { aplicarRegraEmbarque, LOCAL_EMBARQUE_RESIDENCIA, saidaExigeResidencia, horaHHMM } from "@/lib/embarque";
import { listarIntercorrencias, getDisponibilidadeVeiculo } from "@/lib/historicoOperacional";

type Props = {
  dataInicial?: string;
  /** Veículo pré-selecionado (ex.: vindo do Relatório de apoio logístico). */
  veiculoInicialId?: string;
  /** Motorista pré-selecionado. */
  motoristaInicialId?: string;
  /** IDs de agendamentos pré-marcados — nada é gravado sem confirmação. */
  preSelecionados?: string[];
  /** Abre o Relatório de apoio logístico com a data já preenchida. */
  onAbrirRelatorio?: () => void;
  onClose: () => void;
  onDone?: () => void;
};


function VeiculoOption({ v }: { v: Veiculo }) {
  const { data: intercorrencias = [] } = useQuery({
    queryKey: ["veiculo-intercorrencias", v.id],
    queryFn: () => listarIntercorrencias(v.id),
    staleTime: 60000,
  });
  const disp = getDisponibilidadeVeiculo(intercorrencias);
  return (
    <option value={v.id} disabled={!v.ativo || !disp.disponivel}>
      {v.nome} · {v.placa} ({v.capacidade} passageiros){!v.ativo ? " [INATIVO]" : !disp.disponivel ? ` [${disp.status}]` : ""}
    </option>
  );
}

type FiltroVeiculo = "todos" | "sem_veiculo" | "com_veiculo";

function minutos(t: string | null | undefined): number | null {
  const h = horaHHMM(t);
  if (!h) return null;
  const [a, b] = h.split(":");
  return Number(a) * 60 + Number(b);
}

function sobrepoe(aS: string | null | undefined, aR: string | null | undefined, s: string, r: string) {
  const as = minutos(aS), ar = minutos(aR), ms = minutos(s), mr = minutos(r);
  if (as === null || ar === null || ms === null || mr === null) return false;
  if (as === ms && ar === mr) return false; // mesma viagem
  return as < mr && ms < ar;
}

/**
 * Planejamento inverso: primeiro o veículo/motorista/horários, depois os pacientes.
 * Nada é gravado até a confirmação final; a gravação usa a mesma função de
 * atualização auditada (`atualizarAgendamento`), sem criar segunda lógica.
 */
export function PlanejarPorVeiculoDialog({
  dataInicial, veiculoInicialId, motoristaInicialId, preSelecionados, onAbrirRelatorio, onClose, onDone,
}: Props) {
  const { data: veiculos = [] } = useQuery({ queryKey: ["veiculos"], queryFn: listarVeiculos });
  const { data: motoristas = [] } = useQuery({ queryKey: ["motoristas"], queryFn: listarMotoristas });
  const { data: todos = [] } = useQuery({ queryKey: ["agendamentos"], queryFn: listarAgendamentos });

  const temPreSelecao = (preSelecionados?.length ?? 0) > 0;
  const [etapa, setEtapa] = useState<"transporte" | "pacientes">("transporte");
  const [data, setData] = useState(dataInicial ?? "");
  const [veiculoId, setVeiculoId] = useState(veiculoInicialId ?? "");
  const [motoristaId, setMotoristaId] = useState(motoristaInicialId ?? "");
  const plantao = motoristaId === PLANTAO;
  const [saida, setSaida] = useState("");
  const [retorno, setRetorno] = useState("");
  const [local, setLocal] = useState("");
  const [localAuto, setLocalAuto] = useState(false);
  const [obs, setObs] = useState("");

  const [filtro, setFiltro] = useState<FiltroVeiculo>("sem_veiculo");
  const [fMunicipio, setFMunicipio] = useState("");
  const [fUnidade, setFUnidade] = useState("");
  const [fHorario, setFHorario] = useState("");
  const [fPax, setFPax] = useState<"" | "1" | "2" | "3+">("");
  const [fMaqueiro, setFMaqueiro] = useState(false);
  const [fCuidados, setFCuidados] = useState(false);
  const [fRestricao, setFRestricao] = useState("");

  // Pré-seleção vinda do relatório: apenas marca os pacientes sugeridos.
  const [sel, setSel] = useState<Set<string>>(new Set(temPreSelecao ? preSelecionados : []));

  const [revisado, setRevisado] = useState(false);
  const [cientePrioridade, setCientePrioridade] = useState(false);
  const [substituirCiente, setSubstituirCiente] = useState(false);
  const [saving, setSaving] = useState(false);

  const veiculo: Veiculo | null = veiculos.find((v) => v.id === veiculoId) ?? null;
  const motorista = motoristas.find((m) => m.id === motoristaId) ?? null;
  const tipoVeiculo = (veiculo as { tipo?: string } | null)?.tipo;

  function mudarSaida(valor: string) {
    setSaida(valor);
    const r = aplicarRegraEmbarque(valor, local, localAuto);
    if (r.precisaConfirmar) {
      const ok = window.confirm(
        `Saída às ${valor} usa embarque na ${LOCAL_EMBARQUE_RESIDENCIA}. Substituir o local informado ("${local}")?`,
      );
      if (!ok) return;
      setLocal(LOCAL_EMBARQUE_RESIDENCIA);
      setLocalAuto(true);
      return;
    }
    setLocal(r.local);
    setLocalAuto(r.automatico);
  }

  // Ocupação já existente do veículo no mesmo período (não é substituída).
  const ocupantes = useMemo(() => {
    if (!veiculo || !data || !saida || !retorno) return [] as Agendamento[];
    return todos.filter((a) =>
      a.veiculo_id === veiculo.id &&
      a.data_viagem === data &&
      a.status !== "Cancelado" &&
      horaHHMM(a.horario_saida) === horaHHMM(saida) &&
      horaHHMM(a.horario_retorno_previsto) === horaHHMM(retorno),
    );
  }, [todos, veiculo, data, saida, retorno]);

  const ocupacaoAtual = useMemo(
    () => ocupantes.reduce((s, a) => s + lugaresDeAgendamento(a), 0),
    [ocupantes],
  );

  const conflitosVeiculo = useMemo(() => {
    if (!veiculo || !data || !saida || !retorno) return [] as Agendamento[];
    return todos.filter((a) =>
      a.veiculo_id === veiculo.id && a.data_viagem === data && a.status !== "Cancelado" &&
      sobrepoe(a.horario_saida, a.horario_retorno_previsto, saida, retorno));
  }, [todos, veiculo, data, saida, retorno]);

  const conflitosMotorista = useMemo(() => {
    if (!motoristaId || plantao || !data || !saida || !retorno) return [] as Agendamento[];
    return todos.filter((a) =>
      a.motorista_id === motoristaId && a.data_viagem === data && a.status !== "Cancelado" &&
      a.veiculo_id !== veiculoId &&
      sobrepoe(a.horario_saida, a.horario_retorno_previsto, saida, retorno));
  }, [todos, motoristaId, veiculoId, data, saida, retorno]);

  const dadosCompletos = !!data && !!veiculoId && !!saida && !!retorno;

  // ---- Etapa B: pacientes da data
  const daData = useMemo(
    () => todos.filter((a) => a.data_viagem === data && a.status !== "Cancelado"),
    [todos, data],
  );

  const elegiveis = useMemo(() => {
    return daData.filter((a) => {
      if (ocupantes.some((o) => o.id === a.id)) return false;
      const comV = !!(a.veiculo_id || a.veiculo_placa);
      if (filtro === "sem_veiculo" && comV) return false;
      if (filtro === "com_veiculo" && !comV) return false;
      if (fMunicipio && !a.municipio_destino.toLowerCase().includes(fMunicipio.toLowerCase())) return false;
      if (fUnidade && !a.unidade_destino.toLowerCase().includes(fUnidade.toLowerCase())) return false;
      if (fHorario && (a.horario_procedimento ?? "").slice(0, 5) !== fHorario) return false;
      const pax = lugaresDeAgendamento(a);
      if (fPax === "1" && pax !== 1) return false;
      if (fPax === "2" && pax !== 2) return false;
      if (fPax === "3+" && pax < 3) return false;
      if (fMaqueiro && !temMaqueiro(a)) return false;
      if (fCuidados && !temCuidadosEspeciais(a)) return false;
      if (fRestricao && getRestricaoVeiculo(a) !== fRestricao) return false;
      return true;
    });
  }, [daData, ocupantes, filtro, fMunicipio, fUnidade, fHorario, fPax, fMaqueiro, fCuidados, fRestricao]);

  // Limpa seleções que saíram da lista visível/elegível.
  useEffect(() => {
    setSel((s) => {
      const ids = new Set(elegiveis.map((e) => e.id));
      const n = new Set([...s].filter((id) => ids.has(id)));
      return n.size === s.size ? s : n;
    });
  }, [elegiveis]);

  const grupos = useMemo(() => {
    const map = new Map<string, Agendamento[]>();
    for (const a of elegiveis) {
      const k = `${a.municipio_destino}||${(a.horario_procedimento ?? "").slice(0, 5)}||${a.unidade_destino}`;
      const arr = map.get(k) ?? [];
      arr.push(a);
      map.set(k, arr);
    }
    return [...map.entries()]
      .map(([k, itens]) => {
        const [municipio, horario, unidade] = k.split("||");
        return { k, municipio, horario, unidade, itens };
      })
      .sort((a, b) =>
        a.municipio.localeCompare(b.municipio, "pt-BR") ||
        a.horario.localeCompare(b.horario) ||
        a.unidade.localeCompare(b.unidade, "pt-BR"));
  }, [elegiveis]);

  const selecionados = useMemo(() => elegiveis.filter((a) => sel.has(a.id)), [elegiveis, sel]);
  const novosPax = useMemo(() => selecionados.reduce((s, a) => s + lugaresDeAgendamento(a), 0), [selecionados]);
  const capacidade = veiculo?.capacidade ?? 0;
  const restantes = Math.max(0, capacidade - ocupacaoAtual - novosPax);
  const excedente = Math.max(0, ocupacaoAtual + novosPax - capacidade);

  const restricoes = useMemo(() => selecionados.map(getRestricaoVeiculo), [selecionados]);
  const intersec = useMemo(() => intersecaoRestricoesObrigatorias(restricoes), [restricoes]);
  const bloqueadosPorTipo = useMemo(
    () => selecionados.filter((a) => veiculoBloqueadoPorRestricao(tipoVeiculo, getRestricaoVeiculo(a))),
    [selecionados, tipoVeiculo],
  );
  const comPrioridade = useMemo(
    () => selecionados.filter((a) => restricaoEhPrioridade(getRestricaoVeiculo(a))),
    [selecionados],
  );
  const prioridadeNaoAtendida = comPrioridade.length > 0 && !!veiculo && !isCarroPasseio(tipoVeiculo);
  const jaComVeiculo = selecionados.filter((a) => a.veiculo_id || a.veiculo_placa);
  const comAtencao = selecionados.filter(temAtencaoOperacional);

  function toggle(id: string) {
    setSel((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  }
  function marcar(ids: string[], v: boolean) {
    setSel((s) => { const n = new Set(s); for (const i of ids) { if (v) n.add(i); else n.delete(i); } return n; });
  }
  function selecionarCompativeis() {
    const ids = elegiveis
      .filter((a) => !veiculoBloqueadoPorRestricao(tipoVeiculo, getRestricaoVeiculo(a)))
      .map((a) => a.id);
    marcar(ids, true);
  }

  async function confirmar() {
    if (!veiculo) return toast.error("Selecione um veículo.");
    if (selecionados.length === 0) return toast.error("Selecione ao menos um paciente.");
    if (intersec.incompativel) return toast.error("Seleção com necessidades objetivas incompatíveis entre si.");
    if (bloqueadosPorTipo.length > 0) {
      return toast.error(`${bloqueadosPorTipo.length} paciente(s) exigem veículo de outro tipo obrigatório.`);
    }
    if (excedente > 0) return toast.error(`Capacidade excedida em ${excedente} lugar(es).`);
    if (comAtencao.length > 0 && !revisado) {
      return toast.error("Confirme a revisão das necessidades operacionais dos pacientes selecionados.");
    }
    if (prioridadeNaoAtendida && !cientePrioridade) {
      return toast.error("Confirme a ciência sobre a prioridade de carro de passeio não atendida.");
    }
    if (jaComVeiculo.length > 0 && !substituirCiente) {
      return toast.error(`${jaComVeiculo.length} paciente(s) já possuem veículo. Confirme a substituição.`);
    }

    setSaving(true);
    const erros: string[] = [];
    let ok = 0;
    try {
      for (const p of selecionados) {
        try {
          await atualizarAgendamento(p.id, {
            veiculo_id: veiculo.id,
            veiculo: veiculo.nome,
            veiculo_placa: veiculo.placa,
            motorista_id: plantao ? null : (motoristaId || null),
            motorista_nome: plantao ? null : (motorista?.nome ?? null),
            motorista_telefone: plantao ? null : (motorista?.telefone ?? null),
            modo_motorista: !motoristaEhObrigatorio(veiculo.tipo)
              ? "motorista_externo"
              : plantao
                ? "plantao"
                : "motorista_definido",
            horario_saida: saida || null,
            horario_retorno_previsto: retorno || null,
            local_saida: local || null,
            observacao_viagem: obs || null,
          });
          ok++;
        } catch (e) {
          erros.push(`${p.nome_paciente}: ${(e as Error).message}`);
        }
      }
      if (ok > 0) toast.success(`${ok} paciente(s) incluído(s) no transporte ${veiculo.placa}.`);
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
      <div className="bg-card rounded-xl shadow-xl max-w-5xl w-full max-h-[92vh] flex flex-col" onClick={(e) => e.stopPropagation()}>
        <header className="px-6 py-4 border-b flex items-center justify-between">
          <h2 className="font-semibold flex items-center gap-2">
            <Truck className="h-4 w-4 text-primary" /> Planejar por veículo
            <span className="text-xs font-normal text-muted-foreground">
              · Etapa {etapa === "transporte" ? "A — dados do transporte" : "B — pacientes da data"}
            </span>
          </h2>
          <div className="flex items-center gap-2">
            {onAbrirRelatorio && (
              <button
                type="button"
                onClick={onAbrirRelatorio}
                className="inline-flex items-center gap-1 h-8 px-3 rounded-md border text-xs font-semibold hover:bg-muted"
              >
                <ClipboardList className="h-3.5 w-3.5" /> Relatório de apoio logístico
              </button>
            )}
            <button onClick={onClose} className="p-1 hover:bg-muted rounded"><X className="h-4 w-4" /></button>
          </div>

        </header>

        <div className="p-6 space-y-4 text-sm overflow-y-auto">
          {etapa === "transporte" ? (
            <>
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <label className="block">
                  <span className="pv-l">Data *</span>
                  <input type="date" className="pv-i" value={data} onChange={(e) => setData(e.target.value)} />
                </label>
                <label className="block">
                  <span className="pv-l">Veículo *</span>
                  <select className="pv-i" value={veiculoId} onChange={(e) => setVeiculoId(e.target.value)}>
                    <option value="">— Selecione —</option>
                    {veiculos.map((v) => (
                      <VeiculoOption key={v.id} v={v} />
                    ))}
                  </select>
                </label>
                {motoristaEhObrigatorio(veiculo?.tipo) ? (
                  <label className="block">
                    <span className="pv-l">Motorista</span>
                    <select className="pv-i" value={motoristaId} onChange={(e) => setMotoristaId(e.target.value)}>
                      <option value="">— Sem motorista —</option>
                      <option value={PLANTAO}>PLANTÃO (motorista definido conforme o plantão)</option>
                      {motoristas.filter((m) => m.ativo).map((m) => (
                        <option key={m.id} value={m.id}>{m.nome}{m.telefone ? ` · ${m.telefone}` : ""}</option>
                      ))}
                    </select>
                  </label>
                ) : veiculo ? (
                  <div className="rounded-lg border border-info/40 bg-info/10 p-2 text-[10px] flex items-start gap-1.5 self-center">
                    <Truck className="h-3.5 w-3.5 text-info shrink-0 mt-0.5" />
                    <span>
                      <strong>Motorista Externo:</strong> Para <strong>{TIPO_LABEL[veiculo.tipo as TipoVeiculo]}</strong>, o motorista é fornecido pela empresa.
                    </span>
                  </div>
                ) : (
                  <label className="block">
                    <span className="pv-l">Motorista</span>
                    <select className="pv-i" disabled><option>Selecione um veículo</option></select>
                  </label>
                )}
                <label className="block">
                  <span className="pv-l">Horário de saída *</span>
                  <input type="time" className="pv-i" value={saida} onChange={(e) => mudarSaida(e.target.value)} />
                </label>
                <label className="block">
                  <span className="pv-l">Horário de retorno *</span>
                  <input type="time" className="pv-i" value={retorno} onChange={(e) => setRetorno(e.target.value)} />
                </label>
                <label className="block">
                  <span className="pv-l">Local de embarque</span>
                  <input
                    className="pv-i"
                    value={local}
                    onChange={(e) => { setLocal(e.target.value); setLocalAuto(false); }}
                    placeholder="Ex.: Garagem da Secretaria de Saúde"
                  />
                  {saidaExigeResidencia(saida) && local === LOCAL_EMBARQUE_RESIDENCIA && (
                    <span className="block text-[11px] text-muted-foreground mt-1">
                      Preenchido automaticamente pela regra de saída às {saida}.
                    </span>
                  )}
                </label>
              </div>
              <label className="block">
                <span className="pv-l">Observação logística</span>
                <textarea className="pv-i min-h-20" value={obs} onChange={(e) => setObs(e.target.value)} />
              </label>

              {dadosCompletos && veiculo && (
                <div className="rounded-lg border bg-muted/30 p-3 text-xs space-y-1">
                  <div>Capacidade: <strong className="font-mono">{capacidade}</strong></div>
                  <div>Ocupação já atribuída neste período: <strong className="font-mono">{ocupacaoAtual}</strong>
                    {ocupantes.length > 0 && <> ({ocupantes.length} paciente(s))</>}</div>
                  <div>Vagas restantes: <strong className="font-mono">{Math.max(0, capacidade - ocupacaoAtual)}</strong></div>
                  {ocupantes.length > 0 && (
                    <ul className="pl-4 list-disc text-muted-foreground">
                      {ocupantes.map((o) => <li key={o.id}>{o.nome_paciente} · {lugaresDeAgendamento(o)} lugar(es)</li>)}
                    </ul>
                  )}
                  {conflitosVeiculo.length > 0 && (
                    <div className="text-destructive font-semibold inline-flex items-start gap-1">
                      <AlertTriangle className="h-3.5 w-3.5 mt-0.5" />
                      Conflito de veículo: {conflitosVeiculo.length} viagem(ns) sobrepondo este período.
                    </div>
                  )}
                  {conflitosMotorista.length > 0 && (
                    <div className="text-destructive font-semibold inline-flex items-start gap-1">
                      <AlertTriangle className="h-3.5 w-3.5 mt-0.5" />
                      Conflito de motorista: {conflitosMotorista.length} viagem(ns) sobrepondo este período.
                    </div>
                  )}
                  <div className="text-muted-foreground">Nada é gravado nesta etapa.</div>
                </div>
              )}
            </>
          ) : (
            <>
              <div className="rounded-lg border bg-muted/30 p-3 text-xs flex flex-wrap gap-x-4 gap-y-1">
                <span><strong>{veiculo?.nome}</strong> · {veiculo?.placa}</span>
                <span>{plantao ? "PLANTÃO" : (motorista?.nome ?? "Sem motorista")}</span>
                <span>{data}</span>
                <span>Saída {saida} · Retorno {retorno}</span>
                <span>Embarque: {local || "—"}</span>
              </div>

              <div className="flex flex-wrap gap-2 text-xs">
                <select className="pv-i !w-auto" value={filtro} onChange={(e) => setFiltro(e.target.value as FiltroVeiculo)}>
                  <option value="sem_veiculo">Sem veículo</option>
                  <option value="com_veiculo">Com veículo</option>
                  <option value="todos">Todos</option>
                </select>
                <input className="pv-i !w-40" placeholder="Município" value={fMunicipio} onChange={(e) => setFMunicipio(e.target.value)} />
                <input className="pv-i !w-40" placeholder="Unidade" value={fUnidade} onChange={(e) => setFUnidade(e.target.value)} />
                <input type="time" className="pv-i !w-32" value={fHorario} onChange={(e) => setFHorario(e.target.value)} />
                <select className="pv-i !w-auto" value={fPax} onChange={(e) => setFPax(e.target.value as typeof fPax)}>
                  <option value="">Passageiros: todos</option>
                  <option value="1">1</option>
                  <option value="2">2</option>
                  <option value="3+">3 ou mais</option>
                </select>
                <select className="pv-i !w-auto" value={fRestricao} onChange={(e) => setFRestricao(e.target.value)}>
                  <option value="">Necessidade de veículo: todas</option>
                  <option value="sem_restricao">Sem restrição</option>
                  <option value="carro_passeio">Prioridade: carro de passeio</option>
                  <option value="ambulancia">Ambulância obrigatória</option>
                  <option value="carro_passeio_ou_ambulancia">Passeio ou ambulância</option>
                </select>
                <label className="inline-flex items-center gap-1"><input type="checkbox" checked={fMaqueiro} onChange={(e) => setFMaqueiro(e.target.checked)} /> Maqueiro</label>
                <label className="inline-flex items-center gap-1"><input type="checkbox" checked={fCuidados} onChange={(e) => setFCuidados(e.target.checked)} /> Cuidados especiais</label>
                <button onClick={selecionarCompativeis} className="h-8 px-2 rounded border hover:bg-muted">Selecionar compatíveis</button>
                <button onClick={() => setSel(new Set())} className="h-8 px-2 rounded border hover:bg-muted">Limpar seleção</button>
              </div>

              <div className="rounded-lg border bg-muted/30 p-3 text-xs grid grid-cols-2 md:grid-cols-6 gap-2">
                <div>Pacientes: <strong>{selecionados.length}</strong></div>
                <div>Acompanhantes: <strong>{selecionados.reduce((s, a) => s + getAcompanhantes(a).length, 0)}</strong></div>
                <div>Novos passageiros: <strong className="font-mono">{novosPax}</strong></div>
                <div>Capacidade: <strong className="font-mono">{capacidade}</strong></div>
                <div>Ocupação atual: <strong className="font-mono">{ocupacaoAtual}</strong></div>
                <div>
                  Vagas restantes:{" "}
                  <strong className={`font-mono ${excedente > 0 ? "text-destructive" : "text-success"}`}>
                    {excedente > 0 ? `-${excedente}` : restantes}
                  </strong>
                </div>
              </div>

              {grupos.length === 0 && (
                <div className="rounded-lg border p-6 text-center text-muted-foreground text-xs">
                  Nenhum paciente elegível com os filtros atuais.
                </div>
              )}

              {grupos.map((g) => {
                const ids = g.itens.map((i) => i.id);
                const todosMarcados = ids.every((i) => sel.has(i));
                return (
                  <div key={g.k} className="rounded-lg border overflow-hidden">
                    <div className="px-3 py-2 bg-muted/50 flex items-center gap-2 text-xs">
                      <input type="checkbox" checked={todosMarcados} onChange={() => marcar(ids, !todosMarcados)} />
                      <strong>{g.municipio}</strong>
                      <span className="font-mono text-primary">{g.horario}</span>
                      <span className="text-muted-foreground truncate">{g.unidade}</span>
                      <span className="ml-auto text-muted-foreground">{g.itens.length} paciente(s)</span>
                    </div>
                    <ul className="divide-y">
                      {g.itens.map((a) => {
                        const bloqueado = veiculoBloqueadoPorRestricao(tipoVeiculo, getRestricaoVeiculo(a));
                        const comV = !!(a.veiculo_id || a.veiculo_placa);
                        return (
                          <li key={a.id} className={`px-3 py-2 text-xs flex items-start gap-2 ${bloqueado ? "bg-destructive/5" : ""}`}>
                            <input
                              type="checkbox"
                              className="mt-1"
                              checked={sel.has(a.id)}
                              disabled={bloqueado}
                              onChange={() => toggle(a.id)}
                            />
                            <div className="min-w-0 flex-1">
                              <div className="font-semibold">{a.nome_paciente}</div>
                              <div className="text-[11px] text-muted-foreground truncate">
                                {a.procedimento} · <Users className="h-3 w-3 inline" /> {lugaresDeAgendamento(a)} passageiro(s)
                                {getAcompanhantes(a).length > 0 && <> · {getAcompanhantes(a).length} acomp.</>}
                                {" · "}
                                {comV
                                  ? <span className="text-success">Veículo: {(a.veiculo || a.veiculo_placa)}</span>
                                  : <span className="text-warning font-semibold">Sem veículo</span>}
                              </div>
                              <AlertasBadges row={a} className="mt-1" />
                              {bloqueado && (
                                <div className="text-[10px] text-destructive font-semibold mt-1">
                                  Bloqueado: exige {RESTRICAO_VEICULO_LABEL[getRestricaoVeiculo(a)]}.
                                </div>
                              )}
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                );
              })}

              {comAtencao.length > 0 && (
                <div className="rounded-lg border border-warning/50 bg-warning/10 p-3 text-xs space-y-2">
                  <div className="font-semibold inline-flex items-center gap-1.5">
                    <AlertTriangle className="h-3.5 w-3.5" /> Atenções dos pacientes selecionados
                  </div>
                  <ul className="max-h-56 overflow-y-auto space-y-1 pr-1">
                    {comAtencao.map((a) => (
                      <li key={a.id} className="rounded bg-background/60 border p-2">
                        <div className="font-semibold">{a.nome_paciente}</div>
                        <AlertasBadges row={a} className="mt-1" />
                        {temComorbidade(a) && (
                          <div className="mt-1"><span className="font-semibold">Comorbidades informadas:</span>
                            <div className="whitespace-pre-wrap">{getComorbidades(a)}</div></div>
                        )}
                        {temCuidadosEspeciais(a) && (
                          <div className="mt-1"><span className="font-semibold">Cuidados relevantes para o transporte:</span>
                            <div className="whitespace-pre-wrap">{getObservacaoTransporte(a)}</div></div>
                        )}
                        <div className="mt-1 text-muted-foreground">
                          Acompanhantes: {getStatusIdentificacaoAcompanhantes(a).label}
                        </div>
                      </li>
                    ))}
                  </ul>
                  <label className="inline-flex items-start gap-2 font-semibold">
                    <input type="checkbox" checked={revisado} onChange={(e) => setRevisado(e.target.checked)} />
                    Revisei as necessidades operacionais e os cuidados dos pacientes selecionados.
                  </label>
                </div>
              )}

              {prioridadeNaoAtendida && (
                <div className="rounded-lg border border-alerta-prioridade bg-alerta-prioridade/15 p-3 text-xs space-y-2">
                  <div className="font-semibold">
                    {comPrioridade.length} paciente(s) selecionado(s) possuem prioridade para carro de passeio.
                    O veículo escolhido é de outro tipo — situação: <strong>Prioridade não atendida</strong>.
                  </div>
                  <label className="inline-flex items-start gap-2 font-semibold">
                    <input type="checkbox" checked={cientePrioridade} onChange={(e) => setCientePrioridade(e.target.checked)} />
                    Estou ciente de que a prioridade por carro de passeio não será atendida.
                  </label>
                </div>
              )}

              {jaComVeiculo.length > 0 && (
                <div className="rounded-lg border border-warning/50 bg-warning/10 p-3 text-xs space-y-2">
                  <div><strong>{jaComVeiculo.length}</strong> paciente(s) selecionado(s) já possuem transporte definido.</div>
                  <label className="inline-flex items-start gap-2 font-semibold">
                    <input type="checkbox" checked={substituirCiente} onChange={(e) => setSubstituirCiente(e.target.checked)} />
                    Confirmo a substituição do transporte atual desses pacientes.
                  </label>
                </div>
              )}

              {(intersec.incompativel || bloqueadosPorTipo.length > 0) && (
                <div className="rounded-lg border border-destructive/50 bg-destructive/10 p-3 text-xs font-semibold text-destructive">
                  Seleção contém necessidades objetivas que o veículo escolhido não atende.
                </div>
              )}
            </>
          )}
        </div>

        <footer className="px-6 py-4 border-t flex justify-between gap-2">
          {etapa === "pacientes" ? (
            <button onClick={() => setEtapa("transporte")} className="h-9 px-4 rounded-lg border text-sm inline-flex items-center gap-2">
              <ArrowLeft className="h-4 w-4" /> Voltar
            </button>
          ) : <span />}
          <div className="flex gap-2">
            <button onClick={onClose} className="h-9 px-4 rounded-lg border text-sm">Cancelar</button>
            {etapa === "transporte" ? (
              <button
                onClick={() => setEtapa("pacientes")}
                disabled={!dadosCompletos}
                className="h-9 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50"
              >
                Ver pacientes da data <ArrowRight className="h-4 w-4" />
              </button>
            ) : (
              <button
                onClick={confirmar}
                disabled={saving || selecionados.length === 0 || excedente > 0 || bloqueadosPorTipo.length > 0 || intersec.incompativel}
                className="h-9 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50"
              >
                <Save className="h-4 w-4" />
                {saving ? "Aplicando…" : `Confirmar ${selecionados.length} paciente(s)`}
              </button>
            )}
          </div>
        </footer>

        <style>{`
          .pv-i { width:100%; height:2.25rem; padding:0 0.625rem; border:1px solid var(--color-border); border-radius:0.375rem; font-size:0.875rem; background:var(--color-background); outline:none; }
          textarea.pv-i { padding:0.5rem 0.625rem; height:auto; }
          .pv-i:focus { border-color: var(--color-primary); }
          .pv-l { display:block; font-size:0.75rem; font-weight:500; color:var(--color-muted-foreground); margin-bottom:0.25rem; }
        `}</style>
      </div>
    </div>
  );
}
