
-- 1) PROFILES: split admin update vs self update (column-restricted via trigger)
DROP POLICY IF EXISTS "profiles admin update" ON public.profiles;

CREATE POLICY "profiles admin update"
ON public.profiles
FOR UPDATE
TO authenticated
USING (public.has_role(auth.uid(), 'admin'))
WITH CHECK (public.has_role(auth.uid(), 'admin'));

CREATE POLICY "profiles self update"
ON public.profiles
FOR UPDATE
TO authenticated
USING (user_id = auth.uid())
WITH CHECK (user_id = auth.uid());

-- Trigger: usuários não-admin só podem alterar o próprio "nome"
CREATE OR REPLACE FUNCTION public.profiles_prevent_self_privilege_escalation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF public.has_role(auth.uid(), 'admin') THEN
    RETURN NEW;
  END IF;

  IF NEW.user_id IS DISTINCT FROM OLD.user_id
     OR NEW.email IS DISTINCT FROM OLD.email
     OR NEW.status IS DISTINCT FROM OLD.status
     OR NEW.ativo IS DISTINCT FROM OLD.ativo
     OR NEW.aprovado_por IS DISTINCT FROM OLD.aprovado_por
     OR NEW.aprovado_em IS DISTINCT FROM OLD.aprovado_em THEN
    RAISE EXCEPTION 'Apenas administradores podem alterar status, ativo, aprovação ou e-mail.'
      USING ERRCODE = '42501';
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS profiles_prevent_self_priv_esc ON public.profiles;
CREATE TRIGGER profiles_prevent_self_priv_esc
BEFORE UPDATE ON public.profiles
FOR EACH ROW EXECUTE FUNCTION public.profiles_prevent_self_privilege_escalation();

-- 2) MOTORISTAS: leitura exige usuário aprovado
DROP POLICY IF EXISTS "motoristas_select_all_auth" ON public.motoristas;
CREATE POLICY "motoristas_select_aprovado"
ON public.motoristas
FOR SELECT
TO authenticated
USING (public.is_aprovado(auth.uid()));

-- 3) ACCESS_LOG: somente aprovados e atribuído a si mesmo
DROP POLICY IF EXISTS "access_log auth insert" ON public.access_log;
CREATE POLICY "access_log auth insert"
ON public.access_log
FOR INSERT
TO authenticated
WITH CHECK (
  public.is_aprovado(auth.uid())
  AND (user_id IS NULL OR user_id = auth.uid())
);

-- 4) SECURITY DEFINER functions: revoke public/anon execute
REVOKE ALL ON FUNCTION public.has_role(uuid, public.app_role) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.has_role(uuid, public.app_role) TO authenticated;

REVOKE ALL ON FUNCTION public.is_aprovado(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.is_aprovado(uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.check_conflito_veiculo(uuid, date, time, time, uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.check_conflito_veiculo(uuid, date, time, time, uuid) TO authenticated;

REVOKE ALL ON FUNCTION public.set_updated_at() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.profiles_prevent_self_privilege_escalation() FROM PUBLIC, anon, authenticated;

-- 5) Remover hardcoded admin email do trigger handle_new_user
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.profiles (user_id, nome, email, status, aprovado_em)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'nome', NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    NEW.email,
    'pendente'::public.access_status,
    NULL
  )
  ON CONFLICT (user_id) DO NOTHING;

  RETURN NEW;
END;
$$;
