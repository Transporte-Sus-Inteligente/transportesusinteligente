-- Adiciona campos de controle de quilometragem para a Folha de Diária/Saída
ALTER TABLE public.agendamentos
  ADD COLUMN IF NOT EXISTS km_inicial numeric(10,2),
  ADD COLUMN IF NOT EXISTS km_final numeric(10,2),
  ADD COLUMN IF NOT EXISTS km_informado_por text,
  ADD COLUMN IF NOT EXISTS km_informado_em timestamptz;

COMMENT ON COLUMN public.agendamentos.km_inicial IS 'Quilometragem inicial informada para o trecho';
COMMENT ON COLUMN public.agendamentos.km_final IS 'Quilometragem final informada para o trecho';
