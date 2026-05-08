
CREATE TYPE public.agendamento_status AS ENUM ('Agendado','Confirmado','Realizado','Faltou','Cancelado');

CREATE TABLE public.agendamentos (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  nome_paciente TEXT NOT NULL,
  cns TEXT NOT NULL,
  cpf TEXT NOT NULL,
  telefone TEXT NOT NULL,
  data_viagem DATE NOT NULL,
  horario_procedimento TIME NOT NULL,
  municipio_destino TEXT NOT NULL,
  unidade_destino TEXT NOT NULL,
  procedimento TEXT NOT NULL,
  unidade_solicitante TEXT NOT NULL,
  necessita_acompanhante BOOLEAN NOT NULL DEFAULT false,
  nome_acompanhante TEXT,
  observacoes TEXT,
  status public.agendamento_status NOT NULL DEFAULT 'Agendado',
  criado_por TEXT,
  atualizado_por TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX agendamentos_unique_cns_idx
  ON public.agendamentos (cns, data_viagem, unidade_destino, horario_procedimento)
  WHERE status <> 'Cancelado';
CREATE UNIQUE INDEX agendamentos_unique_cpf_idx
  ON public.agendamentos (cpf, data_viagem, unidade_destino, horario_procedimento)
  WHERE status <> 'Cancelado';

CREATE TABLE public.historico_alteracoes (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  agendamento_id UUID NOT NULL REFERENCES public.agendamentos(id) ON DELETE CASCADE,
  usuario_responsavel TEXT NOT NULL,
  acao TEXT NOT NULL,
  dados_anteriores JSONB,
  dados_novos JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX historico_agendamento_idx ON public.historico_alteracoes(agendamento_id);

ALTER TABLE public.agendamentos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.historico_alteracoes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "public read agendamentos" ON public.agendamentos FOR SELECT USING (true);
CREATE POLICY "public insert agendamentos" ON public.agendamentos FOR INSERT WITH CHECK (true);
CREATE POLICY "public update agendamentos" ON public.agendamentos FOR UPDATE USING (true) WITH CHECK (true);

CREATE POLICY "public read historico" ON public.historico_alteracoes FOR SELECT USING (true);
CREATE POLICY "public insert historico" ON public.historico_alteracoes FOR INSERT WITH CHECK (true);

CREATE OR REPLACE FUNCTION public.set_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  NEW.updated_at = now();
  RETURN NEW;
END;
$$;

CREATE TRIGGER agendamentos_set_updated_at
BEFORE UPDATE ON public.agendamentos
FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();
