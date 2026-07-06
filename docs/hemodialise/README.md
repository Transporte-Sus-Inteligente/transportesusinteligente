# Módulo Hemodiálise — Manual Operacional

> **Escopo:** este módulo agenda o **transporte sanitário** de pacientes que fazem hemodiálise.
> **NÃO agenda a sessão clínica de hemodiálise.** A hemodiálise é definida pela clínica; nós apenas
> organizamos idas e voltas do paciente.

---

## 1. Perfis e permissões

| Perfil          | Programações | Gerar transportes | Agenda | Relatórios |
|-----------------|:------------:|:-----------------:|:------:|:----------:|
| Administrador   | ✅           | ✅                | ✅     | ✅         |
| Logística       | ✅           | ✅                | ✅     | ✅         |
| Marcação        | ✅           | ✅                | ✅¹    | ✅         |
| Atendente       | ❌           | ❌                | ❌     | ❌         |
| Auditor         | ❌ (perfil ainda não existe no enum `app_role`) | — | — | — |

¹ Pela política RLS de `agendamentos`, o perfil **Marcação** só enxerga transportes
que ele próprio criou. Se for necessário que Marcação enxergue tudo dentro da
Hemodiálise, será preciso uma política adicional específica.

---

## 2. Fluxo operacional

```
Programação (recorrência) ──► Gerar Transportes (por período) ──► Agenda Diária ──► Relatórios
```

### 2.1 Cadastrar programação
`Menu → Hemodiálise → Programações → Nova`

Informe: paciente, dias da semana, horário da hemodiálise, horário de saída/retorno,
município da clínica (Barra do Piraí, Valença, Vassouras ou Volta Redonda),
clínica, veículo (opcional) e motorista (opcional).

- Municípios permitidos são apenas os quatro acima (regra do módulo).
- Sem veículo → transportes serão gerados como "Aguardando logística".
- **Nunca excluir**: use *Inativar* (a programação vira histórico e para de gerar).
- Para retomar, use *Reativar*.

### 2.2 Gerar transportes
`Menu → Hemodiálise → Gerar Transportes`

1. Escolha o período (ex.: uma semana).
2. Filtre por município ou paciente se desejar.
3. **Pré-visualizar transportes** → o sistema mostra cada data:
   - **Pronto** — pode gerar
   - **Sem veículo** — gera, mas sem veículo (aguardando logística)
   - **Conflito de veículo** — gera sem veículo e registra o motivo em observações
   - **Já existe** — pulado (proteção contra duplicidade)
   - **Inativa / Fora de vigência** — não é gerado
4. Marque os itens desejados e clique **Gerar**.

Proteção de duplicidade: chave `(programacao_id, data, horário da sessão)`.
Rodar o gerador duas vezes seguidas nunca duplica transportes.

### 2.3 Agenda de transportes
`Menu → Hemodiálise → Agenda de Transportes`

- Modo **Diário** — cards agrupados por veículo/município/clínica/motorista.
- Modo **Semanal** — visão de contagem por dia.
- Ações por transporte: trocar veículo/motorista, ajustar horários, confirmar,
  marcar **Falta**, marcar **Sem contato**, cancelar.
- Alterações afetam somente aquele dia — **não modificam a programação recorrente**.
- Ocupação do veículo (pacientes + acompanhantes) é calculada em tempo real.

### 2.4 Alterar status
No card do transporte, use as ações rápidas:
- **Confirmar** → status `Confirmado`
- **Falta** → status `Falta`
- **Sem contato** → status `Sem contato`
- **Cancelar** → status `Cancelado` (some da agenda, permanece nos relatórios)

Cada mudança é registrada em `historico_alteracoes` com usuário e data/hora.

### 2.5 Relatórios
`Menu → Hemodiálise → Relatórios`

Filtros: período, município, clínica, paciente/CPF, veículo, motorista, status, dia da semana.
KPIs, gráficos, agrupamentos.
Exportação:
- **Excel** — 3 abas (Filtros, KPIs, Transportes).
- **PDF** — cabeçalho, KPIs em bloco e tabela em paisagem.

---

## 3. Isolamento do módulo

- Todo transporte gerado tem `tipo_transporte = 'hemodialise'`.
- Rotas municipais (`/municipal/*`) e intermunicipais (`/viagens`, `/novo`) filtram por outros tipos
  e **não exibem** registros de hemodiálise.
- Relatórios de hemodiálise leem apenas `tipo_transporte = 'hemodialise'`.
- Nenhum arquivo dos módulos municipais, intermunicipais, PDFs de viagem, prontuário,
  atendimento, profissionais, pacientes, motoristas ou veículos foi modificado por este módulo.

---

## 4. Segurança (RLS)

### `programacoes_hemodialise`
- **SELECT / INSERT / UPDATE**: `admin`, `logistica`, `marcacao`.
- Sem DELETE (soft delete via `ativo = false`).
- Sem acesso `anon`.

### `agendamentos` (com `tipo_transporte = 'hemodialise'`)
- Herda a mesma política do módulo geral:
  - `admin` / `logistica` — leem tudo.
  - `marcacao` — lê e edita apenas o que ele próprio criou.
- INSERT restrito a `admin` / `logistica` / `marcacao` aprovados.

### `historico_alteracoes`
- SELECT / INSERT liberados para todo usuário aprovado (`is_aprovado`).
- Somente inserção; nunca update/delete.

---

## 5. O que NÃO fazer

- ❌ Confundir "transporte de hemodiálise" com "agendamento de hemodiálise clínica".
- ❌ Excluir programação — sempre inativar.
- ❌ Editar a programação para "corrigir" um único dia — edite o transporte na agenda.
- ❌ Gerar transportes fora dos 4 municípios permitidos.
- ❌ Usar o módulo municipal / intermunicipal para cadastrar hemodiálise.
