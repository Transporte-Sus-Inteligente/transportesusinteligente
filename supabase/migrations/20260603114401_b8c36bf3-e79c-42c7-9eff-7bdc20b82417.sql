
-- 1. Novos status
ALTER TYPE public.agendamento_status ADD VALUE IF NOT EXISTS 'Solicitado';
ALTER TYPE public.agendamento_status ADD VALUE IF NOT EXISTS 'Aguardando logistica';
ALTER TYPE public.agendamento_status ADD VALUE IF NOT EXISTS 'Veiculo definido';
ALTER TYPE public.agendamento_status ADD VALUE IF NOT EXISTS 'Confirmado';

-- 2. Tabela pacientes
CREATE TABLE IF NOT EXISTS public.pacientes (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  nome text NOT NULL,
  cpf text NOT NULL UNIQUE,
  cns text UNIQUE,
  data_nascimento date,
  telefone text,
  cep text,
  logradouro text,
  numero text,
  complemento text,
  bairro text,
  cidade text,
  estado text,
  comorbidades text,
  observacoes text,
  criado_por_user_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS pacientes_nome_idx ON public.pacientes (lower(nome));
CREATE INDEX IF NOT EXISTS pacientes_cpf_idx ON public.pacientes (cpf);
CREATE INDEX IF NOT EXISTS pacientes_cns_idx ON public.pacientes (cns);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.pacientes TO authenticated;
GRANT ALL ON public.pacientes TO service_role;

ALTER TABLE public.pacientes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "pacientes read" ON public.pacientes
  FOR SELECT TO authenticated
  USING (is_aprovado(auth.uid()) AND (
    has_role(auth.uid(),'admin') OR has_role(auth.uid(),'logistica') OR has_role(auth.uid(),'marcacao')
  ));

CREATE POLICY "pacientes insert" ON public.pacientes
  FOR INSERT TO authenticated
  WITH CHECK (is_aprovado(auth.uid()) AND (
    has_role(auth.uid(),'admin') OR has_role(auth.uid(),'logistica') OR has_role(auth.uid(),'marcacao')
  ));

CREATE POLICY "pacientes update" ON public.pacientes
  FOR UPDATE TO authenticated
  USING (is_aprovado(auth.uid()) AND (
    has_role(auth.uid(),'admin') OR has_role(auth.uid(),'logistica') OR has_role(auth.uid(),'marcacao')
  ))
  WITH CHECK (is_aprovado(auth.uid()) AND (
    has_role(auth.uid(),'admin') OR has_role(auth.uid(),'logistica') OR has_role(auth.uid(),'marcacao')
  ));

CREATE POLICY "pacientes delete admin" ON public.pacientes
  FOR DELETE TO authenticated
  USING (has_role(auth.uid(),'admin'));

CREATE TRIGGER pacientes_set_updated_at
  BEFORE UPDATE ON public.pacientes
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- 3. Vínculo opcional em agendamentos
ALTER TABLE public.agendamentos ADD COLUMN IF NOT EXISTS paciente_id uuid REFERENCES public.pacientes(id) ON DELETE SET NULL;
CREATE INDEX IF NOT EXISTS agendamentos_paciente_idx ON public.agendamentos (paciente_id);
