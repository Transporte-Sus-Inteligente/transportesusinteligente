import { Link, useLocation } from "@tanstack/react-router";
import { LayoutDashboard, CalendarPlus, ClipboardList, Database, Printer, Heart, User, Truck } from "lucide-react";
import { useEffect, useState } from "react";
import { getUsuario, setUsuario } from "@/lib/agendamentos";

const NAV = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard },
  { to: "/novo", label: "Novo Agendamento", icon: CalendarPlus },
  { to: "/agenda", label: "Agenda Diária", icon: ClipboardList },
  { to: "/veiculos", label: "Veículos", icon: Truck },
  { to: "/base", label: "Base de Dados", icon: Database },
  { to: "/relatorio", label: "Relatório", icon: Printer },
] as const;

export function AppShell({ children }: { children: React.ReactNode }) {
  const loc = useLocation();
  const [user, setUser] = useState("Sistema");

  useEffect(() => { setUser(getUsuario()); }, []);

  function onUserChange(v: string) {
    setUser(v);
    setUsuario(v);
  }

  return (
    <div className="flex min-h-screen bg-background">
      <aside className="no-print w-64 shrink-0 bg-sidebar text-sidebar-foreground flex flex-col">
        <div className="px-6 py-6 border-b border-white/10">
          <div className="flex items-center gap-2">
            <div className="h-9 w-9 rounded-lg bg-accent grid place-items-center">
              <Heart className="h-5 w-5 text-accent-foreground" />
            </div>
            <div>
              <div className="text-sm font-semibold leading-tight">Saúde Municipal</div>
              <div className="text-xs opacity-70">Transporte de Pacientes</div>
            </div>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1">
          {NAV.map(({ to, label, icon: Icon }) => {
            const active = loc.pathname === to;
            return (
              <Link
                key={to}
                to={to}
                className={`flex items-center gap-3 rounded-md px-3 py-2.5 text-sm transition-colors ${
                  active ? "bg-sidebar-active text-white shadow-sm" : "hover:bg-white/5"
                }`}
              >
                <Icon className="h-4 w-4" />
                {label}
              </Link>
            );
          })}
        </nav>

        <div className="px-4 py-4 border-t border-white/10 text-xs">
          <label className="flex items-center gap-2 opacity-80 mb-1">
            <User className="h-3.5 w-3.5" /> Usuário responsável
          </label>
          <input
            value={user}
            onChange={(e) => onUserChange(e.target.value)}
            className="w-full rounded bg-white/10 px-2 py-1.5 text-sm outline-none focus:bg-white/15"
            placeholder="Seu nome"
          />
        </div>
      </aside>

      <main className="flex-1 min-w-0">{children}</main>
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <div className="no-print border-b bg-card px-8 py-5 flex items-center justify-between gap-4">
      <div>
        <h1 className="text-xl font-semibold text-foreground">{title}</h1>
        {description && <p className="text-sm text-muted-foreground mt-0.5">{description}</p>}
      </div>
      {actions}
    </div>
  );
}
