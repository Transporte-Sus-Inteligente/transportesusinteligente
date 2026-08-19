# Plano de Implementação: Folha de Diária do Motorista

Implementação do módulo de Diária vinculada às viagens, permitindo o registro de valores e a geração de documentos administrativos em PDF (individual ou em conjunto com a Folha de Saída).

## 1. Banco de Dados (Supabase)
*   **Tabela `agendamentos`**:
    *   Adicionar `possui_diaria` (boolean, default false).
    *   Adicionar `valor_diaria` (numeric(10,2)).
    *   Adicionar `diaria_atualizado_por` (text) e `diaria_atualizado_em` (timestamptz).
*   **Tabela `veiculos`**:
    *   Adicionar `oficial` (boolean, default true) para distinguir frota própria de externa.
*   **Tabela `motoristas`**:
    *   Adicionar `matricula` (text) para preenchimento funcional automático.

## 2. Lógica de Negócio (`src/lib/`)
*   **`agendamentos.ts`**:
    *   Implementar `atualizarDiariaViagem(viagemKey, possui, valor)`: Atualiza em lote todos os agendamentos da mesma viagem para manter a consistência dos dados da diária.
*   **`folhaDiaria.ts` (Novo)**:
    *   Módulo responsável por gerar o PDF da "Folha de Diária" seguindo o layout administrativo (281mm úteis, blocos de assinatura, dados do motorista e veículo).
    *   Lógica para obter matrícula, placa, se o veículo é oficial, e destinos combinados.
    *   Implementar `gerarDocumentosViagem(viagem, tipo)`: Permite gerar "Somente Saída", "Somente Diária" ou "Saída + Diária" (concatenado).

## 3. Interface do Usuário (`src/routes/base.tsx`)
*   **Card de Viagem (na aba Alocados)**:
    *   Adicionar seção "Diária" com seletor Sim/Não e campo de valor monetário (máscara R$).
    *   Botão "Salvar Diária" que dispara a atualização em lote.
    *   Botão "Documentos" com dropdown:
        *   Folha de Saída
        *   Folha de Diária (desabilitado se Não houver diária ou se o motorista for PLANTÃO).
        *   Folha de Saída + Diária.
*   **Tratamento de Exceções**:
    *   Bloqueio de geração se motorista for "PLANTÃO" ou "Externo" (exige nome nominal e matrícula).

## 4. Auditoria
*   O registro de alterações (`historico_alteracoes`) já captura mudanças nos campos de agendamento via `atualizarAgendamento`. A atualização em lote da diária será registrada para cada agendamento da viagem.

---
### Detalhes Técnicos
*   **jsPDF**: Utilizado para renderizar a Folha de Diária com coordenadas fixas para fidelidade ao modelo.
*   **Zod**: Validação do valor da diária (obrigatório se Sim, não negativo).
*   **RLS**: As permissões seguem o padrão de 'admin' e 'logistica' para edição de dados da viagem.
