---
title: Limpeza Controlada de Agendamentos Duplicados
---

# Etapa P.2 — Limpeza Controlada e Deduplicação Inteligente

Realizar a limpeza de 187 duplicidades de agendamentos identificadas na importação de 10/08/2026, preservando a integridade dos pacientes e registros operacionais, e aprimorar a lógica de prevenção de duplicidades no sistema.

## 1. Módulo de Limpeza Segura (Backend)

Criar uma RPC no banco de dados para execução transacional da limpeza, garantindo que:
- O registro **NOVO** (10/08/2026) seja o principal.
- O registro **ANTIGO** (anterior a 10/08) seja removido apenas se não possuir transporte alocado.
- Informações substantivas (observações, cuidados) sejam migradas para o registro novo antes da remoção.

### Especificações Técnicas (SQL RPC)
- Nome: `public.limpar_duplicidades_importacao_1008`
- Parâmetros: Lista de IDs `manter_id` e `remover_id`.
- Validações: Mesmo `paciente_id`, mesma data, mesmo horário, ausência de veículo/motorista no registro a remover.
- Preservação: Concatenar `observacoes` e `observacoes_comorbidades_transporte` se houver conteúdo exclusivo no antigo.

## 2. Interface de Auditoria e Execução (Frontend)

Criar um componente `LimpezaDuplicidadesDialog.tsx` acessível via `/base` que:
1. Recalcula os 187 grupos em tempo real para prévia.
2. Identifica o par (Novo x Antigo) seguindo as regras de auditoria.
3. Permite exportar a lista de prévia em Excel.
4. Solicita confirmação explícita antes de disparar a RPC de limpeza.
5. Exibe relatório final com: agendamentos removidos, bloqueados e total ativo.

## 3. Correção da Causa (Deduplicação Inteligente)

Aprimorar `src/lib/importarAgendamentos.ts` e `src/lib/agendamentos.ts`:
- **Flexibilização:** Comparar unidades e procedimentos usando `normNome()` (ignorar acentos, maiúsculas e espaços extras).
- **Inteligência:** Se `CPF + Data + Horário + Município` coincidirem, considerar duplicidade em potencial mesmo com grafias diferentes de unidade.
- **Workflow de Importação:** Na prévia de importação, marcar esses casos e permitir ao usuário "Atualizar existente" ou "Manter ambos".

## 4. Testes e Validação

- Teste do caso **GLEYCE GONÇALVES DE ANDRADE** (CPF 38526590782): deve restar apenas 1 agendamento em 10/08/2026 às 07:00 em Resende (SANTA CASA - RESENDE).
- Verificação de integridade: `COUNT(pacientes)` deve permanecer inalterado.
- Verificação de histórico: Inserção de registro em `historico_alteracoes` para cada remoção/mesclagem.
