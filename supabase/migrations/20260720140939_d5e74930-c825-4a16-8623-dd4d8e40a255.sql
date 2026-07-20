-- 1) Restrição de veículo: substituir booleano por enum textual com CHECK
ALTER TABLE public.agendamentos
  ADD COLUMN IF NOT EXISTS restricao_veiculo TEXT NOT NULL DEFAULT 'sem_restricao'
  CHECK (restricao_veiculo IN ('sem_restricao','carro_passeio','ambulancia','carro_passeio_ou_ambulancia'));

-- Backfill: bool true -> 'carro_passeio'; false/null -> 'sem_restricao' (default já cobre)
UPDATE public.agendamentos
   SET restricao_veiculo = 'carro_passeio'
 WHERE carro_passeio_obrigatorio = true
   AND restricao_veiculo = 'sem_restricao';

-- Remover coluna antiga (fonte única de verdade)
ALTER TABLE public.agendamentos DROP COLUMN IF EXISTS carro_passeio_obrigatorio;

-- 2) Ampliar RLS de unidades_saude para incluir marcação (criar/editar durante agendamento)
DROP POLICY IF EXISTS "Admin e logistica podem inserir unidades" ON public.unidades_saude;
DROP POLICY IF EXISTS "Admin e logistica podem atualizar unidades" ON public.unidades_saude;

CREATE POLICY "Admin, logistica e marcacao podem inserir unidades"
  ON public.unidades_saude FOR INSERT TO authenticated
  WITH CHECK (
    public.has_role(auth.uid(),'admin')
    OR public.has_role(auth.uid(),'logistica')
    OR public.has_role(auth.uid(),'marcacao')
  );

CREATE POLICY "Admin, logistica e marcacao podem atualizar unidades"
  ON public.unidades_saude FOR UPDATE TO authenticated
  USING (
    public.has_role(auth.uid(),'admin')
    OR public.has_role(auth.uid(),'logistica')
    OR public.has_role(auth.uid(),'marcacao')
  )
  WITH CHECK (
    public.has_role(auth.uid(),'admin')
    OR public.has_role(auth.uid(),'logistica')
    OR public.has_role(auth.uid(),'marcacao')
  );