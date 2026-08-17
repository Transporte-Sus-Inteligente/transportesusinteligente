import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight, ListOrdered } from "lucide-react";
import { cn } from "@/lib/utils";
import {
  contarAgendamentosPorData, limitesDoMes, hojeISO, somarDiasISO,
  type ContagensPorData,
} from "@/lib/calendarioBase";

const MESES = [
  "Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho",
  "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro",
];
const DIAS = ["Seg", "Ter", "Qua", "Qui", "Sex", "Sáb", "Dom"];

type Props = {
  /** Data selecionada (ISO yyyy-MM-dd). */
  value: string;
  onChange: (iso: string) => void;
};

function formatBR(iso: string) {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}

/** Índice 0=Seg ... 6=Dom para o primeiro dia do mês. */
function offsetSegunda(ano: number, mes0: number) {
  const dow = new Date(Date.UTC(ano, mes0, 1)).getUTCDay(); // 0=Dom
  return (dow + 6) % 7;
}

export function CalendarioOperacional({ value, onChange }: Props) {
  const [open, setOpen] = useState(false);
  const [cursor, setCursor] = useState(() => value.slice(0, 7)); // yyyy-MM
  const [modoLista, setModoLista] = useState<null | "proximas" | "sete" | "semana">(null);

  const [anoStr, mesStr] = cursor.split("-");
  const ano = Number(anoStr);
  const mes0 = Number(mesStr) - 1;

  const { inicio, fim } = useMemo(() => limitesDoMes(`${cursor}-01`), [cursor]);

  // Somente contagens agregadas (data + quantidade) para o mês visível.
  const { data: contagensMes = {} as ContagensPorData } = useQuery({
    queryKey: ["agendamentos-contagens", inicio, fim],
    queryFn: () => contarAgendamentosPorData(inicio, fim),
    enabled: open,
    staleTime: 60_000,
  });

  const hoje = hojeISO();
  const janelaFim = somarDiasISO(hoje, 90);
  const { data: contagensFuturas = {} as ContagensPorData } = useQuery({
    queryKey: ["agendamentos-contagens", hoje, janelaFim],
    queryFn: () => contarAgendamentosPorData(hoje, janelaFim),
    enabled: open,
    staleTime: 60_000,
  });

  const dias = useMemo(() => {
    const total = new Date(Date.UTC(ano, mes0 + 1, 0)).getUTCDate();
    const pad = offsetSegunda(ano, mes0);
    const cells: (string | null)[] = Array.from({ length: pad }, () => null);
    for (let d = 1; d <= total; d++) {
      cells.push(`${cursor}-${String(d).padStart(2, "0")}`);
    }
    return cells;
  }, [ano, mes0, cursor]);

  const proximasComAgendamento = useMemo(() => {
    return Object.entries(contagensFuturas)
      .filter(([d, n]) => n > 0 && d >= hoje)
      .sort(([a], [b]) => a.localeCompare(b))
      .slice(0, 20);
  }, [contagensFuturas, hoje]);

  const listaDias = useMemo(() => {
    if (modoLista === "sete") return Array.from({ length: 7 }, (_, i) => somarDiasISO(hoje, i));
    if (modoLista === "semana") {
      const dow = new Date(`${hoje}T00:00:00Z`).getUTCDay();
      const proximaSeg = somarDiasISO(hoje, ((8 - dow) % 7) || 7);
      return Array.from({ length: 7 }, (_, i) => somarDiasISO(proximaSeg, i));
    }
    return [];
  }, [modoLista, hoje]);

  const anos = useMemo(() => {
    const base = Number(hoje.slice(0, 4));
    return Array.from({ length: 9 }, (_, i) => base - 2 + i);
  }, [hoje]);

  function escolher(iso: string) {
    onChange(iso);
    setOpen(false);
    setModoLista(null);
  }

  function navegarMes(delta: number) {
    const d = new Date(Date.UTC(ano, mes0 + delta, 1));
    setCursor(d.toISOString().slice(0, 7));
  }

  return (
    <Popover open={open} onOpenChange={(o) => { setOpen(o); if (o) setCursor(value.slice(0, 7)); }}>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="h-9 px-3 rounded-md border bg-card text-xs font-semibold flex items-center gap-2 hover:bg-muted transition-colors"
        >
          <CalendarIcon className="h-3.5 w-3.5" />
          Calendário
        </button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[min(92vw,26rem)] p-4 pointer-events-auto">
        {/* Atalhos rápidos */}
        <div className="flex flex-wrap gap-1.5 mb-3">
          <button onClick={() => escolher(hoje)} className="h-8 px-2.5 rounded-md border text-xs font-medium hover:bg-muted">Hoje</button>
          <button onClick={() => escolher(somarDiasISO(hoje, 1))} className="h-8 px-2.5 rounded-md border text-xs font-medium hover:bg-muted">Amanhã</button>
          <button onClick={() => setModoLista(modoLista === "sete" ? null : "sete")} className={cn("h-8 px-2.5 rounded-md border text-xs font-medium hover:bg-muted", modoLista === "sete" && "bg-muted")}>Próximos 7 dias</button>
          <button onClick={() => setModoLista(modoLista === "semana" ? null : "semana")} className={cn("h-8 px-2.5 rounded-md border text-xs font-medium hover:bg-muted", modoLista === "semana" && "bg-muted")}>Próxima semana</button>
          <button onClick={() => setModoLista(modoLista === "proximas" ? null : "proximas")} className={cn("h-8 px-2.5 rounded-md border text-xs font-medium hover:bg-muted inline-flex items-center gap-1", modoLista === "proximas" && "bg-muted")}>
            <ListOrdered className="h-3.5 w-3.5" /> Próximas datas com agendamentos
          </button>
        </div>

        {/* Cabeçalho com navegação e seleção direta de mês/ano */}
        <div className="flex items-center gap-2 mb-2">
          <button onClick={() => navegarMes(-1)} className="p-1.5 rounded-md border hover:bg-muted" aria-label="Mês anterior">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <select
            value={mes0}
            onChange={(e) => setCursor(`${ano}-${String(Number(e.target.value) + 1).padStart(2, "0")}`)}
            className="h-8 flex-1 rounded-md border bg-card px-2 text-xs font-semibold"
            aria-label="Mês"
          >
            {MESES.map((m, i) => <option key={m} value={i}>{m}</option>)}
          </select>
          <select
            value={ano}
            onChange={(e) => setCursor(`${e.target.value}-${String(mes0 + 1).padStart(2, "0")}`)}
            className="h-8 rounded-md border bg-card px-2 text-xs font-semibold"
            aria-label="Ano"
          >
            {anos.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
          <button onClick={() => navegarMes(1)} className="p-1.5 rounded-md border hover:bg-muted" aria-label="Próximo mês">
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>

        {/* Grade do mês */}
        <div className="grid grid-cols-7 gap-1 mb-1">
          {DIAS.map((d) => (
            <div key={d} className="text-[10px] font-bold uppercase text-muted-foreground text-center py-1">{d}</div>
          ))}
        </div>
        <div className="grid grid-cols-7 gap-1">
          {dias.map((iso, i) => {
            if (!iso) return <div key={`v${i}`} />;
            const qtd = contagensMes[iso] ?? 0;
            const selecionado = iso === value;
            const ehHoje = iso === hoje;
            return (
              <button
                key={iso}
                onClick={() => escolher(iso)}
                className={cn(
                  "h-11 rounded-md border text-center flex flex-col items-center justify-center leading-none transition-colors",
                  selecionado
                    ? "bg-primary text-primary-foreground border-primary font-bold"
                    : ehHoje
                      ? "border-primary/60 bg-primary/5 hover:bg-muted"
                      : "bg-card hover:bg-muted",
                )}
              >
                <span className="text-sm">{Number(iso.slice(8))}</span>
                <span className={cn(
                  "text-[10px] font-semibold mt-0.5",
                  selecionado ? "text-primary-foreground" : qtd > 0 ? "text-primary" : "text-muted-foreground/50",
                )}>
                  {qtd > 0 ? qtd : "–"}
                </span>
              </button>
            );
          })}
        </div>

        {/* Listas rápidas */}
        {modoLista === "proximas" && (
          <div className="mt-3 border-t pt-3 max-h-56 overflow-y-auto space-y-1">
            {proximasComAgendamento.length === 0 && (
              <p className="text-xs text-muted-foreground">Nenhuma data com agendamentos nos próximos 90 dias.</p>
            )}
            {proximasComAgendamento.map(([d, n]) => (
              <button key={d} onClick={() => escolher(d)} className="w-full flex items-center justify-between h-9 px-2.5 rounded-md border text-xs hover:bg-muted">
                <span className="font-semibold">{formatBR(d)}</span>
                <span className="text-muted-foreground">{n} agendamento(s)</span>
              </button>
            ))}
          </div>
        )}

        {(modoLista === "sete" || modoLista === "semana") && (
          <div className="mt-3 border-t pt-3 max-h-56 overflow-y-auto space-y-1">
            {listaDias.map((d) => (
              <button key={d} onClick={() => escolher(d)} className="w-full flex items-center justify-between h-9 px-2.5 rounded-md border text-xs hover:bg-muted">
                <span className="font-semibold">{formatBR(d)}</span>
                <span className="text-muted-foreground">{contagensFuturas[d] ?? 0} agendamento(s)</span>
              </button>
            ))}
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
