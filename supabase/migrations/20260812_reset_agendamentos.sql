-- RPC para Reset Controlado de Agendamentos (Etapa 2)
-- Protege Pacientes e Unidades conforme Regra Absoluta.

CREATE OR REPLACE FUNCTION public.reset_agendamentos_controlado()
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
    agendamentos_removidos int;
    res json;
BEGIN
    -- 1. Validar permissão (Admin)
    IF NOT public.has_role(auth.uid(), 'admin') THEN
        RAISE EXCEPTION 'Acesso negado. Apenas administradores podem executar esta operação.';
    END IF;

    -- 2. Registrar contagens iniciais
    SELECT count(*) INTO pacientes_antes FROM public.pacientes;
    SELECT count(*) INTO unidades_antes FROM public.unidades_saude;

    -- 3. Remover Agendamentos
    -- historico_alteracoes e transportes_hemodialise_trechos possuem ON DELETE CASCADE
    DELETE FROM public.agendamentos;
    GET DIAGNOSTICS agendamentos_removidos = ROW_COUNT;

    -- 4. Validar integridade dos Pacientes (Regra Absoluta)
    SELECT count(*) INTO pacientes_depois FROM public.pacientes;
    IF pacientes_depois != pacientes_antes THEN
        RAISE EXCEPTION 'ERRO DE INTEGRIDADE: Pacientes foram excluídos! Operação abortada.';
    END IF;

    -- 5. Validar integridade das Unidades
    SELECT count(*) INTO unidades_depois FROM public.unidades_saude;
    IF unidades_depois != unidades_antes THEN
        RAISE EXCEPTION 'ERRO DE INTEGRIDADE: Unidades foram excluídas! Operação abortada.';
    END IF;

    -- 6. Retornar resultado
    res := json_build_object(
        'agendamentos_removidos', agendamentos_removidos,
        'pacientes_preservados', pacientes_depois,
        'unidades_preservadas', unidades_depois
    );

    RETURN res;
END;
$$;

GRANT EXECUTE ON FUNCTION public.reset_agendamentos_controlado TO authenticated;
GRANT EXECUTE ON FUNCTION public.reset_agendamentos_controlado TO service_role;
