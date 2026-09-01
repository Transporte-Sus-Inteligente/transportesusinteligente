ALTER TABLE public.agendamentos
  ADD COLUMN IF NOT EXISTS local_embarque text
  CHECK (local_embarque IS NULL OR local_embarque IN ('praca_polo','residencia'));