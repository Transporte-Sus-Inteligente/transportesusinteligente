# Histórico Operacional e Disponibilidade de Frota

## 1. Regra de Consolidação de Viagem
O sistema utiliza o motor de agrupamento em `src/lib/viagens.ts`.
- **Chave Única:** `data_viagem | veiculo_id | motorista_ref | horario_saida | horario_retorno_previsto`.
- **Lógica:** Se 10 pacientes possuem a mesma data, veículo, motorista e horários de saída/retorno, eles são agrupados em **1 única viagem**.
- **Campos:** `data_viagem` (data exata), `veiculo_id` (vínculo físico), `motorista_ref` (referência ao motorista), `horario_saida` e `horario_retorno_previsto` (janela temporal).
- **Sem horários:** Agendamentos sem horários de saída/retorno definidos são listados como "Pendentes de alocação" e não contabilizam como viagens no histórico até que sejam alocados a uma janela.

## 2. Indicadores e KPIs (Realizada x Programada)
- **Realizada:** `data_viagem < hoje`. Consideramos que se a data passou, a operação ocorreu (ou falhou, mas ocupou o recurso).
- **Programada:** `data_viagem >= hoje`. Viagens futuras ou do dia atual ainda em execução.
- **KPI Motorista:**
    - `Total de Viagens`: Contagem de chaves únicas de agrupamento.
    - `Veículos Utilizados`: `Set` de IDs de veículos nas viagens.
    - `Municípios Atendidos`: `Set` de municípios de destino (principal + pacientes).
- **KPI Veículo:**
    - `Total de Viagens`: Mesma lógica de agrupamento.
    - `Resumo por Motorista`: Agrupamento por motorista dentro do histórico do veículo, mostrando contagem e última utilização.

## 3. Gestão de Disponibilidade (Intercorrências)
- **Tabela:** `veiculo_intercorrencias` registra o ciclo de vida da indisponibilidade.
- **Indisponível:** Veículo com pelo menos uma intercorrência onde `data_retorno` é nulo.
- **Bloqueios Implementados:**
    - **Registro em Duplicidade:** Bloqueado abrir nova intercorrência se já houver uma aberta.
    - **Data Inválida:** Bloqueado registrar retorno com data anterior à parada.
    - **Seletores UI:** Veículos indisponíveis aparecem desabilitados no `LoteTransporteDialog` e `PlanejarPorVeiculoDialog`.
- **Alertas de Conflito:** No perfil do veículo, se houver intercorrência aberta, o sistema destaca quantas **viagens futuras programadas** serão afetadas.

## 4. Auditoria e Segurança (RLS)
- **Rastreabilidade:** Gravamos `criado_por_user_id` na abertura e `encerrado_por_user_id` no encerramento da intercorrência.
- **Permissões:**
    - `Administrador` / `Logística`: Acesso total (CRUD).
    - `Marcação`: Apenas leitura do histórico (visualização).
