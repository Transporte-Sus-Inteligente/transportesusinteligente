-- Adicionar campos à tabela agendamentos
ALTER TABLE public.agendamentos 
ADD COLUMN IF NOT EXISTS possui_diaria BOOLEAN DEFAULT FALSE,
ADD COLUMN IF NOT EXISTS valor_diaria NUMERIC(10,2),
ADD COLUMN IF NOT EXISTS diaria_atualizado_por TEXT,
ADD COLUMN IF NOT EXISTS diaria_atualizado_em TIMESTAMPTZ;

-- Adicionar campo à tabela veiculos
ALTER TABLE public.veiculos 
ADD COLUMN IF NOT EXISTS oficial BOOLEAN DEFAULT TRUE;

-- Adicionar campo à tabela motoristas
ALTER TABLE public.motoristas 
ADD COLUMN IF NOT EXISTS matricula TEXT;

-- Comentários para documentação
COMMENT ON COLUMN public.agendamentos.possui_diaria IS 'Indica se a viagem vinculada a este agendamento possui diária ou ajuda de custo.';
COMMENT ON COLUMN public.agendamentos.valor_diaria IS 'Valor da diária/ajuda de custo aplicada à viagem.';
COMMENT ON COLUMN public.veiculos.oficial IS 'Diferencia frota própria (oficial) de veículos terceirizados ou administrativos.';
COMMENT ON COLUMN public.motoristas.matricula IS 'Matrícula funcional do motorista para preenchimento de documentos oficiais.';
