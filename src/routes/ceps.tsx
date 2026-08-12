import { createFileRoute } from "@tanstack/react-router";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/AppShell";
import { 
  listarImportacoesCep, 
  corrigirPacientesPorCeps,
  buscarCepLocal
} from "@/lib/ceps.functions";
import { 
  simularAtualizacaoEnderecos, 
  executarAtualizacaoEnderecos,
  type RespostaSimulacao
} from "@/lib/cepsAtualizacaoLote";
import { SimulacaoCepsDialog } from "@/components/SimulacaoCepsDialog";
import { 
  FileSpreadsheet, 
  Upload, 
  AlertCircle, 
  RefreshCcw, 
  Database,
  Search,
  History
} from "lucide-react";
import { ImportarCepsDialog } from "@/components/ImportarCepsDialog";
import { normalizarCEP, formatarCEP } from "@/lib/cep";

export const Route = createFileRoute("/ceps")({
  head: () => ({
    meta: [
      { title: "Base de CEP e Endereços — Transporte de Pacientes" },
      { name: "description", content: "Gestão da base interna de endereços e correção automática." },
    ],
  }),
  component: CepsPage,
});

function CepsPage() {
  const qc = useQueryClient();
  const [importOpen, setImportOpen] = useState(false);
  const [simulacaoOpen, setSimulacaoOpen] = useState(false);
  const [simulacaoData, setSimulacaoData] = useState<RespostaSimulacao | null>(null);
  const [cepBusca, setCepBusca] = useState("");
  const [resultadoBusca, setResultadoBusca] = useState<any>(null);

  const { data: importacoesRaw, isLoading } = useQuery({
    queryKey: ["ceps_importacoes"],
    queryFn: () => listarImportacoesCep({ data: undefined }),
  });

  const importacoes = importacoesRaw || [];

  const corrigirMut = useMutation({
    mutationFn: (importacaoId?: string) => corrigirPacientesPorCeps({ data: { importacaoId } }),
    onSuccess: (data) => {
      qc.invalidateQueries({ queryKey: ["ceps_importacoes"] });
      qc.invalidateQueries({ queryKey: ["pacientes"] });
      toast.success(`Correção concluída! ${data.corrigidos} de ${data.analisados} pacientes atualizados.`);
    },
    onError: (e: Error) => toast.error(e.message),
  });

  async function handleBuscar() {
    if (normalizarCEP(cepBusca).length !== 8) {
      toast.error("CEP inválido");
      return;
    }
    try {
      const res = await buscarCepLocal({ data: { cep: cepBusca } });
      setResultadoBusca(res || "nao_encontrado");
    } catch (e) {
      toast.error("Erro ao buscar CEP");
    }
  }

  return (
    <div className="flex flex-col h-full">
      <PageHeader
        title="Base de CEP e Endereços"
        description="Referência interna para validação e correção automática de cadastros."
        actions={
          <div className="flex gap-2">
            <button
              onClick={async () => {
                const toastId = toast.loading("Simulando auditoria de endereços...");
                try {
                  const res = await simularAtualizacaoEnderecos({ data: undefined });
                  toast.dismiss(toastId);
                  setSimulacaoData(res);
                  setSimulacaoOpen(true);
                } catch (e) {
                  toast.dismiss(toastId);
                  toast.error("Erro ao simular auditoria");
                }
              }}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-info text-info-foreground text-sm font-semibold hover:opacity-90 disabled:opacity-50"
            >
              <RefreshCcw className="h-4 w-4" />
              Simular Correções
            </button>
            <button
              onClick={() => setImportOpen(true)}
              className="inline-flex items-center gap-2 h-10 px-4 rounded-lg bg-primary text-primary-foreground text-sm font-semibold hover:opacity-90"
            >
              <Upload className="h-4 w-4" /> Importar Planilha
            </button>
          </div>
        }
      />

      <div className="p-8 space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          <div className="col-span-1 md:col-span-1 bg-card border rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2 font-semibold">
              <Search className="h-4 w-4 text-primary" />
              Consulta na Base Interna
            </div>
            <div className="flex gap-2">
              <input
                type="text"
                placeholder="00000-000"
                value={cepBusca}
                onChange={(e) => setCepBusca(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && handleBuscar()}
                className="flex-1 h-10 px-3 rounded-lg border bg-background text-sm focus:ring-2 focus:ring-primary outline-none"
              />
              <button 
                onClick={handleBuscar}
                className="h-10 px-4 rounded-lg bg-muted hover:bg-muted/80 text-sm font-medium"
              >
                Buscar
              </button>
            </div>
            {resultadoBusca === "nao_encontrado" && (
              <div className="p-3 rounded-lg bg-warning/10 text-warning text-xs flex items-start gap-2">
                <AlertCircle className="h-4 w-4 shrink-0" />
                CEP não encontrado na base interna. Ele será buscado externamente ao cadastrar pacientes.
              </div>
            )}
            {resultadoBusca && resultadoBusca !== "nao_encontrado" && (
              <div className="p-4 rounded-lg bg-muted/50 border space-y-2 text-sm">
                <div className="font-bold text-primary">{formatarCEP(resultadoBusca.cep)}</div>
                <div>{resultadoBusca.logradouro}</div>
                <div className="text-xs text-muted-foreground">
                  {resultadoBusca.bairro} — {resultadoBusca.municipio}/{resultadoBusca.uf}
                </div>
              </div>
            )}
          </div>

          <div className="col-span-1 md:col-span-2 bg-card border rounded-xl p-5 flex flex-col justify-center">
             <div className="flex items-center gap-4">
               <div className="h-12 w-12 rounded-full bg-primary/10 flex items-center justify-center">
                 <Database className="h-6 w-6 text-primary" />
               </div>
               <div>
                 <div className="text-2xl font-bold">
                    {importacoes.reduce((acc, curr) => acc + (curr.ceps_novos || 0), 0).toLocaleString()}
                 </div>
                 <div className="text-sm text-muted-foreground uppercase tracking-wider font-semibold">CEPs Cadastrados</div>
               </div>
               <div className="ml-auto flex gap-4 text-center">
                  <div>
                    <div className="text-xl font-bold text-success">
                      {importacoes.reduce((acc, curr) => acc + (curr.pacientes_corrigidos || 0), 0)}
                    </div>
                    <div className="text-[10px] text-muted-foreground uppercase">Corrigidos</div>
                  </div>
               </div>
             </div>
          </div>
        </div>

        <div className="bg-card border rounded-xl overflow-hidden">
          <div className="px-6 py-4 border-b bg-muted/30 flex items-center gap-2">
            <History className="h-4 w-4 text-muted-foreground" />
            <h2 className="font-semibold">Histórico de Importações</h2>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-muted/50 border-b">
                <tr>
                  <th className="px-6 py-3 text-left font-medium text-muted-foreground uppercase text-[10px]">Data</th>
                  <th className="px-6 py-3 text-left font-medium text-muted-foreground uppercase text-[10px]">Arquivo</th>
                  <th className="px-6 py-3 text-right font-medium text-muted-foreground uppercase text-[10px]">Registros</th>
                  <th className="px-6 py-3 text-right font-medium text-muted-foreground uppercase text-[10px]">Novos</th>
                  <th className="px-6 py-3 text-right font-medium text-muted-foreground uppercase text-[10px]">Pacientes Corrigidos</th>
                  <th className="px-6 py-3 text-left font-medium text-muted-foreground uppercase text-[10px]">Usuário</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {isLoading ? (
                  <tr><td colSpan={6} className="px-6 py-10 text-center text-muted-foreground">Carregando histórico…</td></tr>
                ) : importacoes.length === 0 ? (
                  <tr><td colSpan={6} className="px-6 py-10 text-center text-muted-foreground">Nenhuma importação realizada.</td></tr>
                ) : (
                  importacoes.map((imp) => (
                    <tr key={imp.id} className="hover:bg-muted/30 transition-colors">
                      <td className="px-6 py-4 whitespace-nowrap font-medium">
                        {imp.created_at ? new Date(imp.created_at).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—"}
                      </td>
                      <td className="px-6 py-4">
                        <div className="flex items-center gap-2">
                          <FileSpreadsheet className="h-4 w-4 text-success" />
                          {imp.arquivo_nome}
                        </div>
                      </td>
                      <td className="px-6 py-4 text-right">{imp.total_registros || 0}</td>
                      <td className="px-6 py-4 text-right text-success font-semibold">+{imp.ceps_novos || 0}</td>
                      <td className="px-6 py-4 text-right">
                        <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${(imp.pacientes_corrigidos || 0) > 0 ? "bg-info/10 text-info" : "bg-muted text-muted-foreground"}`}>
                          {imp.pacientes_corrigidos || 0} corrigidos
                        </span>
                      </td>
                      <td className="px-6 py-4 text-muted-foreground">{(imp as any).usuario_nome || "—"}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      <ImportarCepsDialog 
        open={importOpen} 
        onOpenChange={setImportOpen} 
        onSuccess={() => qc.invalidateQueries({ queryKey: ["ceps_importacoes"] })}
      />

      <SimulacaoCepsDialog
        open={simulacaoOpen}
        onOpenChange={setSimulacaoOpen}
        data={simulacaoData}
      />
    </div>
  );
}
