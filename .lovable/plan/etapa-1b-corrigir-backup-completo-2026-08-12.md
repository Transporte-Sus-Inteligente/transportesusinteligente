---
name: Etapa 1B - Correção do Backup Completo e Diagnóstico de Integridade
description: Implementar paginação para consultas acima de 1.000 registros, validar integridade paciente/agendamento e gerar relatório de diagnóstico.
type: feature
---

# Etapa 1B — Corrigir Backup Completo

## Problema
O backup atual utiliza `.select("*")` sem paginação, o que limita o retorno a 1.000 registros pelo PostgREST/Supabase. Isso causa perda de dados (pacientes órfãos nos agendamentos).

## Ações

### 1. Refatorar `src/lib/backupDiagnostico.ts`
- **Paginação Explícita:** Criar função auxiliar `fetchAll` que utiliza `.range(from, to)` em lotes de 1.000 até exaurir a tabela.
- **Contagem Real:** Executar `.select('*', { count: 'exact', head: true })` antes da extração para exibir a discrepância (se houver).
- **Integridade:** Validar se todos os `paciente_id` presentes nos agendamentos existem na lista de pacientes baixada.
- **Preservação de IDs:** Garantir que UUIDs (`id`, `paciente_id`) sejam incluídos nas planilhas.
- **Aba Diagnóstico:** Adicionar aba consolidando métricas de contagem (banco vs exportado) e alertas de integridade.
- **Diagnóstico de Unidades:** Listar agendamentos onde `unidade_destino` não possui correspondência exata na tabela `unidades_saude`.

### 2. Interface (`src/routes/index.tsx`)
- Atualizar feedback visual durante o backup para mostrar o progresso real por lotes (Ex: "Pacientes: 2500/3400").

### 3. Validação
- Verificar se o novo arquivo `BACKUP_COMPLETO_2026-08-12_V2.xlsx` contém todos os registros.
- Confirmar que "Paciente IDs ausentes" é 0.

## Detalhes Técnicos
- Lotes de 1.000 registros para eficiência.
- Nenhuma alteração de dados no banco (READ-ONLY).
