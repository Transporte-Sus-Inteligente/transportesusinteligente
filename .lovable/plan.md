# Plano de Hotfix — RPC de Reset Não Encontrada

Corrigir a falha de reconhecimento da função `public.reset_agendamentos_controlado` no Supabase, garantindo que a migration seja aplicada corretamente e que a interface de simulação funcione antes de qualquer reset real.

## Etapas Técnicas

### 1. Garantir a Existência da RPC no Banco
* Aplicar a migration `20260812_reset_agendamentos.sql` através da ferramenta de migração do Supabase para garantir que a função exista no schema `public`.
* Validar a assinatura: `public.reset_agendamentos_controlado()` (sem parâmetros, `SECURITY DEFINER`).

### 2. Implementar Modo Simulação
* Alterar a RPC para aceitar um parâmetro opcional `simular boolean DEFAULT true`.
* Se `simular` for `true`, a função deve apenas contar os registros e retornar o diagnóstico, sem executar o `DELETE`.

### 3. Atualizar Frontend para Simulação Obrigatória
* Modificar `src/lib/resetAgendamentos.ts` para chamar a RPC com `simular: true` inicialmente.
* Atualizar a interface em `src/routes/index.tsx` para exibir os dados reais retornados pela simulação no modal de confirmação.
* Bloquear o botão "CONFIRMAR RESET" até que a simulação retorne sucesso.

### 4. Validação e Segurança
* A RPC deve continuar verificando `public.has_role(auth.uid(), 'admin')`.
* Realizar teste de conectividade via script para confirmar que o erro `PGRST202` foi resolvido.

## Detalhes Técnicos

* **SQL:** Adicionar `p_simular boolean DEFAULT true` à assinatura.
* **RPC Signature:** `public.reset_agendamentos_controlado(p_simular boolean)`
* **Frontend:** `supabase.rpc('reset_agendamentos_controlado', { p_simular: true })`
* **Integridade:** Validar que `pacientes_antes == pacientes_depois` em todos os cenários.
