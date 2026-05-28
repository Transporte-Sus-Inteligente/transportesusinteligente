-- ============ ENUMS ============
DO $$ BEGIN
  CREATE TYPE public.app_role AS ENUM ('admin', 'logistica', 'marcacao');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  CREATE TYPE public.access_status AS ENUM ('pendente', 'aprovado', 'negado');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ============ PROFILES ============
CREATE TABLE IF NOT EXISTS public.profiles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL UNIQUE REFERENCES auth.users(id) ON DELETE CASCADE,
  nome text NOT NULL DEFAULT '',
  email text NOT NULL,
  status public.access_status NOT NULL DEFAULT 'pendente',
  aprovado_por uuid,
  aprovado_em timestamptz,
  ativo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT, UPDATE ON public.profiles TO authenticated;
GRANT ALL ON public.profiles TO service_role;
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;

-- ============ USER_ROLES ============
CREATE TABLE IF NOT EXISTS public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role public.app_role NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, role)
);

GRANT SELECT, INSERT, DELETE ON public.user_roles TO authenticated;
GRANT ALL ON public.user_roles TO service_role;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;

-- ============ ACCESS LOG ============
CREATE TABLE IF NOT EXISTS public.access_log (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid,
  acao text NOT NULL,
  detalhes jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT ON public.access_log TO authenticated;
GRANT ALL ON public.access_log TO service_role;
ALTER TABLE public.access_log ENABLE ROW LEVEL SECURITY;

-- ============ has_role ============
CREATE OR REPLACE FUNCTION public.has_role(_user_id uuid, _role public.app_role)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = _user_id AND role = _role)
$$;

CREATE OR REPLACE FUNCTION public.is_aprovado(_user_id uuid)
RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT EXISTS (SELECT 1 FROM public.profiles WHERE user_id = _user_id AND status = 'aprovado' AND ativo = true)
$$;

-- ============ Trigger handle_new_user ============
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public
AS $$
DECLARE
  v_is_admin boolean;
BEGIN
  v_is_admin := lower(NEW.email) = 'thadeupedroso@gmail.com';

  INSERT INTO public.profiles (user_id, nome, email, status, aprovado_em)
  VALUES (
    NEW.id,
    COALESCE(NEW.raw_user_meta_data->>'nome', NEW.raw_user_meta_data->>'full_name', split_part(NEW.email, '@', 1)),
    NEW.email,
    CASE WHEN v_is_admin THEN 'aprovado'::public.access_status ELSE 'pendente'::public.access_status END,
    CASE WHEN v_is_admin THEN now() ELSE NULL END
  )
  ON CONFLICT (user_id) DO NOTHING;

  IF v_is_admin THEN
    INSERT INTO public.user_roles (user_id, role) VALUES (NEW.id, 'admin')
    ON CONFLICT DO NOTHING;
  END IF;

  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created ON auth.users;
CREATE TRIGGER on_auth_user_created
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============ updated_at trigger on profiles ============
DROP TRIGGER IF EXISTS profiles_updated_at ON public.profiles;
CREATE TRIGGER profiles_updated_at
  BEFORE UPDATE ON public.profiles
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

-- ============ RLS Policies: profiles ============
DROP POLICY IF EXISTS "profiles self read" ON public.profiles;
CREATE POLICY "profiles self read" ON public.profiles
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "profiles admin update" ON public.profiles;
CREATE POLICY "profiles admin update" ON public.profiles
  FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR user_id = auth.uid())
  WITH CHECK (public.has_role(auth.uid(), 'admin') OR user_id = auth.uid());

DROP POLICY IF EXISTS "profiles self insert" ON public.profiles;
CREATE POLICY "profiles self insert" ON public.profiles
  FOR INSERT TO authenticated
  WITH CHECK (user_id = auth.uid());

