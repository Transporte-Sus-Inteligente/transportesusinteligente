import { supabase } from "@/integrations/supabase/client";
import type { Paciente } from "@/lib/pacientes";

const PAGE_SIZE = 1000;

/** Contagem real (COUNT exato) da tabela pacientes — não sofre limite de 1.000. */
export async function contarPacientes(): Promise<number> {
  const { count, error } = await supabase
    .from("pacientes")
    .select("id", { count: "exact", head: true });
  if (error) throw error;
  return count ?? 0;
}

/** Busca TODOS os pacientes com paginação explícita por .range(). Somente leitura. */
export async function buscarTodosPacientes(
  onProgress?: (carregados: number, total: number) => void,
): Promise<Paciente[]> {
  const total = await contarPacientes();
  const out: Paciente[] = [];
  if (total === 0) return out;

  for (let from = 0; from < total; from += PAGE_SIZE) {
    const { data, error } = await supabase
      .from("pacientes")
      .select("*")
      .order("nome", { ascending: true })
      .order("id", { ascending: true })
      .range(from, from + PAGE_SIZE - 1);
    if (error) throw error;
    if (!data || data.length === 0) break;
    out.push(...(data as Paciente[]));
    onProgress?.(out.length, total);
  }
  return out;
}

function txt(v: unknown): string {
  if (v == null) return "";
  return String(v).trim();
}

function soDigitos(v: unknown): string {
  return txt(v).replace(/\D/g, "");
}

function cepTexto(v: unknown): string {
  const d = soDigitos(v);
  if (d.length !== 8) return d;
  return `${d.slice(0, 5)}-${d.slice(5)}`;
}

function dataBR(v: unknown): string {
  const s = txt(v);
  if (!s) return "";
  const d = new Date(s.length <= 10 ? `${s}T00:00:00` : s);
  if (Number.isNaN(d.getTime())) return s;
  const dd = String(d.getDate()).padStart(2, "0");
  const mm = String(d.getMonth() + 1).padStart(2, "0");
  return `${dd}/${mm}/${d.getFullYear()}`;
}

const COLUNAS: { header: string; width: number; wrap?: boolean; get: (p: Paciente) => string }[] = [
  { header: "ID do paciente", width: 38, get: (p) => txt(p.id) },
  { header: "Nome", width: 34, get: (p) => txt(p.nome) },
  { header: "CPF", width: 16, get: (p) => soDigitos(p.cpf) },
  { header: "Cartão SUS (CNS)", width: 20, get: (p) => soDigitos(p.cns) },
  { header: "Telefone", width: 20, get: (p) => txt(p.telefone) },
  { header: "Data de nascimento", width: 16, get: (p) => dataBR(p.data_nascimento) },
  { header: "CEP", width: 12, get: (p) => cepTexto(p.cep) },
  { header: "Logradouro", width: 34, wrap: true, get: (p) => txt(p.logradouro) },
  { header: "Número", width: 10, get: (p) => txt(p.numero) },
  { header: "Complemento", width: 20, wrap: true, get: (p) => txt(p.complemento) },
  { header: "Bairro", width: 22, get: (p) => txt(p.bairro) },
  { header: "Cidade / Município", width: 22, get: (p) => txt(p.cidade) },
  { header: "UF", width: 6, get: (p) => txt(p.estado) },
  { header: "Comorbidades", width: 36, wrap: true, get: (p) => txt(p.comorbidades) },
  { header: "Observações", width: 32, wrap: true, get: (p) => txt(p.observacoes) },
  { header: "Data de criação", width: 16, get: (p) => dataBR(p.created_at) },
  { header: "Última atualização", width: 18, get: (p) => dataBR(p.updated_at) },
];

export type ResultadoExportacaoPacientes = {
  totalBanco: number;
  totalExportado: number;
  arquivo: string;
};

/**
 * Exporta 100% da tabela pacientes em Excel (abas Pacientes e Resumo).
 * Operação estritamente de leitura.
 */
