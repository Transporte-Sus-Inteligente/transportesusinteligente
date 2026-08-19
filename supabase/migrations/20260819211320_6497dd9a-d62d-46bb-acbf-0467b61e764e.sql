-- Adiciona colunas para gestão de diárias na tabela de agendamentos
ALTER TABLE public.agendamentos
  ADD COLUMN IF NOT EXISTS possui_diaria boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS valor_diaria numeric(10,2),
  ADD COLUMN IF NOT EXISTS diaria_atualizado_por text,
  ADD COLUMN IF NOT EXISTS diaria_atualizado_em timestamptz;

-- Adiciona coluna para marcar se o veículo é oficial no cadastro de veículos
ALTER TABLE public.veiculos
  ADD COLUMN IF NOT EXISTS oficial boolean NOT NULL DEFAULT true;

-- Adiciona coluna de matrícula no cadastro de motoristas
ALTER TABLE public.motoristas
  ADD COLUMN IF NOT EXISTS matricula text;

COMMENT ON COLUMN public.agendamentos.possui_diaria IS 'Indica se a viagem vinculada ao agendamento possui diária para o motorista';
COMMENT ON COLUMN public.agendamentos.valor_diaria IS 'Valor da diária em Reais';
COMMENT ON COLUMN public.veiculos.oficial IS 'Indica se o veículo é oficial (próprio da prefeitura) ou externo/alugado';
COMMENT ON COLUMN public.motoristas.matricula IS 'Matrícula funcional do motorista';

-- Re-garante permissões (boa prática após alteração de schema em algumas versões do PG/Supabase)
GRANT SELECT, INSERT, UPDATE ON public.agendamentos TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.veiculos TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.motoristas TO authenticated;
