# Plano de Implementação

Mudança grande em 4 frentes: **autenticação + perfis**, **veículos (novos tipos + conflito de horário)**, **comorbidades** e **planilha de viagem completa**. Nada existente será apagado — apenas estendido.

---

## 1. Autenticação e perfis (RBAC)

### Banco
- Habilitar Lovable Cloud Auth (email/senha + Google).
- Criar enum `app_role`: `admin`, `logistica`, `marcacao`.
- Criar enum `access_status`: `pendente`, `aprovado`, `negado`.
- Tabela `profiles` (user_id, nome, email, setor, status, aprovado_por, aprovado_em).
- Tabela `user_roles` (user_id, role) — separada, conforme padrão de segurança.
- Função `has_role(_user_id, _role)` security definer.
- Trigger `handle_new_user` cria `profiles` com `status='pendente'` no signup.
- Seed: ao Thadeu (`thadeupedroso@gmail.com`) fazer signup → trigger detecta e marca `aprovado` + role `admin` automaticamente.
- RLS em `profiles` / `user_roles` / `agendamentos` / `veiculos` (admin vê tudo; demais conforme escopo).
- Tabela `access_log` (user_id, acao, entidade, created_at) para histórico.

### Frontend
- `/login` e `/signup` (com Google).
- `/pendente` — tela exibida quando `status='pendente'`.
- `/admin/usuarios` — só admin: lista, aprova/nega, define setor, ativa/desativa, exclui.
- Layout `_authenticated` com guarda de sessão; sub-guardas por role.
- Sidebar filtrada por role:
  - **admin**: tudo + Usuários.
  - **logistica**: Dashboard, Agenda, Veículos, Base, Relatório (sem Usuários).
  - **marcacao**: Novo Agendamento, Agenda (visão simplificada — sem motorista/veículo), Base (somente leitura dos próprios pacientes).
- No formulário `/novo`: campos de veículo/motorista/horário de saída só aparecem para `admin`/`logistica`.
- Header exibe nome + setor do usuário logado.

---

## 2. Veículos — novos tipos e controle de horário

### Banco
- Ampliar enum/lista de tipos: `VAN` (16), `CARRO_PASSEIO` (4), `AMBULANCIA`, `ONIBUS` (44), `MICRO_ONIBUS` (24), `CARRO_ASSISTENCIA` (4), `CARRO_SUBSTITUTO` (4).
- Adicionar em `agendamentos`: `horario_retorno_previsto time`.
- Função de validação `check_conflito_veiculo(veiculo_id, data, saida, retorno, agendamento_id)` evita sobreposição.

### Frontend (`/veiculos`, `/novo`, `/base`)
- Cadastro de veículo passa a aceitar todos os tipos; capacidades padrão atualizadas.
- No agendamento: campos **horário de saída** e **horário de retorno previsto**.
- Ao escolher veículo+data+horários, validar:
  - capacidade restante (já existe);
  - **conflito de janela de horário** com outros agendamentos do mesmo veículo no mesmo dia.
- Aviso claro: "VEÍCULO LOTADO" ou "CONFLITO DE HORÁRIO — veículo em uso entre X e Y".
- Página `/veiculos` lista as **viagens do dia** por veículo, com vagas restantes por janela.

---

## 3. Comorbidades

### Banco
- Adicionar `comorbidades text` em `agendamentos`.
- Adicionar `necessidade_especial boolean default false`.

### Frontend
- Campo "Comorbidades" no `/novo` e `/base` (textarea) + checkbox "Necessidade especial de transporte".
- Filtro "Apenas com comorbidades" na Agenda e no Relatório.
- Card no Dashboard: "Pacientes com comorbidades hoje".

---

## 4. Planilha de viagem (Excel)

Atualizar `src/lib/exporters.ts`:
- Nova função `exportarPlanilhaViagem(data, veiculoId)` gera um Excel por veículo/dia com layout para impressão:
  - **Cabeçalho**: data, horário saída, veículo, placa, motorista, tipo, total passageiros, capacidade, vagas restantes, cidade e local de atendimento.
  - **Tabela de pacientes**: nome, CPF, endereço, bairro, telefone, procedimento, horário, local, cidade, qtd acompanhantes, comorbidades.
  - **Bloco de acompanhantes manual** (3 linhas com nome + CPF em branco para preencher).
  - **Rodapé**: observações, assinatura do motorista, assinatura do Responsável pela Divisão de Veículos.
- Botão "Planilha de viagem" em `/veiculos` (por veículo do dia) e em `/relatorio`.

---

## Detalhes técnicos

- Roles via `has_role(auth.uid(), 'admin')` em todas as policies (evita recursão).
- Trigger de signup detecta email do Thadeu e auto-aprova como admin.
- Marcação **não** vê colunas `veiculo_id`, `motorista_nome`, `horario_saida`, `horario_retorno_previsto` no UI (mas elas existem; policy permite leitura para próprio criador e role apropriado).
- Conflito de horário: implementado em função SQL + revalidado no client antes do insert/update para feedback imediato.
- Histórico de acessos: registrar login/aprovação/negação em `access_log`.
- Sem quebrar dados existentes: todas as colunas novas são nullable; agendamentos antigos continuam funcionando.

---

## Ordem de execução
1. Migração SQL (auth, roles, profiles, novas colunas, validação de conflito).
2. Páginas de login/signup/pendente + guards.
3. Página admin de gestão de usuários.
4. Filtro de sidebar e formulários por role.
5. Novos tipos de veículo + horário de retorno + validação de conflito.
6. Campo comorbidades.
7. Nova planilha de viagem em Excel.
