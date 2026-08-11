CREATE OR REPLACE FUNCTION public.limpar_duplicidades_importacao_1008(
  p_pares jsonb, -- array de objetos {manter_id, remover_id}
  p_usuario_nome text
)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_par jsonb;
  v_manter agendamentos;
  v_remover agendamentos;
  v_removidos_count int := 0;
  v_bloqueados_count int := 0;
  v_detalhes jsonb := '[]'::jsonb;
  v_obs_extra text;
  v_cuidados_extra text;
BEGIN
  FOR v_par IN SELECT * FROM jsonb_array_elements(p_pares)
  LOOP
    -- 1. Buscar registros
    SELECT * INTO v_manter FROM agendamentos WHERE id = (v_par->>'manter_id')::uuid;
    SELECT * INTO v_remover FROM agendamentos WHERE id = (v_par->>'remover_id')::uuid;

    IF v_manter.id IS NULL OR v_remover.id IS NULL THEN
      v_bloqueados_count := v_bloqueados_count + 1;
      CONTINUE;
    END IF;

    -- 2. Validações de integridade
    IF v_manter.paciente_id != v_remover.paciente_id OR
       v_manter.data_viagem != v_remover.data_viagem OR
       v_manter.horario_procedimento != v_remover.horario_procedimento THEN
      v_bloqueados_count := v_bloqueados_count + 1;
      CONTINUE;
    END IF;

    -- 3. Bloqueio se o registro a remover possuir transporte alocado
    IF v_remover.veiculo_id IS NOT NULL OR v_remover.veiculo_placa IS NOT NULL OR v_remover.motorista_id IS NOT NULL THEN
      v_bloqueados_count := v_bloqueados_count + 1;
      CONTINUE;
    END IF;

    -- 4. Preservação de informações
    v_obs_extra := '';
    IF v_remover.observacoes IS NOT NULL AND v_remover.observacoes != '' THEN
        IF LOWER(TRIM(v_remover.observacoes)) != LOWER(TRIM(v_remover.procedimento)) AND
           (v_manter.observacoes IS NULL OR STRPOS(LOWER(v_manter.observacoes), LOWER(TRIM(v_remover.observacoes))) = 0) THEN
            v_obs_extra := v_remover.observacoes;
        END IF;
    END IF;

    v_cuidados_extra := '';
    IF v_remover.observacoes_comorbidades_transporte IS NOT NULL AND v_remover.observacoes_comorbidades_transporte != '' THEN
        IF (v_manter.observacoes_comorbidades_transporte IS NULL OR 
            STRPOS(LOWER(v_manter.observacoes_comorbidades_transporte), LOWER(TRIM(v_remover.observacoes_comorbidades_transporte))) = 0) THEN
            v_cuidados_extra := v_remover.observacoes_comorbidades_transporte;
        END IF;
    END IF;

    -- Atualizar o mantido se houver extras
    IF v_obs_extra != '' OR v_cuidados_extra != '' THEN
      UPDATE agendamentos 
      SET 
        observacoes = CASE WHEN v_obs_extra != '' THEN 
          TRIM(COALESCE(observacoes, '') || ' | Obs Antiga: ' || v_obs_extra)
          ELSE observacoes END,
        observacoes_comorbidades_transporte = CASE WHEN v_cuidados_extra != '' THEN
          TRIM(COALESCE(observacoes_comorbidades_transporte, '') || ' | Cuidado Antigo: ' || v_cuidados_extra)
          ELSE observacoes_comorbidades_transporte END
      WHERE id = v_manter.id;
    END IF;

    -- 5. Registrar histórico no agendamento mantido
    INSERT INTO historico_alteracoes (agendamento_id, usuario_responsavel, acao, dados_anteriores, dados_novos)
    VALUES (
      v_manter.id, 
      p_usuario_nome, 
      'Deduplicação', 
      jsonb_build_object('mensagem', 'Agendamento redundante ' || v_remover.id || ' removido após auditoria de 10/08'),
      jsonb_build_object('mensagem', 'Informações mescladas se aplicável')
    );

    -- 6. Remoção
    DELETE FROM agendamentos WHERE id = v_remover.id;
    
    v_removidos_count := v_removidos_count + 1;
    v_detalhes := v_detalhes || jsonb_build_object(
      'manter_id', v_manter.id,
      'remover_id', v_remover.id,
      'paciente', v_manter.nome_paciente
    );

  END LOOP;

  RETURN jsonb_build_object(
    'removidos', v_removidos_count,
    'bloqueados', v_bloqueados_count,
    'detalhes', v_detalhes
  );
END;
$$;

GRANT EXECUTE ON FUNCTION public.limpar_duplicidades_importacao_1008 TO authenticated;
GRANT EXECUTE ON FUNCTION public.limpar_duplicidades_importacao_1008 TO service_role;
