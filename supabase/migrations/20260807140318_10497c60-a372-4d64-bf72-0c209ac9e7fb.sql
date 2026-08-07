DROP POLICY IF EXISTS "Acesso total para autenticados na base de CEP" ON public.ceps_referencia;

-- SELECT: Todos os perfis operacionais podem ler
CREATE POLICY "Permitir consulta de CEP para usuários autenticados"
ON public.ceps_referencia
FOR SELECT
TO authenticated
USING (true);

-- INSERT: Apenas Admin e Logística
CREATE POLICY "Permitir inserção de CEP para Admin e Logística"
ON public.ceps_referencia
FOR INSERT
TO authenticated
WITH CHECK (
    public.has_role(auth.uid(), 'admin') 
    OR public.has_role(auth.uid(), 'logistica')
);

-- UPDATE: Apenas Admin e Logística
CREATE POLICY "Permitir atualização de CEP para Admin e Logística"
ON public.ceps_referencia
FOR UPDATE
TO authenticated
USING (
    public.has_role(auth.uid(), 'admin') 
    OR public.has_role(auth.uid(), 'logistica')
)
WITH CHECK (
    public.has_role(auth.uid(), 'admin') 
    OR public.has_role(auth.uid(), 'logistica')
);

-- DELETE: Apenas Admin e Logística
CREATE POLICY "Permitir exclusão de CEP para Admin e Logística"
ON public.ceps_referencia
FOR DELETE
TO authenticated
USING (
    public.has_role(auth.uid(), 'admin') 
    OR public.has_role(auth.uid(), 'logistica')
);

-- RLS na tabela de importações (ceps_importacoes)
ALTER TABLE public.ceps_importacoes ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "Perfis autorizados podem ver histórico de importação" ON public.ceps_importacoes;
CREATE POLICY "Perfis autorizados podem ver histórico de importação"
ON public.ceps_importacoes
FOR SELECT
TO authenticated
USING (
    public.has_role(auth.uid(), 'admin') 
    OR public.has_role(auth.uid(), 'logistica')
);

DROP POLICY IF EXISTS "Perfis autorizados podem registrar importação" ON public.ceps_importacoes;
CREATE POLICY "Perfis autorizados podem registrar importação"
ON public.ceps_importacoes
FOR INSERT
TO authenticated
WITH CHECK (
    public.has_role(auth.uid(), 'admin') 
    OR public.has_role(auth.uid(), 'logistica')
);

DROP POLICY IF EXISTS "Perfis autorizados podem atualizar importação" ON public.ceps_importacoes;
CREATE POLICY "Perfis autorizados podem atualizar importação"
ON public.ceps_importacoes
FOR UPDATE
TO authenticated
USING (
    public.has_role(auth.uid(), 'admin') 
    OR public.has_role(auth.uid(), 'logistica')
)
WITH CHECK (
    public.has_role(auth.uid(), 'admin') 
    OR public.has_role(auth.uid(), 'logistica')
);

-- GRANTs necessários (garantir acesso à API)
GRANT SELECT, INSERT, UPDATE, DELETE ON public.ceps_referencia TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.ceps_importacoes TO authenticated;
GRANT ALL ON public.ceps_referencia TO service_role;
GRANT ALL ON public.ceps_importacoes TO service_role;
