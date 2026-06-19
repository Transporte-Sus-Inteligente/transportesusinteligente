import { createFileRoute } from "@tanstack/react-router";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/AppShell";
import { useAuth } from "@/lib/auth";
import {
  listarProfissionais,
  criarProfissional,
  atualizarProfissional,
  inativarProfissional,
  type Profissional,
} from "@/lib/profissionais";
import { supabase } from "@/integrations/supabase/client";
import { Shield, Plus, Pencil, Power, Search, X } from "lucide-react";

export const Route = createFileRoute("/admin/profissionais")({
  head: () => ({
    meta: [
      { title: "Profissionais — Administração" },
      { name: "description", content: "Cadastro administrativo de profissionais da equipe." },
    ],
  }),
  component: AdminProfissionaisPage,
});

type PerfilAcesso = "admin" | "logistica" | "marcacao" | "atendente" | "outro";

const PERFIS: { value: PerfilAcesso; label: string }[] = [
  { value: "admin", label: "Administrador" },
  { value: "logistica", label: "Logística" },
  { value: "marcacao", label: "Marcação" },
  { value: "atendente", label: "Atendente" },
  { value: "outro", label: "Outro" },
];

function normalizarCpf(v: string) {
  return v.replace(/\D/g, "");
}

function maskCpf(v: string) {
  const digits = normalizarCpf(v);
  if (digits.length <= 3) return digits;
  if (digits.length <= 6) return `${digits.slice(0, 3)}.${digits.slice(3)}`;
  if (digits.length <= 9) return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6)}`;
  return `${digits.slice(0, 3)}.${digits.slice(3, 6)}.${digits.slice(6, 9)}-${digits.slice(9, 11)}`;
}

async function buscarPorCpf(cpf: string, ignorarId?: string): Promise<boolean> {
  const digits = normalizarCpf(cpf);
  if (!digits) return false;
  let q = supabase.from("profissionais").select("id").eq("cpf", digits);
  if (ignorarId) q = q.neq("id", ignorarId);
  const { data, error } = await q.maybeSingle();
  if (error) throw error;
  return !!data;
}

function AdminProfissionaisPage() {
  const { isAdmin } = useAuth();
  const qc = useQueryClient();
  const [busca, setBusca] = useState("");
  const [editando, setEditando] = useState<Profissional | null>(null);

  const { data = [], isLoading, refetch } = useQuery({
    queryKey: ["profissionais-admin"],
    queryFn: () => listarProfissionais(true),
    enabled: isAdmin,
  });

  const filtrados = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const qDigits = q.replace(/\D/g, "");
    return data.filter((p) => {
      if (!q) return true;
      return (
        p.nome?.toLowerCase().includes(q) ||
        p.cargo?.toLowerCase().includes(q) ||
        p.email?.toLowerCase().includes(q) ||
        (qDigits && p.cpf?.replace(/\D/g, "").includes(qDigits))
      );
    });
  }, [data, busca]);

  if (!isAdmin) {
    return (
      <div className="p-8">
        <div className="rounded-xl border bg-card p-8 text-center">
          <Shield className="h-8 w-8 mx-auto text-muted-foreground mb-2" />
          <p className="text-sm text-muted-foreground">Acesso restrito ao Administrador Geral.</p>
        </div>
      </div>
    );
  }

  return (
    <>
      <PageHeader
        title="Profissionais"
        description="Cadastro administrativo da equipe. Não substitui motoristas nem usuários autenticados."
        actions={
          <button
            onClick={() => setEditando({} as Profissional)}
            className="inline-flex items-center gap-2 h-9 px-4 rounded-md bg-primary text-primary-foreground text-sm hover:opacity-90"
          >
            <Plus className="h-4 w-4" /> Novo profissional
          </button>
        }
      />
      <div className="p-8 space-y-4">
        <div className="rounded-xl border bg-card p-4">
          <div className="relative">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
            <input
              value={busca}
              onChange={(e) => setBusca(e.target.value)}
              placeholder="Buscar por nome, CPF, cargo ou e-mail"
              className="filter w-full pl-9"
            />
          </div>
        </div>

        {isLoading && <p className="text-sm text-muted-foreground">Carregando…</p>}

        <div className="rounded-xl border bg-card overflow-hidden">
          <table className="w-full text-sm">
            <thead className="bg-muted/50 text-xs uppercase text-muted-foreground">
              <tr>
                <th className="text-left px-4 py-2.5">Nome</th>
                <th className="text-left px-4 py-2.5">CPF</th>
                <th className="text-left px-4 py-2.5">Cargo</th>
                <th className="text-left px-4 py-2.5">Telefone</th>
                <th className="text-left px-4 py-2.5">E-mail</th>
                <th className="text-left px-4 py-2.5">Perfil</th>
                <th className="text-left px-4 py-2.5">Status</th>
                <th className="text-right px-4 py-2.5">Ações</th>
              </tr>
            </thead>
            <tbody>
              {filtrados.map((p) => (
                <tr key={p.id} className="border-t">
                  <td className="px-4 py-3 font-medium">{p.nome}</td>
                  <td className="px-4 py-3 text-muted-foreground">{p.cpf ? maskCpf(p.cpf) : "—"}</td>
                  <td className="px-4 py-3">{p.cargo || "—"}</td>
                  <td className="px-4 py-3">{p.telefone || "—"}</td>
                  <td className="px-4 py-3 text-muted-foreground">{p.email || "—"}</td>
                  <td className="px-4 py-3">
                    <span className="text-[10px] px-2 py-0.5 rounded-full bg-muted font-medium">
                      {PERFIS.find((x) => x.value === p.perfil_acesso)?.label || p.perfil_acesso || "—"}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${
                        p.ativo ? "bg-success/15 text-success" : "bg-destructive/15 text-destructive"
                      }`}
                    >
                      {p.ativo ? "ATIVO" : "INATIVO"}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-1">
                      <button
                        onClick={() => setEditando(p)}
                        className="inline-flex items-center gap-1 text-xs px-2 py-1 rounded border hover:bg-muted"
                      >
                        <Pencil className="h-3 w-3" /> Editar
                      </button>
                      <button
                        onClick={() => void toggleAtivo(p)}
                        className={`inline-flex items-center gap-1 text-xs px-2 py-1 rounded border ${
                          p.ativo ? "hover:bg-destructive/10" : "hover:bg-success/10"
                        }`}
                      >
                        <Power className="h-3 w-3" /> {p.ativo ? "Inativar" : "Reativar"}
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {filtrados.length === 0 && (
                <tr>
                  <td colSpan={8} className="px-4 py-8 text-center text-sm text-muted-foreground">
                    Nenhum profissional encontrado.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {editando && (
        <ProfissionalDialog
          profissional={editando.id ? editando : null}
          onClose={() => setEditando(null)}
          onSaved={() => {
            setEditando(null);
            void qc.invalidateQueries({ queryKey: ["profissionais-admin"] });
          }}
        />
      )}
    </>
  );

  async function toggleAtivo(p: Profissional) {
    try {
      if (p.ativo) {
        await inativarProfissional(p.id);
        toast.success("Profissional inativado.");
      } else {
        await atualizarProfissional(p.id, { ativo: true });
        toast.success("Profissional reativado.");
      }
      void qc.invalidateQueries({ queryKey: ["profissionais-admin"] });
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao alterar status.");
    }
  }
}

