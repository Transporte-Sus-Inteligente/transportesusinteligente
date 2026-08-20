HOTFIX CRÍTICO — DIAGNÓSTICO E CORREÇÃO DO ERRO AO SALVAR DIÁRIA

O erro “Erro ao salvar diária” continua ocorrendo mesmo após as correções anteriores.

Nesta execução, NÃO faça melhorias visuais e NÃO altere outras funcionalidades.

O objetivo é exclusivamente localizar e corrigir a causa real do erro de persistência.

1. REPRODUZIR O ERRO

Na tela Relatórios por Viagem, abra uma viagem válida e tente salvar:

Possui diária: Sim

Valor: R$ 230,17

Reproduza o erro exatamente como o usuário está recebendo.

Não avance enquanto não conseguir identificar o ponto exato da falha.

2. INSPECIONAR FRONTEND

Verifique o código responsável pelo botão Salvar do modal de diária.

Identifique:

função chamada;

payload enviado;

id utilizado para identificar a viagem;

ids dos agendamentos envolvidos;

formato de possui_diaria;

formato de valor_diaria;

conversão do valor 230,17;

campos extras enviados;

valores undefined;

valores null;

eventual envio ainda existente de km_inicial ou km_final.

Registrar no relatório o payload real enviado.

O valor monetário deve ser convertido antes de persistir:

230,17 → 230.17

Nunca enviar "230,17" diretamente para coluna numeric/decimal.

3. INSPECIONAR A OPERAÇÃO SUPABASE

Localize exatamente qual operação está sendo utilizada:

.update()

.upsert()

RPC

Edge Function

outra função

Verifique a resposta completa do Supabase:

error.code

error.message

error.details

error.hint

Não substituir o erro técnico por uma mensagem genérica antes de registrá-lo.

Durante o diagnóstico, registrar no console/log seguro a mensagem real do Supabase.

4. VERIFICAR A TABELA E AS COLUNAS

Confirme no banco:

Tabela realmente atualizada

Qual tabela recebe:

possui_diaria

valor_diaria

Verifique se as colunas existem no ambiente atual de produção.

Confirmar:

nome exato;

tipo;

nullable;

default;

constraint;

trigger;

policy RLS.

Especial atenção para o caso de a migration existir no projeto, mas ainda não ter sido aplicada ao banco utilizado pelo site publicado.

5. VERIFICAR RLS

Teste se o usuário logado possui permissão de UPDATE nos registros da viagem.

Revisar as policies da tabela utilizada.

Executar teste controlado:

SELECT funciona?

UPDATE simples funciona?

UPDATE de possui_diaria funciona?

UPDATE de valor_diaria funciona?

Se SELECT funcionar e UPDATE falhar, verificar RLS imediatamente.

Não desabilitar RLS como solução.

Corrigir a policy com escopo mínimo necessário.

6. VERIFICAR IDENTIFICAÇÃO DA VIAGEM

A interface trabalha com “viagem/grupo logístico”, porém os dados podem estar armazenados em agendamentos.

Confirme se o código está tentando atualizar:

um viagem_id que não existe;

um id de grupo calculado no frontend;

vários agendamentos;

um registro inexistente;

uma tabela diferente da esperada.

Mapeie claramente:

cartão da viagem
→ identificador utilizado
→ registros no banco
→ update realizado.

Se a diária atualmente é replicada nos agendamentos da mesma viagem, a atualização deve encontrar corretamente todos os registros desse grupo.

7. TESTE ISOLADO NO BANCO

Antes de testar novamente pela interface, faça uma atualização controlada no registro real usado no teste:

possui_diaria = true

valor_diaria = 230.17

Se falhar diretamente no banco, documente o erro.

Se funcionar diretamente no banco e falhar pela aplicação, o problema está no frontend/payload/RLS/contexto.

Use essa distinção para localizar a causa.

8. VERIFICAR TRIGGERS E AUDITORIA

Como o módulo registra histórico, verifique se algum trigger ou função de auditoria está causando rollback.

Validar:

trigger de UPDATE;

função de histórico;

foreign keys;

referências de usuário;

