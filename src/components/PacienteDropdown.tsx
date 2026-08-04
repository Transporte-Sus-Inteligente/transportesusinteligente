import React, { useMemo, useState, useEffect } from "react";
import { Check, ChevronsUpDown, Search, X, Users, AlertTriangle, Maqueiro, HeartPulse, Stethoscope, Car, Info, ChevronDown, ChevronRight } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import type { Agendamento } from "@/lib/agendamentos";
import { 
  temMaqueiro, 
  temCuidadosEspeciais, 
  temRestricaoVeiculo, 
  temComorbidade,
  temAtencaoOperacional,
  temPrioridadeCarroPasseio,
  obterAlertasOperacionais,
  ALERTA_LABEL
} from "@/lib/alertasOperacionais";
import { lugaresDeAgendamento, getRestricaoVeiculo } from "@/lib/veiculos";
import { getAcompanhantes } from "@/lib/agendamentos";

interface PacienteDropdownProps {
  pacientes: Agendamento[];
  selecionados: Set<string>;
  onToggle: (id: string) => void;
  onLimpar: () => void;
  onSelecionarVisiveis: (ids: string[]) => void;
}

export function PacienteDropdown({ 
  pacientes, 
  selecionados, 
  onToggle, 
  onLimpar,
  onSelecionarVisiveis 
}: PacienteDropdownProps) {
  const [open, setOpen] = useState(false);
  const [busca, setBusca] = useState("");
  const [ordenacao, setOrdenacao] = useState<"condicao" | "horario" | "nome" | "municipio">("condicao");
  const [expandido, setExpandido] = useState(false);

  // Normalização para pesquisa
  const norm = (v?: string | null) => 
    (v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

  const filtered = useMemo(() => {
    const termo = norm(busca);
    return pacientes.filter(p => {
      if (!termo) return true;
      const campos = [
        p.nome_paciente,
        p.municipio_destino,
        p.unidade_destino,
        p.horario_procedimento,
        p.procedimento,
        p.veiculo,
        p.veiculo_placa,
        p.motorista_nome,
        p.cpf
      ];
      return campos.some(c => norm(c).includes(termo));
    });
  }, [pacientes, busca]);

  const sorted = useMemo(() => {
    return [...filtered].sort((a, b) => {
      if (ordenacao === "condicao") {
        const atA = temAtencaoOperacional(a) ? 0 : 1;
        const atB = temAtencaoOperacional(b) ? 0 : 1;
        if (atA !== atB) return atA - atB;
      }
      if (ordenacao === "horario" || ordenacao === "condicao") {
        const hA = (a.horario_procedimento ?? "").slice(0, 5);
        const hB = (b.horario_procedimento ?? "").slice(0, 5);
        if (hA !== hB) return hA.localeCompare(hB);
      }
      if (ordenacao === "municipio" || ordenacao === "condicao") {
        const mA = a.municipio_destino ?? "";
        const mB = b.municipio_destino ?? "";
        if (mA !== mB) return mA.localeCompare(mB, "pt-BR");
      }
      if (ordenacao === "nome" || ordenacao === "condicao") {
        const uA = a.unidade_destino ?? "";
        const uB = b.unidade_destino ?? "";
        if (uA !== uB) return uA.localeCompare(uB, "pt-BR");
      }
      return a.nome_paciente.localeCompare(b.nome_paciente, "pt-BR");
    });
  }, [filtered, ordenacao]);

  const stats = useMemo(() => {
    const sel = pacientes.filter(p => selecionados.has(p.id));
    const passageiros = sel.reduce((acc, p) => acc + lugaresDeAgendamento(p), 0);
    const acompanhantes = sel.reduce((acc, p) => acc + getAcompanhantes(p).length, 0);
    return { pacientes: sel.length, acompanhantes, passageiros };
  }, [pacientes, selecionados]);

  const selecionadosList = useMemo(() => pacientes.filter(p => selecionados.has(p.id)), [pacientes, selecionados]);

  const handleScrollTo = (id: string) => {
    setOpen(false);
    const row = document.querySelector(`[data-row-id="${id}"]`);
    if (row) {
      row.scrollIntoView({ behavior: 'smooth', block: 'center' });
      row.classList.add('bg-primary/20', 'transition-colors', 'duration-500');
      setTimeout(() => row.classList.remove('bg-primary/20'), 2000);
    }
  };

  return (
    <div className="space-y-2 w-full max-w-md">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            className="flex h-10 w-full items-center justify-between rounded-md border border-input bg-background px-3 py-2 text-sm ring-offset-background placeholder:text-muted-foreground focus:outline-none focus:ring-2 focus:ring-ring focus:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50"
          >
            <div className="flex items-center gap-2 truncate">
              <Search className="h-4 w-4 shrink-0 opacity-50" />
              {selecionados.size > 0 ? (
                <span className="font-medium">{selecionados.size} paciente(s) selecionado(s)</span>
              ) : (
                <span className="text-muted-foreground">Selecionar pacientes…</span>
              )}
            </div>
            <ChevronsUpDown className="h-4 w-4 shrink-0 opacity-50" />
          </button>
        </PopoverTrigger>
        <PopoverContent className="p-0 w-[450px]" align="start">
          <Command shouldFilter={false}>
            <div className="flex items-center border-b px-3">
              <Search className="mr-2 h-4 w-4 shrink-0 opacity-50" />
              <input
                placeholder="Nome, município, unidade, horário, motorista…"
                className="flex h-10 w-full rounded-md bg-transparent py-3 text-sm outline-none placeholder:text-muted-foreground disabled:cursor-not-allowed disabled:opacity-50"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
              />
            </div>
            <div className="flex items-center justify-between px-3 py-2 border-b bg-muted/30">
              <div className="flex gap-1">
                <button
                  type="button"
                  onClick={() => onSelecionarVisiveis(sorted.map(p => p.id))}
                  className="text-[10px] font-bold uppercase hover:underline text-primary"
                >
                  Selecionar visíveis
                </button>
                <span className="text-muted-foreground opacity-30">|</span>
                <button
                  type="button"
                  onClick={onLimpar}
                  className="text-[10px] font-bold uppercase hover:underline text-destructive"
                >
                  Limpar seleção
                </button>
              </div>
              <select 
                className="text-[10px] bg-transparent border-none outline-none font-bold uppercase text-muted-foreground cursor-pointer"
                value={ordenacao}
                onChange={(e) => setOrdenacao(e.target.value as any)}
              >
                <option value="condicao">Condições especiais primeiro</option>
                <option value="horario">Por Horário</option>
                <option value="nome">Por Nome</option>
                <option value="municipio">Por Município</option>
              </select>
            </div>
            <CommandList className="max-h-[400px]">
              <CommandEmpty className="py-6 text-center text-sm">
                Nenhum paciente encontrado nos filtros atuais.
              </CommandEmpty>
              <CommandGroup>
                {sorted.map((p) => {
                  const isSel = selecionados.has(p.id);
                  const atencao = temAtencaoOperacional(p);
                  const alertas = obterAlertasOperacionais(p);
                  const pax = lugaresDeAgendamento(p);
                  const acomp = getAcompanhantes(p).length;
                  
                  return (
                    <CommandItem
                      key={p.id}
                      onSelect={() => onToggle(p.id)}
                      className={cn(
                        "flex items-start gap-3 p-3 cursor-pointer border-l-4",
                        atencao ? "border-l-warning bg-warning/5" : "border-l-transparent",
                        isSel && "bg-accent"
                      )}
                    >
                      <div className="pt-1" onClick={(e) => { e.stopPropagation(); onToggle(p.id); }}>
                        <div className={cn(
                          "h-4 w-4 rounded border flex items-center justify-center transition-colors",
                          isSel ? "bg-primary border-primary" : "border-muted-foreground/30"
                        )}>
                          {isSel && <Check className="h-3 w-3 text-primary-foreground" />}
                        </div>
                      </div>
                      <div className="flex-1 space-y-1 overflow-hidden">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className={cn("font-bold text-sm", isSel && "text-primary")}>
                            {p.nome_paciente}
                          </span>
                          {atencao && (
                            <span className="text-[10px] font-bold text-warning uppercase flex items-center gap-1">
                              <AlertTriangle className="h-3 w-3" /> Condição especial
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-muted-foreground">
                          <span className="inline-flex items-center gap-1 bg-muted px-1.5 py-0.5 rounded font-mono font-semibold text-foreground">
                            <Clock className="h-3 w-3" /> {(p.horario_procedimento ?? "").slice(0, 5)}
                          </span>
                          <span className="truncate max-w-[120px]" title={p.municipio_destino}>{p.municipio_destino}</span>
                          <span className="opacity-30">·</span>
                          <span className="truncate max-w-[120px]" title={p.unidade_destino}>{p.unidade_destino}</span>
                          <span className="opacity-30">·</span>
                          <span className="inline-flex items-center gap-1">
                            <Users className="h-3 w-3" /> {pax} passageiro{pax === 1 ? "" : "s"}
                          </span>
                        </div>
                        {alertas.length > 0 && (
                          <div className="flex flex-wrap gap-1 mt-1">
                            {alertas.map(a => (
                              <Badge key={a} variant="outline" className="h-5 text-[9px] px-1.5 border-warning/50 text-warning bg-warning/5 uppercase font-bold">
                                {a === 'maqueiro' && <Maqueiro className="h-2.5 w-2.5 mr-1" />}
                                {a === 'comorbidade' && <HeartPulse className="h-2.5 w-2.5 mr-1" />}
                                {a === 'cuidados_especiais' && <Stethoscope className="h-2.5 w-2.5 mr-1" />}
                                {a === 'restricao_veiculo' && <Car className="h-2.5 w-2.5 mr-1" />}
                                {a === 'prioridade_carro_passeio' && <Info className="h-2.5 w-2.5 mr-1" />}
                                {ALERTA_LABEL[a]}
                              </Badge>
                            ))}
                          </div>
                        )}
                      </div>
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            </CommandList>
            <div className="p-3 border-t bg-muted/20 text-[10px] text-muted-foreground text-center">
              Exibindo pacientes dos filtros atuais
            </div>
          </Command>
        </PopoverContent>
      </Popover>

      {selecionados.size > 0 && (
        <div className="bg-muted/30 rounded-lg p-3 space-y-2 border border-dashed">
          <div className="flex items-center justify-between">
            <div className="text-[11px] font-bold text-muted-foreground flex items-center gap-2">
              <Users className="h-3.5 w-3.5" />
              {stats.pacientes} pacientes · {stats.acompanhantes} acomp. · <span className="text-primary">{stats.passageiros} passageiros</span>
            </div>
            {selecionadosList.length > 3 && (
              <button 
                type="button" 
                onClick={() => setExpandido(!expandido)}
                className="text-[10px] font-bold text-primary hover:underline flex items-center"
              >
                {expandido ? "Recolher" : `Ver mais ${selecionadosList.length - 2}…`}
                {expandido ? <ChevronDown className="h-3 w-3" /> : <ChevronRight className="h-3 w-3" />}
              </button>
            )}
          </div>
          <div className="flex flex-wrap gap-1.5">
            {selecionadosList.slice(0, expandido ? undefined : 2).map(p => (
              <div 
                key={p.id} 
                className={cn(
                  "inline-flex items-center gap-1 px-2 py-1 rounded-md text-[11px] border bg-background group",
                  temAtencaoOperacional(p) && "border-warning/30 bg-warning/5"
                )}
              >
                <button 
                  onClick={() => handleScrollTo(p.id)}
                  className="hover:underline flex items-center gap-1.5"
                >
                  <span className="font-bold max-w-[100px] truncate">{p.nome_paciente}</span>
                  <span className="opacity-50 font-mono">{(p.horario_procedimento ?? "").slice(0, 5)}</span>
                </button>
                <button 
                  onClick={() => onToggle(p.id)}
                  className="ml-1 opacity-0 group-hover:opacity-100 p-0.5 hover:bg-muted rounded transition-opacity"
                >
                  <X className="h-3 w-3" />
                </button>
              </div>
            ))}
            {!expandido && selecionadosList.length > 2 && (
              <span className="text-[11px] text-muted-foreground self-center italic">
                e mais {selecionadosList.length - 2}
              </span>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
