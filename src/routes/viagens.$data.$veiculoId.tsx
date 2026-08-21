import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useMemo, useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { listarAgendamentos, getAcompanhantes, retirarDaViagem, type Agendamento } from "@/lib/agendamentos";
import { toast } from "sonner";
import { useQueryClient } from "@tanstack/react-query";
import { listarVeiculos } from "@/lib/veiculos";
import { agruparViagens } from "@/lib/viagens";
import { formatarDataBR, gerarRelatorioViagemPDF, gerarRelatorioCompactoPDF, gerarListaEmbarquePDF } from "@/lib/exporters";
import { FolhaSaidaPreviewDialog } from "@/components/FolhaSaidaPreviewDialog";
import { ordemSugeridaRota, agruparParadasRota, detectarProximidade, MOTIVO_LABEL, NIVEL_LABEL, type AgendamentoProximo } from "@/lib/proximidade";
import { Printer, FileDown, ArrowLeft, MapPin, Info, ClipboardCheck, UserMinus, UserPlus } from "lucide-react";
import { AdicionarAgendadosViagemDialog } from "@/components/AdicionarAgendadosViagemDialog";
import { useAuth } from "@/lib/auth";

export const Route = createFileRoute("/viagens/$data/$veiculoId")({
  validateSearch: (s: Record<string, unknown>) => ({
    motorista: typeof s.motorista === "string" ? s.motorista : "",
    saida: typeof s.saida === "string" ? s.saida : "",
    retorno: typeof s.retorno === "string" ? s.retorno : "",
  }),
  head: () => ({
    meta: [{ title: "Relatório da Viagem — Transporte de Pacientes" }],
  }),
  component: ViagemDetalhe,
});

