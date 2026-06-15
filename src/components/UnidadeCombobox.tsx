import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, ChevronsUpDown } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { listarUnidades, type Unidade } from "@/lib/unidades";
import { cn } from "@/lib/utils";

function norm(v?: string | null) {
  return (v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").trim().toUpperCase();
}

export function UnidadeCombobox({
  value,
  municipio,
  onChange,
  placeholder = "Selecionar unidade…",
  className,
  required,
}: {
  value: string;
  municipio?: string;
  onChange: (unidade: string, unidadeRef?: Unidade) => void;
  placeholder?: string;
  className?: string;
  required?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const { data: unidades = [] } = useQuery({ queryKey: ["unidades-todas"], queryFn: () => listarUnidades("") });

  const lista = useMemo(() => {
    if (!municipio) return unidades;
    const m = norm(municipio);
    const filtradas = unidades.filter((u) => norm(u.municipio) === m);
    return filtradas.length > 0 ? filtradas : unidades;
  }, [unidades, municipio]);

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            role="combobox"
            aria-expanded={open}
            className={cn(
              "inp flex items-center justify-between text-left",
              !value && "text-muted-foreground",
              className,
            )}
          >
            <span className="truncate">{value || placeholder}</span>
            <ChevronsUpDown className="ml-2 h-4 w-4 opacity-60 shrink-0" />
          </button>
        </PopoverTrigger>
        <PopoverContent className="p-0 w-(--radix-popover-trigger-width) min-w-[280px]" align="start">
          <Command shouldFilter>
            <CommandInput placeholder="Buscar unidade…" />
            <CommandList>
              <CommandEmpty>Nenhuma unidade encontrada.</CommandEmpty>
              <CommandGroup>
                {lista.map((u) => (
                  <CommandItem
                    key={u.id}
                    value={`${u.nome} ${u.municipio} ${u.bairro ?? ""}`}
                    onSelect={() => {
                      onChange(u.nome, u);
                      setOpen(false);
                    }}
                  >
                    <Check className={cn("mr-2 h-4 w-4", value === u.nome ? "opacity-100" : "opacity-0")} />
                    <div className="flex-1">
                      <div className="text-sm">{u.nome}</div>
                      <div className="text-xs text-muted-foreground">
                        {u.municipio}{u.estado ? `/${u.estado}` : ""}{u.bairro ? ` · ${u.bairro}` : ""}
                      </div>
                    </div>
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {/* hidden input for native required validation */}
      {required && (
        <input
          tabIndex={-1}
          aria-hidden
          required
          value={value}
          onChange={() => undefined}
          className="sr-only"
          style={{ position: "absolute", opacity: 0, height: 0, width: 0, pointerEvents: "none" }}
        />
      )}
    </>
  );
}

export function MunicipioCombobox({
  value,
  onChange,
  placeholder = "Selecionar município…",
  className,
  required,
}: {
  value: string;
  onChange: (municipio: string) => void;
  placeholder?: string;
  className?: string;
  required?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const { data: unidades = [] } = useQuery({ queryKey: ["unidades-todas"], queryFn: () => listarUnidades("") });

  const municipios = useMemo(() => {
    const map = new Map<string, string>();
    for (const u of unidades) {
      if (!u.municipio) continue;
      const key = norm(u.municipio);
      if (!map.has(key)) map.set(key, u.municipio);
    }
    return Array.from(map.values()).sort((a, b) => a.localeCompare(b, "pt-BR"));
  }, [unidades]);

  return (
    <>
      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild>
          <button
            type="button"
            role="combobox"
            aria-expanded={open}
            className={cn(
              "inp flex items-center justify-between text-left",
              !value && "text-muted-foreground",
              className,
            )}
          >
            <span className="truncate">{value || placeholder}</span>
            <ChevronsUpDown className="ml-2 h-4 w-4 opacity-60 shrink-0" />
          </button>
        </PopoverTrigger>
        <PopoverContent className="p-0 w-(--radix-popover-trigger-width) min-w-[240px]" align="start">
          <Command shouldFilter>
            <CommandInput
              placeholder="Buscar município…"
              onValueChange={(v) => {
                // permite digitar valor livre que ainda não existe na lista
                if (v && !municipios.some((m) => norm(m) === norm(v))) {
                  // mantém estado, só preenche ao confirmar via Enter no item virtual
                }
              }}
            />
            <CommandList>
              <CommandEmpty>Nenhum município cadastrado.</CommandEmpty>
              <CommandGroup>
                {municipios.map((m) => (
                  <CommandItem
                    key={m}
                    value={m}
                    onSelect={() => {
                      onChange(m);
                      setOpen(false);
                    }}
                  >
                    <Check className={cn("mr-2 h-4 w-4", norm(value) === norm(m) ? "opacity-100" : "opacity-0")} />
                    {m}
                  </CommandItem>
                ))}
              </CommandGroup>
            </CommandList>
          </Command>
        </PopoverContent>
      </Popover>
      {required && (
        <input
          tabIndex={-1}
          aria-hidden
          required
          value={value}
          onChange={() => undefined}
          className="sr-only"
          style={{ position: "absolute", opacity: 0, height: 0, width: 0, pointerEvents: "none" }}
        />
      )}
    </>
  );
}
