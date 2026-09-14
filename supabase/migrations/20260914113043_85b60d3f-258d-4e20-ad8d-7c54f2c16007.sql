ALTER TABLE public.agendamentos
  DROP CONSTRAINT IF EXISTS agendamentos_local_embarque_check;

ALTER TABLE public.agendamentos
  ADD CONSTRAINT agendamentos_local_embarque_check
  CHECK (
    local_embarque IS NULL
    OR local_embarque IN ('praca', 'polo', 'praca_polo', 'residencia')
  );