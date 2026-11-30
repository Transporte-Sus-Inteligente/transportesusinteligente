/** Formatação de calendário legada, sem dependências de exportação. */
export function formatarDataBR(iso: string) {
  const [y, m, d] = iso.split("-");
  return `${d}/${m}/${y}`;
}