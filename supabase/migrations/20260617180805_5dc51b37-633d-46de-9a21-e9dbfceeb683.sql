
-- 1. Adicionar valor ao enum app_role
ALTER TYPE public.app_role ADD VALUE IF NOT EXISTS 'atendente';

-- 2. Adicionar valor ao enum agendamento_status
ALTER TYPE public.agendamento_status ADD VALUE IF NOT EXISTS 'Sem contato';

-- 3. Tabela observacoes_do_paciente
CREATE TABLE IF NOT EXISTS public.observacoes_do_paciente (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  paciente_id UUID NOT NULL REFERENCES public.pacientes(id) ON DELETE CASCADE,
  observacao TEXT NOT NULL,
  tipo_observacao TEXT NOT NULL DEFAULT 'geral',
  visibilidade TEXT NOT NULL DEFAULT 'equipe',
  criado_por UUID,
  criado_por_nome TEXT,
  ativo BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.observacoes_do_paciente TO authenticated;
GRANT ALL ON public.observacoes_do_paciente TO service_role;
ALTER TABLE public.observacoes_do_paciente ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_observacoes_do_paciente_paciente ON public.observacoes_do_paciente(paciente_id);

CREATE POLICY "obs_paciente_select_aprovado"
  ON public.observacoes_do_paciente FOR SELECT
  TO authenticated
  USING (public.is_aprovado(auth.uid()));

CREATE POLICY "obs_paciente_insert_equipe"
  ON public.observacoes_do_paciente FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_aprovado(auth.uid())
    AND (
      public.has_role(auth.uid(), 'admin')
      OR public.has_role(auth.uid(), 'logistica')
      OR public.has_role(auth.uid(), 'marcacao')
    )
  );

CREATE POLICY "obs_paciente_update_autor_ou_admin"
  ON public.observacoes_do_paciente FOR UPDATE
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR criado_por = auth.uid())
  WITH CHECK (public.has_role(auth.uid(), 'admin') OR criado_por = auth.uid());

CREATE TRIGGER trg_observacoes_do_paciente_updated_at
  BEFORE UPDATE ON public.observacoes_do_paciente
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 4. Tabela paciente_notas_internas
CREATE TABLE IF NOT EXISTS public.paciente_notas_internas (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  paciente_id UUID NOT NULL REFERENCES public.pacientes(id) ON DELETE CASCADE,
  nota TEXT NOT NULL,
  criado_por UUID,
  criado_por_nome TEXT,
  ativo BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.paciente_notas_internas TO authenticated;
GRANT ALL ON public.paciente_notas_internas TO service_role;
ALTER TABLE public.paciente_notas_internas ENABLE ROW LEVEL SECURITY;

CREATE INDEX IF NOT EXISTS idx_paciente_notas_internas_paciente ON public.paciente_notas_internas(paciente_id);

CREATE POLICY "notas_internas_select_admin_logistica"
  ON public.paciente_notas_internas FOR SELECT
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'logistica'));

CREATE POLICY "notas_internas_insert_admin_logistica"
  ON public.paciente_notas_internas FOR INSERT
  TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'logistica'));

CREATE POLICY "notas_internas_update_autor_ou_admin"
  ON public.paciente_notas_internas FOR UPDATE
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR criado_por = auth.uid())
  WITH CHECK (public.has_role(auth.uid(), 'admin') OR criado_por = auth.uid());

CREATE TRIGGER trg_paciente_notas_internas_updated_at
  BEFORE UPDATE ON public.paciente_notas_internas
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 5. Tabela profissionais (cadastro administrativo - separado de motoristas e profiles)
CREATE TABLE IF NOT EXISTS public.profissionais (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome TEXT NOT NULL,
  cpf TEXT,
  cargo TEXT,
  telefone TEXT,
  email TEXT,
  perfil_acesso TEXT,
  ativo BOOLEAN NOT NULL DEFAULT true,
  criado_por UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.profissionais TO authenticated;
GRANT ALL ON public.profissionais TO service_role;
ALTER TABLE public.profissionais ENABLE ROW LEVEL SECURITY;

CREATE UNIQUE INDEX IF NOT EXISTS idx_profissionais_cpf_unique ON public.profissionais(cpf) WHERE cpf IS NOT NULL;

CREATE POLICY "profissionais_select_aprovado"
  ON public.profissionais FOR SELECT
  TO authenticated
  USING (public.is_aprovado(auth.uid()));

CREATE POLICY "profissionais_insert_admin"
  ON public.profissionais FOR INSERT
  TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "profissionais_update_admin"
  ON public.profissionais FOR UPDATE
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'))
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "profissionais_delete_admin"
  ON public.profissionais FOR DELETE
  TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

CREATE TRIGGER trg_profissionais_updated_at
  BEFORE UPDATE ON public.profissionais
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 6. RLS de veiculos e motoristas: já restrita a admin/logistica para INSERT/UPDATE/DELETE.
-- Marcacao e atendente não possuem políticas de escrita, portanto já estão bloqueados.
-- SELECT permanece liberado via is_aprovado() para operação normal das telas.
-- Nenhuma alteração necessária nesta etapa.
