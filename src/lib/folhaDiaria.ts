import { jsPDF } from "jspdf";
import autoTable from "jspdf-autotable";
import { type Viagem } from "@/lib/viagens";
import { formatarDataBR } from "@/lib/exporters";
import { getAcompanhantes, type Agendamento } from "@/lib/agendamentos";

export async function gerarFolhaDiariaPDF(viagem: Viagem, valorDiaria: number | null, customKms?: { inicial?: number | null; final?: number | null }): Promise<jsPDF> {
  const agendamentoRef = viagem.pacientes?.[0];
  const kmInicial = customKms?.inicial ?? agendamentoRef?.km_inicial;
  const kmFinal = customKms?.final ?? agendamentoRef?.km_final;
  const doc = new jsPDF({
    orientation: "landscape",
    unit: "mm",
    format: "a4",
  });

  const margin = 8;
  const pageWidth = 297;
  const usefulWidth = pageWidth - (margin * 2); // ~281mm

  // Cabeçalho Institucional
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("SOLICITAÇÃO DE DIÁRIAS / AJUDA DE CUSTO", pageWidth / 2, 12, { align: "center" });
  
  doc.setFontSize(9);
  doc.setFont("helvetica", "normal");
  doc.text("SECRETARIA MUNICIPAL DE SAÚDE - SETOR DE TRANSPORTES", pageWidth / 2, 17, { align: "center" });

  // Bloco de Informações da Viagem
  doc.setDrawColor(200);
  doc.rect(margin, 22, usefulWidth, 25);
  
  doc.setFont("helvetica", "bold");
  doc.text("DADOS DO MOTORISTA E VEÍCULO", margin + 2, 26);
  
  doc.setFont("helvetica", "normal");
  doc.text(`Motorista: ${viagem.motorista_nome || "PLANTÃO"}`, margin + 2, 32);
  doc.text(`Matrícula: ${(viagem as any).motorista_matricula || (viagem as any).motoristas?.matricula || "—"}`, margin + 100, 32);
  doc.text(`CPF: —`, margin + 200, 32);

  doc.text(`Veículo: ${viagem.veiculo_nome} (${viagem.veiculo_placa})`, margin + 2, 38);
  doc.text(`Tipo: ${viagem.veiculo?.tipo || "—"}`, margin + 100, 38);
  doc.text(`Frota: ${(viagem as any).veiculo_oficial ? "OFICIAL" : "TERCEIRIZADO"}`, margin + 200, 38);

  doc.text(`Data da Viagem: ${formatarDataBR(viagem.data_viagem)}`, margin + 2, 44);
  doc.text(`Saída: ${viagem.horario_saida.slice(0,5)}`, margin + 100, 44);
  doc.text(`Destino: ${viagem.municipio_destino_principal} - ${viagem.unidade_destino_principal}`, margin + 200, 44, { maxWidth: 75 });

  // Tabela de Passageiros
  const passageirosData = (viagem.pacientes || []).flatMap((p) => {
    const acs = getAcompanhantes(p);
    const principal = [[
      p.nome_paciente,
      p.telefone || "—",
      p.bairro || "—",
      p.unidade_destino || "—",
      "P"
    ]];
    const acompanhantes = acs.map(a => [
      `Acomp: ${a.nome}`,
      a.telefone || "—",
      p.bairro || "—",
      p.unidade_destino || "—",
      "A"
    ]);
    return [...principal, ...acompanhantes];
  });

  autoTable(doc, {
    startY: 50,
    margin: { left: margin, right: margin },
    theme: "grid",
    head: [["Nome do Passageiro", "Telefone", "Bairro", "Unidade de Destino", "Tipo"]],
    body: passageirosData,
    styles: { fontSize: 8, cellPadding: 1.5 },
    headStyles: { fillColor: [240, 240, 240], textColor: [0, 0, 0], fontStyle: "bold" },
    columnStyles: {
      0: { cellWidth: 80 },
      1: { cellWidth: 35 },
      2: { cellWidth: 50 },
      3: { cellWidth: 100 },
      4: { cellWidth: 16, halign: "center" }
    }
  });

  const finalY = (doc as any).lastAutoTable.finalY + 10;

  // Bloco de Controle Manual
  doc.setFont("helvetica", "bold");
  doc.text("CONTROLE DE QUILOMETRAGEM E VALORES", margin, finalY);
  
  doc.setDrawColor(200);
  doc.rect(margin, finalY + 2, 80, 20);
  doc.setFont("helvetica", "normal");
  doc.text(`KM INICIAL: ${kmInicial != null ? kmInicial : "________________"}`, margin + 2, finalY + 10);
  doc.text(`KM FINAL:   ${kmFinal != null ? kmFinal : "________________"}`, margin + 2, finalY + 18);

  doc.rect(margin + 90, finalY + 2, 80, 20);
  doc.text(`SAÍDA: ${viagem.horario_saida.slice(0,5)}`, margin + 92, finalY + 10);
  doc.text(`CHEGADA: ${viagem.horario_retorno_previsto.slice(0,5)}`, margin + 92, finalY + 18);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text(`VALOR TOTAL DIÁRIA: R$ ${(valorDiaria ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`, margin + 180, finalY + 12);
  doc.setFontSize(8);
  doc.setFont("helvetica", "normal");
  doc.text("* Valor sujeito a conferência administrativa conforme decreto vigente.", margin + 180, finalY + 18);

  // Assinaturas
  const sigY = 190;
  doc.line(margin + 20, sigY, margin + 100, sigY);
  doc.text("Assinatura do Motorista", margin + 60, sigY + 5, { align: "center" });
  
  doc.line(pageWidth - margin - 100, sigY, pageWidth - margin - 20, sigY);
  doc.text("Autorização (Setor de Transportes)", pageWidth - margin - 60, sigY + 5, { align: "center" });

  return doc;
}

