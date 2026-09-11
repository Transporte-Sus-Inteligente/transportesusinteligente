# Alteração pontual: local de embarque pela Logística

## Objetivo
Permitir que a Logística defina, em cada agendamento, Praça ou Polo como local de embarque. Sem seleção, o embarque permanece implicitamente na residência.

## Implementação
1. Reutilizar o campo existente `agendamentos.local_embarque`; nenhuma tabela ou campo novo será criado.
2. Na lista operacional da Logística, incluir um controle compacto por paciente com as opções **Praça**, **Polo** e **Limpar seleção**.
3. Salvar somente `praca`, `polo` ou `null`, mantendo a escolha vinculada ao agendamento e sem alterar o endereço cadastral.
4. Ajustar a atualização permitida do agendamento para aceitar `local_embarque` com o mesmo histórico já existente.
5. Na Folha de Saída, manter a mesma coluna e o mesmo layout, substituindo apenas o conteúdo do endereço por:
   - `PRAÇA NILO PEÇANHA` para `praca`;
   - `PÁTIO DO POLO DE EMERGÊNCIA (UPA- SANTA CASA)` para `polo`;
   - endereço residencial atual quando o campo estiver vazio.
6. Como o PDF individual e o PDF conjunto compartilham o mesmo gerador, a regra será aplicada aos dois automaticamente.

## Validação
- Confirmar seleção, troca e limpeza sem modificar paciente, endereço, veículo, motorista ou viagem.
- Validar os três resultados no PDF: Praça, Polo e endereço residencial.
- Verificar compilação e comportamento visual da lista operacional.

## Detalhes técnicos
- Atualizar o utilitário de valores de embarque para os valores canônicos `praca` e `polo`.
- Preservar compatibilidade de leitura com valores antigos, sem regravar registros automaticamente.
- Não será necessária migração de banco.
