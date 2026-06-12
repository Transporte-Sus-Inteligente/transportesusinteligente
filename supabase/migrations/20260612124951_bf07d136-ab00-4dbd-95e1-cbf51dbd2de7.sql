
-- 1) Tabela motoristas
CREATE TABLE IF NOT EXISTS public.motoristas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL,
  cpf text,
  cnh text,
  telefone text,
  observacoes text,
  ativo boolean NOT NULL DEFAULT true,
  criado_por_user_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- CPF único quando preenchido (apenas dígitos comparados)
CREATE UNIQUE INDEX IF NOT EXISTS motoristas_cpf_unique
  ON public.motoristas (regexp_replace(coalesce(cpf,''), '\D', '', 'g'))
  WHERE cpf IS NOT NULL AND length(regexp_replace(cpf,'\D','','g')) > 0;

CREATE INDEX IF NOT EXISTS motoristas_nome_idx ON public.motoristas (lower(nome));
CREATE INDEX IF NOT EXISTS motoristas_ativo_idx ON public.motoristas (ativo);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.motoristas TO authenticated;
GRANT ALL ON public.motoristas TO service_role;

ALTER TABLE public.motoristas ENABLE ROW LEVEL SECURITY;

-- Todos os usuários autenticados podem visualizar
CREATE POLICY "motoristas_select_all_auth"
  ON public.motoristas FOR SELECT TO authenticated USING (true);

-- Admin e logística podem inserir
CREATE POLICY "motoristas_insert_admin_logistica"
  ON public.motoristas FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'logistica'));

-- Admin e logística podem atualizar
CREATE POLICY "motoristas_update_admin_logistica"
  ON public.motoristas FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'logistica'))
  WITH CHECK (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'logistica'));

-- Somente admin pode deletar (e a UI bloqueia se tiver viagens vinculadas)
CREATE POLICY "motoristas_delete_admin"
  ON public.motoristas FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

CREATE TRIGGER trg_motoristas_updated
  BEFORE UPDATE ON public.motoristas
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 2) Vincular motorista a agendamento (NÃO substitui motorista_nome/telefone existentes)
ALTER TABLE public.agendamentos
  ADD COLUMN IF NOT EXISTS motorista_id uuid REFERENCES public.motoristas(id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS agendamentos_motorista_id_idx ON public.agendamentos (motorista_id);
