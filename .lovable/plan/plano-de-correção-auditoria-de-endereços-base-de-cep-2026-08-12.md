# Plano de Correção: Auditoria de Endereços (Base de CEP)

A planilha de auditoria demonstrou falhas críticas na lógica de identificação de endereços, dependendo excessivamente do CEP e causando perda de dados (municípios apagados). Este plano visa corrigir a inteligência de simulação sem alterar o banco de dados.

## Problemas Identificados
1. **Identificação restrita ao CEP**: Nenhuma busca por nome de rua foi executada.
2. **Perda de Dados**: Municípios atuais preenchidos sendo propostos como vazios.
3. **Falsos Positivos de CEP**: Ruas diferentes compartilhando o mesmo CEP sendo trocadas indevidamente.
4. **Resumo Inconsistente**: KPIs de bairros e métodos de busca não refletem a realidade.

## Implementação Técnica

### 1. Refatoração da Lógica de Normalização (src/lib/cepsPadronizacao.ts)
- Implementar `extrairPartesEndereco`: Separar logradouro de número, complemento e referência.
- Aprimorar `normalizarString`: Tratamento rigoroso de abreviações e acentos.

### 2. Nova Inteligência de Simulação (src/lib/cepsAtualizacaoLote.ts)
- **Fase 1: Preparação**: Indexar base VCEP por nome de rua normalizado.
- **Fase 2: Identificação**:
  - Tentar busca por Nome da Rua + Município (+ Bairro para desempate).
  - Validar se o CEP do paciente condiz com o logradouro encontrado.
  - Detectar conflitos entre "Nome da Rua" e "CEP informado".
- **Fase 3: Proteção de Dados**:
  - Bloqueio absoluto: Jamais substituir um valor preenchido por null ou vazio.
  - Regra de "Herança": Se a VCEP não tem bairro, manter o bairro atual do paciente.
- **Fase 4: Justificativa**:
  - Atribuir método explícito (CEP, Rua, Rua+Bairro, Conflito).
  - Detalhar motivo da decisão.

### 3. Ajuste da Interface de Auditoria (src/components/SimulacaoCepsDialog.tsx)
- Adicionar colunas: "Método de Busca" e "Justificativa/Conflito".
- Garantir que KPI "Campos que seriam apagados" seja exibido e esteja em zero.
- Diferenciar visualmente "Mudança de Bairro" de "Preenchimento de Bairro Vazio".

## Critérios de Aceite
- 0 identificações que resultem em campos preenchidos ficando vazios.
- Identificações bem-sucedidas por nome de rua quando o CEP é inválido ou ausente.
- Detecção de conflitos (CEP aponta A, nome da rua é B).
- Planilha Excel refletindo fielmente os novos métodos e proteções.

Nota: Nenhuma alteração será feita na tabela pacientes ou via RPC executar_atualizacao.
