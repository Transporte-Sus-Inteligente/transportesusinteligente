
CREATE TABLE public.unidades_saude (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  nome TEXT NOT NULL,
  endereco TEXT NOT NULL,
  cep TEXT NOT NULL,
  bairro TEXT NOT NULL,
  municipio TEXT NOT NULL,
  estado TEXT NOT NULL,
  complemento TEXT,
  referencia TEXT,
  ativo BOOLEAN NOT NULL DEFAULT true,
  criado_por_user_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX unidades_saude_nome_cep_uniq ON public.unidades_saude (lower(nome), cep);
CREATE INDEX unidades_saude_cep_idx ON public.unidades_saude (cep);
CREATE INDEX unidades_saude_bairro_idx ON public.unidades_saude (lower(bairro));
CREATE INDEX unidades_saude_municipio_idx ON public.unidades_saude (lower(municipio));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.unidades_saude TO authenticated;
GRANT ALL ON public.unidades_saude TO service_role;
ALTER TABLE public.unidades_saude ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Unidades visíveis para usuários aprovados"
  ON public.unidades_saude FOR SELECT TO authenticated
  USING (public.is_aprovado(auth.uid()));

CREATE POLICY "Admin e logistica podem inserir unidades"
  ON public.unidades_saude FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'logistica'));

CREATE POLICY "Admin e logistica podem atualizar unidades"
  ON public.unidades_saude FOR UPDATE TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'logistica'))
  WITH CHECK (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'logistica'));

CREATE POLICY "Admin e logistica podem remover unidades"
  ON public.unidades_saude FOR DELETE TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'logistica'));

CREATE TRIGGER trg_unidades_saude_updated
  BEFORE UPDATE ON public.unidades_saude
  FOR EACH ROW EXECUTE FUNCTION public.set_updated_at();

CREATE TABLE public.unidades_importacoes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  arquivo TEXT,
  total_linhas INTEGER NOT NULL DEFAULT 0,
  criadas INTEGER NOT NULL DEFAULT 0,
  atualizadas INTEGER NOT NULL DEFAULT 0,
  ignoradas INTEGER NOT NULL DEFAULT 0,
  erros JSONB,
  usuario_nome TEXT,
  user_id UUID,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

GRANT SELECT, INSERT ON public.unidades_importacoes TO authenticated;
GRANT ALL ON public.unidades_importacoes TO service_role;
ALTER TABLE public.unidades_importacoes ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Admin e logistica veem importacoes"
  ON public.unidades_importacoes FOR SELECT TO authenticated
  USING (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'logistica'));

CREATE POLICY "Admin e logistica registram importacoes"
  ON public.unidades_importacoes FOR INSERT TO authenticated
  WITH CHECK (public.has_role(auth.uid(), 'admin') OR public.has_role(auth.uid(), 'logistica'));
