CREATE OR REPLACE FUNCTION public.reset_agendamentos_controlado(p_simular boolean DEFAULT true)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_pacientes_antes int;
    v_pacientes_depois int;
    v_unidades_antes int;
    v_unidades_depois int;
    v_agendamentos_antes int;
    v_agendamentos_removidos int := 0;
    v_trechos_removidos int := 0;
    v_historico_removido int := 0;
    v_ids_alvo uuid[];
    v_res json;
BEGIN
    -- 1. Validar permissão (Admin)
    -- Em simulação, permitimos visualização rápida sem auth rigoroso se for via script,
    -- mas a interface do frontend sempre enviará o token.
    -- Em execução real (p_simular = false), o auth.uid() é obrigatório.
    IF NOT p_simular AND (auth.uid() IS NULL OR NOT public.has_role(auth.uid(), 'admin')) THEN
        RAISE EXCEPTION 'Acesso negado. Apenas administradores autenticados podem executar o reset real.';
    END IF;

    -- 2. Registrar contagens iniciais
    SELECT count(*)::int INTO v_pacientes_antes FROM public.pacientes;
    SELECT count(*)::int INTO v_unidades_antes FROM public.unidades_saude;
    SELECT count(*)::int INTO v_agendamentos_antes FROM public.agendamentos;

    -- 3. Identificar IDs alvo (todos os agendamentos atuais)
    SELECT array_agg(id) INTO v_ids_alvo FROM public.agendamentos;

    -- 4. Modo Simulação vs Execução Real
    IF p_simular THEN
        -- Simulação: apenas contar o que seria afetado
        IF v_ids_alvo IS NOT NULL THEN
            SELECT count(*)::int INTO v_trechos_removidos 
            FROM public.transportes_hemodialise_trechos 
            WHERE agendamento_id = ANY(v_ids_alvo);

            SELECT count(*)::int INTO v_historico_removido 
            FROM public.historico_alteracoes 
            WHERE agendamento_id = ANY(v_ids_alvo);
            
            v_agendamentos_removidos := array_length(v_ids_alvo, 1);
        END IF;
    ELSE
        -- Execução Real: deletar com WHERE explícito
        IF v_ids_alvo IS NOT NULL THEN
            -- Limpar trechos hemodialise
            DELETE FROM public.transportes_hemodialise_trechos 
            WHERE agendamento_id = ANY(v_ids_alvo);
            GET DIAGNOSTICS v_trechos_removidos = ROW_COUNT;

            -- Limpar histórico
            DELETE FROM public.historico_alteracoes 
            WHERE agendamento_id = ANY(v_ids_alvo);
            GET DIAGNOSTICS v_historico_removido = ROW_COUNT;

            -- Limpar agendamentos (o alvo principal)
            DELETE FROM public.agendamentos 
            WHERE id = ANY(v_ids_alvo);
            GET DIAGNOSTICS v_agendamentos_removidos = ROW_COUNT;
        END IF;

        -- 5. Validar integridade dos Pacientes (Regra Absoluta)
        SELECT count(*)::int INTO v_pacientes_depois FROM public.pacientes;
        IF v_pacientes_depois != v_pacientes_antes THEN
            RAISE EXCEPTION 'ERRO DE INTEGRIDADE: Pacientes foram excluídos! Antes: %, Depois: %. Operação abortada.', v_pacientes_antes, v_pacientes_depois;
        END IF;

        -- 6. Validar integridade das Unidades
        SELECT count(*)::int INTO v_unidades_depois FROM public.unidades_saude;
        IF v_unidades_depois != v_unidades_antes THEN
            RAISE EXCEPTION 'ERRO DE INTEGRIDADE: Unidades foram excluídas! Antes: %, Depois: %. Operação abortada.', v_unidades_antes, v_unidades_depois;
        END IF;
    END IF;

    -- 7. Preparar resultado consolidado
    v_res := json_build_object(
        'simulacao', p_simular,
        'agendamentos_antes', v_agendamentos_antes,
        'agendamentos_removidos', v_agendamentos_removidos,
        'agendamentos_depois', (v_agendamentos_antes - v_agendamentos_removidos),
        'pacientes_antes', v_pacientes_antes,
        'pacientes_preservados', COALESCE(v_pacientes_depois, v_pacientes_antes),
        'unidades_antes', v_unidades_antes,
        'unidades_preservadas', COALESCE(v_unidades_depois, v_unidades_antes),
        'trechos_removidos', v_trechos_removidos,
        'historico_removido', v_historico_removido
    );

    RETURN v_res;
END;
$$;

GRANT EXECUTE ON FUNCTION public.reset_agendamentos_controlado(boolean) TO authenticated;
GRANT EXECUTE ON FUNCTION public.reset_agendamentos_controlado(boolean) TO service_role;