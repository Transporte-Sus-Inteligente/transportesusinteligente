ALTER TABLE public.agendamentos
  ADD COLUMN IF NOT EXISTS tipo_transporte text NOT NULL DEFAULT 'intermunicipal',
  ADD COLUMN IF NOT EXISTS tipo_atendimento_municipal text NULL;

ALTER TABLE public.agendamentos
  DROP CONSTRAINT IF EXISTS agendamentos_tipo_transporte_check;
ALTER TABLE public.agendamentos
  ADD CONSTRAINT agendamentos_tipo_transporte_check
  CHECK (tipo_transporte IN ('intermunicipal','municipal','hemodialise'));

ALTER TABLE public.agendamentos
  DROP CONSTRAINT IF EXISTS agendamentos_tipo_atendimento_municipal_check;
ALTER TABLE public.agendamentos
  ADD CONSTRAINT agendamentos_tipo_atendimento_municipal_check
  CHECK (
    tipo_atendimento_municipal IS NULL
    OR tipo_atendimento_municipal IN ('curativo','consulta','terapia','exame','procedimento','outros')
  );

-- Backfill defensivo (DEFAULT já cobre, mas garante linhas pré-existentes)
UPDATE public.agendamentos SET tipo_transporte = 'intermunicipal' WHERE tipo_transporte IS NULL;

CREATE INDEX IF NOT EXISTS agendamentos_tipo_transporte_idx
  ON public.agendamentos (tipo_transporte);