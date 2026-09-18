import { Link, useLocation, useNavigate } from "@tanstack/react-router";
import { LayoutDashboard, CalendarPlus, ClipboardList, Database, Printer, Heart, User, Truck, Users, LogOut, UserCircle2, Hospital, FileText, UserCog, PhoneCall, UserCheck, Building2, BarChart3, Activity, PieChart, KeyRound, MapPin, Menu, X, Wand2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useAuth, setorLabel, type AppRole } from "@/lib/auth";

type NavItem = { to: string; label: string; icon: typeof LayoutDashboard; roles: AppRole[] };
const NAV: NavItem[] = [
  { to: "/", label: "Dashboard", icon: LayoutDashboard, roles: ["admin", "logistica"] },
  { to: "/pacientes", label: "Base de Pacientes", icon: UserCircle2, roles: ["admin", "logistica", "marcacao"] },
  { to: "/unidades", label: "Unidades de Saúde", icon: Hospital, roles: ["admin", "logistica", "marcacao"] },
  { to: "/agendar-guiado", label: "Agendamento Guiado", icon: Wand2, roles: ["admin", "logistica", "marcacao"] },
  { to: "/novo", label: "Novo Agendamento", icon: CalendarPlus, roles: ["admin", "logistica", "marcacao"] },
  { to: "/agendados-do-dia", label: "Agendados do dia", icon: ClipboardList, roles: ["admin", "logistica", "marcacao"] },
  { to: "/ceps", label: "Base de CEP", icon: MapPin, roles: ["admin", "logistica"] },
  { to: "/agenda", label: "Agenda Diária", icon: ClipboardList, roles: ["admin", "logistica", "marcacao"] },
  { to: "/atendimento", label: "Atendimento", icon: PhoneCall, roles: ["admin", "atendente"] },
  { to: "/veiculos", label: "Veículos", icon: Truck, roles: ["admin", "logistica"] },
  { to: "/motoristas", label: "Motoristas", icon: UserCog, roles: ["admin", "logistica", "marcacao"] },
  { to: "/viagens", label: "Relatórios por Viagem", icon: FileText, roles: ["admin", "logistica"] },
  { to: "/historico-utilizacao", label: "Histórico de Veículos e Motoristas", icon: BarChart3, roles: ["admin", "logistica"] },
  { to: "/diarias", label: "Diárias", icon: FileText, roles: ["admin", "logistica"] },
  { to: "/base", label: "Base de Dados", icon: Database, roles: ["admin", "logistica", "marcacao"] },
  { to: "/relatorio", label: "Relatório", icon: Printer, roles: ["admin", "logistica"] },
  { to: "/admin/usuarios", label: "Usuários", icon: Users, roles: ["admin"] },
  { to: "/admin/profissionais", label: "Profissionais", icon: UserCheck, roles: ["admin"] },
];


const NAV_MUNICIPAL: NavItem[] = [
  { to: "/municipal", label: "Painel Municipal", icon: Building2, roles: ["admin", "logistica", "marcacao"] },
  { to: "/municipal/novo", label: "Nova Marcação", icon: CalendarPlus, roles: ["admin", "logistica", "marcacao"] },
  { to: "/municipal/viagens", label: "Viagens Municipais", icon: Truck, roles: ["admin", "logistica", "marcacao"] },
  { to: "/municipal/relatorios", label: "Relatórios Municipais", icon: BarChart3, roles: ["admin", "logistica", "marcacao"] },
];


const NAV_HEMODIALISE: NavItem[] = [
  { to: "/hemodialise", label: "Painel Hemodiálise", icon: Activity, roles: ["admin", "logistica", "marcacao"] },
  { to: "/hemodialise/pacientes", label: "Pacientes Hemodiálise", icon: Users, roles: ["admin", "logistica", "marcacao"] },
  { to: "/hemodialise/pacientes/novo", label: "Nova Programação", icon: CalendarPlus, roles: ["admin", "logistica", "marcacao"] },
  { to: "/hemodialise/gerar", label: "Gerar Transportes", icon: Truck, roles: ["admin", "logistica", "marcacao"] },
  { to: "/hemodialise/transportes", label: "Agenda de Transportes", icon: ClipboardList, roles: ["admin", "logistica", "marcacao"] },
  { to: "/hemodialise/relatorios", label: "Relatórios", icon: PieChart, roles: ["admin", "logistica", "marcacao"] },
];