campos obrigatórios no log;

JSON antigo/novo;

permissões da função.

Se a atualização principal estiver correta, mas o trigger de auditoria falhar, corrigir a auditoria sem perder rastreabilidade.

9. TRATAMENTO DE ERRO

Depois de corrigir a causa raiz, melhorar a resposta da interface.

Em desenvolvimento/log técnico, registrar a mensagem real.

Para o usuário, apresentar mensagem compreensível, por exemplo:

“Não foi possível salvar a diária. Verifique os dados e tente novamente.”

Mas não mascarar erros técnicos nos logs.

10. TESTES OBRIGATÓRIOS

Após a correção, executar:

Teste 1

Possui diária = Sim
Valor = 230,17

Esperado:

salva;

banco contém true e 230.17.

Teste 2

Editar para R$ 250,00.

Esperado:

salva;

histórico registra valor anterior e novo.

Teste 3

Possui diária = Não.

Esperado:

salva;

valor fica NULL ou conforme regra definida.

Teste 4

Reabrir modal.

Esperado:

dados salvos aparecem corretamente.

Teste 5

Atualizar página.

Esperado:

dados continuam persistidos.

Teste 6

Gerar PDF após salvar.

Esperado:

valor correto;

KM permanece em branco no documento.

11. ENTREGA OBRIGATÓRIA

Não responda apenas “corrigido”.

Informe:

causa exata do erro;

mensagem técnica retornada pelo Supabase;

tabela afetada;

coluna ou policy envolvida;

se havia migration não aplicada;

se havia problema de RLS;

se havia erro de conversão monetária;

se havia problema de identificação da viagem;

arquivos alterados;

migration aplicada, se houver;

resultado de cada teste.

Não avance para nenhuma outra melhoria até o salvamento da diária estar efetivamente funcionando no ambiente publicado.
import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, useMemo } from "react";
import { getAcompanhantes, listarAgendamentosPorTipo, type Agendamento } from "@/lib/agendamentos";
import { PageHeader } from "@/components/AppShell";
import { DateRangeFilter, formatRangeBR } from "@/components/DateRangeFilter";
import { exportarExcel, formatarDataBR } from "@/lib/exporters";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { runBackupAndDiagnostic } from "@/lib/backupDiagnostico";
import { toast } from "sonner";
import { executarResetAgendamentos } from "@/lib/resetAgendamentos";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Users, MapPin, Building2, CheckCircle2, XCircle, AlertCircle,
  CalendarPlus, ClipboardList, Truck, UsersRound, Baby, Download, FileDown, Activity,
  Database, ShieldCheck
} from "lucide-react";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Dashboard — Transporte de Pacientes" },
      { name: "description", content: "Painel analítico do transporte de pacientes." },
    ],
  }),
  component: Dashboard,
});

const FAIXAS: { label: string; min: number; max: number }[] = [
  { label: "0-12 (Criança)", min: 0, max: 12 },
  { label: "13-17 (Adolescente)", min: 13, max: 17 },
  { label: "18-29 (Jovem)", min: 18, max: 29 },
  { label: "30-59 (Adulto)", min: 30, max: 59 },
  { label: "60+ (Idoso)", min: 60, max: 200 },
];

