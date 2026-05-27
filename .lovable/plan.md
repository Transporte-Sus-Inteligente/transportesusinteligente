# Plano: Módulo de Veículos com Controle de Lotação

## 1. Banco de dados (migration)

**Nova tabela `veiculos`:**
- `id` (uuid)
- `tipo` (enum: `VAN` | `CARRO_PASSEIO`)
- `nome` (texto — identificação)
- `placa` (texto, único)
- `motorista_nome` (texto)
- `motorista_telefone` (texto)
- `capacidade` (int — preenchido automaticamente: VAN=16, CARRO=4)
- `ativo` (boolean, default true)
- `created_at`, `updated_at`

RLS pública (mesmo padrão das tabelas existentes), GRANTs para anon/authenticated/service_role.

**Alteração em `agendamentos`:**
- Adicionar coluna `veiculo_id uuid` (FK lógica para `veiculos.id`, nullable — preserva agendamentos antigos).
- Manter campos antigos (`veiculo`, `veiculo_placa`, `motorista_nome`, `motorista_telefone`) por compatibilidade — quando `veiculo_id` for selecionado, esses campos são auto-preenchidos a partir do veículo.

## 2. Backend helpers

`src/lib/veiculos.ts`:
- Tipos `Veiculo`, `TipoVeiculo`, `CAPACIDADE_POR_TIPO = { VAN: 16, CARRO_PASSEIO: 4 }`
- CRUD: `listarVeiculos`, `criarVeiculo`, `atualizarVeiculo`, `alternarAtivo`
- `calcularOcupacao(agendamentos, veiculoId)` → `{ capacidade, ocupados, restantes, lotado, alerta }`
  - Cada agendamento ativo (não cancelado) no veículo = 1 + nº acompanhantes
- `verificarCapacidadeAntesDeSalvar(veiculoId, data, novoTotal)` lança erro se excede

## 3. Rotas / UI

**Nova rota `/veiculos`** (`src/routes/veiculos.tsx`):
- Lista em tabela: tipo, nome, placa, motorista, telefone, capacidade, status (ativo/inativo)
- Botão "Novo veículo" → modal com formulário (tipo via Select → capacidade auto)
- Editar / desativar inline

**Sidebar (`AppShell`):** adicionar item "Veículos" com ícone `Truck` (renomear o existente se necessário).

**Agendamento (`/novo` e modal de edição em `/base`):**
- Substituir os campos manuais de veículo/motorista por um `<Select>` de veículos ativos
- Ao selecionar, exibir card "Ocupação do veículo na data X": `barra de progresso · Ocupados Y / Z · Restantes N`
- Validar no submit:
  - Se `ocupados + (1 + acompanhantes) > capacidade` → bloqueia salvar com toast "VEÍCULO LOTADO — selecione outro veículo"
  - Se restantes ≤ 5 → badge amarelo "ATENÇÃO: poucas vagas disponíveis"
- Auto-preencher `motorista_nome`, `motorista_telefone`, `veiculo`, `veiculo_placa` a partir do veículo selecionado (mantém compatibilidade de relatórios)

**Agenda (`/agenda`):**
- Nova visualização agrupada por veículo (toggle "Por veículo" / "Por unidade"):
  - Card por veículo com: nome, tipo, placa, motorista, capacidade, ocupados, restantes (badge colorido), lista de pacientes com nº acompanhantes, total de passageiros
  - Card de "Sem veículo atribuído" para agendamentos sem `veiculo_id`
- Filtros adicionais: motorista, tipo de veículo, veículos lotados, veículos com vagas (além dos filtros de data já existentes)

## 4. Relatórios

**Excel (`exportarExcel`):** adicionar colunas Veículo, Placa, Motorista, Total passageiros (paciente + acomp.), Capacidade, Vagas restantes (calculado por veículo+data).

**PDF (`gerarRelatorioPDF`):** seção adicional "Veículos do dia" listando cada veículo com ocupação e lista de pacientes vinculados.

## 5. Voucher

Sem mudanças visuais — apenas garantir que os dados de veículo/motorista (já vindos via auto-preenchimento) continuam exibidos.

## Detalhes técnicos

```text
CAPACIDADE_POR_TIPO = { VAN: 16, CARRO_PASSEIO: 4 }

ocupados(veiculo, data) = Σ (1 + nAcomp) para todo agendamento
                           onde veiculo_id = veiculo.id
                             e data_viagem = data
                             e status ≠ 'Cancelado'

alerta = restantes === 0 ? 'LOTADO'
       : restantes <= 5  ? 'POUCAS_VAGAS'
       :                   'OK'
```

Ordem de execução: (1) migration → aprovação → (2) helpers + rota /veiculos + sidebar → (3) integração em /novo e /base → (4) /agenda + relatórios.