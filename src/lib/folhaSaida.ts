import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { formatarDataBR } from "./exporters";
import { getAcompanhantes } from "./agendamentos";
import { type Viagem } from "./viagens";
import { motoristaEhObrigatorio } from "./veiculos";
import { temAtencaoOperacional } from "./alertasOperacionais";
import { supabase } from "@/integrations/supabase/client";
import { formatarCEP, normNome } from "./unidades";
import logoAsset from "@/assets/logo-barra-do-pirai.png.asset.json";

/**
 * Folha de Saída do Motorista (PDF) — SMS Barra do Piraí
 * Layout institucional A4 paisagem com grade de larguras fixas (sem auto-layout).
 */

// ---------------------------------------------------------------------------
// Constantes de layout (mm) — grade intencional, nunca automática
// ---------------------------------------------------------------------------
const PAGE_W = 297;
const PAGE_H = 210;
const MARGIN = 8;
const USABLE_W = PAGE_W - MARGIN * 2; // 281 mm
const ROW_H = 8.2;
const HEAD_H = 9;
/** Altura reservada abaixo da tabela (totais, unidades, assinatura, rodapé). */
const RESERVA_INFERIOR = 34;

/** Larguras fixas por coluna — soma exata = 281 mm */
const COLS = [
  8, // Nº
  44, // Nome do paciente
  7, // AC
  8, // QTD
  48, // Endereço
  25, // Bairro
  14, // Atend.
  14, // H. Saída
  23, // Proc.
  24, // Telefone
  45, // Local de atendimento
  21, // Cidade
] as const;

/** Proporções do bloco de dados da viagem (Motorista/Placa/Veículo/Saída/Data) */
const BLOCO_PROPS = [0.3, 0.15, 0.25, 0.12, 0.18] as const;

// ---------------------------------------------------------------------------
// Logotipo institucional (opcional — falha de rede não impede a emissão)
// ---------------------------------------------------------------------------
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

// ---------------------------------------------------------------------------
// Endereços das unidades presentes na viagem (fonte: unidades_saude)
// ---------------------------------------------------------------------------
export type EnderecoUnidade = {
  nome: string;
  cep: string;
  endereco: string;
  bairro: string;
  municipio: string;
};

let cacheUnidades: EnderecoUnidade[] | null = null;

async function carregarUnidadesCadastradas(): Promise<EnderecoUnidade[]> {
  if (cacheUnidades) return cacheUnidades;
  try {
    const { data, error } = await supabase
      .from("unidades_saude")
      .select("nome, cep, endereco, bairro, municipio")
      .limit(2000);
    if (error) throw error;
    cacheUnidades = (data ?? []).map((u) => ({
      nome: u.nome ?? "",
      cep: u.cep ?? "",
      endereco: u.endereco ?? "",
      bairro: u.bairro ?? "",
      municipio: u.municipio ?? "",
    }));
    return cacheUnidades;
  } catch {
    return [];
  }
}

/** Unidades distintas da viagem, na ordem em que aparecem, com endereço cadastrado (quando houver). */
async function unidadesDaViagem(viagem: Viagem): Promise<EnderecoUnidade[]> {
  const nomes: string[] = [];
  const vistos = new Set<string>();
  for (const r of viagem.pacientes ?? []) {
    const nome = (r.unidade_destino || "").trim();
    if (!nome) continue;
    const chave = normNome(nome);
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    nomes.push(nome);
  }
  if (nomes.length === 0) return [];

  const cadastro = await carregarUnidadesCadastradas();
  const mapa = new Map(cadastro.map((u) => [normNome(u.nome), u]));

  return nomes.map((nome) => {
    const encontrada = mapa.get(normNome(nome));
    return {
      nome: (encontrada?.nome || nome).toUpperCase(),
      cep: formatarCEP(encontrada?.cep) || "",
      endereco: encontrada?.endereco || "",
      bairro: encontrada?.bairro || "",
      municipio: encontrada?.municipio || "",
    };
  });
}

