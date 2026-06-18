import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import type { Session, User } from "@supabase/supabase-js";
import { supabase } from "@/integrations/supabase/client";

export type AppRole = "admin" | "logistica" | "marcacao" | "atendente";
export type AccessStatus = "pendente" | "aprovado" | "negado";

export type Profile = {
  id: string;
  user_id: string;
  nome: string;
  email: string;
  status: AccessStatus;
  ativo: boolean;
  aprovado_por: string | null;
  aprovado_em: string | null;
};

type Ctx = {
  loading: boolean;
  session: Session | null;
  user: User | null;
  profile: Profile | null;
  roles: AppRole[];
  isAdmin: boolean;
  isLogistica: boolean;
  isMarcacao: boolean;
  isAtendente: boolean;
  isAprovado: boolean;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
};

const AuthCtx = createContext<Ctx | null>(null);

async function loadProfileAndRoles(userId: string) {
  const [p, r] = await Promise.all([
    supabase.from("profiles").select("*").eq("user_id", userId).maybeSingle(),
    supabase.from("user_roles").select("role").eq("user_id", userId),
  ]);
  return {
    profile: (p.data as Profile | null) ?? null,
    roles: ((r.data ?? []).map((x) => x.role) as AppRole[]),
  };
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [roles, setRoles] = useState<AppRole[]>([]);

  async function hydrate(s: Session | null) {
    setSession(s);
    if (!s?.user) {
      setProfile(null);
      setRoles([]);
      setLoading(false);
      return;
    }
    const { profile, roles } = await loadProfileAndRoles(s.user.id);
    setProfile(profile);
    setRoles(roles);
    setLoading(false);
  }

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { void hydrate(data.session); });
    const { data: sub } = supabase.auth.onAuthStateChange((_e, s) => { void hydrate(s); });
    return () => sub.subscription.unsubscribe();
  }, []);

  const value: Ctx = {
    loading,
    session,
    user: session?.user ?? null,
    profile,
    roles,
    isAdmin: roles.includes("admin"),
    isLogistica: roles.includes("logistica") || roles.includes("admin"),
    isMarcacao: roles.includes("marcacao"),
    isAtendente: roles.includes("atendente"),
    isAprovado: profile?.status === "aprovado" && profile?.ativo === true,
    refresh: async () => {
      const { data } = await supabase.auth.getSession();
      await hydrate(data.session);
    },
    signOut: async () => { await supabase.auth.signOut(); },
  };

  return <AuthCtx.Provider value={value}>{children}</AuthCtx.Provider>;
}

export function useAuth() {
  const v = useContext(AuthCtx);
  if (!v) throw new Error("useAuth must be used within AuthProvider");
  return v;
}

export function setorLabel(roles: AppRole[]): string {
  if (roles.includes("admin")) return "Administrador Geral";
  if (roles.includes("logistica")) return "Logística";
  if (roles.includes("marcacao")) return "Marcação";
  if (roles.includes("atendente")) return "Atendente";
  return "Sem setor";
}
