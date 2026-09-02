DROP POLICY IF EXISTS "agendamentos update" ON public.agendamentos;

CREATE POLICY "agendamentos update"
ON public.agendamentos
FOR UPDATE
TO authenticated
USING (
  is_aprovado(auth.uid()) AND (
    has_role(auth.uid(), 'admin'::app_role)
    OR has_role(auth.uid(), 'logistica'::app_role)
    OR has_role(auth.uid(), 'marcacao'::app_role)
  )
)
WITH CHECK (
  is_aprovado(auth.uid()) AND (
    has_role(auth.uid(), 'admin'::app_role)
    OR has_role(auth.uid(), 'logistica'::app_role)
    OR has_role(auth.uid(), 'marcacao'::app_role)
  )
);