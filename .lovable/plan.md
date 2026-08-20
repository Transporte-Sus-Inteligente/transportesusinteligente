# Plano de Auditoria e Validação — Módulo de Folha de Diária

Este plano visa realizar a auditoria completa do fluxo de diárias, garantindo a integridade dos dados, a consistência entre viagens e pacientes, e a conformidade dos documentos gerados.

## 1. Auditoria da Arquitetura de Dados (Conceito de Viagem)
A estrutura atual armazena `possui_diaria` e `valor_diaria` diretamente na tabela `agendamentos`. 
- **Conclusão Técnica:** A diária é uma entidade atrelada à **viagem** (combinação de data, veículo, motorista e horários). Replicar esses dados em cada agendamento gera redundância e risco de inconsistência (ex: pacientes da mesma viagem com valores diferentes).
- **Impacto:** Para garantir integridade, a atualização deve ser SEMPRE em lote por "chave de viagem". O sistema atual já utiliza a `ViagemKey` para agrupar, mas a persistência no banco ainda é granular. 
- **Ação:** Manteremos a estrutura atual por enquanto (conforme solicitado), mas reforçaremos a Server Function `atualizarDiariaViagem` para garantir que a atualização ocorra para todos os membros da viagem identificada.

## 2. Validação Funcional (Motorista e Veículo)
- **Motorista:** A folha de diária deve extrair `nome`, `matrícula` e `função` do motorista vinculado. A migração já adicionou `matricula` em `motoristas`. Validaremos a busca via *join* em `listarAgendamentosPorTipo`.
- **Veículo:** Validar o campo `oficial` (booleano) e a placa. Se não for oficial, o documento deve refletir "TERCEIRIZADO" ou similar sem falhar na ausência de placa.

## 3. Validação do Valor e Alteração em Lote
- **Valor:** Validar que o sistema aceite apenas valores numéricos positivos quando `possui_diaria = true`.
- **Lote:** O botão "Diária" na `/base` deve atuar apenas sobre a viagem selecionada. Implementaremos um modal de confirmação claro: *“Esta alteração será aplicada à viagem de [data], motorista [nome], veículo [placa], envolvendo X pacientes.”*

## 4. Auditoria do PDF (Folha de Diária e Saída)
- **Layout:** Garantir A4 Paisagem com 281mm úteis.
- **Campos:** Incluir KM Inicial/Final (manual), horários, origens/destinos e campos de assinatura.
- **Geração Conjunta:** Implementar a lógica: se a viagem possui diária, o PDF gerado terá a Página 1 (Folha de Saída) e a Página 2 (Folha de Diária).

## 5. Implementação de Quilometragem
- Adicionar colunas `km_inicial` e `km_final` na migração para persistência, não apenas no PDF.
- Registrar quem informou e quando.

## 6. Auditoria e Histórico
- Garantir que toda alteração (inclusão/remoção/valor) seja registrada na tabela `historico_alteracoes` com o detalhamento do valor anterior e novo.

## Detalhes Técnicos
- **Frontend:** Atualização do `FolhaDiariaPreviewDialog.tsx` e lógica de concatenação de PDF.
- **Backend (Server Functions):** Refatoração de `atualizarDiariaViagem` para incluir auditoria detalhada e persistência de KM.
- **SQL:** Nova migração para campos de quilometragem.
- **PDF (jsPDF):** Ajustes finos de margens para evitar cortes em impressoras comuns.

## Testes Obrigatórios
Execução dos cenários A a H descritos no prompt, validando banco, interface e PDF.
