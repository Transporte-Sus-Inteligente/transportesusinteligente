import { normalizarCEP } from "./cep";

export type EnderecoReferenciaMinimo = {
  cep: string | null;
  logradouro: string | null;
  bairro: string | null;
  municipio: string | null;
  uf: string | null;
};

export function normalizarString(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[.,-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\bR\b/g, "RUA")
    .replace(/\bAV\b/g, "AVENIDA")
    .replace(/\bEST\b/g, "ESTRADA")
    .replace(/\bTRAV\b/g, "TRAVESSA")
    .replace(/\bPC\b/g, "PRACA");
}

export function extrairPartesEndereco(logradouro: string) {
  // Regex simplificada para separar logradouro de número/complemento
  // Ex: "Rua das Roseiras, 123" -> { nome: "RUA DAS ROSEIRAS", numero: "123" }
  const match = logradouro.match(/^(.+?)(?:,\s*(\d+))?(?:,\s*(.+))?$/);
  if (!match) return { nome: normalizarString(logradouro), numero: "", complemento: "" };
  return {
    nome: normalizarString(match[1]),
    numero: match[2] || "",
    complemento: match[3] || ""
  };
}

export function ehCorrespondenciaSegura(
  paciente: { logradouro: string | null; bairro: string | null; cidade: string | null; estado: string | null },
  ref: { logradouro: string | null; bairro: string | null; municipio: string | null; uf: string | null }
): boolean {
  if (!ref.logradouro || !ref.municipio) return false;
  
  const pRua = normalizarString(paciente.logradouro || "");
  const rRua = normalizarString(ref.logradouro || "");
  const pMun = normalizarString(paciente.cidade || "");
  const rMun = normalizarString(ref.municipio || "");
  
  return pRua === rRua && pMun === rMun;
}

function distanciaLevenshtein(a: string, b: string): number {
  if (a === b) return 0;
  if (a.length === 0) return b.length;
  if (b.length === 0) return a.length;

  const anterior = Array.from({ length: b.length + 1 }, (_, i) => i);
  const atual = Array.from({ length: b.length + 1 }, () => 0);

  for (let i = 1; i <= a.length; i++) {
    atual[0] = i;
    for (let j = 1; j <= b.length; j++) {
      const custo = a[i - 1] === b[j - 1] ? 0 : 1;
      atual[j] = Math.min(
        atual[j - 1] + 1,
        anterior[j] + 1,
        anterior[j - 1] + custo,
      );
    }
    for (let j = 0; j <= b.length; j++) anterior[j] = atual[j];
  }

  return anterior[b.length];
}

function tokensLogradouro(v: string): string[] {
  const ignorar = new Set(["RUA", "AVENIDA", "ESTRADA", "TRAVESSA", "PRACA", "DE", "DA", "DO", "DAS", "DOS"]);
  return normalizarString(v)
    .split(" ")
    .filter((token) => token.length >= 3 && !ignorar.has(token));
}

export function pontuarLogradouroBusca(termoBusca: string, logradouroReferencia?: string | null): number {
  if (!logradouroReferencia?.trim()) return 0;

  const busca = normalizarString(termoBusca);
  const referencia = normalizarString(logradouroReferencia);
  if (!busca || !referencia) return 0;
  if (busca === referencia) return 100;
  if (referencia.includes(busca) || busca.includes(referencia)) return 92;

  const dist = distanciaLevenshtein(busca, referencia);
  const maior = Math.max(busca.length, referencia.length, 1);
  const similaridadeTexto = Math.max(0, 1 - dist / maior);

  const buscaTokens = tokensLogradouro(busca);
  const refTokens = new Set(tokensLogradouro(referencia));
  if (buscaTokens.length === 0 || refTokens.size === 0) return Math.round(similaridadeTexto * 80);

  const encontrados = buscaTokens.filter((token) => {
    if (refTokens.has(token)) return true;
    return Array.from(refTokens).some((refToken) => distanciaLevenshtein(token, refToken) <= 2);
  }).length;
  const coberturaTokens = encontrados / buscaTokens.length;

  return Math.round((similaridadeTexto * 55 + coberturaTokens * 45) * 100) / 100;
}

export function ordenarLogradourosPorSimilaridade<T extends EnderecoReferenciaMinimo>(
  termoBusca: string,
  referencias: T[],
): T[] {
  return referencias
    .map((ref) => ({ ref, score: pontuarLogradouroBusca(termoBusca, ref.logradouro) }))
    .filter((item) => item.score >= 72)
    .sort((a, b) => b.score - a.score || String(a.ref.logradouro ?? "").localeCompare(String(b.ref.logradouro ?? "")))
    .map((item) => item.ref);
}
