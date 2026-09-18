# Plano — Ajustes visuais pontuais da Folha de Diária

## Objetivo
Ajustar exclusivamente a composição visual do PDF atual da Folha de Diária, sem alterar dados, regras, página, cabeçalho, tabela de valores ou funcionamento da aba Diárias.

## Alterações
- Exibir o nome do motorista em letras maiúsculas somente no PDF.
- Reorganizar velocímetro, datas e horários em duas colunas alinhadas.
- Manter a data de saída preenchida, com linha contínua para preservar o padrão visual.
- Redistribuir o bloco “Motivo da Viagem” em uma área retangular com três linhas iguais e espaçamento uniforme.
- Aumentar o espaço para assinatura acima de “Autorizada por” e “Assinatura do Servidor”, mantendo-as lado a lado.
- Remover integralmente o bloco “Paciente / Passageiro”, sem espaço residual.
- Reorganizar e espaçar as três assinaturas finais, mantendo-as afastadas do rodapé.

## Validação
- Gerar uma Folha de Diária de teste e conferir visualmente os nove itens solicitados.
- Confirmar que o documento permanece em uma única página A4, sem cortes, sobreposições ou alterações no conteúdo preservado.
- Confirmar que a compilação permanece sem erros.

## Detalhes técnicos
- Alterar somente a rotina de desenho da Folha de Diária usada pela aba Diárias em `src/lib/diariasMotoristas.ts`.
- Não alterar persistência, consultas, agrupamento, valores ou demais PDFs.
