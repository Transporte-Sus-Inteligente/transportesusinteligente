/** Não antecipar esta chamada: as bibliotecas são necessárias apenas na geração. */
export async function carregarPDF() {
  const [{ default: jsPDF }, { default: autoTable }] = await Promise.all([
    import("jspdf"),
    import("jspdf-autotable"),
  ]);
  return { jsPDF, autoTable };
}