export async function adicionarFolhaDiariaAoDocumento(doc: jsPDF, viagem: Viagem, valorDiaria: number | null, customKms?: { inicial?: number | null; final?: number | null }): Promise<jsPDF> {
  const margin = 8;
  const pageWidth = 297;
  const usefulWidth = pageWidth - (margin * 2);

  doc.addPage("a4", "landscape");

  const agendamentoRef = viagem.pacientes?.[0];
  const kmInicial = customKms?.inicial ?? agendamentoRef?.km_inicial;
  const kmFinal = customKms?.final ?? agendamentoRef?.km_final;

  // Cabeçalho Institucional
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("SOLICITAÇÃO DE DIÁRIAS / AJUDA DE CUSTO", pageWidth / 2, 12, { align: "center" });
  
  doc.setFontSize(9);
  doc.setFont("helvetica", "normal");
  doc.text("SECRETARIA MUNICIPAL DE SAÚDE - SETOR DE TRANSPORTES", pageWidth / 2, 17, { align: "center" });

  // Bloco de Informações da Viagem
  doc.setDrawColor(200);
  doc.rect(margin, 22, usefulWidth, 25);
  
  doc.setFont("helvetica", "bold");
  doc.text("DADOS DO MOTORISTA E VEÍCULO", margin + 2, 26);
  
  doc.setFont("helvetica", "normal");
  doc.text(`Motorista: ${viagem.motorista_nome || "PLANTÃO"}`, margin + 2, 32);
  doc.text(`Matrícula: ${(viagem as any).motorista_matricula || (viagem as any).motoristas?.matricula || "—"}`, margin + 100, 32);
  doc.text(`CPF: —`, margin + 200, 32);

  doc.text(`Veículo: ${viagem.veiculo_nome} (${viagem.veiculo_placa})`, margin + 2, 38);
  doc.text(`Tipo: ${viagem.veiculo?.tipo || "—"}`, margin + 100, 38);
  doc.text(`Frota: ${(viagem as any).veiculo_oficial ? "OFICIAL" : "TERCEIRIZADO"}`, margin + 200, 38);

  doc.text(`Data da Viagem: ${formatarDataBR(viagem.data_viagem)}`, margin + 2, 44);
  doc.text(`Saída: ${viagem.horario_saida.slice(0,5)}`, margin + 100, 44);
  doc.text(`Destino: ${viagem.municipio_destino_principal} - ${viagem.unidade_destino_principal}`, margin + 200, 44, { maxWidth: 75 });

  // Tabela de Passageiros
  const passageirosData = (viagem.pacientes || []).flatMap((p) => {
    const acs = getAcompanhantes(p);
    const principal = [[
      p.nome_paciente,
      p.telefone || "—",
      p.bairro || "—",
      p.unidade_destino || "—",
      "P"
    ]];
    const acompanhantes = acs.map(a => [
      `Acomp: ${a.nome}`,
      a.telefone || "—",
      p.bairro || "—",
      p.unidade_destino || "—",
      "A"
    ]);
    return [...principal, ...acompanhantes];
  });

  autoTable(doc, {
    startY: 50,
    margin: { left: margin, right: margin },
    theme: "grid",
    head: [["Nome do Passageiro", "Telefone", "Bairro", "Unidade de Destino", "Tipo"]],
    body: passageirosData,
    styles: { fontSize: 8, cellPadding: 1.5 },
    headStyles: { fillColor: [240, 240, 240], textColor: [0, 0, 0], fontStyle: "bold" },
    columnStyles: {
      0: { cellWidth: 80 },
      1: { cellWidth: 35 },
      2: { cellWidth: 50 },
      3: { cellWidth: 100 },
      4: { cellWidth: 16, halign: "center" }
    }
  });

  const finalY = (doc as any).lastAutoTable.finalY + 10;

  // Bloco de Controle Manual
  doc.setFont("helvetica", "bold");
  doc.text("CONTROLE DE QUILOMETRAGEM E VALORES", margin, finalY);
  
  doc.setDrawColor(200);
  doc.rect(margin, finalY + 2, 80, 20);
  doc.setFont("helvetica", "normal");
  doc.text(`KM INICIAL: ${kmInicial != null ? kmInicial : "________________"}`, margin + 2, finalY + 10);
  doc.text(`KM FINAL:   ${kmFinal != null ? kmFinal : "________________"}`, margin + 2, finalY + 18);

  doc.rect(margin + 90, finalY + 2, 80, 20);
  doc.text(`SAÍDA: ${viagem.horario_saida.slice(0,5)}`, margin + 92, finalY + 10);
  doc.text(`CHEGADA: ${viagem.horario_retorno_previsto.slice(0,5)}`, margin + 92, finalY + 18);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text(`VALOR TOTAL DIÁRIA: R$ ${(valorDiaria ?? 0).toLocaleString('pt-BR', { minimumFractionDigits: 2 })}`, margin + 180, finalY + 12);
  doc.setFontSize(8);
  doc.setFont("helvetica", "normal");
  doc.text("* Valor sujeito a conferência administrativa conforme decreto vigente.", margin + 180, finalY + 18);

  // Assinaturas
  const sigY = 190;
  doc.line(margin + 20, sigY, margin + 100, sigY);
  doc.text("Assinatura do Motorista", margin + 60, sigY + 5, { align: "center" });
  
  doc.line(pageWidth - margin - 100, sigY, pageWidth - margin - 20, sigY);
  doc.text("Autorização (Setor de Transportes)", pageWidth - margin - 60, sigY + 5, { align: "center" });

  return doc;
}