export async function gerarFolhaSaidaPDF(viagem: Viagem, docExistente?: jsPDF) {
  const doc = docExistente || new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });

  const logo = await carregarLogo();
  const unidades = await unidadesDaViagem(viagem);

  const pacientes = viagem.pacientes ?? [];

  const motorista = !motoristaEhObrigatorio(viagem.veiculo?.tipo)
    ? "MOTORISTA EXTERNO"
    : viagem.modo_motorista === "plantao"
      ? "PLANTÃO"
      : (viagem.motorista_nome || "—").toUpperCase();

  const placa = (viagem.veiculo_placa || "—").toUpperCase();
  const veiculo = (viagem.veiculo_nome || "—").toUpperCase();
  const dataViagem = formatarDataBR(viagem.data_viagem);
  const horaSaida = (viagem.horario_saida || "").slice(0, 5);

  const totalPassageiros = pacientes.reduce((s, r) => s + 1 + getAcompanhantes(r).length, 0);
  const temEspecial = pacientes.some(temAtencaoOperacional);

  // ------------------- Paginação por espaço útil real -------------------
  const inicioTabela = MARGIN + 30; // fim do bloco de dados da viagem + respiro
  const alturaDisponivel = PAGE_H - inicioTabela - RESERVA_INFERIOR;
  const linhasPorPagina = Math.max(1, Math.floor((alturaDisponivel - HEAD_H) / ROW_H));
  const numPaginas = Math.max(1, Math.ceil(pacientes.length / linhasPorPagina));

  for (let p = 0; p < numPaginas; p++) {
    if (p > 0) doc.addPage();

    // ---------------- BLOCO 1 — Cabeçalho institucional ----------------
    doc.setTextColor(0);

    const logoW = 30;
    const logoH = 24;
    const textoX = logo ? MARGIN + logoW + 8 : MARGIN;
    const topo = MARGIN;

    if (logo) {
      try {
        doc.addImage(logo, "PNG", MARGIN, topo, logoW, logoH);
      } catch {
        /* logo opcional */
      }
    }

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.text("ESTADO DO RIO DE JANEIRO", textoX, topo + 5);
    doc.text("PREFEITURA MUNICIPAL DE BARRA DO PIRAÍ", textoX, topo + 10);
    doc.text("SECRETARIA MUNICIPAL DE SAÚDE", textoX, topo + 15);
    doc.text("DEPARTAMENTO DE TRANSPORTE", textoX, topo + 20);

    // Título menor e mais deslocado à direita para liberar a área da logo
    doc.setFont("helvetica", "bold");
    doc.setFontSize(12);
    doc.text("FOLHA DE SAÍDA DO MOTORISTA", PAGE_W * 0.62, topo + 11, { align: "center" });

    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.5);
    const legX = PAGE_W - MARGIN;
    doc.text("AC - Acompanhante", legX, topo + 4, { align: "right" });
    doc.text("QTD - Quantidade", legX, topo + 8, { align: "right" });
    doc.text("H. - Hora", legX, topo + 12, { align: "right" });
    doc.text("PROC. - Procedimento", legX, topo + 16, { align: "right" });

    // ---------------- BLOCO 2 — Dados da viagem ----------------
    const blocoY = topo + logoH + 2;
    const blocoH = 13;
    doc.setDrawColor(0);
    doc.setLineWidth(0.7);
    doc.rect(MARGIN, blocoY, USABLE_W, blocoH);
    doc.setLineWidth(0.5);

    const larguras = BLOCO_PROPS.map((f) => USABLE_W * f);
    const titulos = ["MOTORISTA", "PLACA", "VEÍCULO", "H. SAÍDA", "DATA DA VIAGEM"];
    const valores = [motorista, placa, veiculo, horaSaida, dataViagem];

    let x = MARGIN;
    for (let i = 0; i < larguras.length; i++) {
      if (i > 0) doc.line(x, blocoY, x, blocoY + blocoH);
      const w = larguras[i]!;

      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.8);
      doc.text(titulos[i]!, x + 2, blocoY + 4);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(10);
      const usadas = (doc.splitTextToSize(valores[i]!, w - 4) as string[]).slice(0, 2);
      if (usadas.length > 1) doc.setFontSize(8);
      usadas.forEach((ln, k) => {
        doc.text(ln, x + 2, blocoY + (usadas.length > 1 ? 8 + k * 3.6 : 10));
      });

      x += w;
    }

    // ---------------- BLOCO 3 — Tabela de pacientes ----------------
    const startIndex = p * linhasPorPagina;
    const fatia = pacientes.slice(startIndex, startIndex + linhasPorPagina);
    const body: string[][] = fatia.map((r, i) => {
      const acomp = getAcompanhantes(r);
      const endereco = [r.logradouro, r.numero, r.complemento].filter(Boolean).join(", ").toUpperCase();
      const especial = temAtencaoOperacional(r) ? " *" : "";
      const sufixoAcomp = acomp.length > 0 ? ` (+${acomp.length})` : "";
      return [
        String(startIndex + i + 1).padStart(2, "0"),
        `${(r.nome_paciente || "").toUpperCase()}${sufixoAcomp}${especial}`,
        acomp.length > 0 ? "S" : "N",
        String(1 + acomp.length),
        endereco,
        (r.bairro || "").toUpperCase(),
        (r.horario_procedimento || "").slice(0, 5),
        (r.horario_saida || "").slice(0, 5),
        (r.procedimento || "").toUpperCase(),
        formatarTelefone((r.telefone || "").replace(/\D/g, "")),
        (r.unidade_destino || "").toUpperCase(),
        (r.municipio_destino || "").toUpperCase(),
      ];
    });

    autoTable(doc, {
      startY: blocoY + blocoH + 3,
      head: [
        [
          "Nº",
          "NOME DO PACIENTE",
          "AC",
          "QTD",
          "ENDEREÇO DO PACIENTE",
          "BAIRRO",
          "ATEND.",
          "H. SAÍDA",
          "PROC.",
          "TELEFONE",
          "LOCAL DE ATENDIMENTO",
          "CIDADE",
        ],
      ],
      body: body.length > 0 ? body : [["", "", "", "", "", "", "", "", "", "", "", ""]],
      theme: "grid",
      margin: { left: MARGIN, right: MARGIN },
      tableWidth: USABLE_W,
      tableLineColor: 0,
      tableLineWidth: 0.7,
      styles: {
        font: "helvetica",
        fontStyle: "bold",
        fontSize: 7.5,
        cellPadding: { top: 1.5, right: 1.5, bottom: 1.5, left: 1.5 },
        valign: "middle",
        textColor: 0,
        lineColor: 0,
        lineWidth: 0.4,
        minCellHeight: ROW_H,
        overflow: "linebreak",
      },
      headStyles: {
        fillColor: [225, 225, 225],
        textColor: 0,
        fontStyle: "bold",
        fontSize: 6.8,
        halign: "center",
        valign: "middle",
        lineWidth: 0.6,
        minCellHeight: HEAD_H,
        cellPadding: { top: 1, right: 0.8, bottom: 1, left: 0.8 },
      },
      columnStyles: {
        0: { cellWidth: COLS[0], halign: "center", fontSize: 7.5 },
        1: { cellWidth: COLS[1], fontSize: 7.8, overflow: "linebreak" },
        2: { cellWidth: COLS[2], halign: "center" },
        3: { cellWidth: COLS[3], halign: "center" },
        4: { cellWidth: COLS[4], fontSize: 7.6, overflow: "linebreak" },
        5: { cellWidth: COLS[5], fontSize: 7.4, overflow: "linebreak" },
        6: { cellWidth: COLS[6], halign: "center" },
        7: { cellWidth: COLS[7], halign: "center" },
        8: { cellWidth: COLS[8], fontSize: 7, overflow: "linebreak" },
        9: { cellWidth: COLS[9], halign: "center", fontSize: 7.4 },
        10: { cellWidth: COLS[10], fontSize: 7, overflow: "linebreak" },
        11: { cellWidth: COLS[11], halign: "center", fontSize: 7, overflow: "linebreak" },
      },
      // Ajuste pontual: reduz a fonte SOMENTE da célula muito longa (mínimo 6.5pt)
      didParseCell: (data) => {
        if (data.section !== "body") return;
        const texto = Array.isArray(data.cell.raw) ? data.cell.raw.join(" ") : String(data.cell.raw ?? "");
        const limites: Record<number, number> = { 1: 36, 4: 46, 5: 22, 8: 24, 10: 42 };
        const limite = limites[data.column.index];
        if (limite && texto.length > limite * 1.6) {
          data.cell.styles.fontSize = 6.5;
        }
      },
    });

    // ---------------- BLOCO 4 / 5 — Total, unidades e assinatura ----------------
    // @ts-expect-error lastAutoTable é adicionado pelo plugin autotable
    const finalY: number = doc.lastAutoTable?.finalY ?? PAGE_H - 30;

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.5);
    doc.text(`TOTAL DE PASSAGEIROS: ${totalPassageiros}`, MARGIN, finalY + 5);

    let cursorY = finalY + 5;

    if (temEspecial) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(6.8);
      doc.text(
        "* Paciente com orientação especial de transporte. Consultar equipe responsável.",
        MARGIN,
        finalY + 9.5,
      );
      cursorY = finalY + 9.5;
    }

    // Seção de endereços apenas na última página da viagem
    if (p === numPaginas - 1 && unidades.length > 0) {
      cursorY = desenharEnderecosUnidades(doc, unidades, cursorY + 8);
    }

    const assinaturaW = 70;
    const assinaturaX = PAGE_W - MARGIN - assinaturaW;
    const assinaturaY = Math.min(Math.max(cursorY + 8, finalY + 14), PAGE_H - 12);
    doc.setLineWidth(0.6);
    doc.setDrawColor(0);
    doc.line(assinaturaX, assinaturaY, PAGE_W - MARGIN, assinaturaY);
    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.5);
    doc.text("RESPONSÁVEL P/ DIVISÃO DE VEÍCULOS", assinaturaX + assinaturaW / 2, assinaturaY + 4, {
      align: "center",
    });

    doc.setFont("helvetica", "normal");
    doc.setFontSize(6);
    doc.text(`Página ${p + 1} de ${numPaginas}`, PAGE_W / 2, PAGE_H - 4, { align: "center" });
    doc.text(`Emitido em: ${new Date().toLocaleString("pt-BR")}`, MARGIN, PAGE_H - 4);
  }

  if (!docExistente) {
    const dataFmt = viagem.data_viagem.split("-").reverse().join("-");
    const placaFmt = placa.replace(/-/g, "");
    const motFmt = motorista.replace(/\s+/g, "_");
    doc.save(`Folha_Saida_${dataFmt}_${placaFmt}_${motFmt}.pdf`);
  }

  return doc;
}

