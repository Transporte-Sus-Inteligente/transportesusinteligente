import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { PageHeader } from "@/components/AppShell";
import { useAuth, type AppRole, setorLabel } from "@/lib/auth";
import { Check, X, Shield, Power } from "lucide-react";

export const Route = createFileRoute("/admin/usuarios")({
  head: () => ({ meta: [{ title: "Usuários — Administração" }] }),
  component: AdminUsuariosPage,
});

type Linha = {
  id: string;
  user_id: string;
  nome: string;
  email: string;
  status: "pendente" | "aprovado" | "negado";
  ativo: boolean;
  created_at: string;
  roles: AppRole[];
};

async function carregar(): Promise<Linha[]> {
  const [{ data: profiles }, { data: roles }] = await Promise.all([
    supabase.from("profiles").select("*").order("created_at", { ascending: false }),
    supabase.from("user_roles").select("user_id, role"),
  ]);
  const map = new Map<string, AppRole[]>();
  (roles ?? []).forEach((r) => {
    const arr = map.get(r.user_id) ?? [];
    arr.push(r.role as AppRole);
    map.set(r.user_id, arr);
  });
  return (profiles ?? []).map((p) => ({ ...(p as never as Linha), roles: map.get(p.user_id) ?? [] }));
}

function AdminUsuariosPage() {
  const { isAdmin, user } = useAuth();
  const qc = useQueryClient();
  const { data = [], isLoading } = useQuery({ queryKey: ["admin-usuarios"], queryFn: carregar, enabled: isAdmin });
  const [filtro, setFiltro] = useState<"todos" | "pendente" | "aprovado" | "negado">("todos");

  if (!isAdmin) {
    return <div className="p-8"><div className="rounded-xl border bg-card p-8 text-center">
      <Shield className="h-8 w-8 mx-auto text-muted-foreground mb-2" />
      <p className="text-sm text-muted-foreground">Acesso restrito ao Administrador Geral.</p>
    </div></div>;
  }

  async function setRole(userId: string, role: AppRole) {
    // remove outras roles e define única
    await supabase.from("user_roles").delete().eq("user_id", userId);
    const { error } = await supabase.from("user_roles").insert({ user_id: userId, role });
    if (error) { toast.error(error.message); return; }
    toast.success(`Setor atualizado para ${setorLabel([role])}.`);
    qc.invalidateQueries({ queryKey: ["admin-usuarios"] });
  }

  async function aprovar(linha: Linha, role: AppRole) {
    const { error } = await supabase.from("profiles")
      .update({ status: "aprovado", ativo: true, aprovado_por: user?.id, aprovado_em: new Date().toISOString() })
      .eq("user_id", linha.user_id);
    if (error) { toast.error(error.message); return; }
    await setRole(linha.user_id, role);
    await supabase.from("access_log").insert({ user_id: user?.id ?? null, acao: "aprovou_usuario", detalhes: { alvo: linha.user_id, role } });
    toast.success(`${linha.nome} aprovado.`);
    qc.invalidateQueries({ queryKey: ["admin-usuarios"] });
  }

  async function negar(linha: Linha) {
    if (!confirm(`Negar acesso para ${linha.nome}?`)) return;
    const { error } = await supabase.from("profiles").update({ status: "negado", ativo: false }).eq("user_id", linha.user_id);
    if (error) { toast.error(error.message); return; }
    await supabase.from("user_roles").delete().eq("user_id", linha.user_id);
    await supabase.from("access_log").insert({ user_id: user?.id ?? null, acao: "negou_usuario", detalhes: { alvo: linha.user_id } });
    toast.success("Acesso negado.");
    qc.invalidateQueries({ queryKey: ["admin-usuarios"] });
  }

  async function toggleAtivo(l: Linha) {
    const { error } = await supabase.from("profiles").update({ ativo: !l.ativo }).eq("user_id", l.user_id);
    if (error) { toast.error(error.message); return; }
    toast.success(l.ativo ? "Usuário bloqueado." : "Usuário liberado.");
    qc.invalidateQueries({ queryKey: ["admin-usuarios"] });
  }

  const filtrados = data.filter((l) => filtro === "todos" || l.status === filtro);

  return (
    <>
      <PageHeader title="Usuários" description="Aprove solicitações, defina setores e libere/bloqueie acessos." />
      <div className="p-8 space-y-4">
        <div className="flex gap-2">
          {(["todos", "pendente", "aprovado", "negado"] as const).map((f) => (
            <button key={f} onClick={() => setFiltro(f)}
              className={`px-3 py-1.5 rounded-md text-xs font-medium border ${filtro === f ? "bg-primary text-primary-foreground" : "bg-card hover:bg-muted"}`}>
              {f.charAt(0).toUpperCase() + f.slice(1)} {f === "pendente" && data.some((x) => x.status === "pendente") && <span className="ml-1 inline-block h-1.5 w-1.5 rounded-full bg-warning" />}
            </button>
          ))}
        </div>
        {isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}
        <div className="rounded-xl border bg-card overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="text-left px-4 py-2.5">Nome</th>
                <th className="text-left px-4 py-2.5">E-mail</th>
                <th className="text-left px-4 py-2.5">Status</th>
                <th className="text-left px-4 py-2.5">Setor</th>
                <th className="text-right px-4 py-2.5">Ações</th>
              </tr>
            </thead>
            <tbody>
              {filtrados.map((l) => (
                <tr key={l.id} className="border-t">
                  <td className="px-4 py-3 font-medium">{l.nome}</td>
                  <td className="px-4 py-3 text-muted-foreground">{l.email}</td>
                  <td className="px-4 py-3">
                    <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                      l.status === "aprovado" ? "bg-success/15 text-success" :
                      l.status === "pendente" ? "bg-warning/15 text-warning" :
                      "bg-destructive/15 text-destructive"
                    }`}>{l.status.toUpperCase()}{!l.ativo && l.status === "aprovado" ? " · BLOQ" : ""}</span>
                  </td>
                  <td className="px-4 py-3">
                    {l.status === "aprovado" ? (
                      <select value={l.roles[0] ?? ""} onChange={(e) => setRole(l.user_id, e.target.value as AppRole)} className="h-8 px-2 rounded border bg-background text-xs">
                        <option value="">— sem setor —</option>
                        <option value="admin">Administrador</option>
                        <option value="logistica">Logística</option>
                        <option value="marcacao">Marcação</option>
                      </select>
                    ) : <span className="text-xs text-muted-foreground">—</span>}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {l.status === "pendente" && (
                      <div className="inline-flex gap-1">
                        <button onClick={() => aprovar(l, "marcacao")} className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded bg-success/15 text-success font-semibold hover:bg-success/25"><Check className="h-3 w-3" /> Aprovar (Marcação)</button>
                        <button onClick={() => aprovar(l, "logistica")} className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded bg-primary/15 text-primary font-semibold hover:bg-primary/25"><Check className="h-3 w-3" /> Aprovar (Logística)</button>
                        <button onClick={() => negar(l)} className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded bg-destructive/15 text-destructive font-semibold hover:bg-destructive/25"><X className="h-3 w-3" /> Negar</button>
                      </div>
                    )}
                    {l.status === "aprovado" && (
                      <button onClick={() => toggleAtivo(l)} className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded border hover:bg-muted"><Power className="h-3 w-3" /> {l.ativo ? "Bloquear" : "Liberar"}</button>
                    )}
                  </td>
                </tr>
              ))}
              {filtrados.length === 0 && (
                <tr><td colSpan={5} className="px-4 py-8 text-center text-sm text-muted-foreground">Nenhum usuário.</td></tr>
              )}
            </tbody>
          </table>
        </div>
      </div>
    </>
  );
}
