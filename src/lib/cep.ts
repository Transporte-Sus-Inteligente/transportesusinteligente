/** Normaliza CEP: retorna somente dígitos, no máximo 8 caracteres. */
export function normalizarCEP(v?: string | null): string {
  return String(v ?? "").replace(/\D/g, "").slice(0, 8);
}

/** Formata CEP no padrão 00000-000. Retorna string vazia se vazio. */
export function formatarCEP(v?: string | null): string {
  const d = normalizarCEP(v);
  if (d.length === 0) return "";
  if (d.length <= 5) return d;
  return `${d.slice(0, 5)}-${d.slice(5)}`;
}

/** Válido = vazio (opcional) OU exatamente 8 dígitos. */
export function cepValidoOuVazio(v?: string | null): boolean {
  const d = normalizarCEP(v);
  return d.length === 0 || d.length === 8;
}
