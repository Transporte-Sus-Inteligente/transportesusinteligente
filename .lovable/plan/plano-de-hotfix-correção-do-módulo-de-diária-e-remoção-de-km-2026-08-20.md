# Plano de Hotfix — Correção do Módulo de Diária e Remoção de KM

Este plano detalha as ações para corrigir o erro de salvamento de diárias, simplificar a interface removendo campos de KM e garantir que a Folha de Diária contenha espaços em branco para preenchimento manual.

## Alterações Técnicas

### 1. Correção do Erro de Salvamento
- A causa raiz provável é o envio de campos de KM ou campos computados que não correspondem ao schema ou geram erros de tipo.
- Refatorar `atualizarDiariaViagem` em `src/lib/diaria.functions.ts` para garantir que apenas campos válidos sejam enviados e que valores monetários sejam tratados corretamente.
- Adicionar logs para auditoria de falhas.

### 2. Interface (UI)
- Modificar `src/components/FolhaDiariaPreviewDialog.tsx`:
    - Remover inputs de **KM Inicial** e **KM Final**.
    - Simplificar o layout conforme especificado.
    - Manter apenas **Possui Diária** e **Valor da Diária**.
    - Garantir que o valor R$ 230,17 seja persistido como `230.17`.

### 3. Geração de Documentos (PDF)
- Modificar `src/lib/folhaDiaria.ts`:
    - Remover a busca de `km_inicial` e `km_final` do banco para exibição.
    - Imprimir sempre linhas em branco (`________________`) nos campos de KM.
    - Garantir que a matrícula do motorista venha do cadastro oficial.

### 4. Limpeza de Fluxos Redundantes
- Verificar `src/routes/base.tsx` e `src/routes/viagens.index.tsx` para garantir que o registro de diária ocorra preferencialmente na tela de viagens.

## Critérios de Aceite
- Salvamento de diária com valor (ex: R$ 230,17) funcionando sem erros.
- Campos de KM removidos do modal de configuração.
- PDF gerado com campos de KM em branco e matrícula correta.
- Nenhuma regressão em outros módulos.
