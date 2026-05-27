CREATE TABLE public.veiculos (
  id UUID NOT NULL DEFAULT gen_random_uuid() PRIMARY KEY,
  tipo TEXT NOT NULL CHECK (tipo IN ('VAN','CARRO_PASSEIO')),
  nome TEXT NOT NULL,
  placa TEXT NOT NULL,
  motorista_nome TEXT,
  motorista_telefone TEXT,
  capacidade INTEGER NOT NULL,
  ativo BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX veiculos_placa_unique ON public.veiculos (upper(placa));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.veiculos TO anon, authenticated;
GRANT ALL ON public.veiculos TO service_role;

ALTER TABLE public.veiculos ENABLE ROW LEVEL SECURITY;

CREATE POLICY "public read veiculos" ON public.veiculos FOR SELECT USING (true);
CREATE POLICY "public insert veiculos" ON public.veiculos FOR INSERT WITH CHECK (true);
CREATE POLICY "public update veiculos" ON public.veiculos FOR UPDATE USING (true) WITH CHECK (true);
CREATE POLICY "public delete veiculos" ON public.veiculos FOR DELETE USING (true);

CREATE TRIGGER veiculos_set_updated_at
  BEFORE UPDATE ON public.veiculos
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

ALTER TABLE public.agendamentos ADD COLUMN veiculo_id UUID REFERENCES public.veiculos(id) ON DELETE SET NULL;
CREATE INDEX idx_agendamentos_veiculo_id ON public.agendamentos(veiculo_id);