const PUBLIC_ROUTES = ["/login", "/signup", "/pendente"];

export function AppShell({ children }: { children: React.ReactNode }) {
  const loc = useLocation();
  const nav = useNavigate();
  const { loading, session, profile, roles, isAprovado, signOut } = useAuth();

  const isPublic = PUBLIC_ROUTES.includes(loc.pathname);
  const isPrint = loc.pathname.startsWith("/voucher/");

  useEffect(() => {
    if (loading) return;
    if (isPublic) return;
    if (!session) { nav({ to: "/login" }); return; }
    if (!isAprovado) { nav({ to: "/pendente" }); return; }
  }, [loading, session, isAprovado, isPublic, loc.pathname, nav]);

  const visibleNav = useMemo(() => NAV.filter((n) => n.roles.some((r) => roles.includes(r))), [roles]);
  const visibleMunicipal = useMemo(() => NAV_MUNICIPAL.filter((n) => n.roles.some((r) => roles.includes(r))), [roles]);
  const visibleHemodialise = useMemo(() => NAV_HEMODIALISE.filter((n) => n.roles.some((r) => roles.includes(r))), [roles]);

  /** Menu lateral em gaveta no celular/tablet; fixo a partir de `lg`. */
  const [menuAberto, setMenuAberto] = useState(false);
  useEffect(() => { setMenuAberto(false); }, [loc.pathname]);

  // Public/print pages render bare
  if (isPublic || isPrint) return <>{children}</>;
  if (loading || !session || !isAprovado) {
    return <div className="min-h-screen grid place-items-center bg-background text-sm text-muted-foreground">Carregando…</div>;
  }

  return (
    <div className="flex min-h-[100dvh] bg-background">
      {menuAberto && (
        <button
          type="button"
          aria-label="Fechar menu"
          onClick={() => setMenuAberto(false)}
          className="no-print fixed inset-0 z-40 bg-black/50 lg:hidden"
        />
      )}
      <aside
        className={`no-print fixed inset-y-0 left-0 z-50 w-72 max-w-[85vw] shrink-0 bg-sidebar text-sidebar-foreground flex flex-col transition-transform duration-200 lg:static lg:z-auto lg:w-64 lg:max-w-none lg:translate-x-0 ${menuAberto ? "translate-x-0" : "-translate-x-full"}`}
      >
        <button
          type="button"
          onClick={() => setMenuAberto(false)}
          aria-label="Fechar menu"
          className="lg:hidden absolute right-3 top-3 h-9 w-9 rounded-lg bg-white/10 grid place-items-center"
        >
          <X className="h-4 w-4" />
        </button>

        <div className="px-6 py-6 border-b border-white/10">
          <div className="flex items-center gap-2">
            <div className="h-9 w-9 rounded-lg bg-accent grid place-items-center"><Heart className="h-5 w-5 text-accent-foreground" /></div>
            <div>
              <div className="text-sm font-semibold leading-tight">Saúde Municipal</div>
              <div className="text-xs opacity-70">Transporte de Pacientes</div>
            </div>
          </div>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1 overflow-y-auto">
          {visibleNav.map(({ to, label, icon: Icon }) => {
            const active = loc.pathname === to;
            return (
              <Link key={to} to={to} className={`flex items-center gap-3 rounded-md px-3 py-2.5 text-sm transition-colors ${active ? "bg-sidebar-active text-white shadow-sm" : "hover:bg-white/5"}`}>
                <Icon className="h-4 w-4" />
                {label}
              </Link>
            );
          })}
          {visibleMunicipal.length > 0 && (
            <>
              <div className="pt-4 pb-1 px-3 text-[10px] uppercase tracking-wider opacity-60">Transporte Municipal</div>
              {visibleMunicipal.map(({ to, label, icon: Icon }) => {
                const active = loc.pathname === to;
                return (
                  <Link key={to} to={to} className={`flex items-center gap-3 rounded-md px-3 py-2.5 text-sm transition-colors ${active ? "bg-sidebar-active text-white shadow-sm" : "hover:bg-white/5"}`}>
                    <Icon className="h-4 w-4" />
                    {label}
                  </Link>
                );
              })}
            </>
          )}
          {visibleHemodialise.length > 0 && (
            <>
              <div className="pt-4 pb-1 px-3 text-[10px] uppercase tracking-wider opacity-60">Hemodiálise</div>
              {visibleHemodialise.map(({ to, label, icon: Icon }) => {
                const active = loc.pathname === to;
                return (
                  <Link key={to} to={to} className={`flex items-center gap-3 rounded-md px-3 py-2.5 text-sm transition-colors ${active ? "bg-sidebar-active text-white shadow-sm" : "hover:bg-white/5"}`}>
                    <Icon className="h-4 w-4" />
                    {label}
                  </Link>
                );
              })}
            </>
          )}
        </nav>


        <div className="px-4 py-4 border-t border-white/10 text-xs space-y-2">
          <div className="flex items-center gap-2">
            <div className="h-7 w-7 rounded-full bg-white/15 grid place-items-center"><User className="h-3.5 w-3.5" /></div>
            <div className="min-w-0 flex-1">
              <div className="font-semibold truncate">{profile?.nome || profile?.email}</div>
              <div className="opacity-70 text-[10px] uppercase tracking-wide">{setorLabel(roles)}</div>
            </div>
          </div>
          <Link to="/conta/senha" className="w-full inline-flex items-center justify-center gap-1.5 h-8 rounded bg-white/10 hover:bg-white/15 text-xs">
            <KeyRound className="h-3.5 w-3.5" /> Alterar senha
          </Link>
          <button onClick={() => { void signOut().then(() => nav({ to: "/login" })); }} className="w-full inline-flex items-center justify-center gap-1.5 h-8 rounded bg-white/10 hover:bg-white/15 text-xs">
            <LogOut className="h-3.5 w-3.5" /> Sair
          </button>
        </div>
      </aside>

      <div className="flex-1 min-w-0 flex flex-col">
        <header className="no-print lg:hidden sticky top-0 z-30 flex items-center gap-3 border-b bg-card px-3 py-2">
          <button
            type="button"
            onClick={() => setMenuAberto(true)}
            aria-label="Abrir menu"
            className="h-11 w-11 shrink-0 grid place-items-center rounded-xl border"
          >
            <Menu className="h-5 w-5" />
          </button>
          <div className="min-w-0 flex items-center gap-2">
            <div className="h-8 w-8 shrink-0 rounded-lg bg-accent grid place-items-center"><Heart className="h-4 w-4 text-accent-foreground" /></div>
            <div className="min-w-0">
              <div className="truncate text-sm font-semibold">Saúde Municipal</div>
              <div className="truncate text-[10px] text-muted-foreground">Transporte de Pacientes</div>
            </div>
          </div>
        </header>
        <main className="flex-1 min-w-0">{children}</main>
      </div>
    </div>
  );
}

export function PageHeader({ title, description, actions }: { title: string; description?: string; actions?: React.ReactNode }) {
  return (
    <div className="no-print border-b bg-card px-4 py-4 md:px-8 md:py-5 grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 md:flex md:justify-between md:gap-4">
      <div className="min-w-0">
        <h1 className="truncate text-lg md:text-xl font-semibold text-foreground">{title}</h1>
        {description && <p className="text-sm text-muted-foreground mt-0.5">{description}</p>}
      </div>
      {actions}

    </div>
  );
}
