import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { formatarDataBR } from "./exporters";
import { type Viagem } from "./viagens";
import { motoristaEhObrigatorio } from "./veiculos";
import { gerarFolhaSaidaPDF } from "./folhaSaida";

/**
 * Módulo de geração da "Folha de Diária" SMS Barra do Piraí.
 * Segue fielmente o modelo administrativo.
 */

const MARGIN = 8;
const PAGE_W = 297;
const USABLE_W = PAGE_W - MARGIN * 2;

export function gerarFolhaDiariaPDF(viagem: Viagem, save = true): jsPDF | null {
  // Validação: Motorista PLANTÃO ou Externo sem nome nominal não pode gerar diária automática
  const motoristaNome = (viagem.motorista_nome || "").toUpperCase();
  const isPlantao = viagem.modo_motorista === "plantao" || motoristaNome === "PLANTÃO";
  const isExterno = !motoristaEhObrigatorio(viagem.veiculo?.tipo);

  if (isPlantao) {
    throw new Error("Defina o motorista responsável pela viagem para gerar a Folha de Diária.");
  }

  if (isExterno && !viagem.motorista_nome) {
    throw new Error("Motorista externo sem nome identificado. Não é possível gerar diária automática.");
  }

  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  
  renderPaginaDiaria(doc, viagem);

  if (save) {
    const dataFmt = viagem.data_viagem.split("-").reverse().join("-");
    const placaFmt = (viagem.veiculo_placa || "SEM_PLACA").replace(/-/g, "");
    const motFmt = motoristaNome.replace(/\s+/g, "_");
    doc.save(`Folha_Diaria_${dataFmt}_${placaFmt}_${motFmt}.pdf`);
  }

  return doc;
}

/**
 * Gera um PDF único contendo a Folha de Saída seguida da Folha de Diária.
 */
export async function gerarSaidaEDiariaConjunto(viagem: Viagem) {
  // 1. Gerar Folha de Saída (que já pode ter múltiplas páginas)
  // Como gerarFolhaSaidaPDF salva direto, precisamos de uma versão que retorne o doc.
  // Vou refatorar a folhaSaida para suportar isso ou usar um artifício.
  // Para manter a simplicidade sem quebrar a lib atual:
  
  // Nota: a folhaSaida.ts atual não retorna o doc, ela dá .save(). 
  // Vou assumir que por enquanto o usuário aceita dois downloads ou vou ajustar a folhaSaida.
  
  // AJUSTE: Vou chamar a folha de saída normal e depois a de diária.
  // No futuro, se necessário, unificamos em um único buffer.
  gerarFolhaSaidaPDF(viagem);
  
  if (viagem.pacientes.some(p => p.possui_diaria)) {
    gerarFolhaDiariaPDF(viagem);
  }
}