/**
 * Desenha a seção "ENDEREÇOS DAS UNIDADES" em duas colunas.
 * Cria nova página automaticamente se não houver espaço suficiente.
 * Retorna a coordenada Y final utilizada.
 */
function desenharEnderecosUnidades(doc: jsPDF, unidades: EnderecoUnidade[], y: number): number {
  const colW = USABLE_W / 2 - 4;
  const linhasPorUnidade = 2;
  const alturaUnidade = 3.6 * linhasPorUnidade + 2.2;
  const colunas = 2;
  const porColuna = Math.ceil(unidades.length / colunas);
  const alturaBloco = 6 + porColuna * alturaUnidade;

  if (y + alturaBloco > PAGE_H - 16) {
    doc.addPage();
    y = MARGIN + 4;
  }

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8);
  doc.text("ENDEREÇOS DAS UNIDADES", MARGIN, y);
  doc.setLineWidth(0.5);
  doc.line(MARGIN, y + 1.4, MARGIN + 55, y + 1.4);

  let maxY = y + 5;
  unidades.forEach((u, i) => {
    const col = Math.floor(i / porColuna);
    const idxNaColuna = i % porColuna;
    const x = MARGIN + col * (colW + 8);
    const baseY = y + 5 + idxNaColuna * alturaUnidade;

    doc.setFont("helvetica", "bold");
    doc.setFontSize(7.2);
    const nomeLinha = (doc.splitTextToSize(u.nome, colW) as string[])[0] ?? u.nome;
    doc.text(nomeLinha, x, baseY + 3);

    const partes: string[] = [];
    if (u.cep) partes.push(`CEP: ${u.cep}`);
    if (u.endereco) partes.push(u.endereco);
    if (u.bairro) partes.push(u.bairro);
    if (u.municipio) partes.push(u.municipio);

    doc.setFont("helvetica", "normal");
    doc.setFontSize(6.8);
    const detalhe = (doc.splitTextToSize(partes.join(" — "), colW) as string[])[0] ?? "";
    if (detalhe) doc.text(detalhe, x, baseY + 6.4);

    maxY = Math.max(maxY, baseY + 6.4);
  });

  return maxY;
}

/**
 * Gera UM ÚNICO PDF contendo a Folha de Saída de várias viagens.
 * Cada viagem inicia em uma nova página; o layout individual é preservado.
 * Ordena por horário de saída crescente.
 */
export async function gerarFolhasSaidaConjuntoPDF(viagens: Viagem[], dataRef?: string) {
  const lista = [...viagens].sort((a, b) =>
    (a.horario_saida || "").localeCompare(b.horario_saida || ""),
  );
  if (lista.length === 0) throw new Error("Nenhuma viagem para gerar.");

  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });

  for (let i = 0; i < lista.length; i++) {
    if (i > 0) doc.addPage();
    await gerarFolhaSaidaPDF(lista[i], doc);
  }

  const dataFmt = (dataRef || lista[0].data_viagem).split("-").reverse().join("-");
  doc.save(`Folhas_Saida_${dataFmt}.pdf`);
  return doc;
}

function formatarTelefone(v: string) {
  if (!v) return "";
  if (v.length === 11) return `(${v.slice(0, 2)}) ${v.slice(2, 7)}-${v.slice(7)}`;
  if (v.length === 10) return `(${v.slice(0, 2)}) ${v.slice(2, 6)}-${v.slice(6)}`;
  return v;
}
