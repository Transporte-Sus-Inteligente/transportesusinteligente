ALTER TABLE public.agendamentos
  ADD COLUMN IF NOT EXISTS telefone_viagem text NULL,
  ADD COLUMN IF NOT EXISTS ponto_referencia_embarque text NULL;