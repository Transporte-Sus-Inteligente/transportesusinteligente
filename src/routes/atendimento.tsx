import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/AppShell";
import { StatusBadge } from "@/components/StatusBadge";
import { useAuth } from "@/lib/auth";
import {
  atualizarAgendamento,
  confirmarAgendamentosEmLote,
  getAcompanhantes,
  isConfirmavelEmLote,
  listarAgendamentos,
  STATUS_LIST,
  getUsuarioAtual,
  type Agendamento,
  type ResultadoConfirmacaoLote,
  type StatusAgendamento,
} from "@/lib/agendamentos";

export const Route = createFileRoute("/atendimento")({
  head: () => ({
    meta: [
      { title: "Atendimento — Confirmação de Pacientes" },
      { name: "description", content: "Tela do atendente para confirmar contato e atualizar status dos agendamentos." },
    ],
  }),
  component: AtendimentoPage,
});

const STATUS_ATENDENTE: StatusAgendamento[] = ["Confirmado", "Faltou", "Cancelado", "Sem contato"];

function AtendimentoPage() {
  const nav = useNavigate();
  const { loading, isAdmin, isAtendente, isAprovado } = useAuth();

  useEffect(() => {
    if (loading) return;
    if (!isAprovado || (!isAdmin && !isAtendente)) {
      nav({ to: "/" });
    }
  }, [loading, isAdmin, isAtendente, isAprovado, nav]);

  const hoje = new Date().toISOString().slice(0, 10);
  const [data, setData] = useState(hoje);
  const [busca, setBusca] = useState("");
  const [filtroStatus, setFiltroStatus] = useState<"" | StatusAgendamento>("");
  const [editando, setEditando] = useState<Agendamento | null>(null);
  const [selecionados, setSelecionados] = useState<Set<string>>(new Set());
  const [confirmandoLote, setConfirmandoLote] = useState(false);


  const qc = useQueryClient();
  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["agendamentos"],
    queryFn: listarAgendamentos,
  });

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, "");
    return rows
      .filter((r) => !data || r.data_viagem === data)
      .filter((r) => !filtroStatus || r.status === filtroStatus)
      .filter((r) => {
        if (!q) return true;
        const nomeMatch = r.nome_paciente?.toLowerCase().includes(q);
        const cpfMatch = qDigits && r.cpf?.replace(/\D/g, "").includes(qDigits);
        return nomeMatch || cpfMatch;
      })
      .sort((a, b) =>
        a.data_viagem.localeCompare(b.data_viagem) ||
        (a.horario_procedimento || "").localeCompare(b.horario_procedimento || "")
      );
  }, [rows, data, busca, filtroStatus]);

  // Somente registros pendentes (não Confirmado/Faltou/Cancelado/Realizado)
  const pendentesVisiveis = useMemo(() => filtrados.filter(isConfirmavelEmLote), [filtrados]);
  // A seleção efetiva considera apenas o que está visível e ainda pendente
  const selecionadosVisiveis = useMemo(
    () => pendentesVisiveis.filter((r) => selecionados.has(r.id)),
    [pendentesVisiveis, selecionados],
  );
  const todosPendentesSelecionados =
    pendentesVisiveis.length > 0 && selecionadosVisiveis.length === pendentesVisiveis.length;

  function alternarTodosPendentes() {
    setSelecionados((prev) => {
      const next = new Set(prev);
      if (todosPendentesSelecionados) {
        for (const r of pendentesVisiveis) next.delete(r.id);
      } else {
        for (const r of pendentesVisiveis) next.add(r.id);
      }
      return next;
    });
  }

  function alternarUm(id: string) {
    setSelecionados((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }


  if (loading || (!isAdmin && !isAtendente)) {
    return <div className="min-h-screen grid place-items-center text-sm text-muted-foreground">Carregando…</div>;
  }

  return (
    <>
      <PageHeader
        title="Atendimento"
        description={`${filtrados.length} agendamento(s) · ${data || "todas as datas"}`}
      />
      <div className="p-8 space-y-4">
        <div className="rounded-xl border bg-card p-4 grid grid-cols-1 md:grid-cols-4 gap-3">
          <div>
            <label className="text-xs text-muted-foreground">Data</label>
            <input type="date" value={data} onChange={(e) => setData(e.target.value)} className="filter w-full" />
          </div>
          <div className="md:col-span-2">
            <label className="text-xs text-muted-foreground">Buscar (nome ou CPF)</label>
            <input value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="Paciente ou CPF" className="filter w-full" />
          </div>
          <div>
            <label className="text-xs text-muted-foreground">Status</label>
            <select value={filtroStatus} onChange={(e) => setFiltroStatus(e.target.value as never)} className="filter w-full">
              <option value="">Todos</option>
              {STATUS_LIST.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
        </div>

        <div className="rounded-xl border bg-card p-3 flex flex-wrap items-center justify-between gap-3">
          <label className="inline-flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              className="h-4 w-4"
              checked={todosPendentesSelecionados}
              onChange={alternarTodosPendentes}
              disabled={pendentesVisiveis.length === 0}
            />
            <span>
              Selecionar pendentes
              <span className="ml-1 text-xs text-muted-foreground">({pendentesVisiveis.length} pendente(s))</span>
            </span>
          </label>
          <div className="flex items-center gap-2">
            {selecionadosVisiveis.length > 0 && (
              <button onClick={() => setSelecionados(new Set())} className="h-9 px-3 rounded-md border text-sm">
                Limpar seleção
              </button>
            )}
            <button
              onClick={() => setConfirmandoLote(true)}
              disabled={selecionadosVisiveis.length === 0}
              className="h-9 px-4 rounded-md bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-40"
            >
              Confirmar selecionados ({selecionadosVisiveis.length})
            </button>
          </div>
        </div>

        <div className="rounded-xl border bg-card overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="w-10 px-3 py-2">
                  <input
                    type="checkbox"
                    className="h-4 w-4"
                    aria-label="Selecionar pendentes"
                    checked={todosPendentesSelecionados}
                    onChange={alternarTodosPendentes}
                    disabled={pendentesVisiveis.length === 0}
                  />
                </th>
                <th className="text-left px-3 py-2">Data</th>
                <th className="text-left px-3 py-2">Horário</th>
                <th className="text-left px-3 py-2">Paciente</th>
                <th className="text-left px-3 py-2">CPF</th>
                <th className="text-left px-3 py-2">Unidade</th>
                <th className="text-left px-3 py-2">Status</th>
                <th className="text-right px-3 py-2">Ação</th>
              </tr>
            </thead>
            <tbody>
              {isLoading && (
                <tr><td colSpan={8} className="px-3 py-6 text-center text-muted-foreground">Carregando…</td></tr>
              )}
              {!isLoading && filtrados.length === 0 && (
                <tr><td colSpan={8} className="px-3 py-6 text-center text-muted-foreground">Nenhum agendamento.</td></tr>
              )}
              {filtrados.map((r) => {
                const pendente = isConfirmavelEmLote(r);
                return (
                <tr key={r.id} className="border-t">
                  <td className="px-3 py-2">
                    <input
                      type="checkbox"
                      className="h-4 w-4"
                      aria-label={`Selecionar ${r.nome_paciente}`}
                      checked={pendente && selecionados.has(r.id)}
                      onChange={() => alternarUm(r.id)}
                      disabled={!pendente}
                      title={pendente ? undefined : `Registro já ${r.status.toLowerCase()}`}
                    />
                  </td>
                  <td className="px-3 py-2">{r.data_viagem}</td>
                  <td className="px-3 py-2">{r.horario_procedimento}</td>
                  <td className="px-3 py-2">{r.nome_paciente}</td>
                  <td className="px-3 py-2">{r.cpf}</td>
                  <td className="px-3 py-2">{r.unidade_destino}</td>
                  <td className="px-3 py-2"><StatusBadge status={r.status} /></td>
                  <td className="px-3 py-2 text-right">
                    <button
                      onClick={() => setEditando(r)}
                      className="inline-flex items-center h-8 px-3 rounded-md bg-primary text-primary-foreground text-xs hover:opacity-90"
                    >
                      Registrar contato
                    </button>
                  </td>
                </tr>
                );
              })}
            </tbody>
          </table>
        </div>

      </div>

      {editando && (
        <ContatoDialog
          agendamento={editando}
          onClose={() => setEditando(null)}
          onSaved={() => {
            setEditando(null);
            void qc.invalidateQueries({ queryKey: ["agendamentos"] });
          }}
        />
      )}

      {confirmandoLote && (
        <ConfirmacaoLoteDialog
          ids={selecionadosVisiveis.map((r) => r.id)}
          onClose={() => setConfirmandoLote(false)}
          onDone={() => {
            setConfirmandoLote(false);
            setSelecionados(new Set());
            void qc.invalidateQueries({ queryKey: ["agendamentos"] });
          }}
        />
      )}

    </>
  );
}

function ContatoDialog({
  agendamento,
  onClose,
  onSaved,
}: {
  agendamento: Agendamento;
  onClose: () => void;
  onSaved: () => void;
}) {
  const acompAtual = getAcompanhantes(agendamento)[0];
  const [status, setStatus] = useState<StatusAgendamento>(agendamento.status);
  const [acompNome, setAcompNome] = useState(acompAtual?.nome ?? "");
  const [acompCpf, setAcompCpf] = useState(acompAtual?.cpf ?? "");
  const [obs, setObs] = useState("");
  const [salvando, setSalvando] = useState(false);

  async function salvar() {
    setSalvando(true);
    try {
      const usuario = await getUsuarioAtual();
      const agora = new Date();
      const carimbo = `[${agora.toLocaleString("pt-BR")}] ${usuario} → ${status}${obs.trim() ? `: ${obs.trim()}` : ""}`;
      const observacoesNovas = [agendamento.observacoes, carimbo].filter(Boolean).join("\n");

      const acompanhantesOriginais = getAcompanhantes(agendamento);
      const novoAcomp = { nome: acompNome.trim(), cpf: acompCpf.trim() };
      const novosAcomp = novoAcomp.nome
        ? [novoAcomp, ...acompanhantesOriginais.slice(1)]
        : acompanhantesOriginais;

      await atualizarAgendamento(agendamento.id, {
        status,
        observacoes: observacoesNovas,
        acompanhantes: novosAcomp as never,
      });
      toast.success("Contato registrado.");
      onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao salvar.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/50 grid place-items-center p-4" onClick={onClose}>
      <div className="bg-card rounded-xl border w-full max-w-lg p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
        <div>
          <h2 className="text-lg font-semibold">Registrar contato</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            {agendamento.nome_paciente} · {agendamento.data_viagem} {agendamento.horario_procedimento}
          </p>
        </div>

        <div className="space-y-3">
          <div>
            <label className="text-xs text-muted-foreground">Novo status</label>
            <select value={status} onChange={(e) => setStatus(e.target.value as StatusAgendamento)} className="filter w-full">
              {STATUS_ATENDENTE.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-xs text-muted-foreground">Acompanhante</label>
              <input value={acompNome} onChange={(e) => setAcompNome(e.target.value)} className="filter w-full" placeholder="Nome" />
            </div>
            <div>
              <label className="text-xs text-muted-foreground">CPF do acompanhante</label>
              <input value={acompCpf} onChange={(e) => setAcompCpf(e.target.value)} className="filter w-full" placeholder="CPF" />
            </div>
          </div>
          <div>
            <label className="text-xs text-muted-foreground">Observação curta</label>
            <textarea value={obs} onChange={(e) => setObs(e.target.value)} rows={3} className="filter w-full" placeholder="Resumo do contato (opcional)" />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button onClick={onClose} className="h-9 px-3 rounded-md border text-sm">Cancelar</button>
          <button onClick={salvar} disabled={salvando} className="h-9 px-4 rounded-md bg-primary text-primary-foreground text-sm disabled:opacity-50">
            {salvando ? "Salvando…" : "Salvar"}
          </button>
        </div>
      </div>
    </div>
  );
}

function ConfirmacaoLoteDialog({
  ids,
  onClose,
  onDone,
}: {
  ids: string[];
  onClose: () => void;
  onDone: () => void;
}) {
  const [salvando, setSalvando] = useState(false);
  const [resultado, setResultado] = useState<ResultadoConfirmacaoLote | null>(null);

  async function confirmar() {
    setSalvando(true);
    try {
      const res = await confirmarAgendamentosEmLote(ids);
      setResultado(res);
      toast.success(`${res.confirmados} paciente(s) confirmado(s).`);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao confirmar em lote.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/50 grid place-items-center p-4" onClick={resultado ? onDone : onClose}>
      <div className="bg-card rounded-xl border w-full max-w-lg p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
        {!resultado ? (
          <>
            <div>
              <h2 className="text-lg font-semibold">Confirmar pacientes</h2>
              <p className="text-sm mt-1">
                {ids.length} agendamento(s) serão marcados como <strong>Confirmado</strong>.
              </p>
              <p className="text-xs text-muted-foreground mt-2">
                Nenhum agendamento será excluído ou alterado além do status de confirmação.
              </p>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button onClick={onClose} className="h-9 px-3 rounded-md border text-sm">Cancelar</button>
              <button
                onClick={confirmar}
                disabled={salvando}
                className="h-9 px-4 rounded-md bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-50"
              >
                {salvando ? "Confirmando…" : `Confirmar ${ids.length} paciente(s)`}
              </button>
            </div>
          </>
        ) : (
          <>
            <div>
              <h2 className="text-lg font-semibold">Confirmação concluída</h2>
              <p className="text-sm mt-1">{resultado.confirmados} paciente(s) confirmado(s)</p>
              {resultado.naoAlterados.length > 0 && (
                <p className="text-sm text-muted-foreground">
                  {resultado.naoAlterados.length} registro(s) não alterado(s) porque já possuíam outro status
                </p>
              )}
            </div>
            {resultado.naoAlterados.length > 0 && (
              <ul className="max-h-48 overflow-auto rounded-md border divide-y text-xs">
                {resultado.naoAlterados.map((n) => (
                  <li key={n.id} className="px-3 py-2 flex items-center justify-between gap-2">
                    <span>{n.nome_paciente}</span>
                    <span className="text-muted-foreground">{n.status}</span>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex justify-end pt-2">
              <button onClick={onDone} className="h-9 px-4 rounded-md bg-primary text-primary-foreground text-sm">Fechar</button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
