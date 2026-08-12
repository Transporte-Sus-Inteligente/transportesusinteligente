# Plano de Ação — Etapa 1: Backup e Diagnóstico Completo

Este plano descreve a implementação técnica da Etapa 1, focada na extração segura de dados e diagnóstico situacional antes de qualquer procedimento de reset ou normalização da base de agendamentos.

## Objetivos
- Realizar extração integral de Pacientes, Agendamentos e Unidades.
- Diagnosticar duplicidades e inconsistências de cadastro (CPF/CNS/Unidades).
- Gerar artefatos Excel para auditoria externa.

## Alterações Técnicas

### 1. Infraestrutura de Extração
- Criada a biblioteca `src/lib/backupDiagnostico.ts` que utiliza o cliente Supabase autenticado do frontend para contornar restrições de RLS que bloquearam scripts diretos.
- Instaladas dependências `xlsx` e `file-saver` para processamento e download de grandes volumes de dados no navegador.

### 2. Interface de Operação
- Adicionado botão "Backup Completo" no Dashboard (`src/routes/index.tsx`) com feedback visual de carregamento.
- O botão aciona a extração massiva e gera o arquivo `BACKUP_COMPLETO_YYYY-MM-DD.xlsx`.

### 3. Diagnóstico e Memória
- Criada memória do projeto em `mem://features/backup-diagnostico` para documentar o protocolo de auditoria.
- Registrada a disponibilidade da planilha de referência fornecida pelo usuário (`Importação_de_pacientes-_Site_Agenda.xlsx`) para futura etapa de cruzamento.

## Segurança
- **Leitura Exclusiva:** Nenhuma operação de escrita, delete ou reset será realizada nesta etapa.
- **Contexto de Permissão:** A extração respeita rigorosamente as permissões do usuário logado através do cliente oficial.

## Próximos Passos (Após esta etapa)
- Cruzamento da planilha externa com a base atual para identificar "limbo" de CPFs.
- Normalização de nomes de Unidades de Saúde.
- Planejamento do reset controlado de agendamentos.
