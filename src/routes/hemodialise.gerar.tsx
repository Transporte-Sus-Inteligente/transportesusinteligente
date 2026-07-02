import { createFileRoute } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarRange, Filter, PlayCircle, RefreshCcw, Truck } from "lucide-react";
import { PageHeader } from "@/components/AppShell";
import {
  DIAS_SEMANA,
  MUNICIPIOS_HEMODIALISE,
  gerarTransportesHemodialise,
  preverTransportesHemodialise,
  type PreviaTransporteHemodialise,
  type SituacaoPreviaHemodialise,
} from "@/lib/hemodialise";
import { supabase } from "@/integrations/supabase/client";

export const Route = createFileRoute("/hemodialise/gerar")({
  head: () => ({ meta: [{ title: "Gerar Transportes — Hemodiálise" }] }),
  component: GerarTransportesHemodialise,
});

type PacienteMini = { id: string; nome: string; cpf: string | null };

const SITUACAO_LABEL: Record<SituacaoPreviaHemodialise, string> = {
  pronto: "Pronto para gerar",
  ja_existe: "Já existe",
  conflito_veiculo: "Conflito de veículo",
  sem_veiculo: "Sem veículo",
  inativa: "Programação inativa",
  fora_vigencia: "Fora de vigência",
};

const SITUACAO_CLASSE: Record<SituacaoPreviaHemodialise, string> = {
  pronto: "bg-success/15 text-success border-success/30",
  ja_existe: "bg-muted text-muted-foreground border",
  conflito_veiculo: "bg-destructive/10 text-destructive border-destructive/30",
  sem_veiculo: "bg-warning/15 text-warning border-warning/30",
  inativa: "bg-muted text-muted-foreground border",
  fora_vigencia: "bg-muted text-muted-foreground border",
};

function isoHoje(offset = 0): string {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return d.toISOString().slice(0, 10);
}

function formatarDataBR(iso: string): string {
  return iso.split("-").reverse().join("/");
}

