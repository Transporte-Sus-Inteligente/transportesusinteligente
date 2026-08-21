import { useMemo, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { X, UserPlus, Search, AlertTriangle, MapPin } from "lucide-react";
import {
  associarAgendamentosAViagem,
  getAcompanhantes,
  type Agendamento,
} from "@/lib/agendamentos";
import { lugaresDeAgendamento, veiculoBloqueadoPorRestricao, getRestricaoVeiculo, RESTRICAO_VEICULO_LABEL } from "@/lib/veiculos";
import { municipiosProximos, normalizarMunicipio } from "@/lib/gruposMunicipios";
import type { Viagem } from "@/lib/viagens";

type Props = {
  viagem: Viagem;
  /** Todos os agendamentos carregados (nenhum novo é criado aqui). */
  rows: Agendamento[];
  /** Dados logísticos explícitos (usados quando a viagem ainda não tem pacientes). */
  motoristaId?: string | null;
  localSaida?: string | null;
  observacaoViagem?: string | null;
  onClose: () => void;
};

type Escopo = "mesmo" | "proximos" | "todos";

function norm(s: string | null | undefined): string {
  return normalizarMunicipio(s);
}

/**
 * Seleciona agendamentos JÁ EXISTENTES (mesma data, sem veículo) e os associa
 * à viagem. O município deixou de ser barreira rígida: a Logística decide.
 * Nunca cria agendamento nem paciente, e nunca altera o destino real.
 */
export function AdicionarAgendadosViagemDialog({ viagem, rows, motoristaId, localSaida, observacaoViagem, onClose }: Props) {
  const qc = useQueryClient();
  const [busca, setBusca] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [salvando, setSalvando] = useState(false);
  const [escopo, setEscopo] = useState<Escopo>("mesmo");
  const [munFiltro, setMunFiltro] = useState<Set<string>>(new Set());
  const [confirmando, setConfirmando] = useState(false);

  const municipioViagem = norm(viagem.municipio_destino_principal);
  const proximos = useMemo(
    () => municipiosProximos(viagem.municipio_destino_principal).map(norm),
    [viagem.municipio_destino_principal],
  );

  /** 
   * Todos os agendamentos da MESMA DATA, ativos e ainda sem viagem.
   * A lista 'rows' injetada deve estar sempre atualizada via TanStack Query.
   */
  const naData = useMemo(
    () =>
      rows.filter(
        (r) => 
          r.data_viagem === viagem.data_viagem && 
          r.status !== "Cancelado" && 
          r.status !== "Faltou" &&
          !r.veiculo_id,
      ),
    [rows, viagem.data_viagem],
  );

  /** Escopo de municípios visíveis conforme a opção escolhida. */
  const noEscopo = useMemo(() => {
    if (escopo === "todos") return naData;
    if (escopo === "proximos") {
      const permitidos = new Set([municipioViagem, ...proximos]);
      return naData.filter((r) => permitidos.has(norm(r.municipio_destino)));
    }
    return naData.filter((r) => !municipioViagem || norm(r.municipio_destino) === municipioViagem);
  }, [naData, escopo, municipioViagem, proximos]);

  /** Municípios disponíveis no escopo atual (para o filtro multisseleção). */
  const municipiosEscopo = useMemo(() => {
    const map = new Map<string, string>();
    for (const r of noEscopo) {
      const k = norm(r.municipio_destino);
      if (k && !map.has(k)) map.set(k, r.municipio_destino);
    }
    return [...map.entries()].sort(([ka, a], [kb, b]) => {
      const pa = ka === municipioViagem ? 0 : proximos.includes(ka) ? 1 : 2;
      const pb = kb === municipioViagem ? 0 : proximos.includes(kb) ? 1 : 2;
      return pa - pb || a.localeCompare(b, "pt-BR");
    });
  }, [noEscopo, municipioViagem, proximos]);

  /** Filtra disponíveis removendo os que foram selecionados temporariamente nesta sessão. */
  const disponiveis = useMemo(() => {
    const q = norm(busca);
    return noEscopo
      .filter((r) => !sel.has(r.id)) // Oculta os já selecionados
      .filter((r) => (munFiltro.size === 0 ? true : munFiltro.has(norm(r.municipio_destino))))
      .filter((r) => (q ? norm(r.nome_paciente).includes(q) : true))
      .sort((a, b) => a.nome_paciente.localeCompare(b.nome_paciente, "pt-BR"));
  }, [noEscopo, munFiltro, busca, sel]);

  /** Agrupado por município: principal → próximos → outros. */
  const grupos = useMemo(() => {
    const map = new Map<string, { label: string; itens: Agendamento[] }>();
    for (const r of disponiveis) {
      const k = norm(r.municipio_destino);
      if (!map.has(k)) map.set(k, { label: r.municipio_destino || "Sem município", itens: [] });
      map.get(k)!.itens.push(r);
    }
    return [...map.entries()]
      .sort(([ka, a], [kb, b]) => {
        const pa = ka === municipioViagem ? 0 : proximos.includes(ka) ? 1 : 2;
        const pb = kb === municipioViagem ? 0 : proximos.includes(kb) ? 1 : 2;
        return pa - pb || a.label.localeCompare(b.label, "pt-BR");
      })
      .map(([key, g]) => ({ key, ...g }));
  }, [disponiveis, municipioViagem, proximos]);

  const ocupados = viagem.pacientes.reduce((s, p) => s + lugaresDeAgendamento(p), 0);
  const capacidade = viagem.veiculo?.capacidade ?? null;
  const restantes = capacidade === null ? null : Math.max(0, capacidade - ocupados);

  const selecionados = useMemo(() => naData.filter((r) => sel.has(r.id)), [naData, sel]);
  const lugaresSelecionados = useMemo(() => selecionados.reduce((s, r) => s + lugaresDeAgendamento(r), 0), [selecionados]);
  const excedeu = restantes !== null && lugaresSelecionados > restantes;

  const outrosMunicipios = selecionados.filter((r) => norm(r.municipio_destino) !== municipioViagem);
  const resumoOutros = useMemo(() => {
    const m = new Map<string, number>();
    for (const r of outrosMunicipios) {
      const nome = r.municipio_destino || "Sem município";
      m.set(nome, (m.get(nome) ?? 0) + 1);
    }
    return [...m.entries()].sort((a, b) => a[0].localeCompare(b[0], "pt-BR"));
  }, [outrosMunicipios]);

  /** Compatibilidade objetiva de veículo continua obrigatória. */
  function bloqueioVeiculo(r: Agendamento): string | null {
    const tipo = viagem.veiculo?.tipo ?? null;
    if (!tipo) return null;
    if (veiculoBloqueadoPorRestricao(tipo, getRestricaoVeiculo(r))) {
      return `Requer ${RESTRICAO_VEICULO_LABEL[getRestricaoVeiculo(r)]}`;
    }
    return null;
  }

  function toggle(r: Agendamento) {
    const bloqueio = bloqueioVeiculo(r);
    if (bloqueio && !sel.has(r.id)) {
      toast.error(`${r.nome_paciente}: veículo incompatível — ${bloqueio}.`);
      return;
    }
    const lugares = lugaresDeAgendamento(r);
    setSel((prev) => {
      const next = new Set(prev);
      if (next.has(r.id)) {
        next.delete(r.id);
        return next;
      }
      if (restantes !== null && lugaresSelecionados + lugares > restantes) {
        toast.error(
          `Sem capacidade: ${r.nome_paciente} ocupa ${lugares} lugar(es) e restam ${restantes - lugaresSelecionados}.`,
        );
        return prev;
      }
      next.add(r.id);
      return next;
    });
  }

  function toggleMunicipio(k: string) {
    setMunFiltro((prev) => {
      const next = new Set(prev);
      if (next.has(k)) next.delete(k);
      else next.add(k);
      return next;
    });
  }

  async function confirmar() {
    if (sel.size === 0) {
      toast.error("Selecione ao menos um agendamento já existente.");
      return;
    }
    if (excedeu) {
      toast.error("Capacidade do veículo insuficiente para a seleção.");
      return;
    }
    setSalvando(true);
    try {
      const primeiro = viagem.pacientes[0];
      const res = await associarAgendamentosAViagem([...sel], {
        veiculo_id: viagem.veiculo_id,
        veiculo: viagem.veiculo?.nome ?? viagem.veiculo_nome ?? null,
        veiculo_placa: viagem.veiculo?.placa ?? viagem.veiculo_placa ?? null,
        motorista_id: viagem.modo_motorista === "plantao" ? null : (motoristaId ?? primeiro?.motorista_id ?? null),
        motorista_nome: viagem.modo_motorista === "plantao" ? null : (viagem.motorista_nome || null),
        motorista_telefone: viagem.modo_motorista === "plantao" ? null : (viagem.motorista_telefone || null),
        modo_motorista: viagem.modo_motorista ?? "motorista_definido",
        horario_saida: viagem.horario_saida,
        horario_retorno_previsto: viagem.horario_retorno_previsto || null,
        local_saida: localSaida ?? primeiro?.local_saida ?? null,
        observacao_viagem: observacaoViagem ?? primeiro?.observacao_viagem ?? null,
      });
      if (res.ok.length > 0) {
        toast.success(`${res.ok.length} paciente(s) adicionado(s) à viagem. Nenhum novo agendamento criado.`);
      }
      for (const e of res.erros) toast.error(e.mensagem);
      await qc.invalidateQueries({ queryKey: ["agendamentos"] });
      onClose();
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 grid place-items-center p-4" onClick={onClose}>
      <div
        className="bg-card rounded-xl shadow-xl max-w-2xl w-full max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <header className="px-6 py-4 border-b flex items-start justify-between gap-3">
          <div>
            <h2 className="font-semibold">Adicionar pacientes já agendados</h2>
            <p className="text-xs text-muted-foreground">
              {viagem.veiculo_nome} · {viagem.veiculo_placa} · Município principal:{" "}
              <strong>{viagem.municipio_destino_principal}</strong> ·{" "}
              {capacidade !== null ? (
                <span className="font-mono">
                  {ocupados}/{capacidade} ocupados ({restantes} livres)
                </span>
              ) : (
                "capacidade não informada"
              )}
            </p>
            <p className="text-xs text-muted-foreground">
              Somente agendamentos existentes desta data, ainda sem veículo. O município do agendamento nunca é alterado.
            </p>
          </div>
          <button onClick={onClose} className="p-1 hover:bg-muted rounded">
            <X className="h-4 w-4" />
          </button>
        </header>

        <div className="px-6 pt-4 space-y-3">
          <div className="relative">
            <Search className="h-4 w-4 absolute left-2.5 top-2.5 text-muted-foreground" />
            <input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar paciente pelo nome"
              className="w-full h-9 pl-8 pr-3 border rounded text-sm bg-background outline-none"
            />
          </div>

          <div className="flex flex-wrap gap-2 text-xs">
            {([
              ["mesmo", "Mesmo município"],
              ["proximos", "Municípios próximos"],
              ["todos", "Todos os municípios"],
            ] as const).map(([k, label]) => (
              <button
                key={k}
                onClick={() => { setEscopo(k); setMunFiltro(new Set()); }}
                className={`h-8 px-3 rounded-full border font-medium ${
                  escopo === k ? "bg-primary text-primary-foreground border-primary" : "text-muted-foreground"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {municipiosEscopo.length > 1 && (
            <div className="flex flex-wrap items-center gap-1.5 text-xs">
              <span className="text-muted-foreground inline-flex items-center gap-1">
                <MapPin className="h-3 w-3" /> Municípios:
              </span>
              {municipiosEscopo.map(([k, label]) => {
                const ativo = munFiltro.has(k);
                return (
                  <button
                    key={k}
                    onClick={() => toggleMunicipio(k)}
                    className={`h-7 px-2.5 rounded border ${ativo ? "bg-primary/10 border-primary text-primary font-semibold" : "text-muted-foreground"}`}
                  >
                    {ativo ? "☑" : "☐"} {label}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-3">
          {/* SEÇÃO: SELECIONADOS (Aparece apenas quando há seleção) */}
          {selecionados.length > 0 && (
            <section className="mb-6 bg-primary/5 rounded-lg border border-primary/20 p-3">
              <h3 className="text-xs font-bold uppercase tracking-wide text-primary mb-2 flex items-center justify-between">
                <span>Selecionados ({selecionados.length})</span>
                <span className="text-[10px] font-normal normal-case opacity-70">
                  Estes serão adicionados ao salvar
                </span>
              </h3>
              <ul className="divide-y divide-primary/10">
                {selecionados.map((r) => {
                  const lugares = lugaresDeAgendamento(r);
                  const acomp = getAcompanhantes(r).length;
                  return (
                    <li key={r.id}>
                      <label className="flex items-start gap-3 py-2 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={true}
                          onChange={() => toggle(r)}
                          className="mt-1 accent-primary"
                        />
                        <span className="text-sm">
                          <span className="font-semibold uppercase text-primary">{r.nome_paciente}</span>
                          <span className="block text-xs">
                            <strong>{r.horario_procedimento.slice(0, 5)}</strong>
                            <span className="text-muted-foreground">
                              {" "}· {r.unidade_destino} · {lugares} passageiro(s)
                              {r.bairro ? ` · ${r.bairro}` : ""}
                            </span>
                          </span>
                        </span>
                      </label>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}

          {/* SEÇÃO: DISPONÍVEIS */}
          <div className="flex items-center justify-between mb-2">
            <h3 className="text-xs font-bold uppercase tracking-wide text-muted-foreground">
              Disponíveis ({disponiveis.length})
            </h3>
            {disponiveis.length === 0 && naData.length > 0 && (
              <span className="text-[10px] text-muted-foreground italic">
                Todos os elegíveis já foram selecionados ou organizados.
              </span>
            )}
          </div>

          {grupos.length === 0 ? (
            <div className="text-sm text-muted-foreground py-12 text-center border-2 border-dashed rounded-xl">
              <p>Nenhum agendamento disponível para esta seleção.</p>
              {naData.length > 0 ? (
                <p className="text-xs mt-1">Todos os agendamentos já possuem viagem ou estão selecionados.</p>
              ) : (
                <p className="text-xs mt-1">Todos os agendamentos elegíveis desta seleção já foram organizados.</p>
              )}
            </div>
          ) : (
            grupos.map((g) => (
              <section key={g.key} className="mb-4">
                <h3 className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground/70 bg-muted/30 px-2 py-0.5 rounded mb-1 flex items-center gap-2">
                  {g.label}
                  {g.key !== municipioViagem && (
                    <span className="inline-flex items-center rounded-full border border-warning/40 bg-warning/15 px-2 py-0 text-[9px] font-semibold normal-case text-warning-foreground">
                      Outro município
                    </span>
                  )}
                </h3>
                <ul className="divide-y">
                  {g.itens.map((r) => {
                    const lugares = lugaresDeAgendamento(r);
                    const acomp = getAcompanhantes(r).length;
                    const bloqueio = bloqueioVeiculo(r);
                    return (
                      <li key={r.id}>
                        <label className={`flex items-start gap-3 py-2 ${bloqueio ? "opacity-60" : "cursor-pointer hover:bg-muted/30 rounded px-1 -mx-1"}`}>
                          <input
                            type="checkbox"
                            checked={false}
                            disabled={!!bloqueio}
                            onChange={() => toggle(r)}
                            className="mt-1"
                          />
                          <span className="text-sm">
                            <span className="font-medium uppercase">{r.nome_paciente}</span>
                            <span className="block text-xs">
                              <strong>{r.horario_procedimento.slice(0, 5)}</strong>
                              <span className="text-muted-foreground">
                                {" "}· {r.unidade_destino} · {lugares} passageiro(s)
                                {r.bairro ? ` · ${r.bairro}` : ""}
                              </span>
                            </span>
                            {bloqueio && (
                              <span className="block text-[10px] text-destructive font-medium mt-0.5">
                                Veículo incompatível — {bloqueio}
                              </span>
                            )}
                          </span>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              </section>
            ))
          )}
        </div>

        {excedeu && (
          <div className="mx-6 mb-3 rounded-lg border border-destructive/40 bg-destructive/5 p-3 text-xs flex items-start gap-2">
            <AlertTriangle className="h-4 w-4 text-destructive shrink-0" />
            <span>
              Seleção ocupa {lugaresSelecionados} lugar(es) e restam apenas {restantes}.
            </span>
          </div>
        )}

        {confirmando && (
          <div className="mx-6 mb-3 rounded-lg border bg-muted/30 p-3 text-xs space-y-1">
            <div className="font-semibold">Adicionar à viagem</div>
            <div>Município principal: <strong>{viagem.municipio_destino_principal}</strong></div>
            {resumoOutros.length > 0 && (
              <div>
                Também serão incluídos:{" "}
                <strong>{resumoOutros.map(([m, n]) => `${n} paciente(s) de ${m}`).join(" · ")}</strong>
              </div>
            )}
            <div>Passageiros adicionais: <strong>{lugaresSelecionados}</strong></div>
            {capacidade !== null && (
              <div>Ocupação após inclusão: <strong className="font-mono">{ocupados + lugaresSelecionados}/{capacidade}</strong></div>
            )}
          </div>
        )}

        <footer className="px-6 py-4 border-t flex items-center justify-between gap-2">
          <span className="text-xs text-muted-foreground">
            {sel.size} selecionado(s) · {lugaresSelecionados} lugar(es)
          </span>
          <div className="flex gap-2">
            <button
              onClick={() => (confirmando ? setConfirmando(false) : onClose())}
              className="h-9 px-4 rounded-lg border text-sm"
            >
              Cancelar
            </button>
            <button
              onClick={() => (confirmando ? confirmar() : setConfirmando(true))}
              disabled={salvando || sel.size === 0 || excedeu}
              className="h-9 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold inline-flex items-center gap-2 disabled:opacity-50"
            >
              <UserPlus className="h-4 w-4" />
              {salvando ? "Adicionando..." : confirmando ? "Confirmar inclusão" : "Adicionar à viagem"}
            </button>
          </div>
        </footer>
      </div>
    </div>
  );
}