function ProfissionalDialog({
  profissional,
  onClose,
  onSaved,
}: {
  profissional: Profissional | null;
  onClose: () => void;
  onSaved: () => void;
}) {
  const isNovo = !profissional?.id;
  const [nome, setNome] = useState(profissional?.nome ?? "");
  const [cpf, setCpf] = useState(profissional?.cpf ?? "");
  const [cargo, setCargo] = useState(profissional?.cargo ?? "");
  const [telefone, setTelefone] = useState(profissional?.telefone ?? "");
  const [email, setEmail] = useState(profissional?.email ?? "");
  const [perfil, setPerfil] = useState<PerfilAcesso>((profissional?.perfil_acesso as PerfilAcesso) ?? "outro");
  const [ativo, setAtivo] = useState(profissional?.ativo ?? true);
  const [salvando, setSalvando] = useState(false);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function salvar() {
    const nomeLimpo = nome.trim();
    if (!nomeLimpo) {
      toast.error("Nome é obrigatório.");
      return;
    }
    const cpfLimpo = normalizarCpf(cpf);
    if (cpfLimpo && cpfLimpo.length !== 11) {
      toast.error("CPF deve conter 11 dígitos.");
      return;
    }
    if (email.trim()) {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(email.trim())) {
        toast.error("E-mail inválido.");
        return;
      }
    }

    setSalvando(true);
    try {
      const existe = await buscarPorCpf(cpfLimpo, profissional?.id);
      if (existe) {
        toast.error("Já existe um profissional com este CPF.");
        return;
      }

      const payload = {
        nome: nomeLimpo,
        cpf: cpfLimpo || null,
        cargo: cargo.trim() || null,
        telefone: telefone.trim() || null,
        email: email.trim() || null,
        perfil_acesso: perfil,
        ativo,
      };

      if (isNovo) {
        await criarProfissional(payload);
        toast.success("Profissional cadastrado.");
      } else {
        await atualizarProfissional(profissional!.id, payload);
        toast.success("Profissional atualizado.");
      }
      onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Erro ao salvar.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/50 grid place-items-center p-4" onClick={onClose}>
      <div className="bg-card rounded-xl border w-full max-w-xl p-5 space-y-4" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between">
          <div>
            <h2 className="text-lg font-semibold">{isNovo ? "Novo profissional" : "Editar profissional"}</h2>
            <p className="text-xs text-muted-foreground mt-0.5">
              Cadastro administrativo — não vincula a motoristas ou usuários do sistema.
            </p>
          </div>
          <button onClick={onClose} className="text-muted-foreground hover:text-foreground">
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <label className="text-xs text-muted-foreground">Nome *</label>
            <input value={nome} onChange={(e) => setNome(e.target.value)} className="filter w-full" placeholder="Nome completo" />
          </div>
          <div>
            <label className="text-xs text-muted-foreground">CPF</label>
            <input
              value={maskCpf(cpf)}
              onChange={(e) => setCpf(normalizarCpf(e.target.value))}
              className="filter w-full"
              placeholder="000.000.000-00"
              maxLength={14}
            />
          </div>
          <div>
            <label className="text-xs text-muted-foreground">Cargo / função</label>
            <input value={cargo} onChange={(e) => setCargo(e.target.value)} className="filter w-full" placeholder="Ex: enfermeiro, técnico" />
          </div>
          <div>
            <label className="text-xs text-muted-foreground">Telefone</label>
            <input value={telefone} onChange={(e) => setTelefone(e.target.value)} className="filter w-full" placeholder="(00) 00000-0000" />
          </div>
          <div>
            <label className="text-xs text-muted-foreground">E-mail</label>
            <input value={email} onChange={(e) => setEmail(e.target.value)} className="filter w-full" placeholder="email@exemplo.com" />
          </div>
          <div>
            <label className="text-xs text-muted-foreground">Perfil de acesso</label>
            <select value={perfil} onChange={(e) => setPerfil(e.target.value as PerfilAcesso)} className="filter w-full">
              {PERFIS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
          <div className="flex items-center gap-2">
            <input
              id="ativo"
              type="checkbox"
              checked={ativo}
              onChange={(e) => setAtivo(e.target.checked)}
              className="h-4 w-4 rounded border"
            />
            <label htmlFor="ativo" className="text-sm">
              Ativo
            </label>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <button onClick={onClose} className="h-9 px-3 rounded-md border text-sm">
            Cancelar
          </button>
          <button onClick={() => void salvar()} disabled={salvando} className="h-9 px-4 rounded-md bg-primary text-primary-foreground text-sm disabled:opacity-50">
            {salvando ? "Salvando…" : "Salvar"}
          </button>
        </div>
      </div>
    </div>
  );
}
