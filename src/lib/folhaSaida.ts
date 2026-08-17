import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { formatarDataBR } from "./exporters";
import { getAcompanhantes, type Agendamento } from "./agendamentos";
import { type Viagem } from "./viagens";
import { motoristaEhObrigatorio } from "./veiculos";
import { temAtencaoOperacional } from "./alertasOperacionais";

/**
 * Módulo para geração da Folha de Saída do Motorista (PDF)
 * Seguindo o modelo institucional da SMS Barra do Piraí.
 */

export function gerarFolhaSaidaPDF(viagem: Viagem) {
  // Configuração: A4 Paisagem (297 x 210 mm)
  const doc = new jsPDF({
    orientation: "landscape",
    unit: "mm",
    format: "a4",
  });

  const pageWidth = doc.internal.pageSize.getWidth();
  const pageHeight = doc.internal.pageSize.getHeight();
  const margin = 10;
  const rowsPerPage = 15;

  const totalPacientes = viagem.pacientes.length;
  const numPaginas = Math.ceil(Math.max(1, totalPacientes) / rowsPerPage);

  // Dados do Cabeçalho
  const motorista = !motoristaEhObrigatorio(viagem.veiculo?.tipo)
    ? "MOTORISTA EXTERNO"
    : viagem.modo_motorista === "plantao"
      ? "PLANTÃO"
      : (viagem.motorista_nome || "—").toUpperCase();
  
  const placa = (viagem.veiculo_placa || "—").toUpperCase();
  const veiculo = (viagem.veiculo_nome || "—").toUpperCase();
  const dataViagem = formatarDataBR(viagem.data_viagem);
  const horaSaida = viagem.horario_saida.slice(0, 5);

  for (let p = 0; p < numPaginas; p++) {
    if (p > 0) doc.addPage();

    // 1. Cabeçalho Institucional (Topo Esquerdo)
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.text("PREFEITURA MUNICIPAL DE BARRA DO PIRAÍ", margin, margin + 2);
    doc.text("SECRETARIA MUNICIPAL DE SAÚDE", margin, margin + 6);
    doc.text("DEPARTAMENTO DE TRANSPORTE", margin, margin + 10);

    // Título Centralizado
    doc.setFontSize(14);
    doc.text("FOLHA DE SAÍDA DO MOTORISTA", pageWidth / 2, margin + 5, { align: "center" });

    // 2. Legenda (Topo Direito)
    doc.setFont("helvetica", "normal");
    doc.setFontSize(8);
    const legendaX = pageWidth - margin - 40;
    doc.text("AC - Acompanhante", legendaX, margin + 2);
    doc.text("QTD - Quantidade", legendaX, margin + 6);
    doc.text("H. - Hora / PROC. - Procedimento", legendaX, margin + 10);

    // 3. Bloco Superior (Dados da Viagem)
    doc.setDrawColor(0);
    doc.setLineWidth(0.2);
    const blocoY = margin + 15;
    const blocoH = 12;
    doc.rect(margin, blocoY, pageWidth - 2 * margin, blocoH);
    
    // Divisórias do bloco
    const colWidth = (pageWidth - 2 * margin) / 5;
    doc.line(margin + colWidth, blocoY, margin + colWidth, blocoY + blocoH);
    doc.line(margin + 2 * colWidth, blocoY, margin + 2 * colWidth, blocoY + blocoH);
    doc.line(margin + 3 * colWidth, blocoY, margin + 3 * colWidth, blocoY + blocoH);
    doc.line(margin + 4 * colWidth, blocoY, margin + 4 * colWidth, blocoY + blocoH);

    doc.setFontSize(7);
    doc.setFont("helvetica", "bold");
    doc.text("MOTORISTA", margin + 2, blocoY + 3);
    doc.text("PLACA", margin + colWidth + 2, blocoY + 3);
    doc.text("VEÍCULO", margin + 2 * colWidth + 2, blocoY + 3);
    doc.text("H. SAÍDA", margin + 3 * colWidth + 2, blocoY + 3);
    doc.text("DATA DA VIAGEM", margin + 4 * colWidth + 2, blocoY + 3);

    // Valores em negrito e levemente maiores (10.5pt), ajustados à largura da coluna
    doc.setFontSize(10.5);
    doc.setFont("helvetica", "bold");
    const escreverValor = (texto: string, x: number) => {
      const linhas = doc.splitTextToSize(texto, colWidth - 4) as string[];
      doc.text(linhas[0] ?? "", x, blocoY + 9.5);
    };
    escreverValor(motorista, margin + 2);
    escreverValor(placa, margin + colWidth + 2);
    escreverValor(veiculo, margin + 2 * colWidth + 2);
    escreverValor(horaSaida, margin + 3 * colWidth + 2);
    escreverValor(dataViagem, margin + 4 * colWidth + 2);


    // 4. Tabela Principal
    const startIndex = p * rowsPerPage;
    const endIndex = startIndex + rowsPerPage;
    const pageRows = viagem.pacientes.slice(startIndex, endIndex);
    
    // Preparar dados da tabela (sempre 15 linhas)
    const tableBody = [];
    for (let i = 0; i < rowsPerPage; i++) {
      const idx = startIndex + i;
      const r = viagem.pacientes[idx];
      
      if (r) {
        const acomp = getAcompanhantes(r);
        // Montagem do endereço conforme regra: LOGRADOURO + NÚMERO + COMPLEMENTO
        const partesEndereco = [r.logradouro, r.numero, r.complemento].filter(Boolean);
        const endereco = partesEndereco.join(", ");
        const bairro = r.bairro || "";
        const tel = formatarTelefone((r.telefone || "").replace(/\D/g, ""));
        const especial = temAtencaoOperacional(r) ? "*" : "";

        tableBody.push([
          String(idx + 1).padStart(2, "0"),
          `${r.nome_paciente.toUpperCase()}${especial}`,
          acomp.length > 0 ? "S" : "N",
          String(1 + acomp.length),
          endereco,
          bairro,
          r.horario_procedimento.slice(0, 5),
          horaSaida,
          r.procedimento.toUpperCase(),
          tel,
          r.unidade_destino.toUpperCase(),
          r.municipio_destino.toUpperCase()
        ]);
      } else {
        // Linha vazia para completar 15
        tableBody.push([String(idx + 1).padStart(2, "0"), "", "", "", "", "", "", "", "", "", "", ""]);
      }
    }

    autoTable(doc, {
      startY: blocoY + blocoH + 2,
      head: [
        ["Nº", "NOME DO PACIENTE", "AC", "QTD", "ENDEREÇO DO PACIENTE", "BAIRRO", "ATEND.", "H. SAÍDA", "PROC.", "TELEFONE CONTATO", "LOCAL DE ATENDIMENTO", "CIDADE"]
      ],
      body: tableBody,
      theme: "grid",
      margin: { left: margin, right: margin },
      tableWidth: pageWidth - 2 * margin,
      styles: {
        fontSize: 8,
        cellPadding: { top: 1.4, right: 1.6, bottom: 1.4, left: 1.6 },
        valign: "middle",
        textColor: 0,
        lineColor: 0,
        lineWidth: 0.1,
        minCellHeight: 8.6,
        overflow: "linebreak",
      },
      headStyles: {
        fillColor: [240, 240, 240],
        textColor: 0,
        fontStyle: "bold",
        halign: "center",
        fontSize: 7.5,
        minCellHeight: 6,
        cellPadding: 1,
      },
      columnStyles: {
        0: { halign: "center", cellWidth: 7, fontSize: 8 }, // Nº
        1: { cellWidth: 40, fontSize: 8.5 }, // Nome
        2: { halign: "center", cellWidth: 7 }, // AC
        3: { halign: "center", cellWidth: 7 }, // QTD
        4: { cellWidth: 58, fontSize: 9 }, // Endereço
        5: { cellWidth: 24, fontSize: 8.5 }, // Bairro
        6: { halign: "center", cellWidth: 10 }, // Atend
        7: { halign: "center", cellWidth: 10 }, // H. Saida
        8: { cellWidth: 22, fontSize: 7.5 }, // Proc
        9: { cellWidth: 22, halign: "center" }, // Tel
        10: { cellWidth: 40, fontSize: 7.5 }, // Local
        11: { cellWidth: 26, fontSize: 7.5 }, // Cidade
      },

    });

    // 5. Rodapé (Total, Alertas, Assinatura)
    // @ts-expect-error lastAutoTable is added by autotable plugin
    const finalY = doc.lastAutoTable.finalY || pageHeight - margin - 20;
    
    // Total de Passageiros (Somente na última página ou em todas?)
    // A regra diz: "mostrar o total de passageiros da viagem" - vamos colocar em todas.
    const totalPassageiros = viagem.pacientes.reduce((s, r) => s + 1 + getAcompanhantes(r).length, 0);
    
    doc.setFontSize(8);
    doc.setFont("helvetica", "bold");
    doc.text(`TOTAL DE PASSAGEIROS: ${totalPassageiros}`, margin, finalY + 5);

    // Aviso de cuidados especiais
    const temEspecial = viagem.pacientes.some(temAtencaoOperacional);
    if (temEspecial) {
      doc.setFont("helvetica", "italic");
      doc.setFontSize(7);
      doc.text("* Paciente com orientação especial de transporte. Consultar equipe responsável.", margin, finalY + 10);
    }

    // Assinatura
    const assinaturaX = pageWidth - margin - 60;
    doc.line(assinaturaX, finalY + 15, pageWidth - margin, finalY + 15);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.text("RESPONSÁVEL P/ DIVISÃO DE VEÍCULOS", assinaturaX + 30, finalY + 19, { align: "center" });

    // Numeração da página
    doc.setFont("helvetica", "normal");
    doc.setFontSize(6);
    doc.text(`Página ${p + 1} de ${numPaginas}`, pageWidth / 2, pageHeight - 5, { align: "center" });
    doc.text(`Emitido em: ${new Date().toLocaleString("pt-BR")}`, margin, pageHeight - 5);
  }

  // Nome do Arquivo: Folha_Saida_DD-MM-AAAA_PLACA_MOTORISTA.pdf
  const dataFmt = viagem.data_viagem.split("-").reverse().join("-");
  const placaFmt = placa.replace("-", "");
  const motFmt = motorista.replace(/\s+/g, "_");
  const fileName = `Folha_Saida_${dataFmt}_${placaFmt}_${motFmt}.pdf`;

  doc.save(fileName);
}

function formatarTelefone(v: string) {
  if (!v) return "";
  if (v.length === 11) return `(${v.slice(0, 2)}) ${v.slice(2, 7)}-${v.slice(7)}`;
  if (v.length === 10) return `(${v.slice(0, 2)}) ${v.slice(2, 6)}-${v.slice(6)}`;
  return v;
}
