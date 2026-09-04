import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ChevronsUpDown, Plus, X } from "lucide-react";
import { toast } from "sonner";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { listarUnidades, criarOuLocalizarUnidade, type Unidade, type UnidadeInsert } from "@/lib/unidades";
import { cn } from "@/lib/utils";

/** Município sede — atendimentos realizados dentro de Barra do Piraí. */
export const MUNICIPIO_SEDE = "BARRA DO PIRAÍ";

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
  const [criando, setCriando] = useState(false);
  const [nomeInicial, setNomeInicial] = useState("");
  const [busca, setBusca] = useState("");
  const qc = useQueryClient();
  const { data: unidades = [] } = useQuery({ queryKey: ["unidades-todas"], queryFn: () => listarUnidades("") });

  const lista = useMemo(() => {
    if (!municipio) return unidades;
    const m = norm(municipio);
    // Somente unidades do município selecionado. Se ainda não houver nenhuma
    // (ex.: Barra do Piraí), a lista fica vazia e o usuário cadastra a unidade.
    return unidades.filter((u) => norm(u.municipio) === m);
  }, [unidades, municipio]);


  function abrirCadastro(termo: string) {
    if (!municipio?.trim()) {
      toast.error("Selecione primeiro o município da unidade.");
      return;
    }
    setNomeInicial(termo.trim());
    setOpen(false);
    setCriando(true);
  }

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
        <PopoverContent className="p-0 w-(--radix-popover-trigger-width) min-w-[260px] max-w-[calc(100vw-1.5rem)]" align="start">
          <Command shouldFilter>
            <CommandInput placeholder="Buscar unidade…" value={busca} onValueChange={setBusca} />
            <CommandList>
              <CommandEmpty>
                <div className="p-2 text-xs space-y-2">
                  <p className="text-muted-foreground">Nenhuma unidade encontrada.</p>
                  <button
                    type="button"
                    onClick={() => abrirCadastro(busca)}
                    className="w-full inline-flex items-center gap-1.5 justify-center h-8 rounded bg-primary text-primary-foreground text-xs font-semibold"
                  >
                    <Plus className="h-3.5 w-3.5" /> Cadastrar nova unidade
                  </button>
                </div>
              </CommandEmpty>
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
              <div className="border-t p-2">
                <button
                  type="button"
                  onClick={() => abrirCadastro(busca)}
                  className="w-full inline-flex items-center gap-1.5 justify-center h-8 rounded border text-xs font-semibold hover:bg-muted"
                >
                  <Plus className="h-3.5 w-3.5" /> Cadastrar nova unidade
                </button>
              </div>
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
      {criando && (
        <CadastroRapidoUnidadeDialog
          nomeInicial={nomeInicial}
          municipio={municipio ?? ""}
          onClose={() => setCriando(false)}
          onSaved={(u, jaExistia) => {
            qc.invalidateQueries({ queryKey: ["unidades-todas"] });
            qc.invalidateQueries({ queryKey: ["unidades"] });
            onChange(u.nome, u);
            setCriando(false);
            if (jaExistia) toast.info("Esta unidade já estava cadastrada — selecionada automaticamente.");
            else toast.success("Unidade cadastrada.");
          }}
        />
      )}
    </>
  );
}

