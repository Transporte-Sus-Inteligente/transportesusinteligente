import React, { useMemo, useState } from "react";
import { Check, ChevronsUpDown, Search, X, Users, AlertTriangle, ChevronDown, ChevronRight } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { cn } from "@/lib/utils";
import type { Agendamento } from "@/lib/agendamentos";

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
  const [expandido, setExpandido] = useState(false);

  // Normalização para pesquisa sem acentos
  const norm = (v?: string | null) => 
    (v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toLowerCase();

  // Lista de pacientes únicos para o dropdown
  const pacientesUnicos = useMemo(() => {
    const map = new Map<string, { id: string; nome: string; cpf: string }>();
    pacientes.forEach(p => {
      // Regra 3: Retornar apenas agendamentos sem alocação logística, não Cancelados e não Faltou.
      // O dropdown deve refletir a "pendência" operacional.
      if (p.paciente_id && !map.has(p.paciente_id) && !p.veiculo_id && p.status !== "Cancelado" && p.status !== "Faltou") {
        map.set(p.paciente_id, { 
          id: p.paciente_id, 
          nome: p.nome_paciente, 
          cpf: p.cpf || "" 
        });
      }
    });
    return Array.from(map.values()).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  }, [pacientes]);

  const filtered = useMemo(() => {
    const termo = norm(busca);
    if (!termo) return pacientesUnicos;
    return pacientesUnicos.filter(p => norm(p.nome).includes(termo) || p.cpf.includes(termo));
  }, [pacientesUnicos, busca]);

  const isAllSelected = filtered.length > 0 && filtered.every(p => selecionados.has(p.id));

  const toggleAll = () => {
    if (isAllSelected) {
      onLimpar();
    } else {
      onSelecionarVisiveis(filtered.map(p => p.id));
    }
  };

  const selecionadosInfo = useMemo(() => {
    return pacientesUnicos.filter(p => selecionados.has(p.id));
  }, [pacientesUnicos, selecionados]);

  return (
    <div className="flex items-center gap-2">
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            className={cn(
              "h-9 px-3 rounded-md border text-xs font-semibold flex items-center gap-2 transition-colors",
              selecionados.size > 0 ? "bg-primary/10 border-primary text-primary" : "bg-card hover:bg-muted"
            )}
          >
            <Users className="h-3.5 w-3.5" />
            {selecionados.size === 0 ? "Paciente" : selecionados.size === 1 ? selecionadosInfo[0]?.nome : `${selecionados.size} selecionados`}
            <ChevronsUpDown className="h-3 w-3 opacity-50" />
          </button>
        </PopoverTrigger>
        <PopoverContent className="p-0 w-80" align="start">
          <Command shouldFilter={false}>
            <div className="flex items-center border-b px-3">
              <Search className="mr-2 h-4 w-4 shrink-0 opacity-50" />
              <input
                placeholder="Buscar paciente..."
                className="flex h-10 w-full rounded-md bg-transparent py-3 text-sm outline-none placeholder:text-muted-foreground"
                value={busca}
                onChange={(e) => setBusca(e.target.value)}
              />
            </div>
            <CommandList className="max-h-80 overflow-y-auto">
              <CommandEmpty>Nenhum paciente encontrado.</CommandEmpty>
              <CommandGroup>
                <CommandItem
                  onSelect={toggleAll}
                  className="flex items-center gap-2 px-3 py-2 cursor-pointer font-bold border-b"
                >
                  <div className={cn(
                    "h-4 w-4 rounded border flex items-center justify-center transition-colors",
                    isAllSelected ? "bg-primary border-primary" : "border-muted-foreground/30"
                  )}>
                    {isAllSelected && <Check className="h-3 w-3 text-primary-foreground" />}
                  </div>
                  Selecionar todos
                </CommandItem>
                {filtered.map((p) => {
                  const isSel = selecionados.has(p.id);
                  return (
                    <CommandItem
                      key={p.id}
                      onSelect={() => onToggle(p.id)}
                      className="flex items-center gap-2 px-3 py-2 cursor-pointer"
                    >
                      <div className={cn(
                        "h-4 w-4 rounded border flex items-center justify-center transition-colors",
                        isSel ? "bg-primary border-primary" : "border-muted-foreground/30"
                      )}>
                        {isSel && <Check className="h-3 w-3 text-primary-foreground" />}
                      </div>
                      <div className="flex flex-col truncate">
                        <span className="font-medium truncate">{p.nome}</span>
                        {p.cpf && <span className="text-[10px] text-muted-foreground">CPF: ***.***.{p.cpf.slice(-5)}</span>}
                      </div>
                    </CommandItem>
                  );
                })}
              </CommandGroup>
            </CommandList>
            <div className="p-2 border-t flex gap-2">
              <button
                onClick={() => setOpen(false)}
                className="flex-1 h-8 rounded bg-primary text-primary-foreground text-xs font-bold hover:opacity-90"
              >
                Aplicar
              </button>
              <button
                onClick={() => { onLimpar(); setOpen(false); }}
                className="flex-1 h-8 rounded border text-xs font-bold hover:bg-muted"
              >
                Cancelar
              </button>
            </div>
          </Command>
        </PopoverContent>
      </Popover>

      {selecionados.size > 0 && (
        <div className="flex flex-wrap gap-1 items-center">
          {selecionadosInfo.slice(0, 2).map(p => (
            <div key={p.id} className="inline-flex items-center gap-1 px-2 py-1 rounded bg-primary/10 text-primary text-[10px] font-bold border border-primary/20">
              <span className="max-w-[120px] truncate">{p.nome}</span>
              <button onClick={() => onToggle(p.id)} className="hover:bg-primary/20 rounded p-0.5">
                <X className="h-2.5 w-2.5" />
              </button>
            </div>
          ))}
          {selecionados.size > 2 && (
            <span className="text-[10px] text-muted-foreground font-bold">
              + {selecionados.size - 2} selecionados
            </span>
          )}
          <button onClick={onLimpar} className="text-[10px] text-destructive hover:underline font-bold ml-1">
            Limpar tudo
          </button>
        </div>
      )}
    </div>
  );
}