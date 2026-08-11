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
    v_par record;
    v_manter agendamentos%ROWTYPE;
    v_remover agendamentos%ROWTYPE;
    v_removidos int := 0;
    v_bloqueados int := 0;
    v_obs_extra text;
BEGIN
    -- 1. Verificar permissão (apenas admin ou logistica)
    IF NOT (
        public.has_role(auth.uid(), 'admin') OR 
        public.has_role(auth.uid(), 'logistica')
    ) THEN
        RAISE EXCEPTION 'Acesso negado: permissão insuficiente para limpeza.';
    END IF;

    -- 2. Loop sobre os pares
    FOR v_par IN SELECT * FROM jsonb_to_recordset(p_pares) AS x(manter_id uuid, remover_id uuid)
    LOOP
        -- Buscar registros
        SELECT * INTO v_manter FROM agendamentos WHERE id = v_par.manter_id;
        SELECT * INTO v_remover FROM agendamentos WHERE id = v_par.remover_id;

        IF v_manter.id IS NULL OR v_remover.id IS NULL THEN
            v_bloqueados := v_bloqueados + 1;
            CONTINUE;
        END IF;

        -- 3. Regra de segurança: Não remover se tiver veículo/motorista alocado no antigo
        IF v_remover.veiculo_id IS NOT NULL OR v_remover.veiculo_placa IS NOT NULL OR v_remover.motorista_id IS NOT NULL THEN
            v_bloqueados := v_bloqueados + 1;
            CONTINUE;
        END IF;

        -- 4. Preservação de informações (Observações)
        v_obs_extra := '';
        IF v_remover.observacoes IS NOT NULL AND v_remover.observacoes != '' THEN
            -- Se a obs do antigo for diferente da obs do novo e não for apenas o nome do procedimento
            IF LOWER(TRIM(v_remover.observacoes)) != LOWER(TRIM(v_remover.procedimento)) AND
               (v_manter.observacoes IS NULL OR STRPOS(LOWER(v_manter.observacoes), LOWER(TRIM(v_remover.observacoes))) = 0) THEN
                v_obs_extra := v_remover.observacoes;
            END IF;
        END IF;

        -- 5. Atualizar registro mantido se houver obs extra ou campos vazios no novo que existiam no antigo
        UPDATE agendamentos
        SET 
            observacoes = CASE 
                WHEN v_obs_extra != '' THEN 
                    CASE 
                        WHEN observacoes IS NULL OR observacoes = '' THEN v_obs_extra 
                        ELSE observacoes || ' | Obs ant: ' || v_obs_extra 
                    END
                ELSE observacoes 
            END,
            observacoes_comorbidades_transporte = COALESCE(observacoes_comorbidades_transporte, v_remover.observacoes_comorbidades_transporte),
            cns = COALESCE(cns, v_remover.cns),
            atualizado_at = now(),
            atualizado_por = p_usuario_nome
        WHERE id = v_manter.id;

        -- 6. Gravar histórico da mesclagem (opcional, mas recomendado)
        INSERT INTO historico_alteracoes (agendamento_id, usuario_responsavel, acao, dados_anteriores, dados_novos)
        VALUES (v_manter.id, p_usuario_nome, 'Deduplicação Inteligente', row_to_json(v_manter)::jsonb, row_to_json(v_remover)::jsonb);

        -- 7. Remoção do agendamento antigo
        DELETE FROM agendamentos WHERE id = v_remover.id;
        
        v_removidos := v_removidos + 1;
    END LOOP;

    RETURN jsonb_build_object(
        'removidos', v_removidos,
        'bloqueados', v_bloqueados
    );
END;
$$;
