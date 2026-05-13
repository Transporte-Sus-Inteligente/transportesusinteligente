
-- CNS opcional
ALTER TABLE public.agendamentos ALTER COLUMN cns DROP NOT NULL;

-- Novos campos do paciente
ALTER TABLE public.agendamentos
  ADD COLUMN IF NOT EXISTS cep TEXT,
  ADD COLUMN IF NOT EXISTS raca_cor TEXT,
  ADD COLUMN IF NOT EXISTS data_nascimento DATE,
  ADD COLUMN IF NOT EXISTS idade INTEGER,
  ADD COLUMN IF NOT EXISTS acompanhantes JSONB NOT NULL DEFAULT '[]'::jsonb,
  ADD COLUMN IF NOT EXISTS contato_emergencia JSONB,
  ADD COLUMN IF NOT EXISTS veiculo TEXT,
  ADD COLUMN IF NOT EXISTS veiculo_placa TEXT,
  ADD COLUMN IF NOT EXISTS motorista_nome TEXT,
  ADD COLUMN IF NOT EXISTS motorista_telefone TEXT,
  ADD COLUMN IF NOT EXISTS observacao_viagem TEXT;

-- Limitar a 3 acompanhantes
ALTER TABLE public.agendamentos
  DROP CONSTRAINT IF EXISTS agendamentos_acompanhantes_max3;
ALTER TABLE public.agendamentos
  ADD CONSTRAINT agendamentos_acompanhantes_max3
  CHECK (jsonb_array_length(acompanhantes) <= 3);

-- Garantir validação raca_cor (opcional - apenas valida valores quando preenchido)
ALTER TABLE public.agendamentos
  DROP CONSTRAINT IF EXISTS agendamentos_raca_cor_check;
ALTER TABLE public.agendamentos
  ADD CONSTRAINT agendamentos_raca_cor_check
  CHECK (raca_cor IS NULL OR raca_cor IN ('BRANCA','PRETA','PARDA','AMARELA','CAUCASIANO'));

-- Remover índice CNS antigo (CNS agora opcional, CPF é o identificador principal)
DROP INDEX IF EXISTS public.agendamentos_unique_cns_idx;
