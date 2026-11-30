import { useState } from "react";
import { 
  Dialog, 
  DialogContent, 
  DialogHeader, 
  DialogTitle, 
  DialogDescription,
  DialogFooter
} from "@/components/ui/dialog";
import { 
  CheckCircle2, 
  AlertTriangle, 
  Search, 
  XCircle, 
  Info, 
  FileSpreadsheet,
  Download,
  AlertCircle,
  ArrowRight,
  RefreshCcw
} from "lucide-react";
import { type RespostaSimulacao, type ResultadoSimulacao } from "@/lib/cepsAtualizacaoLote";
import { formatarCEP } from "@/lib/cep";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

interface SimulacaoCepsDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  data: RespostaSimulacao | null;
}

export function SimulacaoCepsDialog({ open, onOpenChange, data }: SimulacaoCepsDialogProps) {
  const [activeTab, setActiveTab] = useState<string>("ATUALIZAR");

  if (!data) return null;

  const { kpis, resultados } = data;

  const filtrar = (status: string) => resultados.filter((r: ResultadoSimulacao) => r.resultado === status);

  const downloadExcel = async () => {
  const XLSX = await import("xlsx");
    const wb = XLSX.utils.book_new();

    // 1. Resumo
    const resumoData = [
      ["Categoria", "Quantidade"],
      ["Pacientes analisados", kpis.total],
      ["Prontos para atualização", kpis.atualizar],
      ["Já corretos", kpis.ja_correto],
      ["Ambíguos (Revisar)", kpis.revisar],
      ["Não encontrados", kpis.nao_encontrou],
      ["Dados insuficientes", kpis.dados_insuficientes],
      ["", ""],
      ["MÉTODOS DE IDENTIFICAÇÃO", ""],
      ["Por CEP exato", kpis.por_cep],
      ["Por Nome da Rua", kpis.por_rua],
      ["Por Rua + Bairro + Município", kpis.por_rua_bairro_municipio],
      ["", ""],
      ["INDICADORES DE BAIRRO", ""],
      ["Bairros vazios antes", kpis.bairros_vazios_antes],
      ["Bairros que serão preenchidos", kpis.bairros_preenchidos],
      ["Bairros que continuarão vazios", kpis.bairros_continuarao_vazios],
      ["", ""],
      ["CAMPOS QUE SERÃO CORRIGIDOS", ""],
      ["CEPs", kpis.ceps_corrigidos],
      ["Logradouros", kpis.ruas_corrigidas],
      ["Municípios", kpis.municipios_corrigidos],
      ["Campos preenchidos que seriam APAGADOS", kpis.campos_apagados]
    ];
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(resumoData), "Resumo");

    // Abas de dados
    const abas = [
      { id: "ATUALIZAR", nome: "Atualizar" },
      { id: "JA_CORRETO", nome: "Já Corretos" },
      { id: "REVISAR", nome: "Revisar" },
      { id: "NAO_ENCONTROU", nome: "Não Encontrados" },
      { id: "DADOS_INSUFICIENTES", nome: "Dados Insuficientes" }
    ];

    abas.forEach(aba => {
      const items = filtrar(aba.id);
      const sheetData = items.map((r: ResultadoSimulacao) => ({
        "Paciente ID": r.paciente_id,
        "Paciente": r.nome,
        "CPF": r.cpf,
        "CEP Atual": r.cep_atual,
        "CEP Novo": r.cep_base,
        "Logradouro Atual": r.rua_atual,
        "Logradouro Novo": r.rua_base,
        "Bairro Atual": r.bairro_atual,
        "Bairro Novo": r.bairro_base,
        "Município Atual": r.municipio_atual,
        "Município Novo": r.municipio_base,
        "UF Atual": r.uf_atual,
        "UF Nova": r.uf_base,
        "Número": r.numero,
        "Complemento": r.complemento,
        "Método Identificação": r.metodo || r.motivo || "—",
        "Campos Alterados": r.campos_alterados.join(", ")
      }));
      if (sheetData.length > 0) {
        XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(sheetData), aba.nome);
      }
    });

    XLSX.writeFile(wb, "PREVIA_ATUALIZACAO_ENDERECOS.xlsx");
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-[95vw] w-[1400px] max-h-[90vh] flex flex-col p-0 overflow-hidden">
        <DialogHeader className="p-6 border-b bg-muted/30">
          <div className="flex items-center justify-between">
            <div className="space-y-1">
              <DialogTitle className="text-xl flex items-center gap-2">
                <FileSpreadsheet className="h-5 w-5 text-primary" />
                Auditoria de Atualização de Endereços
              </DialogTitle>
              <DialogDescription>
                Simulação completa baseada na Base de CEP interna. Nenhuma alteração foi realizada ainda.
              </DialogDescription>
            </div>
            <button
              onClick={downloadExcel}
              className="inline-flex items-center gap-2 h-9 px-4 rounded-lg bg-success text-success-foreground text-sm font-medium hover:opacity-90"
            >
              <Download className="h-4 w-4" />
              Baixar prévia em Excel
            </button>
          </div>
        </DialogHeader>

        <div className="flex-1 overflow-hidden flex flex-col">
          <div className="p-6 grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-4 border-b bg-card">
            <KPIItem label="Analisados" value={kpis.total} icon={<Search className="h-4 w-4" />} />
            <KPIItem label="Atualizar" value={kpis.atualizar} valueClass="text-info" icon={<RefreshCcw className="h-4 w-4 text-info" />} />
            <KPIItem label="Já Corretos" value={kpis.ja_correto} valueClass="text-success" icon={<CheckCircle2 className="h-4 w-4 text-success" />} />
            <KPIItem label="Ambíguos" value={kpis.revisar} valueClass="text-warning" icon={<AlertTriangle className="h-4 w-4 text-warning" />} />
            <KPIItem label="Não Encontrados" value={kpis.nao_encontrou} valueClass="text-danger" icon={<XCircle className="h-4 w-4 text-danger" />} />
            <KPIItem label="Insuficientes" value={kpis.dados_insuficientes} icon={<Info className="h-4 w-4" />} />
          </div>

          <div className="p-6 grid grid-cols-1 md:grid-cols-3 gap-6 bg-muted/10 border-b text-xs">
            <div className="space-y-1">
              <div className="font-bold text-muted-foreground uppercase tracking-wider">Identificação</div>
              <div className="flex justify-between"><span>Por CEP:</span> <span className="font-bold">{kpis.por_cep}</span></div>
              <div className="flex justify-between"><span>Por Nome da Rua:</span> <span className="font-bold">{kpis.por_rua}</span></div>
              <div className="flex justify-between"><span>Por Rua+Bairro:</span> <span className="font-bold">{kpis.por_rua_bairro_municipio}</span></div>
              <div className="flex justify-between"><span>Conflitos CEP/Rua:</span> <span className="font-bold text-warning">{kpis.conflitos_cep_rua}</span></div>
            </div>
            <div className="space-y-1">
              <div className="font-bold text-muted-foreground uppercase tracking-wider">Impacto em Bairros</div>
              <div className="flex justify-between"><span>Vazios Antes:</span> <span className="font-bold">{kpis.bairros_vazios_antes}</span></div>
              <div className="flex justify-between"><span>Serão Preenchidos:</span> <span className="font-bold text-success">{kpis.bairros_preenchidos}</span></div>
              <div className="flex justify-between"><span>Continuarão Vazios:</span> <span className="font-bold text-warning">{kpis.bairros_continuarao_vazios}</span></div>
            </div>
            <div className="space-y-1">
              <div className="font-bold text-muted-foreground uppercase tracking-wider">Correções por Campo</div>
              <div className="flex justify-between"><span>CEPs Corrigidos:</span> <span className="font-bold">{kpis.ceps_corrigidos}</span></div>
              <div className="flex justify-between"><span>Ruas Padronizadas:</span> <span className="font-bold">{kpis.ruas_corrigidas}</span></div>
              <div className="flex justify-between"><span>Municípios Corrigidos:</span> <span className="font-bold">{kpis.municipios_corrigidos}</span></div>
              <div className="flex justify-between"><span>Dados Apagados:</span> <span className={`font-bold ${kpis.campos_apagados > 0 ? 'text-danger' : 'text-success'}`}>{kpis.campos_apagados}</span></div>
            </div>
          </div>

          <Tabs value={activeTab} onValueChange={setActiveTab} className="flex-1 flex flex-col min-h-0">
            <div className="px-6 border-b bg-muted/20">
              <TabsList className="bg-transparent h-12 gap-6 p-0">
                <TabsTrigger value="ATUALIZAR" className="relative h-12 rounded-none border-b-2 border-transparent data-[state=active]:border-info data-[state=active]:bg-transparent px-2 font-semibold">
                  ATUALIZAR <span className="ml-2 px-1.5 py-0.5 rounded-full bg-info/10 text-info text-[10px]">{kpis.atualizar}</span>
                </TabsTrigger>
                <TabsTrigger value="JA_CORRETO" className="relative h-12 rounded-none border-b-2 border-transparent data-[state=active]:border-success data-[state=active]:bg-transparent px-2 font-semibold">
                  JÁ CORRETOS <span className="ml-2 px-1.5 py-0.5 rounded-full bg-success/10 text-success text-[10px]">{kpis.ja_correto}</span>
                </TabsTrigger>
                <TabsTrigger value="REVISAR" className="relative h-12 rounded-none border-b-2 border-transparent data-[state=active]:border-warning data-[state=active]:bg-transparent px-2 font-semibold">
                  REVISAR <span className="ml-2 px-1.5 py-0.5 rounded-full bg-warning/10 text-warning text-[10px]">{kpis.revisar}</span>
                </TabsTrigger>
                <TabsTrigger value="NAO_ENCONTROU" className="relative h-12 rounded-none border-b-2 border-transparent data-[state=active]:border-danger data-[state=active]:bg-transparent px-2 font-semibold">
                  NÃO ENCONTRADO <span className="ml-2 px-1.5 py-0.5 rounded-full bg-danger/10 text-danger text-[10px]">{kpis.nao_encontrou}</span>
                </TabsTrigger>
                <TabsTrigger value="DADOS_INSUFICIENTES" className="relative h-12 rounded-none border-b-2 border-transparent data-[state=active]:border-muted-foreground data-[state=active]:bg-transparent px-2 font-semibold">
                  INSUFICIENTES <span className="ml-2 px-1.5 py-0.5 rounded-full bg-muted text-muted-foreground text-[10px]">{kpis.dados_insuficientes}</span>
                </TabsTrigger>
              </TabsList>
            </div>

            <div className="flex-1 overflow-auto p-6">
              <TabsContent value={activeTab} className="mt-0 h-full">
                <div className="border rounded-lg overflow-hidden">
                  <table className="w-full text-xs">
                    <thead className="bg-muted/50 border-b sticky top-0 z-10">
                      <tr>
                        <th className="px-4 py-3 text-left font-medium text-muted-foreground uppercase">Paciente</th>
                        <th className="px-4 py-3 text-left font-medium text-muted-foreground uppercase">Endereço Atual</th>
                        <th className="px-4 py-3 text-left font-medium text-muted-foreground uppercase">Proposta da Base CEP</th>
                        <th className="px-4 py-3 text-left font-medium text-muted-foreground uppercase">Identificação</th>
                        <th className="px-4 py-3 text-left font-medium text-muted-foreground uppercase">Campos</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y bg-background">
                      {filtrar(activeTab).length === 0 ? (
                        <tr><td colSpan={5} className="px-6 py-10 text-center text-muted-foreground">Nenhum registro nesta categoria.</td></tr>
                      ) : (
                        filtrar(activeTab).map((r: ResultadoSimulacao) => (
                          <tr key={r.id} className="hover:bg-muted/30 transition-colors">
                            <td className="px-4 py-3">
                              <div className="font-bold">{r.nome}</div>
                              <div className="text-[10px] text-muted-foreground">{r.cpf} • ID: {r.paciente_id}</div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="text-muted-foreground line-through decoration-danger/30">{r.rua_atual || "Sem logradouro"}</div>
                              <div className="text-muted-foreground text-[10px]">
                                <span className={!r.bairro_atual ? "text-danger font-bold" : ""}>
                                  {r.bairro_atual || "NÃO INFORMADO"}
                                </span> • {r.municipio_atual}/{r.uf_atual} • {formatarCEP(r.cep_atual)}
                              </div>
                              <div className="text-[9px] text-muted-foreground italic mt-1">
                                Nº {r.numero} • Comp: {r.complemento} (PRESERVADOS)
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              {r.resultado === "ATUALIZAR" ? (
                                <>
                                  <div className="font-semibold text-info flex items-center gap-1">
                                    <ArrowRight className="h-3 w-3" /> {r.rua_base}
                                  </div>
                                  <div className="text-info text-[10px]">
                                    {r.bairro_base} • {r.municipio_base}/{r.uf_base} • {formatarCEP(r.cep_base)}
                                  </div>
                                </>
                              ) : r.resultado === "REVISAR" ? (
                                <div className="space-y-2">
                                  <div className="text-warning font-semibold flex items-center gap-1">
                                    <AlertTriangle className="h-3 w-3" /> Ambiguidade Detectada
                                  </div>
                                  {r.opcoes_ambiguas?.map((opt: any, idx: number) => (
                                    <div key={idx} className="p-2 rounded bg-warning/5 border border-warning/20 text-[10px]">
                                      <div className="font-bold">Opção {idx + 1}: {opt.logradouro}</div>
                                      <div>{opt.bairro} • {opt.municipio} • {formatarCEP(opt.cep)}</div>
                                    </div>
                                  ))}
                                </div>
                              ) : (
                                <div className="text-muted-foreground italic">
                                  {r.resultado === "JA_CORRETO" ? "Já condizente com a base" : "Nenhuma proposta encontrada"}
                                </div>
                              )}
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex flex-col gap-1">
                                <span className="text-[10px] font-medium bg-muted px-1.5 py-0.5 rounded border self-start">
                                  {r.metodo}
                                </span>
                                {r.motivo && (
                                  <span className="text-[9px] text-warning italic leading-tight">
                                    {r.motivo}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="px-4 py-3">
                              <div className="flex flex-wrap gap-1">
                                {r.campos_alterados.map((c: string) => (
                                  <span key={c} className="text-[9px] font-bold bg-info/10 text-info px-1.5 py-0.5 rounded border border-info/20">
                                    {c}
                                  </span>
                                ))}
                                {r.campos_alterados.length === 0 && <span className="text-muted-foreground">—</span>}
                              </div>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </TabsContent>
            </div>
          </Tabs>
        </div>

        <DialogFooter className="p-6 border-t bg-muted/30 flex items-center justify-between sm:justify-between">
           <div className="flex items-center gap-2 text-xs text-muted-foreground">
             <AlertCircle className="h-4 w-4 text-warning" />
             A atualização só será permitida após a validação visual desta auditoria.
           </div>
           <div className="flex gap-3">
              <button 
                onClick={() => onOpenChange(false)}
                className="h-10 px-6 rounded-lg border bg-background hover:bg-muted text-sm font-semibold transition-colors"
              >
                Fechar Auditoria
              </button>
              <button 
                disabled
                className="h-10 px-8 rounded-lg bg-primary text-primary-foreground text-sm font-bold opacity-50 cursor-not-allowed"
              >
                {kpis.atualizar} pacientes serão atualizados
              </button>
           </div>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function KPIItem({ label, value, icon, valueClass }: { label: string, value: number, icon: React.ReactNode, valueClass?: string }) {
  return (
    <div className="space-y-1">
      <div className="flex items-center gap-1.5 text-[10px] font-bold text-muted-foreground uppercase tracking-wider">
        {icon}
        {label}
      </div>
      <div className={`text-xl font-bold ${valueClass}`}>
        {value.toLocaleString()}
      </div>
    </div>
  );
}
