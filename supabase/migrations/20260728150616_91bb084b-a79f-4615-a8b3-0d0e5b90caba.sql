ALTER TABLE public.agendamentos
  ADD COLUMN IF NOT EXISTS observacoes_comorbidades_transporte text
  CHECK (observacoes_comorbidades_transporte IS NULL OR length(observacoes_comorbidades_transporte) <= 1000);

COMMENT ON COLUMN public.agendamentos.observacoes_comorbidades_transporte IS
'Observações operacionais relevantes ao transporte (informadas pela Marcação, consultadas pela Logística). Não substitui prontuário clínico.';