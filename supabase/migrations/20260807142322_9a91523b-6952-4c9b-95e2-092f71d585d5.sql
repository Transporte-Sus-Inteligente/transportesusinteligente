DROP POLICY IF EXISTS "Acesso total para autenticados em importacoes de CEP" ON public.ceps_importacoes;
DROP POLICY IF EXISTS "Acesso total para autenticados em historico de enderecos" ON public.paciente_enderecos_historico;

CREATE POLICY "Admin e Logistica podem consultar historico de enderecos"
ON public.paciente_enderecos_historico
FOR SELECT
TO authenticated
USING (
  public.has_role(auth.uid(), 'admin'::public.app_role)
  OR public.has_role(auth.uid(), 'logistica'::public.app_role)
);

CREATE POLICY "Admin e Logistica podem registrar historico de enderecos"
ON public.paciente_enderecos_historico
FOR INSERT
TO authenticated
WITH CHECK (
  public.has_role(auth.uid(), 'admin'::public.app_role)
  OR public.has_role(auth.uid(), 'logistica'::public.app_role)
);

REVOKE ALL ON FUNCTION public.check_conflito_trecho_hemodialise(uuid, date, time without time zone, time without time zone, uuid) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.check_conflito_trecho_hemodialise(uuid, date, time without time zone, time without time zone, uuid) FROM anon;
GRANT EXECUTE ON FUNCTION public.check_conflito_trecho_hemodialise(uuid, date, time without time zone, time without time zone, uuid) TO authenticated;
GRANT EXECUTE ON FUNCTION public.check_conflito_trecho_hemodialise(uuid, date, time without time zone, time without time zone, uuid) TO service_role;

ALTER FUNCTION public.update_updated_at_column() SET search_path = public, pg_temp;