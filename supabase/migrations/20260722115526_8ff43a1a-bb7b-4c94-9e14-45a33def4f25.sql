ALTER TABLE public.agendamentos
  ADD COLUMN IF NOT EXISTS grupo_agendamento_id uuid;

CREATE INDEX IF NOT EXISTS idx_agendamentos_grupo_agendamento_id
  ON public.agendamentos(grupo_agendamento_id)
  WHERE grupo_agendamento_id IS NOT NULL;

COMMENT ON COLUMN public.agendamentos.grupo_agendamento_id
  IS 'Identifica um lote de agendamentos criados juntos via "Marcação em bloco" (mesmo paciente/unidade/procedimento em várias datas).';