function Dashboard() {
  const today = new Date().toISOString().slice(0, 10);
  const qc = useQueryClient();
  const [inicio, setInicio] = useState(today);
  const [fim, setFim] = useState(today);
  const [backupStatus, setBackupStatus] = useState<any>(null);
  const [resetStatus, setResetStatus] = useState<any>(null);
  const [resetSimulacao, setResetSimulacao] = useState<any>(null);

  const { data: rows = [], isLoading } = useQuery({
    queryKey: ["agendamentos"],
    queryFn: () => listarAgendamentosPorTipo("todos"),
  });

  const handleBackup = async () => {
    try {
      setBackupStatus({ loading: true, message: "Iniciando..." });
      await runBackupAndDiagnostic((s) => setBackupStatus(s));
    } catch (e) {
      // erro já tratado na lib
    } finally {
      setTimeout(() => setBackupStatus(null), 5000);
    }
  };

  const handleResetSimulacao = async () => {
    try {
      setResetStatus({ loading: true });
      const stats = await executarResetAgendamentos(true);
      if (stats.success) {
        setResetSimulacao(stats);
      }
    } finally {
      setResetStatus(null);
    }
  };

  const handleResetReal = async () => {
    if (!resetSimulacao) return;
    try {
      setResetStatus({ loading: true });
      const stats = await executarResetAgendamentos(false);
      if (stats.success) {
        toast.success("Reset concluído com sucesso.");
        window.location.reload();
      }
    } finally {
      setResetStatus(null);
    }
  };

  const noPeriodo = (rows as Agendamento[]).filter((r) => r.data_viagem >= inicio && r.data_viagem <= fim);
  const ativos = noPeriodo.filter((r) => r.status !== "Cancelado");

  const totalPacientes = ativos.length;
  const comTransporte = ativos.filter((r) => !!r.veiculo || !!r.veiculo_placa || !!r.motorista_nome).length;
  const totalAcompanhantes = ativos.reduce((sum, r) => sum + getAcompanhantes(r).length, 0);
  const totalPassageiros = totalPacientes + totalAcompanhantes;

  const confirmados = ativos.filter((r) => r.status === "Confirmado").length;
  const realizados = ativos.filter((r) => r.status === "Realizado").length;
  const cancelados = noPeriodo.filter((r) => r.status === "Cancelado").length;
  const faltosos = ativos.filter((r) => r.status === "Faltou").length;

  const porMunicipio = useMemo(() => agrupar(ativos, (r) => r.municipio_destino || ""), [ativos]);
  const porUnidade = useMemo(() => agrupar(ativos, (r) => r.unidade_destino || ""), [ativos]);
  const porProcedimento = useMemo(() => agrupar(ativos, (r) => r.procedimento || ""), [ativos]);
  const porRaca = useMemo(() => agrupar(ativos, (r) => r.raca_cor || "Não informada"), [ativos]);

  const porIdade = useMemo(() => {
    const out = FAIXAS.map((f) => ({ ...f, total: 0 }));
    let semIdade = 0;
    for (const r of ativos) {
      if (r.idade == null) { semIdade++; continue; }
      const f = out.find((x) => r.idade! >= x.min && r.idade! <= x.max);
      if (f) f.total++;
    }
    return { faixas: out, semIdade };
  }, [ativos]);

  const isHoje = inicio === today && fim === today;

  function exportPDFAnalitico() {
    const doc = new jsPDF();
    doc.setFontSize(14);
    doc.text("Secretaria Municipal de Saúde · Barra do Piraí", 14, 15);
    doc.setFontSize(11);
    doc.text(`Painel Analítico — ${formatRangeBR(inicio, fim)}`, 14, 22);
    doc.setFontSize(9);
    doc.text(
      `Pacientes: ${totalPacientes}  ·  Acompanhantes: ${totalAcompanhantes}  ·  Passageiros: ${totalPassageiros}  ·  Com transporte: ${comTransporte}`,
      14, 28,
    );
    doc.text(
      `Confirmados: ${confirmados}  ·  Realizados: ${realizados}  ·  Faltosos: ${faltosos}  ·  Cancelados: ${cancelados}`,
      14, 33,
    );

    let y = 40;
    const sec = (title: string, head: string[], body: (string | number)[][]) => {
      doc.setFontSize(11);
      doc.setTextColor(40, 80, 130);
      doc.text(title, 14, y);
      y += 2;
      autoTable(doc, {
        startY: y + 1,
        styles: { fontSize: 8, cellPadding: 1.5 },
        headStyles: { fillColor: [40, 80, 130] },
        head: [head],
        body,
      });
      // @ts-expect-error lastAutoTable injetado pelo plugin
      y = (doc.lastAutoTable?.finalY ?? y) + 8;
      if (y > 260) { doc.addPage(); y = 15; }
    };

    sec("Ranking de Municípios de Destino", ["Município", "Pacientes"], porMunicipio.map(([k, v]) => [k, v]));
    sec("Ranking de Unidades de Destino", ["Unidade", "Pacientes"], porUnidade.map(([k, v]) => [k, v]));
    sec("Ranking de Procedimentos", ["Procedimento", "Pacientes"], porProcedimento.map(([k, v]) => [k, v]));
    sec(
      "Pacientes por Faixa Etária",
      ["Faixa", "Pacientes"],
      [...porIdade.faixas.map((f) => [f.label, f.total] as [string, number]),
       ["Sem data de nascimento", porIdade.semIdade]],
    );
    sec("Pacientes por Raça/Cor", ["Raça/Cor", "Pacientes"], porRaca.map(([k, v]) => [k, v]));

    doc.setFontSize(8);
    doc.setTextColor(100);
    doc.text(`Emitido em ${new Date().toLocaleString("pt-BR")}`, 14, 290);
    const tag = inicio === fim ? inicio : `${inicio}_a_${fim}`;
    doc.save(`painel-analitico-${tag}.pdf`);
  }

  return (
    <>
      <PageHeader
        title="Dashboard"
        description={isHoje ? `Resumo de hoje — ${formatRangeBR(inicio, fim)}` : `Período: ${formatRangeBR(inicio, fim)}`}
        actions={
          <div className="flex flex-wrap gap-2 items-center">
            <DateRangeFilter inicio={inicio} fim={fim} onChange={(i, f) => { setInicio(i); setFim(f); }} />
            <button
              onClick={handleBackup}
              disabled={backupStatus?.loading}
              title="Executar backup completo de Pacientes, Agendamentos e Unidades"
              className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-info text-info-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-50"
            >
              <Database className={`h-4 w-4 ${backupStatus?.loading ? 'animate-spin' : ''}`} />
              {backupStatus?.loading 
                ? `${backupStatus.pacientesTotal ? `P:${backupStatus.pacientes}/${backupStatus.pacientesTotal}` : 'Backup...'}` 
                : "Backup Completo V2"}
            </button>
            <button
              onClick={() => exportarExcel(ativos as Agendamento[], `painel-${inicio === fim ? inicio : `${inicio}_a_${fim}`}`)}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-success text-success-foreground text-sm font-semibold hover:opacity-90"
            >
              <Download className="h-4 w-4" /> Excel
            </button>
            <button
              onClick={exportPDFAnalitico}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-lg border text-sm font-semibold hover:bg-muted"
            >
              <FileDown className="h-4 w-4" /> PDF analítico
            </button>
            <Link to="/novo" search={{ type: 'intermunicipal', paciente: undefined, viagem_data: undefined, viagem_veiculo: undefined, viagem_motorista: undefined, viagem_saida: undefined, viagem_retorno: undefined, viagem_municipio: undefined, viagem_unidade: undefined, viagem_local_saida: undefined, viagem_obs: undefined }} className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90">
              <CalendarPlus className="h-4 w-4" /> Novo
            </Link>
            <Link to="/agenda" className="inline-flex items-center gap-2 h-10 px-4 rounded-lg border text-sm font-semibold hover:bg-muted">
              <ClipboardList className="h-4 w-4" /> Agenda
            </Link>
            <AlertDialog>
              <AlertDialogTrigger asChild>
                <button
                  onClick={handleResetSimulacao}
                  disabled={backupStatus?.loading || resetStatus?.loading}
                  className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-destructive text-destructive-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-50"
                >
                  <ShieldCheck className="h-4 w-4" />
                  Reset Agendamentos
                </button>
              </AlertDialogTrigger>
              <AlertDialogContent className="max-w-2xl">
                <AlertDialogHeader>
                  <AlertDialogTitle className="text-destructive flex items-center gap-2 text-xl">
                    <ShieldCheck className="h-6 w-6" />
                    RESET CONTROLADO DE AGENDAMENTOS
                  </AlertDialogTitle>
                  <AlertDialogDescription className="space-y-4 pt-4">
                    {!resetSimulacao ? (
                      <div className="flex flex-col items-center justify-center p-8 gap-4">
                        <Activity className="h-8 w-8 animate-spin text-primary" />
                        <p>Consultando base de dados para simulação...</p>
                      </div>
                    ) : (
                      <>
                        <div className="p-6 bg-muted/50 border rounded-xl space-y-4">
                          <p className="text-xs uppercase text-muted-foreground font-bold tracking-widest">
                            Simulação Baseada em Dados Reais:
                          </p>
                          <div className="grid grid-cols-2 gap-y-3 gap-x-8 text-sm">
                            <span className="text-muted-foreground">Agendamentos Identificados:</span> 
                            <span className="text-right font-bold text-lg tabular-nums">{resetSimulacao.agendamentosAntes}</span>
                            
                            <span className="text-muted-foreground">Pacientes Cadastrados:</span> 
                            <span className="text-right font-bold text-lg tabular-nums">{resetSimulacao.pacientesAntes}</span>
                            
                            <span className="text-muted-foreground">Unidades de Saúde:</span> 
                            <span className="text-right font-bold text-lg tabular-nums">{resetSimulacao.unidadesAntes}</span>

                            <div className="col-span-2 border-t pt-3 my-1"></div>

                            <span className="font-semibold text-destructive">Agendamentos a remover:</span> 
                            <span className="text-right font-bold text-lg text-destructive tabular-nums">-{resetSimulacao.agendamentosAntes}</span>
                            
                            <span className="font-semibold text-success">Pacientes a remover:</span> 
                            <span className="text-right font-bold text-lg text-success tabular-nums">0</span>
                            
                            <span className="font-semibold text-success">Unidades a remover:</span> 
                            <span className="text-right font-bold text-lg text-success tabular-nums">0</span>
                          </div>
                        </div>
                        
                        <div className="space-y-2">
                          <p className="font-bold text-destructive flex items-center gap-2">
                            <AlertCircle className="h-4 w-4" />
                            REGRA ABSOLUTA DE INTEGRIDADE
                          </p>
                          <p className="text-sm leading-relaxed">
                            Esta operação é <strong>irreversível</strong> para agendamentos, mas garante que os 
                            <strong> {resetSimulacao.pacientesAntes} pacientes</strong> e 
                            <strong> {resetSimulacao.unidadesAntes} unidades</strong> permaneçam intactos. 
                            Histórico de alterações e trechos de hemodiálise serão limpos.
                          </p>
                        </div>
                      </>
                    )}
                  </AlertDialogDescription>
                </AlertDialogHeader>
                <AlertDialogFooter className="mt-6 border-t pt-4">
                  <AlertDialogCancel onClick={() => setResetSimulacao(null)}>Cancelar</AlertDialogCancel>
                  <AlertDialogAction 
                    disabled={!resetSimulacao || resetStatus?.loading}
                    onClick={handleResetReal}
                    className="bg-destructive text-destructive-foreground hover:bg-destructive/90 min-w-[160px]"
                  >
                    {resetStatus?.loading ? "Processando..." : "CONFIRMAR RESET"}
                  </AlertDialogAction>
                </AlertDialogFooter>
              </AlertDialogContent>
            </AlertDialog>
          </div>
        }
      />
      <div className="p-8 space-y-8">
        {isLoading ? (
          <p className="text-sm text-muted-foreground">Carregando…</p>
        ) : (
          <>
            <section>
              <h2 className="text-xs uppercase tracking-wide text-muted-foreground font-semibold mb-3">Passageiros no período</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                <Stat icon={Users} label="Pacientes" value={totalPacientes} tone="primary" />
                <Stat icon={UsersRound} label="Acompanhantes" value={totalAcompanhantes} tone="success" />
                <Stat icon={Users} label="Total de passageiros" value={totalPassageiros} tone="primary" highlight />
                <Stat icon={Truck} label="Com transporte registrado" value={comTransporte} tone="info" />
              </div>
            </section>

            <section>
              <h2 className="text-xs uppercase tracking-wide text-muted-foreground font-semibold mb-3">Status</h2>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
                <Stat icon={CheckCircle2} label="Confirmados" value={confirmados} tone="success" />
                <Stat icon={Activity} label="Realizados" value={realizados} tone="info" />
                <Stat icon={AlertCircle} label="Faltosos" value={faltosos} tone="warning" />
                <Stat icon={XCircle} label="Cancelados" value={cancelados} tone="destructive" />
              </div>
            </section>

            <section>
              <h2 className="text-xs uppercase tracking-wide text-muted-foreground font-semibold mb-3">Pacientes por faixa etária</h2>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
                {porIdade.faixas.map((f) => (
                  <Stat key={f.label} icon={Baby} label={f.label} value={f.total} tone="info" />
                ))}
                <Stat icon={Baby} label="Sem data de nasc." value={porIdade.semIdade} tone="warning" />
              </div>
            </section>

            <section className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              <RankCard icon={MapPin} title="Ranking — Municípios de destino" rows={porMunicipio} />
              <RankCard icon={Building2} title="Ranking — Unidades de destino" rows={porUnidade} />
              <RankCard icon={ClipboardList} title="Procedimentos mais agendados" rows={porProcedimento} />
              <RankCard icon={Users} title="Pacientes por raça/cor" rows={porRaca} />
            </section>

            <p className="text-xs text-muted-foreground">
              Período analisado: {formatRangeBR(inicio, fim)} · {ativos.length} agendamento(s) ativo(s) ·
              {" "}{noPeriodo.length} no total (incluindo cancelados) · Atualizado em {formatarDataBR(today)}
            </p>
          </>
        )}
      </div>
    </>
  );
}

