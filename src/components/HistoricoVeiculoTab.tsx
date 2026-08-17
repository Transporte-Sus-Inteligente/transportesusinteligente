import React, { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { format, startOfMonth, endOfMonth, startOfYear, endOfYear, subMonths } from "date-fns";
import { 
  Truck, 
  Calendar, 
  MapPin, 
  AlertCircle, 
  CheckCircle2, 
  Clock, 
  User, 
  Plus, 
  X,
  History,
  AlertTriangle,
  Filter,
  Search,
  Briefcase
} from "lucide-react";
import { 
  listarIntercorrencias, 
  registrarIntercorrencia, 
  registrarRetorno,
  getDisponibilidadeVeiculo,
  getHistoricoVeiculo,
  type VeiculoIntercorrencia
} from "@/lib/historicoOperacional";
import { listarUtilizacoesExtras, rotuloMotorista, hhmm } from "@/lib/utilizacoesExtras";
import { toast } from "sonner";

function UtilizacoesExtrasVeiculo({ veiculoId }: { veiculoId: string }) {
  const { data: extras = [], isLoading } = useQuery({
    queryKey: ["veiculo-utilizacoes-extras", veiculoId],
    queryFn: () => listarUtilizacoesExtras({ veiculoId, incluirCanceladas: true }),
  });

  return (
    <div className="space-y-4">
      <h4 className="text-xs font-bold uppercase text-muted-foreground flex items-center gap-2">
        <Briefcase className="h-3.5 w-3.5" /> Utilizações extras (uso não clínico)
      </h4>
      <div className="rounded-xl border bg-card overflow-hidden">
        {isLoading ? (
          <div className="p-8 text-center text-xs text-muted-foreground">Carregando...</div>
        ) : extras.length === 0 ? (
          <div className="p-8 text-center text-xs text-muted-foreground">Sem utilizações extras registradas.</div>
        ) : (
          <ul className="divide-y max-h-[400px] overflow-y-auto">
            {extras.map((u) => (
              <li key={u.id} className={`p-3 text-xs ${u.status === "cancelada" ? "opacity-60" : ""}`}>
                <div className="flex justify-between items-start mb-1 gap-2">
                  <div>
                    <span className="px-1.5 py-0.5 rounded text-[10px] font-bold uppercase mr-2 bg-info/10 text-info">
                      {u.tipo_utilizacao}
                    </span>
                    <span className="font-semibold">{format(new Date(u.data_utilizacao + "T12:00:00"), "dd/MM/yyyy")}</span>
                  </div>
                  <span className="text-muted-foreground font-mono">{hhmm(u.hora_saida)}–{hhmm(u.hora_retorno)}</span>
                </div>
                <p className="text-muted-foreground font-medium">{u.finalidade}</p>
                <p className="text-[11px] text-muted-foreground/80">
                  Motorista: {rotuloMotorista(u)}
                  {u.destino ? ` · ${u.destino}` : ""}
                  {u.municipio ? ` (${u.municipio})` : ""}
                </p>
                {u.status === "cancelada" && (
                  <p className="mt-1 text-[10px] font-bold uppercase text-destructive">
                    Cancelada{u.motivo_cancelamento ? ` · ${u.motivo_cancelamento}` : ""}
                  </p>
                )}
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}

export function HistoricoVeiculoTab({ veiculoId, veiculoNome }: { veiculoId: string; veiculoNome: string }) {
  const qc = useQueryClient();
  const [showIntercorrenciaDialog, setShowIntercorrenciaDialog] = useState(false);
  
  // Filtros
  const [inicio, setInicio] = useState(format(startOfMonth(new Date()), "yyyy-MM-dd"));
  const [fim, setFim] = useState(format(endOfMonth(new Date()), "yyyy-MM-dd"));
  const [motoristaId, setMotoristaId] = useState("");
  const [municipio, setMunicipio] = useState("");

  const { data: intercorrencias = [], isLoading: loadingInter } = useQuery({
    queryKey: ["veiculo-intercorrencias", veiculoId],
    queryFn: () => listarIntercorrencias(veiculoId)
  });

  const { data: historico, isLoading: loadingHist } = useQuery({
    queryKey: ["veiculo-historico", veiculoId, inicio, fim, motoristaId, municipio],
    queryFn: () => getHistoricoVeiculo(veiculoId, { inicio, fim, motoristaId, municipio })
  });

  const disponibilidade = getDisponibilidadeVeiculo(intercorrencias);

  const aplicarFiltroRapido = (tipo: 'mes' | 'ano' | 'tudo' | 'anterior') => {
    const hoje = new Date();
    if (tipo === 'mes') {
      setInicio(format(startOfMonth(hoje), "yyyy-MM-dd"));
      setFim(format(endOfMonth(hoje), "yyyy-MM-dd"));
    } else if (tipo === 'ano') {
      setInicio(format(startOfYear(hoje), "yyyy-MM-dd"));
      setFim(format(endOfYear(hoje), "yyyy-MM-dd"));
    } else if (tipo === 'anterior') {
      const ant = subMonths(hoje, 1);
      setInicio(format(startOfMonth(ant), "yyyy-MM-dd"));
      setFim(format(endOfMonth(ant), "yyyy-MM-dd"));
    } else {
      setInicio("");
      setFim("");
    }
  };

  async function handleFinalizar(id: string) {
    const data_retorno = new Date().toISOString().slice(0, 10);
    const hora_retorno = new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" });
    const obs = prompt("Observações do retorno:");
    
    try {
      await registrarRetorno(id, { data_retorno, hora_retorno, observacao_retorno: obs });
      toast.success("Veículo liberado!");
      qc.invalidateQueries({ queryKey: ["veiculo-intercorrencias", veiculoId] });
      qc.invalidateQueries({ queryKey: ["veiculos"] });
    } catch (e) {
      toast.error("Erro ao registrar retorno");
    }
  }

  return (
    <div className="space-y-6">
      {/* Status de Disponibilidade */}
      <div className={`p-4 rounded-xl border flex items-center justify-between ${disponibilidade.disponivel ? "bg-success/5 border-success/20" : "bg-destructive/5 border-destructive/20"}`}>
        <div className="flex items-center gap-3">
          {disponibilidade.disponivel ? (
            <CheckCircle2 className="h-5 w-5 text-success" />
          ) : (
            <AlertTriangle className="h-5 w-5 text-destructive" />
          )}
          <div>
            <h3 className="font-semibold text-sm">{disponibilidade.status}</h3>
            <p className="text-xs text-muted-foreground">
              {disponibilidade.disponivel 
                ? (disponibilidade.desde ? `Livre desde ${format(new Date(disponibilidade.desde + "T12:00:00"), "dd/MM/yyyy")}` : "Sem histórico de paradas")
                : `${disponibilidade.motivo}: ${disponibilidade.detalhes} (desde ${format(new Date(disponibilidade.desde + "T12:00:00"), "dd/MM/yyyy")})`
              }
            </p>
          </div>
        </div>
        {!disponibilidade.disponivel && (
          <button 
            onClick={() => handleFinalizar(disponibilidade.intercorrenciaId!)}
            className="h-8 px-3 rounded bg-primary text-primary-foreground text-xs font-semibold"
          >
            Registrar Retorno
          </button>
        )}
        {disponibilidade.disponivel && (
          <button 
            onClick={() => setShowIntercorrenciaDialog(true)}
            className="h-8 px-3 rounded border text-xs font-semibold flex items-center gap-1.5"
          >
            <AlertCircle className="h-3.5 w-3.5" /> Reportar Indisponibilidade
          </button>
        )}
      </div>

      {/* Filtros de Período */}
      <div className="bg-card border rounded-xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4 text-muted-foreground" />
            <span className="text-xs font-bold uppercase text-muted-foreground">Filtros de Período e Busca</span>
          </div>
          <div className="flex gap-1">
            <button onClick={() => aplicarFiltroRapido('anterior')} className="h-7 px-2.5 rounded border text-[10px] font-bold hover:bg-muted">MÊS ANTERIOR</button>
            <button onClick={() => aplicarFiltroRapido('mes')} className="h-7 px-2.5 rounded border text-[10px] font-bold hover:bg-muted bg-primary/5 border-primary/20 text-primary">ESTE MÊS</button>
            <button onClick={() => aplicarFiltroRapido('ano')} className="h-7 px-2.5 rounded border text-[10px] font-bold hover:bg-muted">ESTE ANO</button>
            <button onClick={() => aplicarFiltroRapido('tudo')} className="h-7 px-2.5 rounded border text-[10px] font-bold hover:bg-muted">VER TUDO</button>
          </div>
        </div>
        
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="space-y-1">
            <label className="text-[10px] font-bold uppercase text-muted-foreground">Data Inicial</label>
            <input 
              type="date" 
              className="w-full h-8 border rounded px-2 text-xs bg-background" 
              value={inicio} 
              onChange={e => setInicio(e.target.value)} 
            />
          </div>
          <div className="space-y-1">
            <label className="text-[10px] font-bold uppercase text-muted-foreground">Data Final</label>
            <input 
              type="date" 
              className="w-full h-8 border rounded px-2 text-xs bg-background" 
              value={fim} 
              onChange={e => setFim(e.target.value)} 
            />
          </div>
          <div className="space-y-1">
            <label className="text-[10px] font-bold uppercase text-muted-foreground">Buscar Município</label>
            <div className="relative">
              <Search className="absolute left-2 top-2 h-3.5 w-3.5 text-muted-foreground" />
              <input 
                type="text" 
                className="w-full h-8 border rounded pl-8 pr-2 text-xs bg-background" 
                placeholder="Ex: Rio de Janeiro"
                value={municipio}
                onChange={e => setMunicipio(e.target.value)}
              />
            </div>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Histórico de Viagens */}
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-bold uppercase text-muted-foreground flex items-center gap-2">
              <History className="h-3.5 w-3.5" /> Viagens no Período
            </h4>
            {(historico?.viagensProgramadas?.length ?? 0) > 0 && !disponibilidade.disponivel && (
              <div className="bg-destructive/10 text-destructive text-[10px] font-bold px-2 py-1 rounded flex items-center gap-1 animate-pulse">
                <AlertCircle className="h-3 w-3" />
                {historico?.viagensProgramadas?.length} Viagens Futuras Afetadas
              </div>
            )}
          </div>
          
          <div className="rounded-xl border bg-card overflow-hidden">
            {loadingHist ? (
              <div className="p-8 text-center text-xs text-muted-foreground">Carregando viagens...</div>
            ) : (historico?.viagensRealizadas?.length === 0 && historico?.viagensProgramadas?.length === 0) ? (
              <div className="p-8 text-center text-xs text-muted-foreground">Nenhuma viagem registrada no período.</div>
            ) : (
              <ul className="divide-y max-h-[400px] overflow-y-auto">
                {/* Viagens Programadas Afetadas */}
                {historico?.viagensProgramadas?.map((v: any, i: number) => (
                  <li key={`prog-${i}`} className={`p-3 text-xs ${!disponibilidade.disponivel ? "bg-destructive/5 border-l-4 border-destructive" : "bg-primary/5 border-l-4 border-primary"}`}>
                    <div className="flex justify-between mb-1">
                      <span className="font-bold">{format(new Date(v.data_viagem + "T12:00:00"), "dd/MM/yyyy")}</span>
                      <span className="flex items-center gap-1 font-bold"><Clock className="h-3 w-3" /> {v.horario_saida}</span>
                    </div>
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2 text-muted-foreground">
                        <User className="h-3 w-3" /> {v.motorista_nome}
                      </div>
                      <span className="text-[10px] font-bold uppercase">{!disponibilidade.disponivel ? "Afetada" : "Programada"}</span>
                    </div>
                    <div className="flex items-center gap-2 text-muted-foreground mt-0.5">
                      <MapPin className="h-3 w-3" /> {v.municipio_destino_principal}
                    </div>
                  </li>
                ))}

                {/* Viagens Realizadas */}
                {historico?.viagensRealizadas.map((v: any, i: number) => (
                  <li key={`real-${i}`} className="p-3 hover:bg-muted/30 text-xs">
                    <div className="flex justify-between mb-1">
                      <span className="font-semibold">{format(new Date(v.data_viagem + "T12:00:00"), "dd/MM/yyyy")}</span>
                      <span className="text-muted-foreground flex items-center gap-1"><Clock className="h-3 w-3" /> {v.horario_saida}</span>
                    </div>
                    <div className="flex items-center gap-2 text-muted-foreground">
                      <User className="h-3 w-3" /> {v.motorista_nome}
                    </div>
                    <div className="flex items-center gap-2 text-muted-foreground mt-0.5">
                      <MapPin className="h-3 w-3" /> {v.municipio_destino_principal}
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Histórico de Intercorrências */}
        <div className="space-y-4">
          <h4 className="text-xs font-bold uppercase text-muted-foreground flex items-center gap-2">
            <AlertTriangle className="h-3.5 w-3.5" /> Intercorrências / Manutenções
          </h4>
          <div className="rounded-xl border bg-card overflow-hidden">
            {loadingInter ? (
              <div className="p-8 text-center text-xs text-muted-foreground">Carregando...</div>
            ) : intercorrencias.length === 0 ? (
              <div className="p-8 text-center text-xs text-muted-foreground">Sem intercorrências registradas.</div>
            ) : (
              <ul className="divide-y max-h-[400px] overflow-y-auto">
                {intercorrencias.map((item) => (
                  <li key={item.id} className="p-3 text-xs">
                    <div className="flex justify-between items-start mb-1">
                      <div>
                        <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold uppercase mr-2 ${item.data_retorno ? "bg-muted text-muted-foreground" : "bg-destructive text-destructive-foreground"}`}>
                          {item.tipo}
                        </span>
                        <span className="font-semibold">{format(new Date(item.data_parada + "T12:00:00"), "dd/MM/yyyy")}</span>
                      </div>
                      {!item.data_retorno && (
                        <span className="text-destructive animate-pulse font-bold">EM ABERTO</span>
                      )}
                    </div>
                    <p className="text-muted-foreground font-medium">{item.motivo}</p>
                    {item.observacao && <p className="text-[11px] text-muted-foreground/80 mt-1 italic">"{item.observacao}"</p>}
                    {item.data_retorno && (
                      <div className="mt-2 pt-2 border-t border-dashed text-[10px] text-success font-medium">
                        Retorno: {format(new Date(item.data_retorno + "T12:00:00"), "dd/MM/yyyy")} {item.hora_retorno}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        <UtilizacoesExtrasVeiculo veiculoId={veiculoId} />
      </div>

      {showIntercorrenciaDialog && (
        <NovaIntercorrenciaDialog 
          veiculoId={veiculoId} 
          onClose={() => setShowIntercorrenciaDialog(false)}
          onSaved={() => {
            qc.invalidateQueries({ queryKey: ["veiculo-intercorrencias", veiculoId] });
            qc.invalidateQueries({ queryKey: ["veiculos"] });
            setShowIntercorrenciaDialog(false);
          }}
        />
      )}
    </div>
  );
}

function NovaIntercorrenciaDialog({ veiculoId, onClose, onSaved }: { veiculoId: string, onClose: () => void, onSaved: () => void }) {
  const [tipo, setTipo] = useState("MANUTENÇÃO");
  const [motivo, setMotivo] = useState("");
  const [obs, setObs] = useState("");
  const [data, setData] = useState(new Date().toISOString().slice(0, 10));
  const [saving, setSaving] = useState(false);

  async function handleSubmit() {
    if (!motivo) return toast.error("Informe o motivo");
    setSaving(true);
    try {
      await registrarIntercorrencia({
        veiculo_id: veiculoId,
        tipo,
        motivo,
        observacao: obs,
        data_parada: data,
        hora_parada: new Date().toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
      });
      toast.success("Indisponibilidade registrada");
      onSaved();
    } catch (e) {
      toast.error("Erro ao registrar");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[60] bg-black/50 grid place-items-center p-4">
      <div className="bg-card w-full max-w-md rounded-xl shadow-2xl overflow-hidden">
        <header className="px-5 py-3 border-b flex justify-between items-center">
          <h3 className="font-bold text-sm">Reportar Indisponibilidade</h3>
          <button onClick={onClose}><X className="h-4 w-4" /></button>
        </header>
        <div className="p-5 space-y-4">
          <div className="space-y-1">
            <label className="text-[11px] font-bold uppercase text-muted-foreground">Tipo</label>
            <select className="w-full h-9 border rounded px-2 text-sm bg-background" value={tipo} onChange={e => setTipo(e.target.value)}>
              <option value="MANUTENÇÃO">MANUTENÇÃO</option>
              <option value="SINISTRO">SINISTRO / ACIDENTE</option>
              <option value="DOCUMENTAÇÃO">DOCUMENTAÇÃO</option>
              <option value="OUTRO">OUTRO</option>
            </select>
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-bold uppercase text-muted-foreground">Motivo / Título *</label>
            <input className="w-full h-9 border rounded px-3 text-sm bg-background" placeholder="Ex: Troca de óleo, Pneu furado" value={motivo} onChange={e => setMotivo(e.target.value)} />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-bold uppercase text-muted-foreground">Data de Início</label>
            <input type="date" className="w-full h-9 border rounded px-3 text-sm bg-background" value={data} onChange={e => setData(e.target.value)} />
          </div>
          <div className="space-y-1">
            <label className="text-[11px] font-bold uppercase text-muted-foreground">Observações adicionais</label>
            <textarea className="w-full min-h-[80px] border rounded p-2 text-sm bg-background" value={obs} onChange={e => setObs(e.target.value)} />
          </div>
        </div>
        <footer className="px-5 py-3 border-t flex justify-end gap-2 bg-muted/20">
          <button onClick={onClose} className="h-9 px-4 text-xs font-semibold">Cancelar</button>
          <button 
            onClick={handleSubmit} 
            disabled={saving}
            className="h-9 px-4 rounded bg-destructive text-destructive-foreground text-xs font-semibold flex items-center gap-2"
          >
            {saving ? "Registrando..." : "Confirmar Parada"}
          </button>
        </footer>
      </div>
    </div>
  );
}