function CadastroRapidoUnidadeDialog({
  nomeInicial,
  municipio,
  onClose,
  onSaved,
}: {
  nomeInicial: string;
  municipio: string;
  onClose: () => void;
  onSaved: (u: Unidade, jaExistia: boolean) => void;
}) {
  const [v, setV] = useState<UnidadeInsert>({
    nome: nomeInicial,
    endereco: "",
    cep: "",
    bairro: "",
    municipio,
    estado: "",
    complemento: "",
    referencia: "",
  });
  const [saving, setSaving] = useState(false);
  function up<K extends keyof UnidadeInsert>(k: K, val: UnidadeInsert[K]) {
    setV((s: any) => ({ ...s, [k]: val }));
  }
  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (saving) return;
    setSaving(true);
    try {
      const { unidade, jaExistia } = await criarOuLocalizarUnidade(v);
      onSaved(unidade, jaExistia);
    } catch (err) {
      console.error("Erro ao cadastrar unidade", err);
      toast.error(err instanceof Error ? err.message : "Não foi possível cadastrar a unidade. Tente novamente.");
    } finally {
      setSaving(false);
    }
  }
  if (typeof document === "undefined") return null;
  return createPortal(
    <div className="fixed inset-0 z-[60] bg-black/50 grid place-items-center p-4" onClick={onClose}>
      <div className="bg-card rounded-xl border shadow-2xl max-w-xl w-full max-h-[90vh] overflow-auto" onClick={(e) => e.stopPropagation()}>
        <header className="px-6 py-4 border-b flex items-center justify-between">
          <div>
            <h2 className="font-semibold">Cadastrar nova unidade</h2>
            <p className="text-[11px] text-muted-foreground">A unidade será salva na base oficial e selecionada no agendamento.</p>
          </div>
          <button type="button" onClick={onClose} className="p-1 hover:bg-muted rounded"><X className="h-4 w-4" /></button>
        </header>
        <form onSubmit={salvar} className="p-6 grid grid-cols-1 md:grid-cols-2 gap-3 text-sm">
          <L label="Município *" full>
            <input required className="ui" value={v.municipio ?? ""} onChange={(e) => up("municipio", e.target.value)} />
          </L>
          <L label="Nome da unidade *" full>
            <input required autoFocus className="ui" value={v.nome ?? ""} onChange={(e) => up("nome", e.target.value)} />
          </L>
          <L label="Endereço *" full><input required className="ui" value={v.endereco ?? ""} onChange={(e) => up("endereco", e.target.value)} /></L>
          <L label="CEP *"><input required className="ui" value={v.cep ?? ""} onChange={(e) => up("cep", e.target.value)} placeholder="00000-000" /></L>
          <L label="Bairro *"><input required className="ui" value={v.bairro ?? ""} onChange={(e) => up("bairro", e.target.value)} /></L>
          <L label="UF *"><input required maxLength={2} className="ui" value={v.estado ?? ""} onChange={(e) => up("estado", e.target.value.toUpperCase())} /></L>
          <L label="Complemento"><input className="ui" value={v.complemento ?? ""} onChange={(e) => up("complemento", e.target.value)} /></L>
          <L label="Ponto de referência" full><input className="ui" value={v.referencia ?? ""} onChange={(e) => up("referencia", e.target.value)} /></L>
          <div className="md:col-span-2 flex justify-end gap-2 pt-2">
            <button type="button" onClick={onClose} className="h-10 px-4 rounded border text-sm">Cancelar</button>
            <button type="submit" disabled={saving} className="h-10 px-4 rounded bg-primary text-primary-foreground text-sm font-semibold disabled:opacity-60 inline-flex items-center gap-2">
              <Plus className="h-4 w-4" /> {saving ? "Salvando…" : "Salvar unidade"}
            </button>
          </div>
          <style>{`.ui{width:100%;height:2.5rem;padding:0 .75rem;border:1px solid var(--color-border);border-radius:.5rem;background:var(--color-background);font-size:.875rem;outline:none;} .ui:focus{border-color:var(--color-primary);}`}</style>
        </form>
      </div>
    </div>,
    document.body,
  );
}

function L({ label, full, children }: { label: string; full?: boolean; children: React.ReactNode }) {
  return (
    <label className={`block ${full ? "md:col-span-2" : ""}`}>
      <span className="block text-[11px] font-medium text-muted-foreground mb-1">{label}</span>
      {children}
    </label>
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
    // O município sede sempre disponível, mesmo sem unidades cadastradas ainda.
    map.set(norm(MUNICIPIO_SEDE), MUNICIPIO_SEDE);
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
        <PopoverContent className="p-0 w-(--radix-popover-trigger-width) min-w-[240px] max-w-[calc(100vw-1.5rem)]" align="start">
          <Command shouldFilter>
            <CommandInput placeholder="Buscar município…" />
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
