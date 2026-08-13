# Plano de Implementação: Folha de Saída do Motorista (PDF)

Implementação da funcionalidade de geração automática da "Folha de Saída do Motorista" em PDF, seguindo o modelo institucional da Secretaria Municipal de Saúde de Barra do Piraí.

## Alterações Técnicas

### 1. Novo Módulo: `src/lib/folhaSaida.ts`
* Centralizar a lógica de geração do PDF usando `jsPDF` e `jspdf-autotable`.
* Implementar formatação A4 Paisagem (297x210mm).
* Implementar paginação automática (15 pacientes por página).
* Implementar regras de preenchimento automático:
    * Cabeçalho institucional.
    * Dados da viagem (Motorista, Placa, Veículo, Saída, Data).
    * Tabela de pacientes (Nome, AC, QTD, Endereço, Bairro, Atendimento, Saída, Procedimento, Telefone, Unidade, Cidade).
    * Cálculo de totais e alertas de capacidade.
    * Rodapé com campo de assinatura.

### 2. Interface de Pré-visualização: `src/components/FolhaSaidaPreviewDialog.tsx`
* Criar diálogo de pré-visualização antes da geração do arquivo.
* Mostrar resumo dos dados que constarão na folha.
* Validar e alertar sobre capacidade excedida.

### 3. Integração na Rota de Detalhes da Viagem: `src/routes/viagens.$data.$veiculoId.tsx`
* Adicionar botão "Gerar Folha de Saída" nas ações da viagem.
* Integrar o diálogo de pré-visualização.

### 4. Melhoria na Base de Dados: `src/routes/base.tsx`
* Adicionar o botão "Folha de Saída" para pacientes alocados em viagens (operação em lote).

## Detalhes de Negócio

* **Identidade**: Cabeçalho fixo "Prefeitura Municipal de Barra do Piraí", etc. Uso de cores PB para economia.
* **Dados**: Prioridade absoluta para dados padronizados pela Base de CEP.
* **Segurança**: Exclusão de dados sensíveis (CPF, CNS, comorbidades clínicas) no documento impresso.
* **Especial**: Marcador `*` para pacientes com necessidades especiais (maqueiro, cadeira de rodas, etc.).

## Passos de Validação

1. **Teste Visual**: Validar layout A4 Paisagem e quebras de linha em nomes longos.
2. **Teste de Lógica**: Verificar cálculo de AC (S/N) e QTD (Pax + Acomp).
3. **Teste de Paginação**: Validar comportamento com 1, 15 e 16 pacientes.
4. **Teste de Regras**: Confirmar "MOTORISTA EXTERNO" para Ônibus/Micro-ônibus.
5. **Teste de Performance**: Garantir que o PDF é gerado rapidamente a partir dos dados atuais.
