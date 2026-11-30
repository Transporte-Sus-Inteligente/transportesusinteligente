import { carregarPDF } from "@/lib/carregarPDF";
import type jsPDF from "jspdf";
import { type Viagem } from "@/lib/viagens";
import { formatarDataBR } from "@/lib/formatarData";
import { getAcompanhantes } from "@/lib/agendamentos";
import logoAsset from "@/assets/logo-barra-do-pirai.png.asset.json";

/**
 * Carrega o brasão/logotipo oficial como Data URL para uso no jsPDF.
 * Falhas de rede não devem impedir a geração do documento (fallback textual).
 */
let logoCache: string | null = null;
async function carregarLogo(): Promise<string | null> {
  if (logoCache) return logoCache;
  try {
    const res = await fetch(logoAsset.url);
    if (!res.ok) return null;
    const blob = await res.blob();
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result));
      reader.onerror = reject;
      reader.readAsDataURL(blob);
    });
    logoCache = dataUrl;
    return dataUrl;
  } catch {
    return null;
  }
}

/**
 * REPRODUÇÃO DO MODELO OFICIAL DE FOLHA DE DIÁRIA INSTITUCIONAL
 * 
 * Objetivo: Fidelidade visual ao modelo fornecido (Logo original, Campos e Assinaturas).
 * Orientação: Retrato (A4).
 */

export async function gerarFolhaDiariaPDF(viagem: Viagem, valorDiaria: number | null): Promise<jsPDF> {
  const { jsPDF } = await carregarPDF();
  const doc = new jsPDF({
    orientation: "portrait",
    unit: "mm",
    format: "a4",
  });

  await desenharModeloInstitucional(doc, viagem, valorDiaria);
  return doc;
}

export async function adicionarFolhaDiariaAoDocumento(doc: jsPDF, viagem: Viagem, valorDiaria: number | null): Promise<jsPDF> {
  doc.addPage("a4", "portrait");
  await desenharModeloInstitucional(doc, viagem, valorDiaria);
  return doc;
}

