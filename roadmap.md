# Relatórios por Viagem — otimização pontual

- [x] Preservar versão df7dc328c208666fb3e6205222ec7b94f5b2065c (/tmp/viagens-estavel-df7dc32.tar) e medir /viagens com data real e documentos.
- [x] Restringir somente leitura principal ao dia/intermunicipal e agrupar pacientes em lote local, preservando leitores de segurança e Mesa.
- [x] Comparar agrupamentos/vagas em duas datas e documentos: tela idêntica, Folhas individual/conjunto 1/24 páginas e conteúdo igual exceto emissão; Mesa PDF/Excel iguais. 10 testes aprovados. 26,83 s → 4,50 s; 8.628 → 145 registros (amanhã + data selecionada); 24 → 1 consultas de pacientes. Sem gravações ou publicação; salvamentos não validados em ambiente isolado. Upload termina incompleto.

# Etapa 3 — consulta diária da Base

- [x] Corrigir exclusivamente o escopo da Base para intermunicipal (inclusive edição histórica); equivalência com leitor original, indicadores/seleção, ocupação e conflitos em tipos mistos confirmada; disponibilidade preservada (13 testes aprovados). Abertura: 5,68 s; consulta real limitada a 30/11/2026 e intermunicipal, sem gravações ou publicação.

- [x] Preservar versão estável e medir a Base antes da alteração (457a30a7c2fa0317cac79bd4d7a132698b917bcf; arquivo em /tmp/etapa3-estavel-457a30a.tar).
- [x] Reutilizar leitor por período somente na Base, histórico sob demanda e exportação independente; corrigir a ampliação indevida de tipos na tarefa acima.
- [x] Comparar desempenho, abas, filtros, seleção, datas e Excel: 21,22 s → 6,13 s; 8.618 → 76 registros; Excel idêntico. Não gravar registros reais nem publicar. Alocação/retirada verificadas somente em teste simulado, sem ambiente isolado disponível; calendário de datas já falhava antes e permaneceu fora do escopo.

# Etapa 2 — consultas por período

- [x] Preservar versão estável separada e medir somente Dashboard e Diárias.
- [x] Filtrar Dashboard no banco e confirmar indicadores, períodos e documentos equivalentes (dia e mês).
- [x] Após equivalência do Dashboard, aplicar e validar Diárias: datas, preferências e PDFs equivalentes.
- [x] Entregar comparação objetiva, limitações e arquivos; não publicar. Restauração: ac37c789e70ec61f3902ba324980da593aaca620.

# Etapa 1 — carregamento sob demanda das exportações

- [x] Registrar versão estável e medir carregamento anterior sem alterar dados.
- [x] Adiar apenas XLSX, jsPDF e AutoTable e separar a formatação de datas.
- [x] Verificar aberturas e downloads na prévia e comparar documentos; transferência inicial não mudou na prévia instrumentada.
- [x] Entregar relatório e procedimento de restauração, sem publicação automática.

# Hotfix de registro de retorno

- [x] Diagnosticar a falha da ocorrência aberta do ONIX D81, sem alterar estrutura ou permissões.
- [x] Corrigir somente a ação de retorno e testar as regras afetadas (5 testes aprovados).
- [x] Validar salvamento, reabertura, permanência após F5 e disponibilidade na tela (retorno em 06/11/2026 às 14:52).
- [x] Conferir os erros de compilação e encerrar (build OK).
