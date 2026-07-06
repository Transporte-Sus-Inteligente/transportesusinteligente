DROP POLICY IF EXISTS "agendamentos read" ON public.agendamentos;

CREATE POLICY "agendamentos read" ON public.agendamentos
FOR SELECT
USING (
  is_aprovado(auth.uid()) AND (
    has_role(auth.uid(), 'admin'::app_role)
    OR has_role(auth.uid(), 'logistica'::app_role)
    OR (
      has_role(auth.uid(), 'marcacao'::app_role) AND (
        tipo_transporte = 'hemodialise'
        OR criado_por_user_id = auth.uid()
      )
    )
  )
);