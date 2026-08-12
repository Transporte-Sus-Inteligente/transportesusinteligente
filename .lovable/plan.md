# Plano de Implementação — Base de CEP como Fonte Oficial

Transformar a base interna de CEPs (`ceps_referencia`) na autoridade oficial para padronização dos endereços dos pacientes, incluindo identificação por CEP, por logradouro e atualização em lote.

## Ações a serem tomadas

### 1. Inteligência de Padronização (`src/lib/cepsPadronizacao.ts`)
- Criar funções de normalização de strings para comparação robusta de logradouros (remover acentos, tratar abreviações como "R." para "RUA").
- Implementar lógica de busca por Logradouro + Município.
- Definir a hierarquia de prioridades conforme especificado (CEP > Logradouro+Município > Logradouro+Bairro+Município).

### 2. Módulo de Simulação e Execução (`src/lib/cepsAtualizacaoLote.ts`)
- Criar a função `simularAtualizacaoEnderecos` que carrega todos os pacientes e tenta encontrar correspondências seguras na `ceps_referencia`.
- Implementar a classificação dos resultados (Atualizar, Já Correto, Revisar, Não Encontrado).
- Criar a função `executarAtualizacaoEnderecos` que realiza o update em lote dos pacientes confirmados, preservando número e complemento, e registrando cada mudança no histórico.

### 3. Melhoria no Cadastro e Edição de Pacientes
- Atualizar `src/hooks/useEnderecoAutoFill.ts` para suportar a busca por logradouro quando o CEP for desconhecido.
- Integrar a sugestão automática em telas de cadastro (a ser identificado o componente de form de paciente).

### 4. Interface na Base de CEP (`src/routes/ceps.tsx`)
- Adicionar botões e modal para Simular e Executar a atualização em lote.
- Exibir os KPIs da simulação antes da execução real.
- Permitir exportar a planilha de prévia (`PREVIA_ATUALIZACAO_ENDERECOS.xlsx`).

### 5. Ajuste Visual na Tabela Principal (`src/routes/base.tsx`)
- Refinar a lógica da coluna Bairro para exibir o bairro da Base de CEP quando o campo estiver vazio mas houver correspondência segura pelo CEP.

## Detalhes Técnicos
- Utilizar carregamento em lotes (paginação) para processar os 1.408 pacientes eficientemente.
- Garantir que as atualizações SQL sejam atômicas ou em blocos controlados para evitar timeouts.
- Manter o schema de `pacientes` e `paciente_enderecos_historico` conforme existente.
- A normalização de comparação deve ser feita em memória para evitar consultas N+1, carregando as referências necessárias.

## Segurança e Integridade
- Validar role `admin` ou `logistica` para operações em lote.
- Garantir que NENHUM paciente seja excluído ou tenha CPF/CNS alterado.
- Preservar rigorosamente os campos de texto livre do paciente (número, complemento, referência).
