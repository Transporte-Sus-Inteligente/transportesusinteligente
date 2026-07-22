-- Restringir UPDATE em unidades_saude: perfil Marcação NÃO deve editar unidades existentes.
DROP POLICY IF EXISTS "Admin, logistica e marcacao podem atualizar unidades" ON public.unidades_saude;

CREATE POLICY "Admin e logistica podem atualizar unidades"
ON public.unidades_saude
FOR UPDATE
USING (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'logistica'::app_role))
WITH CHECK (has_role(auth.uid(), 'admin'::app_role) OR has_role(auth.uid(), 'logistica'::app_role));