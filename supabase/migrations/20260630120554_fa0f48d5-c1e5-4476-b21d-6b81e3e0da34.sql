
CREATE TABLE public.programacoes_hemodialise (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  paciente_id uuid NOT NULL REFERENCES public.pacientes(id) ON DELETE RESTRICT,
  municipio_clinica text NOT NULL,
  unidade_clinica text NULL,
  unidade_saude_id uuid NULL REFERENCES public.unidades_saude(id) ON DELETE SET NULL,
  dias_semana smallint[] NOT NULL DEFAULT '{}',
  horario_sessao time NOT NULL,
  horario_saida time NULL,
  horario_retorno_previsto time NULL,
  veiculo_id uuid NULL REFERENCES public.veiculos(id) ON DELETE SET NULL,
  motorista_id uuid NULL REFERENCES public.motoristas(id) ON DELETE SET NULL,
  acompanhante jsonb NULL,
  data_inicio date NOT NULL,
  data_fim date NULL,
  ativo boolean NOT NULL DEFAULT true,
  observacoes text NULL,
  criado_por text NULL,
  criado_por_user_id uuid NULL REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),

  CONSTRAINT programacoes_hemodialise_municipio_chk
    CHECK (municipio_clinica IN ('Barra do Piraí','Valença','Vassouras','Volta Redonda')),

  CONSTRAINT programacoes_hemodialise_dias_semana_chk
    CHECK (dias_semana <@ ARRAY[0,1,2,3,4,5,6]::smallint[]),

  CONSTRAINT programacoes_hemodialise_vigencia_chk
    CHECK (data_fim IS NULL OR data_fim >= data_inicio)
);

GRANT SELECT, INSERT, UPDATE ON public.programacoes_hemodialise TO authenticated;
GRANT ALL ON public.programacoes_hemodialise TO service_role;

ALTER TABLE public.programacoes_hemodialise ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Hemodialise: ler (admin/logistica/marcacao)"
  ON public.programacoes_hemodialise
  FOR SELECT
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin')
    OR public.has_role(auth.uid(), 'logistica')
    OR public.has_role(auth.uid(), 'marcacao')
  );

CREATE POLICY "Hemodialise: inserir (admin/logistica/marcacao)"
  ON public.programacoes_hemodialise
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.has_role(auth.uid(), 'admin')
    OR public.has_role(auth.uid(), 'logistica')
    OR public.has_role(auth.uid(), 'marcacao')
  );

CREATE POLICY "Hemodialise: atualizar (admin/logistica/marcacao)"
  ON public.programacoes_hemodialise
  FOR UPDATE
  TO authenticated
  USING (
    public.has_role(auth.uid(), 'admin')
    OR public.has_role(auth.uid(), 'logistica')
    OR public.has_role(auth.uid(), 'marcacao')
  )
  WITH CHECK (
    public.has_role(auth.uid(), 'admin')
    OR public.has_role(auth.uid(), 'logistica')
    OR public.has_role(auth.uid(), 'marcacao')
  );

CREATE TRIGGER programacoes_hemodialise_set_updated_at
  BEFORE UPDATE ON public.programacoes_hemodialise
  FOR EACH ROW
  EXECUTE FUNCTION public.set_updated_at();

CREATE INDEX programacoes_hemodialise_paciente_idx
  ON public.programacoes_hemodialise (paciente_id);

CREATE INDEX programacoes_hemodialise_ativo_idx
  ON public.programacoes_hemodialise (ativo);

CREATE INDEX programacoes_hemodialise_municipio_idx
  ON public.programacoes_hemodialise (municipio_clinica);

ALTER TABLE public.agendamentos
  ADD COLUMN programacao_hemodialise_id uuid NULL
    REFERENCES public.programacoes_hemodialise(id) ON DELETE SET NULL;

CREATE INDEX agendamentos_programacao_hemodialise_idx
  ON public.agendamentos (programacao_hemodialise_id);
