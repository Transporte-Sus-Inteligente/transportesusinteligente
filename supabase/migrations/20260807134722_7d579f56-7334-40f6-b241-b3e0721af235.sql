
CREATE TABLE public.ceps_referencia (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    cep text NOT NULL UNIQUE,
    logradouro text,
    complemento_cep text,
    bairro text,
    municipio text,
    uf text,
    codigo_ibge text,
    status text,
    fonte_consulta text,
    importacao_id uuid,
    created_at timestamptz DEFAULT now(),
    updated_at timestamptz DEFAULT now()
);

CREATE INDEX idx_ceps_referencia_endereco ON public.ceps_referencia (municipio, bairro, logradouro);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.ceps_referencia TO authenticated;
GRANT ALL ON public.ceps_referencia TO service_role;
ALTER TABLE public.ceps_referencia ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Acesso total para autenticados na base de CEP" ON public.ceps_referencia FOR ALL TO authenticated USING (true);

CREATE TABLE public.ceps_importacoes (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    arquivo_nome text,
    total_registros integer DEFAULT 0,
    ceps_novos integer DEFAULT 0,
    ceps_atualizados integer DEFAULT 0,
    pacientes_analisados integer DEFAULT 0,
    pacientes_corrigidos integer DEFAULT 0,
    detalhes jsonb DEFAULT '{}'::jsonb,
    criado_por uuid REFERENCES auth.users(id),
    created_at timestamptz DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.ceps_importacoes TO authenticated;
GRANT ALL ON public.ceps_importacoes TO service_role;
ALTER TABLE public.ceps_importacoes ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Acesso total para autenticados em importacoes de CEP" ON public.ceps_importacoes FOR ALL TO authenticated USING (true);

CREATE TABLE public.paciente_enderecos_historico (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    paciente_id uuid REFERENCES public.pacientes(id) ON DELETE CASCADE,
    importacao_id uuid REFERENCES public.ceps_importacoes(id) ON DELETE SET NULL,
    campo text NOT NULL,
    valor_anterior text,
    valor_novo text,
    motivo text,
    cep_utilizado text,
    criado_por_user_id uuid REFERENCES auth.users(id),
    created_at timestamptz DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.paciente_enderecos_historico TO authenticated;
GRANT ALL ON public.paciente_enderecos_historico TO service_role;
ALTER TABLE public.paciente_enderecos_historico ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Acesso total para autenticados em historico de enderecos" ON public.paciente_enderecos_historico FOR ALL TO authenticated USING (true);