function GerarTransportesHemodialise() {
  const qc = useQueryClient();
  const [inicio, setInicio] = useState<string>(isoHoje(0));
  const [fim, setFim] = useState<string>(isoHoje(6));
  const [municipio, setMunicipio] = useState<string>("");
  const [pacienteId, setPacienteId] = useState<string>("");
  const [previa, setPrevia] = useState<PreviaTransporteHemodialise[] | null>(null);
  const [selecionadas, setSelecionadas] = useState<Set<string>>(new Set());
  const [ultimoResultado, setUltimoResultado] = useState<{ gerados: number; pulados: number; erros: number } | null>(null);

  // Lista de pacientes com programação ativa (para filtro opcional)
  const { data: pacientesFiltro = [] } = useQuery({
    queryKey: ["hemodialise-pacientes-filtro"],
    queryFn: async () => {
      const { data: progs } = await supabase
        .from("programacoes_hemodialise")
        .select("paciente_id")
        .eq("ativo", true);
      const ids = [...new Set((progs ?? []).map((p) => p.paciente_id))];
      if (ids.length === 0) return [] as PacienteMini[];
      const { data: pacs } = await supabase.from("pacientes").select("id, nome, cpf").in("id", ids);
      return ((pacs ?? []) as PacienteMini[]).sort((a, b) => a.nome.localeCompare(b.nome));
    },
  });

  const preverMut = useMutation({
    mutationFn: async () => {
      return await preverTransportesHemodialise({
        inicio,
        fim,
        municipio: municipio || null,
        paciente_id: pacienteId || null,
      });
    },
    onSuccess: (data) => {
      setPrevia(data);
      setSelecionadas(new Set(data.filter((d) => d.situacao === "pronto" || d.situacao === "sem_veiculo").map((d) => d.key)));
      setUltimoResultado(null);
    },
  });

  const gerarMut = useMutation({
    mutationFn: async () => {
      const alvo = (previa ?? []).filter((p) => selecionadas.has(p.key));
      return await gerarTransportesHemodialise(alvo);
    },
    onSuccess: (res) => {
      setUltimoResultado({ gerados: res.gerados, pulados: res.pulados, erros: res.erros.length });
      qc.invalidateQueries({ queryKey: ["agendamentos"] });
      preverMut.mutate();
    },
  });

  const resumo = useMemo(() => {
    const p = previa ?? [];
    const c = { total: p.length, pronto: 0, ja_existe: 0, conflito_veiculo: 0, sem_veiculo: 0, inativa: 0, fora_vigencia: 0 };
    for (const it of p) c[it.situacao]++;
    return c;
  }, [previa]);

  const podeGerar = (previa ?? []).some((p) => selecionadas.has(p.key));

  function toggleTodas(marcar: boolean) {
    if (!previa) return;
    if (!marcar) return setSelecionadas(new Set());
    setSelecionadas(new Set(previa.filter((p) => p.situacao === "pronto" || p.situacao === "sem_veiculo").map((p) => p.key)));
  }

  function toggleUma(key: string, situacao: SituacaoPreviaHemodialise) {
    if (situacao === "ja_existe" || situacao === "inativa" || situacao === "fora_vigencia") return;
    setSelecionadas((prev) => {
      const n = new Set(prev);
      if (n.has(key)) n.delete(key); else n.add(key);
      return n;
    });
  }

  return (
    <>
      <PageHeader
        title="Gerar Transportes — Hemodiálise"
        description="Gera transportes sanitários recorrentes a partir das programações. Não agenda a hemodiálise clínica."
      />
      <div className="p-6 space-y-6">
        {/* Filtros */}
        <div className="rounded-xl border bg-card p-4">
          <div className="flex items-center gap-2 text-sm font-medium mb-3">
            <Filter className="h-4 w-4" /> Período e filtros
          </div>
          <div className="grid grid-cols-1 md:grid-cols-5 gap-3">
            <label className="text-xs">
              <span className="text-muted-foreground">Data inicial</span>
              <input type="date" value={inicio} onChange={(e) => setInicio(e.target.value)}
                     className="mt-1 w-full h-9 rounded border bg-background px-2 text-sm" />
            </label>
            <label className="text-xs">
              <span className="text-muted-foreground">Data final</span>
              <input type="date" value={fim} onChange={(e) => setFim(e.target.value)}
                     className="mt-1 w-full h-9 rounded border bg-background px-2 text-sm" />
            </label>
            <label className="text-xs">
              <span className="text-muted-foreground">Município da clínica</span>
              <select value={municipio} onChange={(e) => setMunicipio(e.target.value)}
                      className="mt-1 w-full h-9 rounded border bg-background px-2 text-sm">
                <option value="">Todos</option>
                {MUNICIPIOS_HEMODIALISE.map((m) => <option key={m} value={m}>{m}</option>)}
              </select>
            </label>
            <label className="text-xs md:col-span-2">
              <span className="text-muted-foreground">Paciente (opcional)</span>
              <select value={pacienteId} onChange={(e) => setPacienteId(e.target.value)}
                      className="mt-1 w-full h-9 rounded border bg-background px-2 text-sm">
                <option value="">Todos os pacientes com programação ativa</option>
                {pacientesFiltro.map((p) => (
                  <option key={p.id} value={p.id}>{p.nome}{p.cpf ? ` — ${p.cpf}` : ""}</option>
                ))}
              </select>
            </label>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              onClick={() => preverMut.mutate()}
              disabled={!inicio || !fim || preverMut.isPending}
              className="inline-flex items-center gap-2 h-9 px-3 rounded bg-primary text-primary-foreground text-sm font-medium disabled:opacity-50"
            >
              <CalendarRange className="h-4 w-4" />
              {preverMut.isPending ? "Calculando…" : "Pré-visualizar transportes"}
            </button>
            {previa && (
              <button
                onClick={() => preverMut.mutate()}
                disabled={preverMut.isPending}
                className="inline-flex items-center gap-2 h-9 px-3 rounded border text-sm"
              >
                <RefreshCcw className="h-4 w-4" /> Recalcular
              </button>
            )}
          </div>
          {preverMut.error && (
            <div className="mt-3 text-xs text-destructive">Erro: {(preverMut.error as Error).message}</div>
          )}
        </div>

        {/* Resumo */}
        {previa && (
          <div className="grid grid-cols-2 md:grid-cols-6 gap-3">
            {(["total","pronto","sem_veiculo","conflito_veiculo","ja_existe","inativa"] as const).map((k) => (
              <div key={k} className="rounded-xl border bg-card p-3">
                <div className="text-[11px] uppercase text-muted-foreground">{k === "total" ? "Total" : SITUACAO_LABEL[k as SituacaoPreviaHemodialise]}</div>
                <div className="text-2xl font-semibold">{(resumo as Record<string, number>)[k]}</div>
              </div>
            ))}
          </div>
        )}

        {/* Resultado da geração */}
        {ultimoResultado && (
          <div className="rounded-xl border bg-success/10 text-success border-success/30 p-3 text-sm">
            {ultimoResultado.gerados} transporte(s) gerado(s), {ultimoResultado.pulados} pulado(s), {ultimoResultado.erros} erro(s).
          </div>
        )}

        {/* Tabela de prévia */}
        {previa && previa.length > 0 && (
          <div className="rounded-xl border bg-card overflow-hidden">
            <div className="flex items-center justify-between px-3 py-2 border-b bg-muted/30">
              <div className="text-xs">
                <button className="underline mr-3" onClick={() => toggleTodas(true)}>Selecionar geráveis</button>
                <button className="underline" onClick={() => toggleTodas(false)}>Limpar</button>
              </div>
              <button
                disabled={!podeGerar || gerarMut.isPending}
                onClick={() => gerarMut.mutate()}
                className="inline-flex items-center gap-2 h-9 px-3 rounded bg-primary text-primary-foreground text-sm font-medium disabled:opacity-50"
              >
                <PlayCircle className="h-4 w-4" />
                {gerarMut.isPending ? "Gerando…" : `Gerar ${selecionadas.size} transporte(s)`}
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-muted/50 text-xs uppercase text-muted-foreground">
                  <tr>
                    <th className="px-2 py-2 w-8"></th>
                    <th className="text-left px-2 py-2">Paciente</th>
                    <th className="text-left px-2 py-2">CPF</th>
                    <th className="text-left px-2 py-2">Data</th>
                    <th className="text-left px-2 py-2">Dia</th>
                    <th className="text-left px-2 py-2">Hemodiálise</th>
                    <th className="text-left px-2 py-2">Saída</th>
                    <th className="text-left px-2 py-2">Retorno</th>
                    <th className="text-left px-2 py-2">Município</th>
                    <th className="text-left px-2 py-2">Clínica</th>
                    <th className="text-left px-2 py-2">Veículo</th>
                    <th className="text-left px-2 py-2">Motorista</th>
                    <th className="text-left px-2 py-2">Situação</th>
                  </tr>
                </thead>
                <tbody>
                  {previa.map((p) => {
                    const disabled = p.situacao === "ja_existe" || p.situacao === "inativa" || p.situacao === "fora_vigencia";
                    return (
                      <tr key={p.key} className="border-t hover:bg-muted/20">
                        <td className="px-2 py-2 text-center">
                          <input
                            type="checkbox"
                            disabled={disabled}
                            checked={selecionadas.has(p.key)}
                            onChange={() => toggleUma(p.key, p.situacao)}
                          />
                        </td>
                        <td className="px-2 py-2 font-medium">{p.paciente_nome}</td>
                        <td className="px-2 py-2 font-mono text-xs">{p.cpf ?? "—"}</td>
                        <td className="px-2 py-2 text-xs">{formatarDataBR(p.data)}</td>
                        <td className="px-2 py-2 text-xs">{DIAS_SEMANA[p.dia_semana]?.curto ?? "—"}</td>
                        <td className="px-2 py-2 font-mono text-xs">{p.horario_sessao?.slice(0, 5)}</td>
                        <td className="px-2 py-2 font-mono text-xs">{p.horario_saida?.slice(0, 5) ?? "—"}</td>
                        <td className="px-2 py-2 font-mono text-xs">{p.horario_retorno?.slice(0, 5) ?? "—"}</td>
                        <td className="px-2 py-2 text-xs">{p.municipio}</td>
                        <td className="px-2 py-2 text-xs">{p.unidade_clinica ?? "—"}</td>
                        <td className="px-2 py-2 text-xs">
                          {p.veiculo_label ?? <span className="text-muted-foreground italic">sem veículo</span>}
                        </td>
                        <td className="px-2 py-2 text-xs">{p.motorista_nome ?? "—"}</td>
                        <td className="px-2 py-2">
                          <span className={`text-[11px] rounded-full px-2 py-0.5 border ${SITUACAO_CLASSE[p.situacao]}`}>
                            {SITUACAO_LABEL[p.situacao]}
                          </span>
                          {p.motivo && <div className="text-[11px] text-muted-foreground mt-0.5">{p.motivo}</div>}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {previa && previa.length === 0 && (
          <div className="rounded-xl border bg-card p-6 text-center text-sm text-muted-foreground">
            <Truck className="h-6 w-6 mx-auto mb-2 opacity-50" />
            Nenhum transporte a gerar no período selecionado.
          </div>
        )}
      </div>
    </>
  );
}