export async function exportarTodosPacientesExcel(
  onProgress?: (carregados: number, total: number) => void,
): Promise<ResultadoExportacaoPacientes> {
  const XLSX = await import("xlsx");
  const totalBanco = await contarPacientes();
  const pacientes = await buscarTodosPacientes(onProgress);

  if (pacientes.length !== totalBanco) {
    throw new Error(
      `Exportação incompleta: ${pacientes.length} de ${totalBanco} pacientes carregados. Tente novamente.`,
    );
  }

  const lista = [...pacientes].sort((a, b) => {
    const n = (a.nome ?? "").localeCompare(b.nome ?? "", "pt-BR", { sensitivity: "base" });
    if (n !== 0) return n;
    const c = soDigitos(a.cpf).localeCompare(soDigitos(b.cpf));
    return c !== 0 ? c : a.id.localeCompare(b.id);
  });

  const aoa = [COLUNAS.map((c) => c.header), ...lista.map((p) => COLUNAS.map((c) => c.get(p)))];
  const ws = XLSX.utils.aoa_to_sheet(aoa);

  // Todas as células como TEXTO (protege CPF, CNS e CEP de notação científica/zeros perdidos)
  for (let r = 0; r < aoa.length; r++) {
    for (let c = 0; c < COLUNAS.length; c++) {
      const ref = XLSX.utils.encode_cell({ r, c });
      const cell = ws[ref];
      if (!cell) continue;
      cell.t = "s";
      cell.z = "@";
      cell.s = {
        alignment: { wrapText: !!COLUNAS[c].wrap, vertical: "center" },
        font: r === 0 ? { bold: true } : undefined,
      };
    }
  }
  ws["!cols"] = COLUNAS.map((c) => ({ wch: c.width }));
  ws["!rows"] = [{ hpt: 20 }];
  ws["!autofilter"] = {
    ref: XLSX.utils.encode_range({
      s: { r: 0, c: 0 },
      e: { r: Math.max(aoa.length - 1, 1), c: COLUNAS.length - 1 },
    }),
  };
  ws["!freeze"] = "A2";
  (ws as Record<string, unknown>)["!panes"] = [{ ySplit: 1, topLeftCell: "A2", activePane: "bottomLeft", state: "frozen" }];

  const comCpf = lista.filter((p) => soDigitos(p.cpf).length === 11).length;
  const cpfsUnicos = new Set(lista.map((p) => soDigitos(p.cpf)).filter((v) => v.length === 11)).size;
  const comCns = lista.filter((p) => soDigitos(p.cns).length > 0).length;
  const comCep = lista.filter((p) => soDigitos(p.cep).length === 8).length;
  const comBairro = lista.filter((p) => txt(p.bairro).length > 0).length;

  const resumo = [
    ["Indicador", "Valor"],
    ["Total de pacientes cadastrados", String(totalBanco)],
    ["Pacientes com CPF", String(comCpf)],
    ["Pacientes sem CPF", String(totalBanco - comCpf)],
    ["CPFs únicos", String(cpfsUnicos)],
    ["Pacientes com CNS", String(comCns)],
    ["Pacientes sem CNS", String(totalBanco - comCns)],
    ["Pacientes com CEP", String(comCep)],
    ["Pacientes sem CEP", String(totalBanco - comCep)],
    ["Pacientes com bairro", String(comBairro)],
    ["Pacientes sem bairro", String(totalBanco - comBairro)],
    ["Gerado em", new Date().toLocaleString("pt-BR")],
  ];
  const wsResumo = XLSX.utils.aoa_to_sheet(resumo);
  wsResumo["!cols"] = [{ wch: 36 }, { wch: 18 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Pacientes");
  XLSX.utils.book_append_sheet(wb, wsResumo, "Resumo");

  const hoje = new Date();
  const arquivo = `Todos_os_Pacientes_${String(hoje.getDate()).padStart(2, "0")}-${String(
    hoje.getMonth() + 1,
  ).padStart(2, "0")}-${hoje.getFullYear()}.xlsx`;
  XLSX.writeFile(wb, arquivo);

  return { totalBanco, totalExportado: lista.length, arquivo };
}
