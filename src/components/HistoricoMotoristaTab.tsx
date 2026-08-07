import React, { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { format, startOfMonth, endOfMonth, startOfYear, endOfYear, subMonths } from "date-fns";
import { 
  Calendar, 
  MapPin, 
  Clock, 
  Truck,
  History,
  TrendingUp,
  Filter,
  ChevronLeft,
  ChevronRight,
  Search
} from "lucide-react";
import { getHistoricoMotorista } from "@/lib/historicoOperacional";

export function HistoricoMotoristaTab({ motoristaId }: { motoristaId: string }) {
  const [inicio, setInicio] = useState(format(startOfMonth(new Date()), "yyyy-MM-dd"));
  const [fim, setFim] = useState(format(endOfMonth(new Date()), "yyyy-MM-dd"));
  const [municipio, setMunicipio] = useState("");

  const { data: historico, isLoading } = useQuery({
    queryKey: ["motorista-historico", motoristaId, inicio, fim, municipio],
    queryFn: () => getHistoricoMotorista(motoristaId, { inicio, fim, municipio })
  });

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

  if (isLoading && !historico) return <div className="p-8 text-center text-sm text-muted-foreground">Carregando histórico...</div>;

  return (
    <div className="space-y-6">
      {/* Filtros de Período */}
      <div className="bg-card border rounded-xl p-4 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2">
            <Filter className="h-4 w-4 text-muted-foreground" />
            <span className="text-xs font-bold uppercase text-muted-foreground">Filtros de Período</span>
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

  return (
    <div className="space-y-6">
      {/* KPIs */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <KPI 
          label="Total de Viagens" 
          value={historico?.totalRealizadas || 0} 
          icon={<History className="h-4 w-4 text-primary" />} 
          sub="Realizadas"
        />
        <KPI 
          label="Veículos Utilizados" 
          value={historico?.totalVeiculos || 0} 
          icon={<Truck className="h-4 w-4 text-info" />} 
          sub="Distintos"
        />
        <KPI 
          label="Municípios Atendidos" 
          value={historico?.totalMunicipios || 0} 
          icon={<MapPin className="h-4 w-4 text-success" />} 
          sub="Destinos"
        />
        <KPI 
          label="Programadas" 
          value={historico?.viagensProgramadas.length || 0} 
          icon={<Calendar className="h-4 w-4 text-warning" />} 
          sub="Futuras"
        />
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Lista de Viagens Realizadas */}
        <div className="space-y-3">
          <h4 className="text-xs font-bold uppercase text-muted-foreground flex items-center gap-2 px-1">
            <TrendingUp className="h-3.5 w-3.5" /> Últimas Viagens Realizadas
          </h4>
          <div className="rounded-xl border bg-card overflow-hidden">
            {historico?.viagensRealizadas.length === 0 ? (
              <div className="p-8 text-center text-xs text-muted-foreground">Nenhuma viagem realizada.</div>
            ) : (
              <ul className="divide-y max-h-[500px] overflow-y-auto">
                {historico?.viagensRealizadas.slice(0, 30).map((v, i) => (
                  <li key={i} className="p-4 hover:bg-muted/30 text-xs">
                    <div className="flex justify-between items-start mb-2">
                      <div className="font-bold text-sm">
                        {format(new Date(v.data_viagem + "T12:00:00"), "dd/MM/yyyy")}
                      </div>
                      <div className="flex items-center gap-1 text-muted-foreground bg-muted px-2 py-0.5 rounded">
                        <Clock className="h-3 w-3" /> {v.horario_saida}
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2 text-primary font-medium">
                        <Truck className="h-3.5 w-3.5" /> {v.veiculo_nome}
                      </div>
                      <div className="flex items-center gap-2 text-muted-foreground">
                        <MapPin className="h-3.5 w-3.5" /> {v.municipio_destino_principal}
                      </div>
                      <div className="text-[10px] text-muted-foreground mt-1 border-t border-dashed pt-1">
                        {v.pacientes.length} paciente(s) no total
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>

        {/* Próximas Viagens */}
        <div className="space-y-3">
          <h4 className="text-xs font-bold uppercase text-muted-foreground flex items-center gap-2 px-1">
            <Calendar className="h-3.5 w-3.5" /> Agenda Próximos Dias
          </h4>
          <div className="rounded-xl border bg-card overflow-hidden">
            {historico?.viagensProgramadas.length === 0 ? (
              <div className="p-8 text-center text-xs text-muted-foreground">Sem viagens programadas.</div>
            ) : (
              <ul className="divide-y max-h-[500px] overflow-y-auto">
                {historico?.viagensProgramadas.map((v, i) => (
                  <li key={i} className="p-4 bg-primary/5 hover:bg-primary/10 text-xs border-l-4 border-primary">
                    <div className="flex justify-between items-start mb-2">
                      <div className="font-bold text-sm text-primary">
                        {format(new Date(v.data_viagem + "T12:00:00"), "dd/MM/yyyy")}
                      </div>
                      <div className="flex items-center gap-1 text-primary-foreground bg-primary px-2 py-0.5 rounded font-bold">
                        <Clock className="h-3 w-3" /> {v.horario_saida}
                      </div>
                    </div>
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2 font-medium">
                        <Truck className="h-3.5 w-3.5 text-primary" /> {v.veiculo_nome}
                      </div>
                      <div className="flex items-center gap-2 text-muted-foreground">
                        <MapPin className="h-3.5 w-3.5 text-primary" /> {v.municipio_destino_principal}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

function KPI({ label, value, icon, sub }: { label: string; value: string | number; icon: React.ReactNode; sub: string }) {
  return (
    <div className="bg-card border rounded-xl p-4 flex flex-col justify-between">
      <div className="flex items-center justify-between mb-2">
        <span className="text-[10px] font-bold uppercase text-muted-foreground tracking-wider">{label}</span>
        {icon}
      </div>
      <div>
        <div className="text-2xl font-bold">{value}</div>
        <div className="text-[10px] text-muted-foreground font-medium uppercase">{sub}</div>
      </div>
    </div>
  );
}
