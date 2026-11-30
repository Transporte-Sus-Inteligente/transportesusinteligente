import { carregarPDF } from "@/lib/carregarPDF";
import type jsPDF from "jspdf";
import { formatarDataBR } from "@/lib/formatarData";
import { getAcompanhantes } from "./agendamentos";
import { type Viagem } from "./viagens";
import { motoristaEhObrigatorio } from "./veiculos";
import { temAtencaoOperacional } from "./alertasOperacionais";
import { supabase } from "@/integrations/supabase/client";
import { formatarCEP, normNome } from "./unidades";
import { bairroLocalEmbarque, textoLocalEmbarque } from "./localEmbarque";

// Campos opcionais de viagem podem existir antes da atualização dos tipos gerados.
type PacienteFolhaSaida = Viagem["pacientes"][number] & {
  telefone_viagem?: string | null;
  ponto_referencia_embarque?: string | null;
};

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
/** Altura de linha: adaptativa entre o mínimo legível e o confortável. */
const ROW_H_MIN = 6.2;
const ROW_H_MAX = 8.6;
const HEAD_H = 8;
/** Altura reservada abaixo da tabela (totais, assinatura, rodapé) — sem endereços. */
const RESERVA_BASE = 22;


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
// (Cabeçalho institucional é 100% textual — sem logotipo)
// ---------------------------------------------------------------------------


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
  const { jsPDF, autoTable } = await carregarPDF();
  const doc = docExistente || new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });

  const unidades = await unidadesDaViagem(viagem);
  let unidadesDesenhadas = false;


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

  // ------------------- Montagem das linhas (uma linha por agendamento) -------------------
  const bodyAll: string[][] = pacientes.map((r: PacienteFolhaSaida, i) => {
    const acomp = getAcompanhantes(r);
    const enderecoResidencial = [r.logradouro, r.numero, r.complemento]
      .filter(Boolean)
      .join(", ")
      .toUpperCase();
    // A decisão é feita individualmente para cada agendamento da viagem.
    // Nunca usar um modo de embarque ou bairro comum à viagem inteira.
    const endereco = textoLocalEmbarque(r.local_embarque, enderecoResidencial);
    const bairroPonto = bairroLocalEmbarque(r.local_embarque);
    const bairroEmbarque = bairroPonto || (r.bairro || "").toUpperCase();
    const referenciaEmbarque =
      !bairroPonto ? (r.ponto_referencia_embarque || "").trim().toUpperCase() : "";
    const enderecoComReferencia = referenciaEmbarque
      ? `${endereco}${endereco ? " — " : ""}REF.: ${referenciaEmbarque}`
      : endereco;
    const especial = temAtencaoOperacional(r) ? " *" : "";
    const sufixoAcomp = acomp.length > 0 ? ` (+${acomp.length})` : "";
    return [
      String(i + 1).padStart(2, "0"),
      `${(r.nome_paciente || "").toUpperCase()}${sufixoAcomp}${especial}`,
      acomp.length > 0 ? "S" : "N",
      String(1 + acomp.length),
      enderecoComReferencia,
      bairroEmbarque,
      (r.horario_procedimento || "").slice(0, 5),
      (r.horario_saida || "").slice(0, 5),
      (r.procedimento || "").toUpperCase(),
      formatarTelefone((r.telefone_viagem || r.telefone || "").replace(/\D/g, "")),
      (r.unidade_destino || "").toUpperCase(),
      (r.municipio_destino || "").toUpperCase(),
    ];
  });

  // ------------------- Paginação com espaço reservado para os endereços -------------------
  const hUnidades = unidades.length > 0 ? alturaBlocoUnidades(unidades) : 0;
  const extraEspecial = temEspecial ? 4.5 : 0;
  const inicioTabela = MARGIN + 34; // cabeçalho compacto + bloco de dados da viagem
  const reserva = RESERVA_BASE + extraEspecial + hUnidades;
  const alturaDisponivel = PAGE_H - inicioTabela - reserva - HEAD_H;

  // Estima quantas linhas de texto cada registro ocupará nas colunas que quebram.
  const COLS_QUEBRA: Array<[number, number]> = [
    [1, 7.8],
    [4, 7.6],
    [5, 7.4],
    [8, 7],
    [10, 7],
  ];
  const linhasTexto = bodyAll.map((row) => {
    let max = 1;
    for (const [idx, size] of COLS_QUEBRA) {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(size);
      const partes = doc.splitTextToSize(row[idx] ?? "", COLS[idx]! - 2.8) as string[];
      max = Math.max(max, partes.length);
    }
    return max;
  });

  const cabeConfortavel = linhasTexto.reduce((s, l) => s + Math.max(ROW_H_MIN, l * 3.4 + 2), 0);
  const compacto = cabeConfortavel > alturaDisponivel;
  const padding = compacto ? 0.9 : 1.4;
  const lineH = compacto ? 3.1 : 3.4;
  const rowMin = compacto ? ROW_H_MIN : ROW_H_MIN + 0.6;
  const alturas = linhasTexto.map((l) => Math.max(rowMin, l * lineH + padding * 2));

  // Distribui as linhas por página respeitando o espaço reservado abaixo da tabela.
  const paginas: Array<{ inicio: number; fim: number }> = [];
  {
    let inicio = 0;
    let acc = 0;
    for (let i = 0; i < alturas.length; i++) {
      const h = alturas[i]!;
      if (acc + h > alturaDisponivel && i > inicio) {
        paginas.push({ inicio, fim: i });
        inicio = i;
        acc = 0;
      }
      acc += h;
    }
    paginas.push({ inicio, fim: alturas.length });
  }
  const numPaginas = paginas.length;

  // Em página única com sobra, distribui o espaço restante entre as linhas.
  const folga =
    numPaginas === 1 && alturas.length > 0
      ? Math.min(
          ROW_H_MAX - rowMin,
          (alturaDisponivel - alturas.reduce((s, h) => s + h, 0)) / alturas.length,
        )
      : 0;
  const rowH = rowMin + Math.max(0, folga);


  for (let p = 0; p < numPaginas; p++) {
    if (p > 0) doc.addPage();

    // ---------------- BLOCO 1 — Cabeçalho institucional (sem logo) ----------------
    doc.setTextColor(0);



    const HEADER_H = 18;
    const textoX = MARGIN;
    const topo = MARGIN;

    doc.setFont("helvetica", "bold");
    doc.setFontSize(8.2);
    doc.text("ESTADO DO RIO DE JANEIRO", textoX, topo + 3.5);
    doc.text("PREFEITURA MUNICIPAL DE BARRA DO PIRAÍ", textoX, topo + 8);
    doc.text("SECRETARIA MUNICIPAL DE SAÚDE", textoX, topo + 12.5);
    doc.text("DEPARTAMENTO DE TRANSPORTE", textoX, topo + 17);

    doc.setFont("helvetica", "bold");
    doc.setFontSize(13);
    doc.text("FOLHA DE SAÍDA DO MOTORISTA", PAGE_W / 2 + 12, topo + 10.5, { align: "center" });

    doc.setFont("helvetica", "bold");
    doc.setFontSize(6.5);
    const legX = PAGE_W - MARGIN;
    doc.text("AC - Acompanhante", legX, topo + 3.5, { align: "right" });
    doc.text("QTD - Quantidade", legX, topo + 7.5, { align: "right" });
    doc.text("H. - Hora", legX, topo + 11.5, { align: "right" });
    doc.text("PROC. - Procedimento", legX, topo + 15.5, { align: "right" });

    // ---------------- BLOCO 2 — Dados da viagem ----------------
    const blocoY = topo + HEADER_H + 1.5;

    const blocoH = 11;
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
      doc.setFontSize(6.6);
      doc.text(titulos[i]!, x + 2, blocoY + 3.4);

      doc.setFont("helvetica", "bold");
      doc.setFontSize(9.5);
      const usadas = (doc.splitTextToSize(valores[i]!, w - 4) as string[]).slice(0, 2);
      if (usadas.length > 1) doc.setFontSize(7.6);
      usadas.forEach((ln, k) => {
        doc.text(ln, x + 2, blocoY + (usadas.length > 1 ? 6.8 + k * 3.3 : 8.8));
      });


      x += w;
    }

    // ---------------- BLOCO 3 — Tabela de pacientes ----------------
    const startIndex = paginas[p]!.inicio;
    const body: string[][] = bodyAll.slice(startIndex, paginas[p]!.fim);


    autoTable(doc, {
      startY: blocoY + blocoH + 2,
      head: [
        [
          "Nº",
          "NOME DO PACIENTE",
          "AC",
          "QTD",
          "ENDEREÇO DE EMBARQUE / REFERÊNCIA",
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
        cellPadding: { top: padding, right: 1.4, bottom: padding, left: 1.4 },
        valign: "middle",
        textColor: 0,
        lineColor: 0,
        lineWidth: 0.4,
        minCellHeight: rowH,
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

    // Endereços das unidades: o espaço já foi reservado na paginação, então
    // desenhamos na última página da viagem — nunca em uma página extra.
    if (!unidadesDesenhadas && unidades.length > 0 && p === numPaginas - 1) {
      cursorY = desenharEnderecosUnidades(doc, unidades, cursorY + 6);
      unidadesDesenhadas = true;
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

/** Altura estimada (mm) da seção de endereços — usada para reservar espaço na paginação. */
const UNID_ITEM_H = 4.6;

function colunasUnidades(n: number) {
  return n > 3 ? 2 : 1;
}

export function alturaBlocoUnidades(unidades: EnderecoUnidade[]): number {
  const cols = colunasUnidades(unidades.length);
  const porColuna = Math.ceil(unidades.length / cols);
  return 6 + porColuna * UNID_ITEM_H;
}

function linhaUnidade(u: EnderecoUnidade): string {
  const partes = [u.nome];
  if (u.endereco) partes.push(u.endereco.toUpperCase());
  if (u.bairro) partes.push(u.bairro.toUpperCase());
  if (u.municipio) partes.push(u.municipio.toUpperCase());
  if (u.cep) partes.push(`CEP ${u.cep}`);
  return partes.join(" — ");
}

/**
 * Desenha a seção "ENDEREÇOS DAS UNIDADES" em formato compacto (1 linha por unidade),
 * em uma ou duas colunas. Nunca cria página nova — o espaço é reservado antes.
 * Retorna a coordenada Y final utilizada.
 */
function desenharEnderecosUnidades(doc: jsPDF, unidades: EnderecoUnidade[], y: number): number {
  const cols = colunasUnidades(unidades.length);
  const colW = cols === 1 ? USABLE_W : USABLE_W / 2 - 4;
  const porColuna = Math.ceil(unidades.length / cols);

  doc.setFont("helvetica", "bold");
  doc.setFontSize(8.6);
  doc.text("ENDEREÇOS DAS UNIDADES", MARGIN, y);
  doc.setLineWidth(0.6);
  doc.line(MARGIN, y + 1.2, MARGIN + 58, y + 1.2);

  let maxY = y + 5;
  unidades.forEach((u, i) => {
    const col = Math.floor(i / porColuna);
    const idxNaColuna = i % porColuna;
    const x = MARGIN + col * (colW + 8);
    const baseY = y + 5 + idxNaColuna * UNID_ITEM_H;

    doc.setFont("helvetica", "bold");
    let size = 7.8;
    let linha = linhaUnidade(u);
    while (size > 6.2 && doc.getStringUnitWidth(linha) * size * 0.3528 > colW) {
      size -= 0.2;
    }
    doc.setFontSize(size);
    linha = (doc.splitTextToSize(linha, colW) as string[])[0] ?? linha;
    doc.text(linha, x, baseY + 3);

    maxY = Math.max(maxY, baseY + 3);
  });

  return maxY;
}



/**
 * Gera UM ÚNICO PDF contendo a Folha de Saída de várias viagens.
 * Cada viagem inicia em uma nova página; o layout individual é preservado.
 * Ordena por horário de saída crescente.
 */
export async function gerarFolhasSaidaConjuntoPDF(viagens: Viagem[], dataRef?: string) {
  const { jsPDF, autoTable } = await carregarPDF();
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
