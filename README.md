# Saúde Transporte Fácil

Crie um sistema web profissional para agendamento de transporte de pacientes da Secretaria Municipal de Saúde.

O sistema deve permitir cadastrar agendamentos de transporte para pacientes, registrando automaticamente cada agendamento em uma base de dados interna.

Campos obrigatórios:

- Nome do paciente

- CNS

- CPF

- Telefone

- Data da viagem

- Horário do procedimento

- Município de destino

- Unidade de destino

- Procedimento

- Unidade solicitante

- Necessita acompanhante: sim/não

- Nome do acompanhante

- Observações

- Status do agendamento: Agendado, Confirmado, Realizado, Faltou, Cancelado

Regras do sistema:

1. Ao clicar em “Salvar Agendamento”, o registro deve ser gravado automaticamente na base de dados.

2. Cada agendamento deve receber um ID único automático.

3. O sistema deve impedir duplicidade considerando CNS ou CPF + data da viagem + unidade de destino + horário.

4. Nenhum registro deve ser apagado definitivamente. Cancelamentos devem apenas alterar o status para “Cancelado”.

5. Toda alteração deve registrar data, hora e usuário responsável.

6. O sistema deve permitir editar agendamentos, mas mantendo histórico de alterações.

7. Deve haver filtros por data, paciente, município, unidade, procedimento e status.

8. Deve permitir exportar a base em Excel.

9. Deve permitir gerar relatório diário em PDF para impressão.

10. Deve ter visual moderno, limpo, responsivo e profissional.

Telas necessárias:

1. Dashboard inicial com cards:

- Total de pacientes transportados no dia

- Total por município

- Total por unidade

- Total de confirmados

- Total de cancelados

- Total de faltosos

2. Tela “Novo Agendamento”

Com formulário organizado e botão Salvar Agendamento.

3. Tela “Agenda Diária”

Lista agrupada por data, município, unidade e horário.

4. Tela “Base de Dados”

Tabela completa com todos os agendamentos registrados.

5. Tela “Relatório de Transporte”

Página limpa para impressão, agrupando pacientes por data, município e unidade.

Design:

- Visual institucional de Secretaria de Saúde

- Cores suaves

- Cards modernos

- Tabelas bem organizadas

- Botões claros

- Ícones simples

- Layout fácil para servidores públicos usarem

This project was built with [Lovable](https://lovable.dev).

**Live app**: https://transportesusinteligente.lovable.app

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/07366cca-6179-4800-81e2-40c6f3e66656).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
