import React, { useState, useMemo } from "react";
import { Filter, Search, X, Check } from "lucide-react";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { cn } from "@/lib/utils";

interface ExcelColumnFilterProps {
  label: string;
  options: string[];
  selectedValues: Set<string>;
  onApply: (values: Set<string>) => void;
  onClear: () => void;
  renderItem?: (opt: string, toggle: () => void, isSelected: boolean) => React.ReactNode;
}

export function ExcelColumnFilter({
  label,
  options,
  selectedValues,
  onApply,
  onClear,
  renderItem,
}: ExcelColumnFilterProps) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [tempSelected, setTempSelected] = useState<Set<string>>(new Set(selectedValues));

  // Sync temp state when opening
  const handleOpenChange = (newOpen: boolean) => {
    if (newOpen) {
      setTempSelected(new Set(selectedValues));
    }
    setOpen(newOpen);
  };

  const filteredOptions = useMemo(() => {
    return options.filter((opt) =>
      (opt || "").toLowerCase().includes(search.toLowerCase())
    ).sort((a, b) => (a || "").localeCompare(b || ""));
  }, [options, search]);

  const toggleValue = (val: string) => {
    setTempSelected((prev) => {
      const next = new Set(prev);
      if (next.has(val)) next.delete(val);
      else next.add(val);
      return next;
    });
  };

  const toggleAll = () => {
    if (tempSelected.size === filteredOptions.length) {
      setTempSelected(new Set());
    } else {
      setTempSelected(new Set(filteredOptions));
    }
  };

  const isAllSelected = filteredOptions.length > 0 && tempSelected.size === filteredOptions.length;

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <button
          className={cn(
            "p-1 rounded-sm hover:bg-muted transition-colors inline-flex items-center",
            selectedValues.size > 0 ? "text-primary" : "text-muted-foreground"
          )}
          title={`Filtrar ${label}`}
        >
          <Filter className="h-3 w-3" />
          {selectedValues.size > 0 && (
            <span className="ml-1 text-[10px] font-bold">{selectedValues.size}</span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-64 p-0" align="start">
        <div className="p-2 border-b">
          <div className="relative">
            <Search className="absolute left-2 top-2.5 h-4 w-4 text-muted-foreground" />
            <input
              placeholder={`Pesquisar ${label}...`}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full bg-transparent pl-8 py-2 text-sm outline-none"
            />
          </div>
        </div>
        
        <div className="max-h-60 overflow-y-auto p-1">
          <button
            onClick={toggleAll}
            className="w-full flex items-center gap-2 px-2 py-1.5 text-xs hover:bg-muted rounded-sm text-left"
          >
            <div className={cn(
              "w-4 h-4 rounded border flex items-center justify-center",
              isAllSelected ? "bg-primary border-primary text-primary-foreground" : "border-input"
            )}>
              {isAllSelected && <Check className="h-3 w-3" />}
            </div>
            <span>Selecionar todos</span>
          </button>
          
          <div className="h-px bg-muted my-1" />

          {filteredOptions.length === 0 ? (
            <div className="py-6 text-center text-xs text-muted-foreground">
              Nenhum valor encontrado.
            </div>
          ) : (
            filteredOptions.map((opt) => (
              <React.Fragment key={opt}>
                {renderItem ? (
                  renderItem(opt, () => toggleValue(opt), tempSelected.has(opt))
                ) : (
                  <button
                    onClick={() => toggleValue(opt)}
                    className="w-full flex items-center gap-2 px-2 py-1.5 text-xs hover:bg-muted rounded-sm text-left"
                  >
                    <div className={cn(
                      "w-4 h-4 rounded border flex items-center justify-center",
                      tempSelected.has(opt) ? "bg-primary border-primary text-primary-foreground" : "border-input"
                    )}>
                      {tempSelected.has(opt) && <Check className="h-3 w-3" />}
                    </div>
                    <span className="truncate">{opt || "—"}</span>
                  </button>
                )}
              </React.Fragment>
            ))
          )}
        </div>

        <div className="p-2 border-t flex justify-between gap-2">
          <button
            onClick={() => {
              onClear();
              setOpen(false);
            }}
            className="flex-1 px-3 py-1.5 text-xs border rounded-md hover:bg-muted"
          >
            Limpar
          </button>
          <button
            onClick={() => {
              onApply(tempSelected);
              setOpen(false);
            }}
            className="flex-1 px-3 py-1.5 text-xs bg-primary text-primary-foreground rounded-md hover:opacity-90"
          >
            Confirmar filtro
          </button>
        </div>
      </PopoverContent>
    </Popover>
  );
}