-- ============ RLS Policies: user_roles ============
DROP POLICY IF EXISTS "user_roles self read" ON public.user_roles;
CREATE POLICY "user_roles self read" ON public.user_roles
  FOR SELECT TO authenticated
  USING (user_id = auth.uid() OR public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "user_roles admin insert" ON public.user_roles;
CREATE POLICY "user_roles admin insert" ON public.user_roles
  FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "user_roles admin delete" ON public.user_roles;
CREATE POLICY "user_roles admin delete" ON public.user_roles
  FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

-- ============ RLS Policies: access_log ============
DROP POLICY IF EXISTS "access_log admin read" ON public.access_log;
CREATE POLICY "access_log admin read" ON public.access_log
  FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

DROP POLICY IF EXISTS "access_log auth insert" ON public.access_log;
CREATE POLICY "access_log auth insert" ON public.access_log
  FOR INSERT TO authenticated
  WITH CHECK (true);

-- ============ Novos campos em agendamentos ============
ALTER TABLE public.agendamentos
  ADD COLUMN IF NOT EXISTS horario_retorno_previsto time,
  ADD COLUMN IF NOT EXISTS comorbidades text,
  ADD COLUMN IF NOT EXISTS necessidade_especial boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS criado_por_user_id uuid;

-- ============ Substituir policies abertas por policies por role ============
DROP POLICY IF EXISTS "public read agendamentos" ON public.agendamentos;
DROP POLICY IF EXISTS "public insert agendamentos" ON public.agendamentos;
DROP POLICY IF EXISTS "public update agendamentos" ON public.agendamentos;

CREATE POLICY "agendamentos read"
  ON public.agendamentos FOR SELECT TO authenticated
  USING (
    public.is_aprovado(auth.uid()) AND (
      public.has_role(auth.uid(), 'admin')
      OR public.has_role(auth.uid(), 'logistica')
      OR (public.has_role(auth.uid(), 'marcacao') AND criado_por_user_id = auth.uid())
    )
  );

CREATE POLICY "agendamentos insert"
  ON public.agendamentos FOR INSERT TO authenticated
  WITH CHECK (
    public.is_aprovado(auth.uid()) AND (
      public.has_role(auth.uid(), 'admin')
      OR public.has_role(auth.uid(), 'logistica')
      OR public.has_role(auth.uid(), 'marcacao')
    )
  );

CREATE POLICY "agendamentos update"
  ON public.agendamentos FOR UPDATE TO authenticated
  USING (
    public.is_aprovado(auth.uid()) AND (
      public.has_role(auth.uid(), 'admin')
      OR public.has_role(auth.uid(), 'logistica')
      OR (public.has_role(auth.uid(), 'marcacao') AND criado_por_user_id = auth.uid())
    )
  )
  WITH CHECK (
    public.is_aprovado(auth.uid()) AND (
      public.has_role(auth.uid(), 'admin')
      OR public.has_role(auth.uid(), 'logistica')
      OR (public.has_role(auth.uid(), 'marcacao') AND criado_por_user_id = auth.uid())
    )
  );

-- ============ Policies por role: veiculos ============
DROP POLICY IF EXISTS "public read veiculos" ON public.veiculos;
DROP POLICY IF EXISTS "public insert veiculos" ON public.veiculos;
DROP POLICY IF EXISTS "public update veiculos" ON public.veiculos;
DROP POLICY IF EXISTS "public delete veiculos" ON public.veiculos;

CREATE POLICY "veiculos read" ON public.veiculos FOR SELECT TO authenticated
  USING (public.is_aprovado(auth.uid()));

CREATE POLICY "veiculos write admin/logistica" ON public.veiculos FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'logistica'));

CREATE POLICY "veiculos update admin/logistica" ON public.veiculos FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'logistica'))
  WITH CHECK (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'logistica'));

CREATE POLICY "veiculos delete admin" ON public.veiculos FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'admin'));

-- ============ Policies historico_alteracoes ============
DROP POLICY IF EXISTS "public read historico" ON public.historico_alteracoes;
DROP POLICY IF EXISTS "public insert historico" ON public.historico_alteracoes;

CREATE POLICY "historico read" ON public.historico_alteracoes FOR SELECT TO authenticated
  USING (public.is_aprovado(auth.uid()));

CREATE POLICY "historico insert" ON public.historico_alteracoes FOR INSERT TO authenticated
  WITH CHECK (public.is_aprovado(auth.uid()));

-- ============ Função de conflito de horário ============
CREATE OR REPLACE FUNCTION public.check_conflito_veiculo(
  _veiculo_id uuid,
  _data date,
  _saida time,
  _retorno time,
  _ignorar_id uuid DEFAULT NULL
) RETURNS TABLE (
  conflito_id uuid,
  conflito_saida time,
  conflito_retorno time
)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public
AS $$
  SELECT id, horario_saida, horario_retorno_previsto
  FROM public.agendamentos
  WHERE veiculo_id = _veiculo_id
    AND data_viagem = _data
    AND status <> 'Cancelado'
    AND (_ignorar_id IS NULL OR id <> _ignorar_id)
    AND horario_saida IS NOT NULL
    AND horario_retorno_previsto IS NOT NULL
    AND _saida IS NOT NULL
    AND _retorno IS NOT NULL
    AND tstzrange(
      (_data + horario_saida)::timestamptz,
      (_data + horario_retorno_previsto)::timestamptz,
      '[)'
    ) && tstzrange(
      (_data + _saida)::timestamptz,
      (_data + _retorno)::timestamptz,
      '[)'
    );
$$;