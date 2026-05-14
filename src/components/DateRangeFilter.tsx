import { Calendar } from "lucide-react";

type Props = {
  inicio: string;
  fim: string;
  onChange: (inicio: string, fim: string) => void;
};

function today() {
  return new Date().toISOString().slice(0, 10);
}

function addDays(iso: string, n: number) {
  const d = new Date(iso);
  d.setDate(d.getDate() + n);
  return d.toISOString().slice(0, 10);
}

export function DateRangeFilter({ inicio, fim, onChange }: Props) {
  const presets = [
    { label: "Hoje", run: () => { const t = today(); onChange(t, t); } },
    { label: "7 dias", run: () => { const t = today(); onChange(t, addDays(t, 6)); } },
    { label: "30 dias", run: () => { const t = today(); onChange(t, addDays(t, 29)); } },
    { label: "Mês atual", run: () => {
        const d = new Date();
        const ini = new Date(d.getFullYear(), d.getMonth(), 1).toISOString().slice(0, 10);
        const fim = new Date(d.getFullYear(), d.getMonth() + 1, 0).toISOString().slice(0, 10);
        onChange(ini, fim);
      } },
  ];

  return (
    <div className="flex flex-wrap items-center gap-2">
      <div className="flex items-center gap-1.5 rounded-lg border bg-card px-2 h-10">
        <Calendar className="h-4 w-4 text-muted-foreground" />
        <input
          type="date"
          value={inicio}
          onChange={(e) => onChange(e.target.value, fim < e.target.value ? e.target.value : fim)}
          className="bg-transparent text-sm outline-none"
          aria-label="Data início"
        />
        <span className="text-muted-foreground text-xs">até</span>
        <input
          type="date"
          value={fim}
          min={inicio}
          onChange={(e) => onChange(inicio, e.target.value)}
          className="bg-transparent text-sm outline-none"
          aria-label="Data fim"
        />
      </div>
      <div className="flex gap-1">
        {presets.map((p) => (
          <button
            key={p.label}
            onClick={p.run}
            className="h-10 px-3 rounded-lg border text-xs font-medium hover:bg-muted"
          >
            {p.label}
          </button>
        ))}
      </div>
    </div>
  );
}

export function rangeContains(date: string, inicio: string, fim: string) {
  return date >= inicio && date <= fim;
}

export function formatRangeBR(inicio: string, fim: string) {
  const f = (iso: string) => {
    const [y, m, d] = iso.split("-");
    return `${d}/${m}/${y}`;
  };
  return inicio === fim ? f(inicio) : `${f(inicio)} — ${f(fim)}`;
}
