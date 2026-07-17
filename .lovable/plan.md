## Contexto

O pedido veio no template de "erro", mas é uma refatoração ampla da tela `/base`. Não há erro de código a corrigir — trata-se de reformular a apresentação, seleção e atribuição em lote. Antes de mexer em ~970 linhas de `src/routes/base.tsx`, preciso confirmar o plano.

## Auditoria rápida do que já existe

- `src/routes/base.tsx` (972 linhas): já agrupa por Município → Horário → Unidade, tem filtros, seleção múltipla e integração com `LoteTransporteDialog`.
- `src/components/LoteTransporteDialog.tsx` (287 linhas): modal de atribuição em lote com validação de capacidade e conflito.
- `src/lib/agendamentos.ts`: `getAcompanhantes`, `getQuantidadeAcompanhantes`, `getStatusIdentificacaoAcompanhantes` — fonte única de verdade.
- `src/lib/veiculos.ts`: `lugaresDeAgendamento` (= 1 + acompanhantes), `calcularOcupacao`, `detectarConflitoHorario`.

Tudo o que o spec pede já tem primitivas. O trabalho é UI + refino.

## Plano de execução (uma única entrega)

### Etapa 1 — Refactor visual de `src/routes/base.tsx`

1. Substituir cards grandes por lista compacta hierárquica: Município → Horário → Unidade → linha do paciente (uma linha por paciente).
2. Cabeçalhos de grupo com checkbox tri-state (unchecked / indeterminate / checked) e resumo: pacientes · passageiros · sem veículo · com veículo.
3. Ordenação estável: Volta Redonda → Barra Mansa → Rio de Janeiro → demais (alfabético); dentro de município: horário → unidade → nome.
4. Reaproveitar `lugaresDeAgendamento` e `getStatusIdentificacaoAcompanhantes` — sem criar nova lógica de contagem.
5. Linha do paciente exibe: nome (idade) · "N passageiros" · situação dos acompanhantes · veículo · motorista · status · ações (ícones).

### Etapa 2 — Resumo do dia e toggle de modo

1. Barra superior com KPIs: agendamentos · pacientes · acompanhantes · passageiros · sem veículo · com veículo · veículos · municípios.
2. Toggle `Lista compacta` / `Lista detalhada` (default compacta) via `useState` local.
3. Corrigir título/subtítulo e a string ambígua "2 de agendamentos".

### Etapa 3 — Filtros adicionais

1. `Situação do transporte`: Todos / Sem veículo / Com veículo / Sem motorista / Completo / Capacidade pendente / Acompanhante pendente.
2. `Quantidade de passageiros`: Todos / 1 / 2 / 3+.
3. Reordenar filtros existentes.

### Etapa 4 — Barra fixa e ação em lote

1. Barra fixa inferior aparece com ≥1 selecionado: contagens + botão `Definir transporte em lote`.
2. Reusar `LoteTransporteDialog` — se necessário, apenas incrementar copy (passageiros vs agendamentos). Sem alterar lógica de conflito/capacidade.
3. Ação opcional `Selecionar compatíveis` no cabeçalho de horário (mesmo município + horário próximo + sem veículo, limitado à capacidade padrão VAN=16).

### Etapa 5 — Verificação

1. `tsgo` para typecheck.
2. Checar no preview a nova apresentação com dados atuais (banco vazio → verificar estados vazios; mockar se necessário só na inspeção).

## Restrições respeitadas

- Não altera: DB, migrations, RLS, pacientes, veículos, motoristas, unidades, hemodiálise, PDFs, relatórios, importações, `atualizarAgendamento`, cálculo de ocupação.
- Alterações confinadas a `src/routes/base.tsx` e, se necessário, ajustes cosméticos em `src/components/LoteTransporteDialog.tsx` (copy).

## Perguntas antes de codar

1. Ordem prioritária dos municípios ("Volta Redonda → Barra Mansa → Rio de Janeiro → demais alfabético") — confirma esta lista fixa ou prefere alfabético puro?
2. `Selecionar compatíveis` — implementar já nesta rodada ou deixar para etapa seguinte (é o item mais heurístico)?
3. Posso considerar `LoteTransporteDialog` atual como suficiente (só ajustar copy "passageiros") ou você quer que eu adicione os campos "horário de saída / retorno / observação logística" nesta mesma rodada?

Sem essas confirmações eu adotaria: (1) ordem fixa como no spec, (2) implementar `Selecionar compatíveis`, (3) apenas ajustar copy do modal atual.