-- Tabela de intercorrências de veículos
CREATE TABLE IF NOT EXISTS public.veiculo_intercorrencias (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    veiculo_id UUID REFERENCES public.veiculos(id) ON DELETE CASCADE NOT NULL,
    tipo TEXT NOT NULL,
    motivo TEXT NOT NULL,
    observacao TEXT,
    data_parada DATE NOT NULL,
    hora_parada TIME,
    data_retorno DATE,
    hora_retorno TIME,
    observacao_retorno TEXT,
    criado_por_user_id UUID REFERENCES auth.users(id),
    created_at TIMESTAMPTZ DEFAULT now() NOT NULL,
    updated_at TIMESTAMPTZ DEFAULT now() NOT NULL
);

-- Permissões
GRANT SELECT, INSERT, UPDATE, DELETE ON public.veiculo_intercorrencias TO authenticated;
GRANT ALL ON public.veiculo_intercorrencias TO service_role;

-- RLS
ALTER TABLE public.veiculo_intercorrencias ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Qualquer usuário autenticado pode ver intercorrências"
ON public.veiculo_intercorrencias FOR SELECT
TO authenticated
USING (true);

CREATE POLICY "Administradores e Logística podem gerenciar intercorrências"
ON public.veiculo_intercorrencias FOR ALL
TO authenticated
USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'logistica'));

CREATE OR REPLACE FUNCTION update_updated_at_column()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$ language 'plpgsql';

DROP TRIGGER IF EXISTS update_veiculo_intercorrencias_updated_at ON public.veiculo_intercorrencias;
CREATE TRIGGER update_veiculo_intercorrencias_updated_at
    BEFORE UPDATE ON public.veiculo_intercorrencias
    FOR EACH ROW
    EXECUTE PROCEDURE update_updated_at_column();
