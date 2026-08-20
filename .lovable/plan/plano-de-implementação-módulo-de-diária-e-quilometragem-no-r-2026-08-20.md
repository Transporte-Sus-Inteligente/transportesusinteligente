# Plano de Implementação — Módulo de Diária e Quilometragem no Relatório por Viagem

O objetivo é mover o registro e consulta de diárias para a tela de "Relatórios por Viagem", centralizando a gestão operacional e financeira em um único local, além de aprimorar o cadastro de motoristas com o campo de matrícula e refinar a geração de PDFs.

## 1. Mover o Registro da Diária para “Relatórios por Viagem”

### Tela: `src/routes/viagens.index.tsx`
- **Adicionar seção de Diária no cartão da viagem:**
    - Exibir status: "Diária: Não informada" (com botão Registrar), "Diária: Não" (com botão Editar) ou "Diária: Sim — R$ XXX,XX" (com botão Editar e Gerar documentos).
- **Implementar lógica de exibição discreta:**
    - Manter o layout limpo seguindo o padrão de 3 colunas ou linhas informativas.

## 2. Modal de Registro/Edição de Diária e KM

### Novo Componente: `src/components/RegistroDiariaViagemDialog.tsx`
- **Informações Somente Leitura:** Data, Motorista, Matrícula, Veículo, Placa, Destino, Saída, Retorno.
- **Campos Editáveis:**
    - `possui_diaria` (Sim/Não).
    - `valor_diaria` (Monetário R$).
    - `km_inicial` e `km_final` (Numéricos, opcionais, aceitam nulo).
- **Cálculo Automático:** Exibir `KM percorrido = KM final - KM inicial` quando ambos preenchidos.
- **Validação:** KM final >= KM inicial.

## 3. Matrícula no Cadastro do Motorista

### Arquivos: `src/lib/motoristas.ts`, `src/routes/motoristas.tsx`, `src/integrations/supabase/types.ts`
- **Schema:** A coluna `matricula` (text) já existe na tabela `motoristas`.
- **UI:** Adicionar campo "Matrícula" no `MotoristaDialog` em `src/routes/motoristas.tsx`.
- **Lib:** Atualizar `criarMotorista` e `atualizarMotorista` para persistir o campo.

## 4. Refinamento de PDF (jsPDF)

### Arquivos: `src/lib/folhaDiaria.ts`, `src/lib/folhaSaida.ts`
- **Dados do Motorista:** Buscar matrícula e nome dinamicamente do cadastro.
- **Campos Vazios:** Se KM inicial/final forem nulos, imprimir linha em branco (_____), nunca "0" ou "0 km".
- **Geração Conjunta:** O botão "Gerar documentos" no cartão de viagem deve:
    - Se sem diária: Gerar apenas Folha de Saída.
    - Se com diária: Concatenar Saída + Diária.

## 5. Ajustes na `/base` e Remoção de Redundância

### Arquivo: `src/routes/base.tsx`
- Remover o botão de registro de diária em lote das ações principais.
- Manter o botão apenas em `Relatórios por Viagem` para evitar fluxo duplo.

---

### Detalhes Técnicos (Desenvolvedor)

- **Server Function:** Reutilizar `atualizarDiariaViagem` em `src/lib/diaria.functions.ts` (já suporta KM e histórico).
- **Banco de Dados:** Utilizar `NULL` para KMs não informados.
- **Histórico:** Garantir que o `usuario_responsavel` seja capturado corretamente via `useAuth`.
- **PDF Width:** Manter 281mm úteis em A4 Paisagem.
- **Matrícula no Join:** Garantir que `agruparViagens` em `src/lib/viagens.ts` e as buscas em `viagens.index.tsx` incluam a matrícula do motorista via join/relação.