function ViagemDetalhe() {
  const { isAdmin, isLogistica } = useAuth();
  const { data, veiculoId } = Route.useParams();
  const { motorista, saida, retorno } = Route.useSearch();
  const nav = useNavigate();
  const [folhaSaidaOpen, setFolhaSaidaOpen] = useState(false);
  const qc = useQueryClient();
  // Desassociação logística: retira o paciente da viagem sem excluir o agendamento.
  const [retirando, setRetirando] = useState<string | null>(null);
  const [adicionando, setAdicionando] = useState(false);

  async function onRetirar(r: Agendamento) {
    if (retirando) return;
    const ok = window.confirm(
      `Retirar ${r.nome_paciente} desta viagem?\n\nO agendamento será mantido: apenas o veículo, o motorista e os horários de saída/retorno serão removidos.`,
    );
    if (!ok) return;
    setRetirando(r.id);
    try {
      await retirarDaViagem(r.id);
      toast.success(`${r.nome_paciente} retirado(a) da viagem. Agendamento mantido.`);
      await qc.invalidateQueries({ queryKey: ["agendamentos"] });
    } catch (e) {
      toast.error((e as Error).message);
    } finally {
      setRetirando(null);
    }
  }

  const { data: rows = [] } = useQuery({ queryKey: ["agendamentos"], queryFn: listarAgendamentos });
  const { data: veiculos = [] } = useQuery({ queryKey: ["veiculos"], queryFn: listarVeiculos });

  const { data: viagens = [] } = useQuery({
    queryKey: ["viagens-detalhe-agrupadas", data, rows, veiculos],
    queryFn: () => agruparViagens(rows.filter((r) => r.data_viagem === data), veiculos),
    enabled: rows.length > 0 && veiculos.length > 0,
  });

  const viagem = useMemo(() => {
    return (viagens as any[]).find((v) =>
      v.veiculo_id === veiculoId &&
      (v.motorista_ref ?? "") === (motorista ?? "") &&
      v.horario_saida.slice(0, 5) === saida.slice(0, 5) &&
      (!retorno || v.horario_retorno_previsto.slice(0, 5) === retorno.slice(0, 5)),
    ) ?? null;
  }, [viagens, veiculoId, motorista, saida, retorno]);

  const pacientesOrdenados = useMemo(() => {
    if (!viagem) return [];
    return ordemSugeridaRota(viagem.pacientes as any[], (r: any) => ({
      municipio: r.municipio_destino,
      unidade: r.unidade_destino,
      bairro: null,
      cep: null,
      horario: r.horario_procedimento,
    }));
  }, [viagem]);

  // Paradas por município + unidade (rota por parada, não por paciente)
  const paradasIda = useMemo(() => {
    if (!viagem) return [];
    return agruparParadasRota(viagem.pacientes as any[], (r: any) => ({
      municipio: r.municipio_destino,
      unidade: r.unidade_destino,
      bairro: null,
      cep: null,
      horario: r.horario_procedimento,
    }));
  }, [viagem]);

  const paradasRetorno = useMemo(() => {
    // Retorno: mesmas paradas, ordenadas pelo ÚLTIMO horário do grupo
    return [...paradasIda]
      .sort((a, b) => (a.ultimoHorario ?? "99:99").localeCompare(b.ultimoHorario ?? "99:99"))
      .map((p, i) => ({ ...p, ordem: i + 1 }));
  }, [paradasIda]);


  // Sugestões de proximidade (agendamentos da mesma data fora desta viagem)
  const [proximos, setProximos] = useState<AgendamentoProximo[]>([]);
  useEffect(() => {
    if (!viagem) { setProximos([]); return; }
    const idsViagem = new Set((viagem.pacientes as any[]).map((p: any) => p.id));
    // Usa o destino principal como referência base
    const base = (viagem.pacientes as any[])[0];
    if (!base) { setProximos([]); return; }
    let cancel = false;
    detectarProximidade({
      data_viagem: viagem.data_viagem,
      unidade_destino: viagem.unidade_destino_principal,
      municipio_destino: viagem.municipio_destino_principal,
      bairro_destino: base.bairro,
      cep_destino: base.cep,
      horario_procedimento: base.horario_procedimento,
    }).then((r: any[]) => {
      if (cancel) return;
      setProximos(r.filter((p: any) => !idsViagem.has(p.agendamento.id)));
    }).catch(() => { if (!cancel) setProximos([]); });
    return () => { cancel = true; };
  }, [viagem]);

  if (!(isAdmin || isLogistica)) {
    return <div className="p-10 text-sm text-muted-foreground">Acesso restrito à Logística/Administrador.</div>;
  }

  if (!viagem) {
    return (
      <div className="p-10 text-sm">
        Viagem não encontrada (data {formatarDataBR(data)}, saída {saida}).{" "}
        <Link to="/viagens" className="text-primary underline">Voltar</Link>
      </div>
    );
  }

  return (
    <div className="bg-white text-black min-h-screen">
      <div className="no-print bg-card text-foreground border-b px-6 py-3 flex items-center justify-between sticky top-0 z-10">
        <button onClick={() => nav({ to: "/viagens" })} className="inline-flex items-center gap-1 text-sm">
          <ArrowLeft className="h-4 w-4" /> Voltar
        </button>
        <div className="flex items-center gap-2 flex-wrap">
          <button onClick={() => window.print()} className="inline-flex items-center gap-1.5 h-9 px-3 rounded border text-xs"><Printer className="h-3.5 w-3.5" /> Imprimir</button>
          <button onClick={() => gerarRelatorioViagemPDF(viagem)} className="inline-flex items-center gap-1.5 h-9 px-3 rounded bg-primary text-primary-foreground text-xs" title="Relatório operacional completo com rota sugerida, blocos e observações"><FileDown className="h-3.5 w-3.5" /> Relatório Completo</button>
          <button onClick={() => gerarRelatorioCompactoPDF(viagem)} className="inline-flex items-center gap-1.5 h-9 px-3 rounded bg-emerald-600 text-white text-xs" title="Somente dados do paciente — economia de folhas"><FileDown className="h-3.5 w-3.5" /> Relatório Compacto</button>
          <button onClick={() => gerarListaEmbarquePDF(viagem)} className="inline-flex items-center gap-1.5 h-9 px-3 rounded bg-amber-500 text-white text-xs" title="Para o motorista — com acompanhantes e espaço para assinatura/horários"><FileDown className="h-3.5 w-3.5" /> Lista de Embarque</button>
          <button onClick={() => setFolhaSaidaOpen(true)} className="inline-flex items-center gap-1.5 h-9 px-3 rounded bg-blue-600 text-white text-xs font-semibold shadow-sm hover:bg-blue-700 transition-colors" title="Gerar Folha de Saída oficial do motorista"><ClipboardCheck className="h-3.5 w-3.5" /> Gerar Folha de Saída</button>
        </div>
      </div>

      <FolhaSaidaPreviewDialog 
        open={folhaSaidaOpen} 
        onOpenChange={setFolhaSaidaOpen} 
        viagem={viagem} 
      />

      <article className="max-w-4xl mx-auto px-8 py-8 print:p-0 print:max-w-none">
        <header className="text-center mb-4">
          <h1 className="text-xl font-bold uppercase">Relatório de Transporte de Pacientes</h1>
          <p className="text-sm">Secretaria Municipal de Saúde · Barra do Piraí</p>
        </header>

        <section className="border rounded p-3 grid grid-cols-2 gap-y-1 text-sm mb-4">
          <div><strong>DATA:</strong> {formatarDataBR(viagem.data_viagem)}</div>
          <div><strong>HORÁRIO DE SAÍDA:</strong> {viagem.horario_saida.slice(0, 5)}</div>
          <div><strong>VEÍCULO:</strong> {viagem.veiculo_nome.toUpperCase()}</div>
          <div><strong>PLACA:</strong> {(viagem.veiculo_placa || "—").toUpperCase()}</div>
          <div className="col-span-2"><strong>MOTORISTA:</strong> {(viagem.motorista_nome || "—").toUpperCase()}{viagem.motorista_telefone ? ` · Tel.: ${viagem.motorista_telefone}` : ""}</div>
          <div className="col-span-2"><strong>DESTINO PRINCIPAL:</strong> {viagem.unidade_destino_principal.toUpperCase()} — {viagem.municipio_destino_principal.toUpperCase()}</div>
        </section>

        {proximos.length > 0 && (
          <section className="no-print rounded-lg border border-warning/40 bg-warning/5 p-3 mb-4 text-xs">
            <div className="flex items-start gap-2">
              <Info className="h-4 w-4 text-warning shrink-0 mt-0.5" />
              <div className="flex-1">
                <p className="font-semibold mb-1">Existem pacientes ou unidades próximas nesta data. Avalie incluir na mesma viagem.</p>
                <ul className="space-y-1">
                  {proximos.slice(0, 8).map((p) => (
                    <li key={p.agendamento.id} className="leading-tight">
                      <strong>{p.agendamento.nome_paciente}</strong> · {p.agendamento.unidade_destino} ({p.agendamento.municipio_destino})
                      {p.agendamento.bairro ? ` · ${p.agendamento.bairro}` : ""}
                      {p.agendamento.cep ? ` · CEP ${p.agendamento.cep}` : ""}
                      {" — "}<em>{NIVEL_LABEL[p.nivel]} · {MOTIVO_LABEL[p.motivo]}</em>
                    </li>
                  ))}
                </ul>
                <p className="text-[10px] text-muted-foreground mt-1">Sugestão apenas — não adiciona automaticamente à viagem.</p>
              </div>
            </div>
          </section>
        )}

        <h2 className="text-sm font-bold uppercase mb-1 flex items-center gap-2">
          <MapPin className="h-3.5 w-3.5 text-primary" /> Rota Sugerida — Ida ({paradasIda.length} parada{paradasIda.length === 1 ? "" : "s"})
        </h2>
        <p className="text-[11px] text-gray-600 mb-2 italic">
          Agrupamento por município + unidade. Deixar todos os pacientes de cada parada antes do primeiro horário do grupo.
        </p>
        <table className="w-full text-xs border mb-4">
          <thead className="bg-gray-100">
            <tr>
              <th className="border px-2 py-1 text-left">#</th>
              <th className="border px-2 py-1 text-left">Município</th>
              <th className="border px-2 py-1 text-left">Unidade</th>
              <th className="border px-2 py-1 text-left">1º Horário</th>
              <th className="border px-2 py-1 text-left">Último</th>
              <th className="border px-2 py-1 text-left">Pacientes</th>
            </tr>
          </thead>
          <tbody>
            {(paradasIda as any[]).map((p: any) => (
              <tr key={`ida-${p.ordem}`}>
                <td className="border px-2 py-1 font-mono text-center">{p.ordem}</td>
                <td className="border px-2 py-1">{p.municipio}</td>
                <td className="border px-2 py-1">{p.unidade}</td>
                <td className="border px-2 py-1 font-mono">{p.primeiroHorario ?? "—"}</td>
                <td className="border px-2 py-1 font-mono">{p.ultimoHorario ?? "—"}</td>
                <td className="border px-2 py-1">
                  {p.quantidade} · {(p.itens as any[]).map((r: any) => r.nome_paciente).join(", ")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <h2 className="text-sm font-bold uppercase mb-1 flex items-center gap-2">
          <MapPin className="h-3.5 w-3.5 text-primary" /> Rota Sugerida — Retorno
        </h2>
        <p className="text-[11px] text-gray-600 mb-2 italic">
          Buscar conforme finalização dos atendimentos. Ordem sugerida pelo último horário conhecido de cada parada.
        </p>
        <table className="w-full text-xs border mb-4">
          <thead className="bg-gray-100">
            <tr>
              <th className="border px-2 py-1 text-left">#</th>
              <th className="border px-2 py-1 text-left">Município</th>
              <th className="border px-2 py-1 text-left">Unidade</th>
              <th className="border px-2 py-1 text-left">Último Horário</th>
              <th className="border px-2 py-1 text-left">Pacientes</th>
            </tr>
          </thead>
          <tbody>
            {(paradasRetorno as any[]).map((p: any) => (
              <tr key={`ret-${p.ordem}`}>
                <td className="border px-2 py-1 font-mono text-center">{p.ordem}</td>
                <td className="border px-2 py-1">{p.municipio}</td>
                <td className="border px-2 py-1">{p.unidade}</td>
                <td className="border px-2 py-1 font-mono">{p.ultimoHorario ?? "—"}</td>
                <td className="border px-2 py-1">
                  {p.quantidade} · {(p.itens as any[]).map((r: any) => r.nome_paciente).join(", ")}
                </td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="flex items-center justify-between gap-3 mb-1">
          <h2 className="text-sm font-bold uppercase flex items-center gap-2">
            <MapPin className="h-3.5 w-3.5 text-primary" /> Relação de Pacientes ({viagem.total_pacientes})
          </h2>
          <button
            onClick={() => setAdicionando(true)}
            className="no-print inline-flex items-center gap-1.5 h-8 px-3 rounded bg-primary text-primary-foreground text-xs font-semibold"
          >
            <UserPlus className="h-3.5 w-3.5" /> Adicionar pacientes já agendados
          </button>
        </div>
        {adicionando && (
          <AdicionarAgendadosViagemDialog 
            viagem={viagem as any} 
            rows={rows} 
            onClose={async () => {
              setAdicionando(false);
              await qc.invalidateQueries({ queryKey: ["agendamentos"] });
              await qc.refetchQueries({ queryKey: ["agendamentos"] });
            }} 
          />
        )}
        <p className="text-[11px] text-gray-600 mb-2 italic">
          Detalhes por paciente, ordenados conforme a rota sugerida.
        </p>

        <table className="w-full text-xs border mb-4">
          <thead className="bg-gray-100">
            <tr>
              <th className="border px-2 py-1 text-left">Ordem</th>
              <th className="border px-2 py-1 text-left">Paciente / CPF / CNS</th>
              <th className="border px-2 py-1 text-left">Acompanhante(s) / CPF</th>
              <th className="border px-2 py-1 text-left">Endereço / Bairro / CEP</th>
              <th className="border px-2 py-1 text-left">Unidade / Destino</th>
              <th className="border px-2 py-1 text-left">Horário</th>
              <th className="border px-2 py-1 text-left no-print">Ações</th>
            </tr>
          </thead>
          <tbody>
            {(pacientesOrdenados as any[]).map(({ item: r, ordem }: any) => {
              const endereco = [r.logradouro, r.numero, r.complemento].filter(Boolean).join(", ");
              const acomp = getAcompanhantes(r);
              return (
                <tr key={r.id}>
                  <td className="border px-2 py-1 align-top font-mono text-center">{ordem}</td>
                  <td className="border px-2 py-1 align-top">
                    <div className="font-semibold uppercase">{r.nome_paciente}</div>
                    <div>CPF {r.cpf}</div>
                    {r.cns && <div>CNS {r.cns}</div>}
                    <div>{r.telefone}</div>
                  </td>
                  <td className="border px-2 py-1 align-top">
                    {acomp.length === 0 ? "—" : acomp.map((a: any, i: number) => (
                      <div key={i}>
                        {i + 1}) {a.nome || "(a preencher)"}{a.cpf ? ` · CPF ${a.cpf}` : ""}{a.vinculo ? ` (${a.vinculo})` : ""}
                      </div>
                    ))}
                  </td>
                  <td className="border px-2 py-1 align-top">
                    <div>{endereco || "—"}</div>
                    <div>{r.bairro ?? "—"} · {r.cidade ?? "—"}</div>
                    <div className="font-mono">CEP {r.cep ?? "—"}</div>
                  </td>
                  <td className="border px-2 py-1 align-top">
                    <div className="font-semibold">{r.unidade_destino}</div>
                    <div>{r.municipio_destino}</div>
                  </td>
                  <td className="border px-2 py-1 align-top font-mono">{r.horario_procedimento.slice(0, 5)}</td>
                  <td className="border px-2 py-1 align-top no-print text-center">
                    <button
                      onClick={() => onRetirar(r)}
                      disabled={retirando === r.id}
                      className="inline-flex items-center gap-1 px-2 py-1 rounded border border-destructive/40 text-destructive text-[11px] font-semibold hover:bg-destructive/10 disabled:opacity-60"
                      title="Retirar da viagem (mantém o agendamento)"
                    >
                      <UserMinus className="h-3 w-3" /> {retirando === r.id ? "..." : "Retirar"}
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>


        {/* Bloco em branco para o motorista preencher acompanhantes */}
        {(viagem.pacientes || []).map((r: any, i: number) => {
          const qtd = getAcompanhantes(r).length;
          if (qtd === 0) return null;
          return (
            <section key={`acomp-${r.id}`} className="mb-4 break-inside-avoid">
              <h3 className="text-xs font-bold uppercase">Paciente {i + 1}: {r.nome_paciente} — {qtd} acompanhante(s)</h3>
              <table className="w-full text-xs border mt-1">
                <thead className="bg-gray-50">
                  <tr>
                    <th className="border px-2 py-1 w-28 text-left">#</th>
                    <th className="border px-2 py-1 text-left">Nome</th>
                    <th className="border px-2 py-1 w-44 text-left">CPF</th>
                  </tr>
                </thead>
                <tbody>
                  {Array.from({ length: qtd }, (_, n) => (
                    <tr key={n}>
                      <td className="border px-2 py-3">Acompanhante {n + 1}</td>
                      <td className="border px-2 py-3">&nbsp;</td>
                      <td className="border px-2 py-3">&nbsp;</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>
          );
        })}

        <section className="mt-8 grid grid-cols-2 gap-8 break-inside-avoid">
          <div className="text-center">
            <div className="border-t border-black pt-1 text-xs">Assinatura do Motorista</div>
          </div>
          <div className="text-center">
            <div className="border-t border-black pt-1 text-xs">Responsável pela Logística</div>
          </div>
        </section>

        <section className="mt-6">
          <h3 className="text-xs font-bold uppercase">Observações da viagem</h3>
          <div className="border border-black/40 h-24 mt-1"></div>
        </section>

        <p className="text-[10px] text-gray-600 mt-4">Emitido em {new Date().toLocaleString("pt-BR")}</p>
      </article>

      <style>{`
        @media print {
          .no-print { display:none !important; }
          @page { size: A4 portrait; margin: 12mm; }
          body { background: white; }
        }
      `}</style>
    </div>
  );
}
