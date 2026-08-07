CREATE OR REPLACE FUNCTION public.importar_base_ceps(
  _ceps jsonb,
  _arquivo_nome text,
  _total_registros integer,
  _detalhes jsonb DEFAULT '{}'::jsonb
)
RETURNS TABLE (
  importacao_id uuid,
  ceps_processados integer,
  ceps_novos integer,
  ceps_atualizados integer
)
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  v_user_id uuid := auth.uid();
  v_processados integer;
  v_novos integer;
  v_atualizados integer;
  v_importacao_id uuid;
BEGIN
  IF v_user_id IS NULL THEN
    RAISE EXCEPTION 'Autenticação obrigatória para importar CEPs.' USING ERRCODE = '42501';
  END IF;

  IF NOT public.is_aprovado(v_user_id) THEN
    RAISE EXCEPTION 'Usuário inativo ou não aprovado.' USING ERRCODE = '42501';
  END IF;

  IF NOT (
    public.has_role(v_user_id, 'admin'::public.app_role)
    OR public.has_role(v_user_id, 'logistica'::public.app_role)
  ) THEN
    RAISE EXCEPTION 'Somente Administrador ou Logística podem importar CEPs.' USING ERRCODE = '42501';
  END IF;

  IF jsonb_typeof(_ceps) IS DISTINCT FROM 'array' THEN
    RAISE EXCEPTION 'A lista de CEPs deve ser um array.' USING ERRCODE = '22023';
  END IF;

  IF jsonb_array_length(_ceps) = 0 OR jsonb_array_length(_ceps) > 10000 THEN
    RAISE EXCEPTION 'A importação deve conter entre 1 e 10000 registros.' USING ERRCODE = '22023';
  END IF;

  IF NULLIF(btrim(_arquivo_nome), '') IS NULL THEN
    RAISE EXCEPTION 'Nome do arquivo é obrigatório.' USING ERRCODE = '22023';
  END IF;

  IF _total_registros < 1 THEN
    RAISE EXCEPTION 'Total de registros inválido.' USING ERRCODE = '22023';
  END IF;

  IF EXISTS (
    SELECT 1
    FROM jsonb_to_recordset(_ceps) AS item(cep text)
    WHERE item.cep IS NULL OR btrim(item.cep) !~ '^[0-9]{8}$'
  ) THEN
    RAISE EXCEPTION 'Todos os CEPs devem conter exatamente 8 dígitos.' USING ERRCODE = '22023';
  END IF;

  WITH payload AS (
    SELECT DISTINCT ON (btrim(item.cep))
      btrim(item.cep) AS cep,
      NULLIF(btrim(item.logradouro), '') AS logradouro,
      NULLIF(btrim(item.bairro), '') AS bairro,
      NULLIF(btrim(item.municipio), '') AS municipio,
      NULLIF(upper(btrim(item.uf)), '') AS uf,
      NULLIF(btrim(item.codigo_ibge), '') AS codigo_ibge,
      COALESCE(NULLIF(btrim(item.fonte_consulta), ''), 'Importação Excel') AS fonte_consulta
    FROM jsonb_to_recordset(_ceps) AS item(
      cep text,
      logradouro text,
      bairro text,
      municipio text,
      uf text,
      codigo_ibge text,
      fonte_consulta text
    )
    ORDER BY btrim(item.cep)
  )
  SELECT
    count(*)::integer,
    count(*) FILTER (WHERE existente.cep IS NULL)::integer
  INTO v_processados, v_novos
  FROM payload
  LEFT JOIN public.ceps_referencia AS existente USING (cep);

  v_atualizados := v_processados - v_novos;

  WITH payload AS (
    SELECT DISTINCT ON (btrim(item.cep))
      btrim(item.cep) AS cep,
      NULLIF(btrim(item.logradouro), '') AS logradouro,
      NULLIF(btrim(item.bairro), '') AS bairro,
      NULLIF(btrim(item.municipio), '') AS municipio,
      NULLIF(upper(btrim(item.uf)), '') AS uf,
      NULLIF(btrim(item.codigo_ibge), '') AS codigo_ibge,
      COALESCE(NULLIF(btrim(item.fonte_consulta), ''), 'Importação Excel') AS fonte_consulta
    FROM jsonb_to_recordset(_ceps) AS item(
      cep text,
      logradouro text,
      bairro text,
      municipio text,
      uf text,
      codigo_ibge text,
      fonte_consulta text
    )
    ORDER BY btrim(item.cep)
  )
  INSERT INTO public.ceps_referencia (
    cep, logradouro, bairro, municipio, uf, codigo_ibge, fonte_consulta, updated_at
  )
  SELECT
    cep, logradouro, bairro, municipio, uf, codigo_ibge, fonte_consulta, now()
  FROM payload
  ON CONFLICT (cep) DO UPDATE SET
    logradouro = EXCLUDED.logradouro,
    bairro = EXCLUDED.bairro,
    municipio = EXCLUDED.municipio,
    uf = EXCLUDED.uf,
    codigo_ibge = EXCLUDED.codigo_ibge,
    fonte_consulta = EXCLUDED.fonte_consulta,
    updated_at = now();

  INSERT INTO public.ceps_importacoes (
    arquivo_nome,
    total_registros,
    ceps_novos,
    ceps_atualizados,
    detalhes,
    criado_por
  )
  VALUES (
    btrim(_arquivo_nome),
    _total_registros,
    v_novos,
    v_atualizados,
    COALESCE(_detalhes, '{}'::jsonb),
    v_user_id
  )
  RETURNING id INTO v_importacao_id;

  RETURN QUERY
  SELECT v_importacao_id, v_processados, v_novos, v_atualizados;
END;
$$;

REVOKE ALL ON FUNCTION public.importar_base_ceps(jsonb, text, integer, jsonb) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.importar_base_ceps(jsonb, text, integer, jsonb) FROM anon;
GRANT EXECUTE ON FUNCTION public.importar_base_ceps(jsonb, text, integer, jsonb) TO authenticated;
GRANT EXECUTE ON FUNCTION public.importar_base_ceps(jsonb, text, integer, jsonb) TO service_role;