function agrupar<T>(rows: T[], key: (r: T) => string) {
  const m = new Map<string, number>();
  for (const r of rows) {
    const k = key(r) || "—";
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}

function Stat({ icon: Icon, label, value, tone, highlight }: {
  icon: React.ComponentType<{ className?: string }>; label: string; value: number;
  tone: "primary" | "success" | "warning" | "destructive" | "info";
  highlight?: boolean;
}) {
  const tones = {
    primary: "bg-primary/10 text-primary",
    success: "bg-success/10 text-success",
    warning: "bg-warning/15 text-warning-foreground",
    destructive: "bg-destructive/10 text-destructive",
    info: "bg-info/10 text-info",
  } as const;
  return (
    <div className={`rounded-xl border bg-card p-4 shadow-sm ${highlight ? "ring-2 ring-primary/25" : ""}`}>
      <div className="flex items-center gap-2">
        <div className={`h-6 w-6 rounded-md grid place-items-center shrink-0 ${tones[tone]}`}>
          <Icon className="h-3.5 w-3.5" />
        </div>
        <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-medium leading-tight">
          {label}
        </p>
      </div>
      <p className="mt-2 text-2xl font-semibold text-foreground tabular-nums">{value}</p>
    </div>
  );
}

function RankCard({ icon: Icon, title, rows }: {
  icon: React.ComponentType<{ className?: string }>; title: string; rows: [string, number][];
}) {
  const max = rows[0]?.[1] ?? 0;
  return (
    <div className="rounded-xl border bg-card shadow-sm">
      <div className="flex items-center gap-2 px-5 py-4 border-b">
        <Icon className="h-4 w-4 text-primary" />
        <h2 className="text-sm font-semibold">{title}</h2>
        <span className="ml-auto text-xs text-muted-foreground">{rows.length} item(s)</span>
      </div>
      <ul className="divide-y">
        {rows.length === 0 && (
          <li className="px-5 py-6 text-sm text-muted-foreground">Sem registros no período.</li>
        )}
        {rows.slice(0, 10).map(([k, v], i) => {
          const pct = max ? Math.round((v / max) * 100) : 0;
          return (
            <li key={k} className="px-5 py-2.5 text-sm">
              <div className="flex items-center justify-between gap-3">
                <span className="text-foreground truncate">
                  <span className="text-muted-foreground tabular-nums mr-2">{i + 1}.</span>{k}
                </span>
                <span className="rounded-full bg-primary-soft text-primary px-2.5 py-0.5 text-xs font-semibold tabular-nums shrink-0">{v}</span>
              </div>
              <div className="mt-1.5 h-1.5 rounded bg-muted overflow-hidden">
                <div className="h-full bg-primary/70" style={{ width: `${pct}%` }} />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