async function desenharModeloInstitucional(doc: jsPDF, viagem: Viagem, valorDiaria: number | null) {
  const margin = 15;
  const pageWidth = 210;
  const usefulWidth = pageWidth - (margin * 2);

  // 1. TIMBRADO E CABEÇALHO (Logo à esquerda, Texto à direita - Integrado)
  const logo = await carregarLogo();
  const headerY = 12; // Ajustado levemente para baixo
  
  // Calcular largura total do bloco institucional para centralizar
  const logoW = 42; // Aumentada discretamente conforme pedido
  const logoH = 13.5; 
  const textBlockWidth = 75; // Aproximadamente a largura do texto
  const gap = 4; // Espaço reduzido entre logo e texto para parecer integrado
  const totalHeaderWidth = logoW + gap + textBlockWidth;
  const startX = (pageWidth - totalHeaderWidth) / 2;

  if (logo) {
    doc.addImage(logo, "PNG", startX, headerY - 1, logoW, logoH);
  }

  // Texto Institucional integrado à direita da logo
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9.5);
  const textX = startX + logoW + gap;

  doc.text("ESTADO DO RIO DE JANEIRO", textX, headerY + 2.5);
  doc.text("PREFEITURA MUNICIPAL DE BARRA DO PIRAÍ", textX, headerY + 6.5);
  doc.text("SECRETARIA MUNICIPAL DE SAÚDE", textX, headerY + 10.5);
  doc.text("DEPARTAMENTO DE TRANSPORTES", textX, headerY + 14.5);

  // Título do Documento centralizado abaixo do cabeçalho
  doc.setFontSize(14);
  doc.text("REQUERIMENTO DE DIÁRIAS / SOLICITAÇÃO", pageWidth / 2, headerY + 30, { align: "center" });

  doc.line(margin, headerY + 35, pageWidth - margin, headerY + 35);

  // 2. IDENTIFICAÇÃO DO SERVIDOR / MOTORISTA (Preenchimento Automático)
  let y = 54;
  doc.setFontSize(10);
  doc.setFont("helvetica", "bold");
  doc.text("IDENTIFICAÇÃO DO SERVIDOR / MOTORISTA", margin, y);
  y += 5;
  
  doc.setDrawColor(0);
  doc.rect(margin, y, usefulWidth, 30);
  
  doc.setFont("helvetica", "normal");
  doc.text(`NOME: ${viagem.motorista_nome || "PLANTÃO"}`, margin + 2, y + 8);
  doc.text(`MATRÍCULA: ${viagem.motorista_matricula || "—"}`, margin + 120, y + 8);
  
  doc.text(`VEÍCULO: ${viagem.veiculo_nome || "—"}`, margin + 2, y + 18);
  doc.text(`PLACA: ${viagem.veiculo_placa || "—"}`, margin + 120, y + 18);
  
  doc.text(`CPF: —`, margin + 2, y + 26);
  doc.text(`CARGO/FUNÇÃO: MOTORISTA`, margin + 120, y + 26);

  y += 40;

  // 3. DADOS DA VIAGEM E ITINERÁRIO
  doc.setFont("helvetica", "bold");
  doc.text("DADOS DA VIAGEM E ITINERÁRIO", margin, y);
  y += 5;

  doc.rect(margin, y, usefulWidth, 40);
  
  doc.setFont("helvetica", "normal");
  doc.text(`DATA: ${formatarDataBR(viagem.data_viagem)}`, margin + 2, y + 8);
  doc.text(`HORÁRIO SAÍDA:  : `, margin + 70, y + 8);
  doc.text(`HORÁRIO CHEGADA:  : `, margin + 130, y + 8);

  const destinoTexto = viagem.municipios_destino?.join(", ") || viagem.municipio_destino_principal || "—";
  doc.text("DESTINO:", margin + 2, y + 18);
  doc.setFont("helvetica", "bold");
  const splitDestino = doc.splitTextToSize(destinoTexto, usefulWidth - 25);
  doc.text(splitDestino, margin + 22, y + 18);
  
  doc.setFont("helvetica", "normal");
  const offsetDestino = (splitDestino.length * 5);
  doc.text(`VALOR DA DIÁRIA: R$ ${(valorDiaria ?? 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`, margin + 2, y + 20 + offsetDestino);

  y += 50;

  // 4. QUILOMETRAGEM (Sempre em branco conforme Regra 8)
  doc.setFont("helvetica", "bold");
  doc.text("CONTROLE DE QUILOMETRAGEM (PREENCHIMENTO MANUAL)", margin, y);
  y += 5;
  
  doc.rect(margin, y, usefulWidth, 25);
  doc.setFont("helvetica", "normal");
  doc.text("KM:", margin + 5, y + 8);
  doc.text("KM INICIAL: __________________", margin + 5, y + 18);
  doc.text("KM FINAL:   __________________", margin + 100, y + 18);

  y += 10;

  // 6. ASSINATURAS (Regra 10) - Reposicionadas após remoção da tabela de passageiros
  if (y > 240) {
    doc.addPage();
    y = 30;
  }

  const sigWidth = 80;
  const spacing = (usefulWidth - (sigWidth * 2)) / 3;

  // Assinatura 1
  doc.setLineWidth(0.4);
  doc.line(margin + spacing, y + 15, margin + spacing + sigWidth, y + 15);
  doc.setFontSize(9);
  doc.text("ASSINATURA DO MOTORISTA", margin + spacing + (sigWidth / 2), y + 20, { align: "center" });

  // Assinatura 2
  doc.line(pageWidth - margin - spacing - sigWidth, y + 15, pageWidth - margin - spacing, y + 15);
  doc.text("AUTORIZAÇÃO / CHEFIA", pageWidth - margin - spacing - (sigWidth / 2), y + 20, { align: "center" });

  y += 45;
  doc.setFontSize(7);
  doc.setTextColor(100);
  doc.text(`Documento gerado pelo sistema em ${new Date().toLocaleString("pt-BR")}`, margin, 285);
}
