
-- =========================================================
-- H.1 — Tabela de trechos IDA/RETORNO da hemodiálise
-- =========================================================

CREATE TABLE public.transportes_hemodialise_trechos (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  agendamento_id UUID NOT NULL REFERENCES public.agendamentos(id) ON DELETE CASCADE,
  programacao_hemodialise_id UUID REFERENCES public.programacoes_hemodialise(id) ON DELETE SET NULL,
  tipo_trecho TEXT NOT NULL CHECK (tipo_trecho IN ('ida','retorno')),
  veiculo_id UUID REFERENCES public.veiculos(id) ON DELETE SET NULL,
  motorista_id UUID REFERENCES public.motoristas(id) ON DELETE SET NULL,
  horario_saida TIME,
  horario_chegada TIME,
  observacao TEXT,
  status TEXT NOT NULL DEFAULT 'pendente'
    CHECK (status IN ('pendente','definido','cancelado')),
  criado_por TEXT,
  criado_por_user_id UUID REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Grants (auth-only; sem anon)
GRANT SELECT, INSERT, UPDATE ON public.transportes_hemodialise_trechos TO authenticated;
GRANT ALL ON public.transportes_hemodialise_trechos TO service_role;

-- Unicidade: no máximo 1 ida e 1 retorno por agendamento
CREATE UNIQUE INDEX transportes_hemo_agendamento_tipo_uidx
  ON public.transportes_hemodialise_trechos (agendamento_id, tipo_trecho);

-- Índices auxiliares
CREATE INDEX transportes_hemo_agendamento_idx
  ON public.transportes_hemodialise_trechos (agendamento_id);
CREATE INDEX transportes_hemo_programacao_idx
  ON public.transportes_hemodialise_trechos (programacao_hemodialise_id);
CREATE INDEX transportes_hemo_tipo_idx
  ON public.transportes_hemodialise_trechos (tipo_trecho);
CREATE INDEX transportes_hemo_veiculo_idx
  ON public.transportes_hemodialise_trechos (veiculo_id);
CREATE INDEX transportes_hemo_motorista_idx
  ON public.transportes_hemodialise_trechos (motorista_id);

-- Trigger updated_at (reusa função existente)
CREATE TRIGGER trg_transportes_hemo_updated_at
  BEFORE UPDATE ON public.transportes_hemodialise_trechos
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- =========================================================
-- RLS
-- =========================================================
ALTER TABLE public.transportes_hemodialise_trechos ENABLE ROW LEVEL SECURITY;

CREATE POLICY "trechos_hemo_select_admin_logistica_marcacao"
  ON public.transportes_hemodialise_trechos
  FOR SELECT
  TO authenticated
  USING (
    public.is_aprovado(auth.uid())
    AND (
      public.has_role(auth.uid(), 'admin')
      OR public.has_role(auth.uid(), 'logistica')
      OR public.has_role(auth.uid(), 'marcacao')
    )
  );

CREATE POLICY "trechos_hemo_insert_admin_logistica_marcacao"
  ON public.transportes_hemodialise_trechos
  FOR INSERT
  TO authenticated
  WITH CHECK (
    public.is_aprovado(auth.uid())
    AND (
      public.has_role(auth.uid(), 'admin')
      OR public.has_role(auth.uid(), 'logistica')
      OR public.has_role(auth.uid(), 'marcacao')
    )
  );

CREATE POLICY "trechos_hemo_update_admin_logistica_marcacao"
  ON public.transportes_hemodialise_trechos
  FOR UPDATE
  TO authenticated
  USING (
    public.is_aprovado(auth.uid())
    AND (
      public.has_role(auth.uid(), 'admin')
      OR public.has_role(auth.uid(), 'logistica')
      OR public.has_role(auth.uid(), 'marcacao')
    )
  )
  WITH CHECK (
    public.is_aprovado(auth.uid())
    AND (
      public.has_role(auth.uid(), 'admin')
      OR public.has_role(auth.uid(), 'logistica')
      OR public.has_role(auth.uid(), 'marcacao')
    )
  );

-- Sem policy de DELETE (proibido excluir trechos)

-- =========================================================
-- Função de conflito de veículo por trecho
-- (não altera check_conflito_veiculo existente)
-- =========================================================
CREATE OR REPLACE FUNCTION public.check_conflito_trecho_hemodialise(
  _veiculo_id UUID,
  _data DATE,
  _saida TIME,
  _chegada TIME,
  _ignorar_trecho_id UUID DEFAULT NULL
)
RETURNS TABLE (
  conflito_trecho_id UUID,
  conflito_agendamento_id UUID,
  conflito_tipo_trecho TEXT,
  conflito_saida TIME,
  conflito_chegada TIME
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT t.id, t.agendamento_id, t.tipo_trecho, t.horario_saida, t.horario_chegada
  FROM public.transportes_hemodialise_trechos t
  JOIN public.agendamentos a ON a.id = t.agendamento_id
  WHERE t.veiculo_id = _veiculo_id
    AND a.data_viagem = _data
    AND t.status <> 'cancelado'
    AND a.status <> 'Cancelado'
    AND (_ignorar_trecho_id IS NULL OR t.id <> _ignorar_trecho_id)
    AND t.horario_saida IS NOT NULL
    AND t.horario_chegada IS NOT NULL
    AND _saida IS NOT NULL
    AND _chegada IS NOT NULL
    AND tstzrange(
      (_data + t.horario_saida)::timestamptz,
      (_data + t.horario_chegada)::timestamptz,
      '[)'
    ) && tstzrange(
      (_data + _saida)::timestamptz,
      (_data + _chegada)::timestamptz,
      '[)'
    );
$$;
