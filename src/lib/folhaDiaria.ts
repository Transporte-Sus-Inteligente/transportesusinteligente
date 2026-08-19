
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { format, parseISO } from "date-fns";
import { ptBR } from "date-fns/locale";
import { type Viagem } from "./viagens";

/**
 * Largura útil para A4 Paisagem (297mm - margens)
 * 281mm é o valor usado na folha de saída para consistência.
 */
const LARGURA_UTIL = 281;
const MARGEM_X = 8;
const MARGEM_Y = 8;

export async function gerarFolhaDiariaPDF(viagem: Viagem, valorDiaria: number | null): Promise<jsPDF> {
  const doc = new jsPDF({
    orientation: "landscape",
    unit: "mm",
    format: "a4",
  });

  const motorista = viagem.motorista_label || "Não informado";
  const veiculo = `${viagem.veiculo_nome} (${viagem.veiculo_placa})`;
  const data = format(parseISO(viagem.data_viagem), "dd/MM/yyyy", { locale: ptBR });
  
  // Cabeçalho
  doc.setFontSize(12);
  doc.setFont("helvetica", "bold");
  doc.text("VIAGEM A SERVIÇO - PRESTAÇÃO DE CONTAS - DIÁRIA", MARGEM_X + LARGURA_UTIL / 2, MARGEM_Y + 5, { align: "center" });
  
  doc.setFontSize(9);
  doc.rect(MARGEM_X, MARGEM_Y + 12, LARGURA_UTIL, 18);
  doc.text(`Motorista: ${motorista}`, MARGEM_X + 2, MARGEM_Y + 18);
  doc.text(`Veículo: ${veiculo}`, MARGEM_X + 2, MARGEM_Y + 25);
  doc.text(`Data: ${data}`, MARGEM_X + LARGURA_UTIL - 40, MARGEM_Y + 18);

  // Informações da Viagem
  doc.setFontSize(10);
  doc.text("DADOS DA VIAGEM", MARGEM_X, MARGEM_Y + 38);
  
  const destinos = viagem.municipios_destino.join(", ");
  const saida = viagem.horario_saida.slice(0, 5);
  const retorno = viagem.horario_retorno_previsto.slice(0, 5);

  autoTable(doc, {
    startY: MARGEM_Y + 42,
    margin: { left: MARGEM_X },
    tableWidth: LARGURA_UTIL,
    styles: { fontSize: 9, cellPadding: 2 },
    head: [["Itinerário / Destinos", "Saída", "Retorno Previsto", "Valor da Diária (R$)"]],
    body: [[
      destinos,
      saida,
      retorno,
      valorDiaria !== null ? valorDiaria.toLocaleString("pt-BR", { minimumFractionDigits: 2 }) : "—"
    ]],
  });

  // Campos para preenchimento manual / Prestação de contas
  const currentY = (doc as any).lastAutoTable.finalY + 10;
  doc.text("PRESTAÇÃO DE CONTAS (USO DO MOTORISTA)", MARGEM_X, currentY);
  
  autoTable(doc, {
    startY: currentY + 4,
    margin: { left: MARGEM_X },
    tableWidth: LARGURA_UTIL,
    styles: { fontSize: 8, cellPadding: 5 },
    body: [
      ["KM Inicial:", "KM Final:", "Total KM:", "Assinatura:"],
      [{ content: "Observações:", colSpan: 4, styles: { minCellHeight: 20 } }]
    ],
  });

  // Rodapé / Assinaturas
  const footerY = 180;
  doc.line(MARGEM_X + 20, footerY, MARGEM_X + 100, footerY);
  doc.text("Assinatura do Motorista", MARGEM_X + 60, footerY + 5, { align: "center" });

  doc.line(MARGEM_X + 160, footerY, MARGEM_X + 260, footerY);
  doc.text("Autorização da Chefia", MARGEM_X + 210, footerY + 5, { align: "center" });

  return doc;
}
