CREATE TABLE public.paciente_comorbidades (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  paciente_id uuid NOT NULL REFERENCES public.pacientes(id) ON DELETE CASCADE,
  descricao text NOT NULL,
  data_inicio date NOT NULL DEFAULT CURRENT_DATE,
  data_fim date,
  observacao text,
  registrado_por_user_id uuid,
  registrado_por_nome text,
  encerrado_por_user_id uuid,
  encerrado_por_nome text,
  motivo_encerramento text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_paciente_comorbidades_paciente ON public.paciente_comorbidades(paciente_id);
CREATE INDEX idx_paciente_comorbidades_ativas ON public.paciente_comorbidades(paciente_id) WHERE data_fim IS NULL;

GRANT SELECT, INSERT, UPDATE, DELETE ON public.paciente_comorbidades TO authenticated;
GRANT ALL ON public.paciente_comorbidades TO service_role;

ALTER TABLE public.paciente_comorbidades ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Aprovados podem ver comorbidades"
ON public.paciente_comorbidades FOR SELECT
TO authenticated
USING (public.is_aprovado(auth.uid()));

CREATE POLICY "Aprovados podem inserir comorbidades"
ON public.paciente_comorbidades FOR INSERT
TO authenticated
WITH CHECK (public.is_aprovado(auth.uid()));

CREATE POLICY "Aprovados podem atualizar comorbidades"
ON public.paciente_comorbidades FOR UPDATE
TO authenticated
USING (public.is_aprovado(auth.uid()))
WITH CHECK (public.is_aprovado(auth.uid()));

CREATE POLICY "Apenas admin pode deletar comorbidades"
ON public.paciente_comorbidades FOR DELETE
TO authenticated
USING (public.has_role(auth.uid(), 'admin'));

CREATE TRIGGER trg_paciente_comorbidades_updated_at
BEFORE UPDATE ON public.paciente_comorbidades
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();