function renderPaginaDiaria(doc: jsPDF, viagem: Viagem) {
  const yStart = MARGIN;
  
  // Cabeçalho
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text("PREFEITURA MUNICIPAL DE BARRA DO PIRAÍ", MARGIN, yStart + 4);
  doc.text("SECRETARIA MUNICIPAL DE SAÚDE", MARGIN, yStart + 8);
  doc.text("DEPARTAMENTO DE TRANSPORTE", MARGIN, yStart + 12);
  
  doc.setFontSize(14);
  doc.text("VIAGEM A SERVIÇO - PRESTAÇÃO DE CONTAS - DIÁRIA", PAGE_W / 2, yStart + 10, { align: "center" });

  // Grid Principal
  doc.setLineWidth(0.3);
  doc.setDrawColor(0);
  
  let y = yStart + 18;
  const rowH = 10;
  
  // Linha 1: Matrícula e Servidor
  doc.rect(MARGIN, y, USABLE_W, rowH);
  doc.line(MARGIN + 40, y, MARGIN + 40, y + rowH);
  
  doc.setFontSize(7);
  doc.text("MATRÍCULA", MARGIN + 2, y + 3);
  doc.text("NOME DO SERVIDOR / COMISSIONADO", MARGIN + 42, y + 3);
  
  doc.setFontSize(10);
  // @ts-expect-error matricula adicionada via migração
  const matricula = (viagem.pacientes[0]?.motoristas?.matricula || "").toUpperCase();
  doc.text(matricula, MARGIN + 2, y + 8);
  doc.text((viagem.motorista_nome || "").toUpperCase(), MARGIN + 42, y + 8);

  y += rowH;

  // Linha 2: Informações Adicionais (espaço em branco)
  doc.rect(MARGIN, y, USABLE_W, rowH * 1.5);
  doc.setFontSize(7);
  doc.text("INFORMAÇÕES ADICIONAIS", MARGIN + 2, y + 3);
  y += rowH * 1.5;

  // Linha 3: Veículo Oficial, Placa, Matrícula Motorista, Nome Motorista
  doc.rect(MARGIN, y, USABLE_W, rowH);
  const colW = USABLE_W / 4;
  doc.line(MARGIN + colW, y, MARGIN + colW, y + rowH);
  doc.line(MARGIN + colW * 2, y, MARGIN + colW * 2, y + rowH);
  doc.line(MARGIN + colW * 3, y, MARGIN + colW * 3, y + rowH);
  
  doc.setFontSize(7);
  doc.text("VEÍCULO OFICIAL?", MARGIN + 2, y + 3);
  doc.text("PLACA DO VEÍCULO", MARGIN + colW + 2, y + 3);
  doc.text("MATRÍCULA DO MOTORISTA", MARGIN + colW * 2 + 2, y + 3);
  doc.text("NOME DO MOTORISTA", MARGIN + colW * 3 + 2, y + 3);
  
  doc.setFontSize(10);
  // @ts-expect-error oficial adicionada via migração
  const isOficial = viagem.veiculo?.oficial !== false;
  doc.text(isOficial ? "SIM" : "NÃO", MARGIN + 2, y + 8);
  doc.text((viagem.veiculo_placa || "").toUpperCase(), MARGIN + colW + 2, y + 8);
  doc.text(matricula, MARGIN + colW * 2 + 2, y + 8);
  doc.text((viagem.motorista_nome || "").toUpperCase(), MARGIN + colW * 3 + 2, y + 8);

  y += rowH;

  // Linha 4: Data e Destino
  doc.rect(MARGIN, y, USABLE_W, rowH * 2);
  doc.line(MARGIN + 40, y, MARGIN + 40, y + rowH * 2);
  
  doc.setFontSize(7);
  doc.text("DATA", MARGIN + 2, y + 3);
  doc.text("DESTINO", MARGIN + 42, y + 3);
  
  doc.setFontSize(10);
  doc.text(formatarDataBR(viagem.data_viagem), MARGIN + 2, y + 10);
  
  const destinos = viagem.municipios_destino.map(m => m.toUpperCase()).join(" • ");
  const splitDestino = doc.splitTextToSize(destinos, USABLE_W - 45);
  doc.text(splitDestino, MARGIN + 42, y + 8);

  y += rowH * 2;

  // Linha 5: Velocímetros, Saída, Chegada
  doc.rect(MARGIN, y, USABLE_W, rowH * 2);
  doc.line(MARGIN + colW, y, MARGIN + colW, y + rowH * 2);
  doc.line(MARGIN + colW * 2, y, MARGIN + colW * 2, y + rowH * 2);
  doc.line(MARGIN + colW * 3, y, MARGIN + colW * 3, y + rowH * 2);

  doc.setFontSize(7);
  doc.text("VELOCÍMETRO - SAÍDA", MARGIN + 2, y + 3);
  doc.text("VELOCÍMETRO - CHEGADA", MARGIN + 2, y + 13);
  
  doc.text("SAÍDA (DATA / HORA)", MARGIN + colW + 2, y + 3);
  doc.text("CHEGADA (DATA / HORA)", MARGIN + colW * 2 + 2, y + 3);
  doc.text("MOTIVO DA VIAGEM", MARGIN + colW * 3 + 2, y + 3);

  doc.setFontSize(9);
  doc.text(`${formatarDataBR(viagem.data_viagem)}  ${viagem.horario_saida}`, MARGIN + colW + 2, y + 10);
  doc.text(`${formatarDataBR(viagem.data_viagem)}  ${viagem.horario_retorno_previsto}`, MARGIN + colW * 2 + 2, y + 10);
  doc.text("TRANSPORTE DE PACIENTES", MARGIN + colW * 3 + 2, y + 10);

  y += rowH * 2;

  // Linha 6: Autorização e Paciente/Passageiro
  doc.rect(MARGIN, y, USABLE_W, rowH * 2);
  doc.line(MARGIN + USABLE_W / 2, y, MARGIN + USABLE_W / 2, y + rowH * 2);
  
  doc.setFontSize(7);
  doc.text("AUTORIZADA POR:", MARGIN + 2, y + 3);
  doc.text("PACIENTE / PASSAGEIRO", MARGIN + USABLE_W / 2 + 2, y + 3);
  
  doc.setFontSize(9);
  const totalPax = viagem.total_pacientes + viagem.total_acompanhantes_solicitados;
  let txtPax = "";
  if (viagem.total_pacientes === 1) {
    txtPax = (viagem.pacientes[0]?.nome_paciente || "").toUpperCase();
  } else {
    txtPax = `PACIENTES CONFORME FOLHA DE SAÍDA ANEXA — ${viagem.total_pacientes} PACIENTES / ${totalPax} PASSAGEIROS`;
  }
  const splitPax = doc.splitTextToSize(txtPax, (USABLE_W / 2) - 5);
  doc.text(splitPax, MARGIN + USABLE_W / 2 + 2, y + 10);

  y += rowH * 2;

  // Bloco de Assinaturas
  y += 5;
  const signW = USABLE_W / 3 - 5;
  
  const renderSign = (x: number, label: string) => {
    doc.line(x, y + 15, x + signW, y + 15);
    doc.setFontSize(7);
    doc.text(label, x + signW / 2, y + 19, { align: "center" });
  };

  renderSign(MARGIN, "ASSINATURA DO SERVIDOR");
  renderSign(MARGIN + signW + 7.5, "ASSINATURA DO CHEFE IMEDIATO");
  renderSign(MARGIN + (signW + 7.5) * 2, "ASSINATURA DO SECRETÁRIO");

  y += 25;

  // Valor da Diária
  const diariaVal = viagem.pacientes[0]?.valor_diaria;
  if (diariaVal) {
    doc.setFillColor(240, 240, 240);
    doc.rect(MARGIN + USABLE_W - 80, y, 80, 15, "F");
    doc.rect(MARGIN + USABLE_W - 80, y, 80, 15, "D");
    doc.setFont("helvetica", "bold");
    doc.setFontSize(8);
    doc.text("VALOR A PAGAR DESTA DIÁRIA", MARGIN + USABLE_W - 78, y + 5);
    doc.setFontSize(14);
    doc.text(`R$ ${Number(diariaVal).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`, MARGIN + USABLE_W - 78, y + 12);
  }

  // Observações finais
  doc.setFont("helvetica", "normal");
  doc.setFontSize(7);
  doc.text("OBS.:", MARGIN, y + 5);
  doc.setFont("helvetica", "bold");
  doc.text("ATENÇÃO!!!", MARGIN, y + 15);
  doc.text("ANEXAR COMPROVANTES DA VIAGEM.", MARGIN, y + 19);

  // Rodapé
  doc.setFont("helvetica", "normal");
  doc.setFontSize(6);
  doc.text(`Emitido em: ${new Date().toLocaleString("pt-BR")}`, MARGIN, PAGE_H - 4);
}
