-- 1) Modo de condução do motorista nos agendamentos (viagem de pacientes)
ALTER TABLE public.agendamentos
  ADD COLUMN IF NOT EXISTS modo_motorista text NOT NULL DEFAULT 'motorista_definido';

ALTER TABLE public.agendamentos
  DROP CONSTRAINT IF EXISTS agendamentos_modo_motorista_check;
ALTER TABLE public.agendamentos
  ADD CONSTRAINT agendamentos_modo_motorista_check
  CHECK (modo_motorista IN ('motorista_definido','plantao','motorista_externo'));

-- 2) Utilizações extras do veículo (uso NÃO relacionado a transporte de pacientes)
CREATE TABLE IF NOT EXISTS public.utilizacoes_veiculo_extra (
  id uuid NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  data_utilizacao date NOT NULL,
  veiculo_id uuid NOT NULL REFERENCES public.veiculos(id) ON DELETE CASCADE,
  motorista_id uuid REFERENCES public.motoristas(id) ON DELETE SET NULL,
  modo_motorista text NOT NULL DEFAULT 'motorista_definido'
    CHECK (modo_motorista IN ('motorista_definido','plantao','motorista_externo')),
  motorista_nome text,
  hora_saida time without time zone NOT NULL,
  hora_retorno time without time zone,
  tipo_utilizacao text NOT NULL,
  finalidade text NOT NULL,
  destino text,
  municipio text,
  solicitante text,
  observacoes text,
  status text NOT NULL DEFAULT 'ativa' CHECK (status IN ('ativa','cancelada')),
  motivo_cancelamento text,
  criado_por_user_id uuid,
  criado_por_nome text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_uve_veiculo_data ON public.utilizacoes_veiculo_extra (veiculo_id, data_utilizacao);
CREATE INDEX IF NOT EXISTS idx_uve_data ON public.utilizacoes_veiculo_extra (data_utilizacao);
CREATE INDEX IF NOT EXISTS idx_uve_motorista ON public.utilizacoes_veiculo_extra (motorista_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.utilizacoes_veiculo_extra TO authenticated;
GRANT ALL ON public.utilizacoes_veiculo_extra TO service_role;

ALTER TABLE public.utilizacoes_veiculo_extra ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS uve_select ON public.utilizacoes_veiculo_extra;
CREATE POLICY uve_select ON public.utilizacoes_veiculo_extra
  FOR SELECT TO authenticated
  USING (public.is_aprovado(auth.uid()));

DROP POLICY IF EXISTS uve_insert ON public.utilizacoes_veiculo_extra;
CREATE POLICY uve_insert ON public.utilizacoes_veiculo_extra
  FOR INSERT TO authenticated
  WITH CHECK (
    public.is_aprovado(auth.uid())
    AND (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'logistica'))
  );

DROP POLICY IF EXISTS uve_update ON public.utilizacoes_veiculo_extra;
CREATE POLICY uve_update ON public.utilizacoes_veiculo_extra
  FOR UPDATE TO authenticated
  USING (
    public.is_aprovado(auth.uid())
    AND (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'logistica'))
  )
  WITH CHECK (
    public.is_aprovado(auth.uid())
    AND (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'logistica'))
  );

DROP TRIGGER IF EXISTS trg_uve_updated_at ON public.utilizacoes_veiculo_extra;
CREATE TRIGGER trg_uve_updated_at BEFORE UPDATE ON public.utilizacoes_veiculo_extra
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();