# Etapa 1 — bibliotecas de exportação sob demanda

## Resultado
Aplicada somente a alteração de carregamento de XLSX, jsPDF e AutoTable. Não houve alteração de banco, schema, migrations, índices, RLS, autenticação, permissões, consultas, cache de dados, regras operacionais, versões de dependências ou publicação.

## Alterações
- PDF: importações dinâmicas dentro das funções de geração; jsPDF e AutoTable carregados em paralelo.
- Excel: XLSX importado dentro das funções de exportação ou leitura de arquivo, nunca durante a abertura comum da tela.
- Formatação: `formatarDataBR` extraída para módulo sem dependências, mantendo o algoritmo original e reexportação compatível. Três testes automatizados aprovados.
- Bibliotecas já carregadas são reutilizadas pelo mecanismo nativo de módulos, sem alteração do cache das consultas.
- Os pequenos ajustes em módulos de pacientes/unidades/importação limitam-se ao carregamento de XLSX e passagem da mesma biblioteca aos leitores síncronos de datas; nenhuma consulta ou regra de importação foi alterada. Importações que gravam registros não foram executadas.

## Testes na prévia autenticada
| Teste | Resultado |
|---|---|
| Dashboard, Base de Dados, Novo Agendamento | Abertura confirmada antes e depois |
| Dashboard Excel e PDF analítico | Downloads efetivos |
| Folha de Saída individual | Download efetivo; 1 página antes/depois |
| Saídas em conjunto | Download efetivo; 24 páginas antes/depois |
| Relatório da Mesa PDF e Excel | Downloads efetivos, com viagens existentes de 30/11/2026 |
| Excel da Base de Dados | Download efetivo; conteúdo XML da planilha idêntico ao anterior |
| PDF de Diárias individual e conjunto | Downloads efetivos; apresentação conferida visualmente |
| Voucher existente | Abertura, acionamento da impressão e PDF pela impressão do navegador confirmados |
| Histórico PDF e Excel | Downloads efetivos para 30/11/2026, com 24 viagens existentes |
| Compilação automática | Último resultado: build OK |

Planilhas da Base e Dashboard comparadas com a versão anterior: XML idêntico, excluindo propriedades de geração. PDFs analítico e Folhas de Saída comparados: texto e quantidade de páginas preservados, ignorando a data/hora de emissão. Layout da Folha de Saída e Diária conferido visualmente. Mesa, Diárias e Histórico tiveram downloads confirmados após a alteração, mas não comparação binária contra arquivos anteriores.

Nenhum registro operacional foi criado, atualizado ou removido nos testes. A Diária foi selecionada com valor de R$ 100,00 apenas nas preferências locais do navegador descartável de teste. Voucher utiliza impressão nativa, não download próprio da aplicação; a função `window.print` foi interceptada para confirmar acionamento e o PDF foi capturado pelo navegador.

## Comparativo de desempenho e limitação
Medições com contextos autenticados novos e a mesma espera de 26 segundos, em cada tela:

| Tela | JavaScript transferido antes | Depois |
|---|---:|---:|
| Dashboard | 812.349 bytes / 5 recursos | 812.349 bytes / 5 recursos |
| Base | 812.349 bytes / 5 recursos | 812.349 bytes / 5 recursos |
| Novo | 812.349 bytes / 5 recursos | 812.349 bytes / 5 recursos |

A prévia instrumentada entrega um executor compartilhado e atualizações internas: essas medições NÃO demonstram ganho de transferência inicial e não permitem confirmar isolamento dos pacotes de produção. O código não mantém importações estáticas de execução de XLSX/jsPDF/AutoTable; referências estáticas restantes são exclusivamente de tipos. Não se afirma melhora de tempo total, porcentagem de ganho ou validação da versão publicada. A medição de rede do pacote final de produção permanece não verificada, pois não houve publicação autorizada.

A consulta de histórico de todo o mês não terminou na janela inicial de 30 segundos; o teste foi repetido com um único dia e passou. Não foi alterada a consulta para corrigir essa lentidão. Outras exportações de auditoria/importação, municipais e Hemodiálise receberam apenas o mesmo adiamento de biblioteca; não tiveram todos os cenários de interface exercitados nesta etapa.

## Riscos
A primeira exportação depende de baixar a biblioteca; pode levar mais tempo que exportações seguintes. Falha de rede nesse primeiro carregamento pode impedir o download. Os fluxos de leitura de arquivo mantêm seu tratamento existente de erro. Não foram acrescentadas funcionalidades ou refatoração geral de controles.

## Restauração
Ponto estável anterior: `b2aea25f00a9f1cd1b730f5f92b92530e844bcb8`, com cópia integral de código criada antes da primeira alteração em `/tmp/export-stage1-stable-b2aea25.tar.gz`. A cópia temporária pode desaparecer ao reiniciar o ambiente; o commit anterior é a referência durável.

Para restauração pontual, recuperar somente os arquivos listados abaixo na versão desse commit (`git restore --source=b2aea25f00a9f1cd1b730f5f92b92530e844bcb8 -- <arquivos existentes>`), remover os novos módulos `src/lib/carregarPDF.ts`, `src/lib/formatarData.ts` e o teste `tests/formatarData.test.ts`, revisar as diferenças e salvar um novo commit. Não restaurar banco nem reverter alterações posteriores sem revisão. Alternativamente, solicitar a restauração desta etapa pelo histórico do projeto. Não publicar a restauração sem autorização.

## Arquivos desta etapa
- `AGENTS.md`
- `roadmap.md`
- `src/components/ImportarAgendamentosDialog.tsx`
- `src/components/ImportarCepsDialog.tsx`
- `src/components/LimpezaDuplicidadesDialog.tsx`
- `src/components/SimulacaoCepsDialog.tsx`
- `src/lib/apoioLogisticoExport.ts`
- `src/lib/auditoriaDuplicidades.ts`
- `src/lib/backupDiagnostico.ts`
- `src/lib/carregarPDF.ts`
- `src/lib/diariasMotoristas.ts`
- `src/lib/exportarMarcacoes.ts`
- `src/lib/exportarPacientes.ts`
- `src/lib/exporters.ts`
- `src/lib/folhaDiaria.ts`
- `src/lib/folhaSaida.ts`
- `src/lib/formatarData.ts`
- `src/lib/historicoUtilizacao.ts`
- `src/lib/importarAgendamentos.ts`
- `src/lib/importarSusCpf.ts`
- `src/lib/pacientes.ts`
- `src/lib/relatorioDiarioViagens.ts`
- `src/lib/relatoriosHemodialise.ts`
- `src/lib/relatoriosMunicipais.ts`
- `src/lib/unidades.ts`
- `src/routes/index.tsx`
- `tests/formatarData.test.ts`
- `docs/desempenho/etapa-1.md`

## Execução
Padrão HOTFIX de escopo restrito. UI Architect: ajustes de carregamento, sem mudança visual. Code Auditor: revisão específica de importações e chamadas, nota 9/10. Testing Agent: roteiro seguro, testes e downloads. Demais áreas não necessárias; nenhuma publicação realizada.
