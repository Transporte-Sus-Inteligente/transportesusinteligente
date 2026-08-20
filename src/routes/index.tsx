HOTFIX — CORRIGIR SALVAMENTO DA DIÁRIA E REMOVER KM DO SISTEMA

Faça uma correção pontual no módulo de Diária da Viagem.

A tela atual está apresentando “Erro ao salvar diária” e os campos KM Inicial e KM Final foram implementados de forma diferente do fluxo desejado.

1. CORRIGIR ERRO AO SALVAR DIÁRIA

Primeiro investigue a causa real do erro:

“Erro ao salvar diária.”

Não aplique tratamento superficial apenas para esconder a mensagem.

Verifique:

requisição enviada pelo frontend;

campos enviados;

tipos dos dados;

possui_diaria;

valor_diaria;

identificação da viagem/grupo logístico;

registros de agendamento relacionados;

constraints;

RLS;

permissões;

funções/RPC utilizadas;

logs do Supabase;

valores NULL;

conversão do valor monetário brasileiro 230,17 para valor numérico;

eventual dependência indevida dos campos de KM.

Corrija a causa raiz.

Teste obrigatório

Cadastrar:

Possui diária: Sim
Valor: R$ 230,17

Resultado esperado:

salvar sem erro;

persistir 230.17 numericamente no banco;

exibir R$ 230,17 na interface;

associar corretamente à viagem;

registrar a alteração no histórico.

2. REMOVER KM INICIAL E KM FINAL DA INTERFACE

Remover completamente do modal “Configurar Diária da Viagem”:

KM Inicial;

KM Final.

O usuário NÃO informará quilometragem no sistema.

O modal deve conter somente:

Dados da viagem

Motorista

Matrícula, se disponível

Veículo

Placa

Destino

Horários

Configuração

Possui diária / ajuda de custo

Valor da diária

A interface deve ficar mais simples e objetiva.

3. NÃO EXIGIR KM NO BANCO

A quilometragem não pode:

ser obrigatória;

impedir salvamento;

impedir edição;

impedir geração do PDF;

impedir fechamento da viagem.

Se os campos km_inicial e km_final já foram criados no banco, NÃO faça migration destrutiva apenas para removê-los.

Eles podem permanecer nullable e sem utilização neste fluxo.

Não enviar KM nas operações de salvamento da diária.

4. KM SOMENTE NO DOCUMENTO IMPRESSO

A Folha de Diária deve continuar contendo campos destinados à quilometragem.

Porém, eles devem ser campos VISUAIS EM BRANCO para preenchimento manual após a impressão.

Exemplo:

KM Inicial: ______________________

KM Final: ______________________

KM Percorrido: ______________________

Não buscar esses valores no banco.

Não imprimir:

0;

0,00;

null;

undefined;

traços automáticos como valor.

Deixar espaço físico suficiente para preenchimento com caneta.

5. SIMPLIFICAR O MODAL

A organização final deve ser aproximadamente:

Configurar Diária da Viagem

Motorista: Clayton de Souza Antonio
Matrícula: [matrícula cadastrada]
Veículo: ONIX J42 — TTM2J42
Destino: Sorocaba...
Horários: Saída 00:01 | Retorno 19:00

☑ Possui Diária / Ajuda de Custo

Valor da Diária (R$)
[ 230,17 ]

Ações

Voltar | Salvar

Não mostrar KM.

6. BOTÃO PDF DIÁRIA

Avalie também a posição atual do botão PDF Diária.

O usuário não deve precisar gerar o documento antes de salvar a informação.

Preferencialmente:

Durante novo cadastro

Mostrar:

Voltar

Salvar

Depois que a diária estiver salva

Disponibilizar no cartão da viagem:

Editar diária

Gerar documentos

PDF Diária, caso seja necessário manter geração individual.

Não permitir que PDF Diária gere documento com informação ainda não persistida, salvo se essa for uma regra deliberadamente implementada.

7. MATRÍCULA

Confirmar que a matrícula exibida no modal e na Folha de Diária seja proveniente diretamente do cadastro do motorista.

Fluxo:

Motorista
→ Matrícula cadastrada
→ Viagem
→ Folha de Diária

Não cadastrar matrícula novamente durante o registro da diária.

Se o motorista não possuir matrícula cadastrada, deixar o campo correspondente em branco no documento.

8. TESTES

Executar:

Teste A — diária com valor

Possui diária = Sim
Valor = R$ 230,17

Deve salvar normalmente.

Teste B — editar diária

Alterar R$ 230,17 para R$ 250,00.

Deve salvar e registrar histórico.

Teste C — sem diária

Possui diária = Não.

Deve salvar sem exigir valor e sem exigir KM.

Teste D — PDF

Gerar Folha de Diária.

Deve apresentar:

KM Inicial: __________________
KM Final: __________________
KM Percorrido: ______________

Todos em branco.

Teste E — matrícula

Motorista com matrícula cadastrada.

A matrícula deve aparecer automaticamente no PDF.

9. NÃO ALTERAR OUTROS MÓDULOS

Não alterar:

formação das viagens;

pacientes;

acompanhantes;

vagas;

veículos;

horários;

Folha de Saída;

agrupamento logístico;

outras funções de Relatórios por Viagem.

Este é um HOTFIX pontual.

CRITÉRIO DE ACEITE

A correção estará concluída quando:

o usuário conseguir salvar a diária sem erro;

o modal não possuir KM Inicial ou KM Final;

nenhum KM for exigido pelo sistema;

o valor da diária for salvo corretamente;

a matrícula vier do cadastro do motorista;

a Folha de Diária possuir espaços em branco para preenchimento manual de KM;

a geração do documento continuar funcionando;

nenhuma funcionalidade de viagem for afetada.

Ao final, informe a causa exata do erro de salvamento e quais arquivos foram alterados.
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
