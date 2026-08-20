import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { type Viagem } from "@/lib/viagens";
import { formatarDataBR } from "@/lib/exporters";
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

  // 1. TIMBRADO E CABEÇALHO (Logo à esquerda, Texto à direita)
  const logo = await carregarLogo();
  const headerY = 10;
  
  if (logo) {
    const logoW = 35; // Reduzida para caber ao lado do texto
    const logoH = 11; 
    doc.addImage(logo, "PNG", margin, headerY, logoW, logoH);
  }

  // Texto Institucional deslocado para a direita da logo
  doc.setFont("helvetica", "bold");
  doc.setFontSize(9);
  const textX = logo ? margin + 38 : pageWidth / 2;
  const textAlign = logo ? "left" : "center";

  doc.text("ESTADO DO RIO DE JANEIRO", textX, headerY + 3, { align: textAlign });
  doc.text("PREFEITURA MUNICIPAL DE BARRA DO PIRAÍ", textX, headerY + 7, { align: textAlign });
  doc.text("SECRETARIA MUNICIPAL DE SAÚDE", textX, headerY + 11, { align: textAlign });
  doc.text("DEPARTAMENTO DE TRANSPORTES", textX, headerY + 15, { align: textAlign });

  // Título do Documento centralizado abaixo do cabeçalho
  doc.setFontSize(12);
  doc.text("REQUERIMENTO DE DIÁRIAS / SOLICITAÇÃO", pageWidth / 2, headerY + 28, { align: "center" });

  doc.line(margin, headerY + 32, pageWidth - margin, headerY + 32);

  // 2. IDENTIFICAÇÃO DO SERVIDOR / MOTORISTA (Preenchimento Automático)
  let y = 54;
  doc.setFontSize(10);
  doc.setFont("helvetica", "bold");
  doc.text("IDENTIFICAÇÃO DO SERVIDOR / MOTORISTA", margin, y);
  y += 5;
  
  doc.setDrawColor(0);
  doc.rect(margin, y, usefulWidth, 25);
  
  doc.setFont("helvetica", "normal");
  doc.text(`NOME: ${viagem.motorista_nome || "PLANTÃO"}`, margin + 2, y + 7);
  doc.text(`MATRÍCULA: ${viagem.motorista_matricula || "—"}`, margin + 120, y + 7);
  
  doc.text(`VEÍCULO: ${viagem.veiculo_nome || "—"}`, margin + 2, y + 15);
  doc.text(`PLACA: ${viagem.veiculo_placa || "—"}`, margin + 120, y + 15);
  
  doc.text(`CPF: —`, margin + 2, y + 22); // Campo mantido em branco conforme regra 9
  doc.text(`CARGO/FUNÇÃO: MOTORISTA`, margin + 120, y + 22);

  y += 35;

  // 3. DADOS DA VIAGEM E ITINERÁRIO
  doc.setFont("helvetica", "bold");
  doc.text("DADOS DA VIAGEM E ITINERÁRIO", margin, y);
  y += 5;

  doc.rect(margin, y, usefulWidth, 35);
  
  doc.setFont("helvetica", "normal");
  doc.text(`DATA: ${formatarDataBR(viagem.data_viagem)}`, margin + 2, y + 7);
  doc.text(`HORÁRIO SAÍDA:  : `, margin + 70, y + 7);
  doc.text(`HORÁRIO CHEGADA:  : `, margin + 130, y + 7);

  // Destino Multimunicípio (Regra 5)
  const destinoTexto = viagem.municipios_destino?.join(", ") || viagem.municipio_destino_principal || "—";
  doc.text("DESTINO:", margin + 2, y + 15);
  doc.setFont("helvetica", "bold");
  const splitDestino = doc.splitTextToSize(destinoTexto, usefulWidth - 25);
  doc.text(splitDestino, margin + 22, y + 15);
  
  doc.setFont("helvetica", "normal");
  const offsetDestino = (splitDestino.length * 5);
  doc.text(`VALOR DA DIÁRIA: R$ ${(valorDiaria ?? 0).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`, margin + 2, y + 15 + offsetDestino);

  y += 45;

  // 4. QUILOMETRAGEM (Sempre em branco conforme Regra 8)
  doc.setFont("helvetica", "bold");
  doc.text("CONTROLE DE QUILOMETRAGEM (PREENCHIMENTO MANUAL)", margin, y);
  y += 5;
  
  doc.rect(margin, y, usefulWidth, 20);
  doc.setFont("helvetica", "normal");
  doc.text("KM:", margin + 5, y + 7);
  doc.text("KM INICIAL: __________________", margin + 5, y + 14);
  doc.text("KM FINAL:   __________________", margin + 100, y + 14);

  y += 30;

  // 5. RELAÇÃO DE PASSAGEIROS (Opcional no modelo oficial, mas útil para conferência)
  doc.setFont("helvetica", "bold");
  doc.text("RELAÇÃO DE PASSAGEIROS ATENDIDOS", margin, y);
  y += 5;

  const passageiros = (viagem.pacientes || []).flatMap(p => {
    const principal = [[p.nome_paciente, p.unidade_destino || "—", "P"]];
    const acompanhantes = getAcompanhantes(p).map(a => [a.nome, p.unidade_destino || "—", "A"]);
    return [...principal, ...acompanhantes];
  });

  autoTable(doc, {
    startY: y,
    margin: { left: margin, right: margin },
    theme: "grid",
    head: [["Nome", "Destino", "Tipo"]],
    body: passageiros,
    styles: { fontSize: 8, cellPadding: 1.5 },
    headStyles: { fillColor: [220, 220, 220], textColor: [0, 0, 0] },
    columnStyles: {
      0: { cellWidth: 100 },
      1: { cellWidth: 70 },
      2: { cellWidth: 11, halign: "center" }
    }
  });

  y = (doc as any).lastAutoTable.finalY + 20;

  // 6. ASSINATURAS (Regra 10)
  if (y > 250) {
    doc.addPage();
    y = 30;
  }

  const sigWidth = 70;
  const spacing = (usefulWidth - (sigWidth * 2)) / 3;

  // Assinatura 1
  doc.line(margin + spacing, y, margin + spacing + sigWidth, y);
  doc.setFontSize(8);
  doc.text("ASSINATURA DO MOTORISTA", margin + spacing + (sigWidth / 2), y + 5, { align: "center" });

  // Assinatura 2
  doc.line(pageWidth - margin - spacing - sigWidth, y, pageWidth - margin - spacing, y);
  doc.text("AUTORIZAÇÃO / CHEFIA", pageWidth - margin - spacing - (sigWidth / 2), y + 5, { align: "center" });

  y += 25;
  doc.setFontSize(7);
  doc.setTextColor(100);
  doc.text(`Documento gerado pelo sistema em ${new Date().toLocaleString("pt-BR")}`, margin, 285);
}
