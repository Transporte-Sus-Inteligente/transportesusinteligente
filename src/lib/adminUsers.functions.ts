import { createServerFn } from "@tanstack/react-start";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

type CriarUsuarioInput = {
  nome: string;
  email: string;
  senha: string;
  role: "admin" | "logistica" | "marcacao" | "atendente";
};

function validar(input: unknown): CriarUsuarioInput {
  const o = input as Partial<CriarUsuarioInput> | undefined;
  if (!o) throw new Error("Dados ausentes");
  const nome = String(o.nome ?? "").trim();
  const email = String(o.email ?? "").trim().toLowerCase();
  const senha = String(o.senha ?? "");
  const role = o.role as CriarUsuarioInput["role"];
  if (nome.length < 2) throw new Error("Nome inválido");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("E-mail inválido");
  if (senha.length < 8) throw new Error("A senha deve ter ao menos 8 caracteres");
  if (!["admin", "logistica", "marcacao", "atendente"].includes(role))
    throw new Error("Setor inválido");
  return { nome, email, senha, role };
}

export const criarUsuarioAdmin = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator(validar)
  .handler(async ({ data, context }) => {
    // 1) Autorização: chamador precisa ser admin
    const { data: isAdmin, error: roleErr } = await context.supabase.rpc("has_role", {
      _user_id: context.userId,
      _role: "admin",
    });
    if (roleErr) throw new Error(roleErr.message);
    if (!isAdmin) throw new Error("Apenas administradores podem criar usuários.");

    // 2) Criar auth user com service role (import dinâmico — server-only)
    const { supabaseAdmin } = await import("@/integrations/supabase/client.server");

    const { data: created, error: createErr } = await supabaseAdmin.auth.admin.createUser({
      email: data.email,
      password: data.senha,
      email_confirm: true,
      user_metadata: { nome: data.nome },
    });
    if (createErr || !created?.user) {
      throw new Error(createErr?.message ?? "Falha ao criar usuário");
    }
    const newUserId = created.user.id;

    // 3) Aprovar profile — usa context.supabase (auth.uid = admin) para passar
    //    pelo trigger profiles_prevent_self_privilege_escalation
    const { error: profErr } = await context.supabase
      .from("profiles")
      .update({
        nome: data.nome,
        email: data.email,
        status: "aprovado",
        ativo: true,
        aprovado_por: context.userId,
        aprovado_em: new Date().toISOString(),
      })
      .eq("user_id", newUserId);
    if (profErr) {
      // rollback do auth user para não deixar órfão
      await supabaseAdmin.auth.admin.deleteUser(newUserId).catch(() => {});
      throw new Error(profErr.message);
    }

    // 4) Atribuir role (única) — service role tudo bem aqui (sem trigger de auth.uid)
    await supabaseAdmin.from("user_roles").delete().eq("user_id", newUserId);
    const { error: rErr } = await supabaseAdmin
      .from("user_roles")
      .insert({ user_id: newUserId, role: data.role });
    if (rErr) throw new Error(rErr.message);

    // 5) Log
    await supabaseAdmin.from("access_log").insert({
      user_id: context.userId,
      acao: "criou_usuario",
      detalhes: { alvo: newUserId, email: data.email, role: data.role },
    });

    return { ok: true as const, user_id: newUserId };
  });

