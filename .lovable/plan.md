# Plano: Base de Pacientes e Agendamento Automatizado

Implementação incremental, sem apagar dados nem funcionalidades existentes.

## 1. Banco de dados (migration)

Nova tabela `pacientes` (base única de pacientes):

```text
pacientes
  id, nome, cpf (unique), cns (unique nullable),
  data_nascimento, telefone,
  cep, logradouro, numero, complemento, bairro, cidade, estado,
  comorbidades, observacoes,
  created_at, updated_at, criado_por_user_id
```

- Índices: `cpf`, `cns`, `nome` (trgm opcional p/ busca).
- RLS: SELECT/INSERT/UPDATE para admin, logistica, marcacao aprovados.
- GRANT para `authenticated` e `service_role`.
- Coluna opcional `paciente_id uuid` em `agendamentos` (FK lógica, nullable, para preservar registros antigos).

## 2. Camada de dados (`src/lib/pacientes.ts`)

- `listarPacientes(filtro)` — busca por nome / CPF / CNS (ilike).
- `buscarPaciente(termo)` — top 10 resultados.
- `obterPaciente(id)`.
- `upsertPaciente(input)` — usa CPF como chave, atualiza se existir.
- `importarPlanilha(file)` — lê XLSX, valida CPF/CNS, retorna `{ criados, atualizados, ignorados, erros: [{linha, motivo}] }`.
- `historicoPaciente(pacienteId)` — lista agendamentos vinculados (por `paciente_id` ou por CPF para legados).

Validação CPF reaproveitável em `src/lib/validacoes.ts`.

## 3. Tela "Base de Pacientes" (`src/routes/pacientes.tsx`)

- Listagem com busca, paginação simples.
- Botão "Novo Paciente" (modal com formulário).
- Botão "Importar Planilha" (upload .xlsx, exibe relatório).
- Botão "Modelo de Planilha" (download .xlsx com cabeçalhos).
- Ação por linha:
  - "Ver histórico" (drawer com agendamentos passados/futuros).
  - "Agendar" (vai para `/novo?paciente=<id>`).
  - "Agendar novamente" (clona último agendamento, abre `/novo` pré-preenchido).
- Visível para: admin, logistica, marcacao.
- Adicionar item no `NAV` em `AppShell.tsx`.

## 4. Agendamento Rápido (`src/routes/novo.tsx`)

Primeiro campo: **Buscar paciente** (combobox com debounce 250ms, mostra nome · CPF · CNS).

- Ao selecionar: preenche e bloqueia campos do paciente (nome, CPF, CNS, telefone, endereço, comorbidades).
- Botão "Editar dados do paciente" → desbloqueia + salva atualização no upsert.
- Botão "Cadastrar novo paciente" → modal inline; ao salvar, fica selecionado.
- Alerta visual quando já existe agendamento ativo para o mesmo paciente na mesma data.

### Múltiplas datas no mesmo agendamento

Bloco "Datas e horários" repetível:

```text
[ Data ] [ Horário ] [ Procedimento ] [ Local ] [ Cidade ] [ Acompanhantes ] [ Obs ] [ x ]
[ + Adicionar nova data/horário ]
```

- No submit: cria N linhas em `agendamentos`, todas com mesmo `paciente_id` e dados do paciente copiados (compatibilidade com colunas atuais).
- Marcação continua sem definir veículo/motorista/horário de saída.

## 5. Status estendido

Adicionar valores ao enum `agendamento_status`:
`Solicitado`, `Aguardando logistica`, `Veiculo definido`, `Confirmado` (manter `Agendado`, `Realizado`, `Faltou`, `Cancelado` por compatibilidade).

- Marcação cria com status `Aguardando logistica`.
- Logística passa para `Veiculo definido` ao atribuir veículo, `Confirmado` ao finalizar.

## 6. Painel "Agendamentos pendentes de logística"

Em `/base` (ou novo widget no Dashboard): filtro padrão `status = Aguardando logistica` para o perfil Logística.

## 7. Filtros rápidos em `/base` e `/agenda`

Adicionar filtros: data, cidade, procedimento, local, paciente, status, comorbidades (sim/não), com acompanhante (sim/não).

## 8. Indicadores e UX

- Badge "⚠ Comorbidade" destacado nas listas.
- Toast de alerta no `novo.tsx` quando paciente já tem viagem no mesmo dia.
- Validação anti-duplicidade na importação e no cadastro manual.

## 9. Permissões (sem mudar o que já existe)

| Ação | Admin | Logística | Marcação |
|---|---|---|---|
| Ver/CRUD Base de Pacientes | ✓ | ✓ | ✓ |
| Importar planilha | ✓ | ✓ | ✓ |
| Criar agendamento | ✓ | ✓ | ✓ |
| Editar veículo/motorista | ✓ | ✓ | — |
| Ver/editar nome+CPF acompanhantes | ✓ | ✓ | — (só quantidade) |
| Gerenciar usuários | ✓ | — | — |

## 10. Itens **fora deste escopo** (podem vir em segunda rodada se desejar)

- Agendamento em lote multi-paciente.
- Modelos de destino frequente com auto-preenchimento.
- Painel de produtividade com gráficos.
- Relatório diário automático por e-mail.

Posso já incluir esses depois, mas a primeira entrega foca em: Base de Pacientes + Importação + Busca + Múltiplas datas + Status + Permissões, que cobre o núcleo do pedido.

## Ordem de execução

1. Migration (tabela `pacientes`, coluna `paciente_id`, status novos, grants, RLS).
2. `src/lib/pacientes.ts` + validação CPF.
3. Tela `/pacientes` (lista, modal, importação, modelo, histórico).
4. Item no menu (`AppShell`).
5. Reescrita do `/novo` com busca + múltiplas datas.
6. Ajuste de status default + painel "pendentes de logística" em `/base`.
7. Filtros e badge de comorbidade.

Confirma para eu seguir?
