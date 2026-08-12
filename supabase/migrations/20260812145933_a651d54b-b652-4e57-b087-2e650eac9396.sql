-- RPC para Reset Controlado de Agendamentos (Etapa 2)
-- Protege Pacientes e Unidades conforme Regra Absoluta.

CREATE OR REPLACE FUNCTION public.reset_agendamentos_controlado(p_simular boolean DEFAULT true)
RETURNS json
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    pacientes_antes int;
    pacientes_depois int;
    unidades_antes int;
    unidades_depois int;
    agendamentos_antes int;
    agendamentos_removidos int := 0;
    res json;
BEGIN
    -- 1. Validar permissão (Admin)
    IF NOT public.has_role(auth.uid(), 'admin') THEN
        RAISE EXCEPTION 'Acesso negado. Apenas administradores podem executar esta operação.';
    END IF;

    -- 2. Registrar contagens iniciais
    SELECT count(*) INTO pacientes_antes FROM public.pacientes;
    SELECT count(*) INTO unidades_antes FROM public.unidades_saude;
    SELECT count(*) INTO agendamentos_antes FROM public.agendamentos;

    -- 3. Modo Simulação ou Execução
    IF p_simular = false THEN
        -- Remover Agendamentos
        -- historico_alteracoes e transportes_hemodialise_trechos possuem ON DELETE CASCADE
        DELETE FROM public.agendamentos;
        GET DIAGNOSTICS agendamentos_removidos = ROW_COUNT;
        
        -- Validar integridade dos Pacientes (Regra Absoluta)
        SELECT count(*) INTO pacientes_depois FROM public.pacientes;
        IF pacientes_depois != pacientes_antes THEN
            RAISE EXCEPTION 'ERRO DE INTEGRIDADE: Pacientes foram excluídos! Operação abortada.';
        END IF;

        -- Validar integridade das Unidades
        SELECT count(*) INTO unidades_depois FROM public.unidades_saude;
        IF unidades_depois != unidades_antes THEN
            RAISE EXCEPTION 'ERRO DE INTEGRIDADE: Unidades foram excluídas! Operação abortada.';
        END IF;
    ELSE
        agendamentos_removidos := 0;
        pacientes_depois := pacientes_antes;
        unidades_depois := unidades_antes;
    END IF;

    -- 6. Retornar resultado
    res := json_build_object(
        'agendamentos_antes', agendamentos_antes,
        'agendamentos_removidos', agendamentos_removidos,
        'pacientes_antes', pacientes_antes,
        'pacientes_preservados', pacientes_depois,
        'unidades_antes', unidades_antes,
        'unidades_preservadas', unidades_depois,
        'simulacao', p_simular
    );

    RETURN res;
END;
$$;

GRANT EXECUTE ON FUNCTION public.reset_agendamentos_controlado TO authenticated;
GRANT EXECUTE ON FUNCTION public.reset_agendamentos_controlado TO service_role;
