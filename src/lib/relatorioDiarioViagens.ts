import { carregarPDF } from "@/lib/carregarPDF";
import type jsPDF from "jspdf";
import { formatarDataBR } from "@/lib/formatarData";
import { getAcompanhantes } from "./agendamentos";
import { motoristaEhObrigatorio, type Veiculo } from "./veiculos";
import { hhmm, rotuloMotorista, type UtilizacaoExtra } from "./utilizacoesExtras";
import type { Viagem } from "./viagens";
import {
  TEXTO_EMBARQUE_LEGADO,
  TEXTO_EMBARQUE_POLO,
  TEXTO_EMBARQUE_PRACA,
} from "./localEmbarque";

// ============================================================
// RELATÓRIO DIÁRIO DE VIAGENS (gerencial, uma linha por viagem)
// Somente leitura. Não inclui dados clínicos ou pessoais sensíveis.
// ============================================================

export type LinhaViagemDia = {
  numero: string;
  saida: string;
  retorno: string;
  veiculo: string;
  placa: string;
  motorista: string;
  destino: string;
  unidades: string;
  pacientes: number;
  passageiros: number;
  situacao: string;
  observacao: string;
};

export type LinhaExtraDia = {
  saida: string;
  retorno: string;
  veiculo: string;
  motorista: string;
  finalidade: string;
  destino: string;
  situacao: string;
};

export type ResumoDia = {
  totalViagens: number;
  veiculosUtilizados: number;
  totalPacientes: number;
  totalPassageiros: number;
  viagensMotoristaNominal: number;
  viagensPlantao: number;
  viagensMotoristaExterno: number;
  utilizacoesExtras: number;
  totalUtilizacoesFrota: number;
};

export type RelatorioDiarioViagens = {
  data: string;
  linhas: LinhaViagemDia[];
  extras: LinhaExtraDia[];
  resumo: ResumoDia;
};

function up(s: string | null | undefined): string {
  return String(s ?? "").trim().toUpperCase();
}

/** Motorista conforme a regra operacional: nome, PLANTÃO ou MOTORISTA EXTERNO. Nunca null. */
function motoristaDaViagem(v: Viagem): string {
  if (!motoristaEhObrigatorio(v.veiculo?.tipo)) return "MOTORISTA EXTERNO";
  if (v.modo_motorista === "plantao") return "PLANTÃO";
  return up(v.motorista_nome) || "—";
}

/** Situação agregada da viagem a partir dos status reais dos agendamentos. */
function situacaoDaViagem(v: Viagem): string {
  const status = v.pacientes.map((p) => String(p.status));
  if (status.length === 0) return "Programada";
  if (status.every((s) => s === "Cancelado")) return "Cancelada";
  if (status.every((s) => s === "Realizado" || s === "Faltou" || s === "Cancelado")) return "Concluída";
  if (status.some((s) => s === "Realizado" || s === "Faltou")) return "Em andamento";
  return "Programada";
}

function observacaoLogistica(v: Viagem): string {
  for (const p of v.pacientes) {
    const obs = String(p.observacao_viagem ?? "").trim();
    if (obs) return obs;
  }
  return "";
}

export function montarRelatorioDiario(
  data: string,
  viagens: Viagem[],
  extras: UtilizacaoExtra[],
  veiculos: Veiculo[],
): RelatorioDiarioViagens {
  const ordenadas = [...viagens].sort(
    (a, b) =>
      hhmm(a.horario_saida).localeCompare(hhmm(b.horario_saida)) ||
      a.veiculo_nome.localeCompare(b.veiculo_nome, "pt-BR"),
  );

  const linhas: LinhaViagemDia[] = ordenadas.map((v, i) => {
    const unidades = Array.from(new Set(v.pacientes.map((p) => up(p.unidade_destino)).filter(Boolean)));
    const municipios =
      v.municipios_destino.length > 0
        ? v.municipios_destino.map(up)
        : [up(v.municipio_destino_principal)].filter(Boolean);
    const passageiros = v.pacientes.reduce((s, p) => s + 1 + getAcompanhantes(p).length, 0);
    return {
      numero: String(i + 1).padStart(2, "0"),
      saida: hhmm(v.horario_saida),
      retorno: hhmm(v.horario_retorno_previsto),
      veiculo: up(v.veiculo_nome) || "—",
      placa: up(v.veiculo_placa) || "—",
      motorista: motoristaDaViagem(v),
      destino: municipios.join(" / ") || "—",
      unidades: unidades.join(" / "),
      pacientes: v.pacientes.length,
      passageiros,
      situacao: situacaoDaViagem(v),
      observacao: observacaoLogistica(v),
    };
  });

  const vmap = new Map(veiculos.map((v) => [v.id, v]));
  const extrasOrdenadas = [...extras].sort((a, b) => hhmm(a.hora_saida).localeCompare(hhmm(b.hora_saida)));
  const linhasExtras: LinhaExtraDia[] = extrasOrdenadas.map((u) => {
    const veic = vmap.get(u.veiculo_id);
    return {
      saida: hhmm(u.hora_saida),
      retorno: hhmm(u.hora_retorno),
      veiculo: up(veic?.nome) || "—",
      motorista: rotuloMotorista(u),
      finalidade: String(u.finalidade ?? u.tipo_utilizacao ?? "").trim() || "—",
      destino: [u.destino, u.municipio].filter(Boolean).join(" · ") || "—",
      situacao: u.status === "cancelada" ? "Cancelada" : "Ativa",
    };
  });

  const veiculosUsados = new Set<string>();
  for (const v of ordenadas) if (v.veiculo_id) veiculosUsados.add(v.veiculo_id);
  for (const u of extras) if (u.status !== "cancelada") veiculosUsados.add(u.veiculo_id);

  const resumo: ResumoDia = {
    totalViagens: linhas.length,
    veiculosUtilizados: veiculosUsados.size,
    totalPacientes: linhas.reduce((s, l) => s + l.pacientes, 0),
    totalPassageiros: linhas.reduce((s, l) => s + l.passageiros, 0),
    viagensMotoristaNominal: linhas.filter((l) => l.motorista !== "PLANTÃO" && l.motorista !== "MOTORISTA EXTERNO" && l.motorista !== "—").length,
    viagensPlantao: linhas.filter((l) => l.motorista === "PLANTÃO").length,
    viagensMotoristaExterno: linhas.filter((l) => l.motorista === "MOTORISTA EXTERNO").length,
    utilizacoesExtras: extras.filter((u) => u.status !== "cancelada").length,
    totalUtilizacoesFrota: 0,
  };
  resumo.totalUtilizacoesFrota = resumo.totalViagens + resumo.utilizacoesExtras;

  return { data, linhas, extras: linhasExtras, resumo };
}

function nomeArquivo(data: string, ext: string) {
  const [y, m, d] = data.split("-");
  return `Relatorio_Diario_Viagens_${d}-${m}-${y}.${ext}`;
}

// ---------------- PDF (A4 paisagem) ----------------

export async function gerarRelatorioDiarioPDF(rel: RelatorioDiarioViagens) {
  const { jsPDF, autoTable } = await carregarPDF();
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();
  const margin = 10;

  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text("PREFEITURA MUNICIPAL DE BARRA DO PIRAÍ", margin, margin + 2);
  doc.text("SECRETARIA MUNICIPAL DE SAÚDE", margin, margin + 6);
  doc.text("DEPARTAMENTO DE TRANSPORTE", margin, margin + 10);
  doc.setFontSize(14);
  doc.text("RELATÓRIO DIÁRIO DE VIAGENS", pageWidth / 2, margin + 4, { align: "center" });
  doc.setFontSize(11);
  doc.text(`Data: ${formatarDataBR(rel.data)}`, pageWidth / 2, margin + 10, { align: "center" });

  autoTable(doc, {
    startY: margin + 16,
    margin: { left: margin, right: margin },
    head: [["Nº", "Saída", "Retorno", "Veículo", "Placa", "Motorista", "Destino", "Unidades", "Pac.", "Pass.", "Situação", "Observação"]],
    body:
      rel.linhas.length > 0
        ? rel.linhas.map((l) => [
            l.numero, l.saida, l.retorno, l.veiculo, l.placa, l.motorista,
            l.destino, l.unidades, String(l.pacientes), String(l.passageiros), l.situacao, l.observacao,
          ])
        : [["—", "", "", "Nenhuma viagem programada", "", "", "", "", "", "", "", ""]],
    styles: { fontSize: 7, cellPadding: 1.2, overflow: "linebreak", textColor: 20, lineColor: 120, lineWidth: 0.1 },
    headStyles: { fillColor: [230, 230, 230], textColor: 20, fontStyle: "bold" },
    columnStyles: {
      0: { cellWidth: 8, halign: "center" },
      1: { cellWidth: 13, halign: "center" },
      2: { cellWidth: 15, halign: "center" },
      3: { cellWidth: 30 },
      4: { cellWidth: 20 },
      5: { cellWidth: 32 },
      6: { cellWidth: 38 },
      7: { cellWidth: 45 },
      8: { cellWidth: 11, halign: "right" },
      9: { cellWidth: 13, halign: "right" },
      10: { cellWidth: 22 },
      11: { cellWidth: 30 },
    },
  });

  let y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;

  if (rel.extras.length > 0) {
    doc.setFont("helvetica", "bold");
    doc.setFontSize(10);
    doc.text("OUTRAS UTILIZAÇÕES DA FROTA", margin, y);
    autoTable(doc, {
      startY: y + 2,
      margin: { left: margin, right: margin },
      head: [["Saída", "Retorno", "Veículo", "Motorista", "Finalidade", "Destino", "Situação"]],
      body: rel.extras.map((e) => [e.saida, e.retorno, e.veiculo, e.motorista, e.finalidade, e.destino, e.situacao]),
      styles: { fontSize: 7, cellPadding: 1.2, overflow: "linebreak", textColor: 20, lineColor: 120, lineWidth: 0.1 },
      headStyles: { fillColor: [230, 230, 230], textColor: 20, fontStyle: "bold" },
    });
    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 6;
  }

  const r = rel.resumo;
  const resumoLinhas = [
    `Total de viagens: ${r.totalViagens}`,
    `Veículos utilizados: ${r.veiculosUtilizados}`,
    `Pacientes: ${r.totalPacientes}`,
    `Passageiros: ${r.totalPassageiros}`,
    `Viagens com motorista nominal: ${r.viagensMotoristaNominal}`,
    `Viagens em Plantão: ${r.viagensPlantao}`,
    `Viagens com motorista externo: ${r.viagensMotoristaExterno}`,
    `Viagens de pacientes: ${r.totalViagens} · Utilizações extras: ${r.utilizacoesExtras} · Total de utilizações da frota: ${r.totalUtilizacoesFrota}`,
  ];

  if (y > doc.internal.pageSize.getHeight() - 40) {
    doc.addPage();
    y = margin + 6;
  }
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.text("RESUMO DO DIA", margin, y);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  resumoLinhas.forEach((t, i) => doc.text(t, margin, y + 5 + i * 4.5));

  doc.save(nomeArquivo(rel.data, "pdf"));
}

// ---------------- Excel ----------------

export async function gerarRelatorioDiarioExcel(rel: RelatorioDiarioViagens) {
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new();

  const viagens = rel.linhas.map((l) => ({
    "Nº": l.numero,
    "Data": formatarDataBR(rel.data),
    "Saída": l.saida,
    "Retorno": l.retorno,
    "Veículo": l.veiculo,
    "Placa": l.placa,
    "Motorista": l.motorista,
    "Destino": l.destino,
    "Unidades": l.unidades,
    "Pacientes": l.pacientes,
    "Passageiros": l.passageiros,
    "Situação": l.situacao,
    "Observação": l.observacao,
  }));
  const wsViagens = XLSX.utils.json_to_sheet(viagens.length > 0 ? viagens : [{ "Nº": "", Data: formatarDataBR(rel.data) }]);
  wsViagens["!cols"] = [6, 12, 8, 9, 22, 12, 24, 30, 40, 11, 12, 16, 40].map((w) => ({ wch: w }));
  wsViagens["!freeze"] = { xSplit: 0, ySplit: 1 };
  wsViagens["!autofilter"] = { ref: XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: Math.max(1, viagens.length), c: 12 } }) };
  XLSX.utils.book_append_sheet(wb, wsViagens, "Viagens do Dia");

  const extras = rel.extras.map((e) => ({
    "Data": formatarDataBR(rel.data),
    "Saída": e.saida,
    "Retorno": e.retorno,
    "Veículo": e.veiculo,
    "Motorista": e.motorista,
    "Finalidade": e.finalidade,
    "Destino": e.destino,
    "Situação": e.situacao,
  }));
  const wsExtras = XLSX.utils.json_to_sheet(extras.length > 0 ? extras : [{ Data: formatarDataBR(rel.data) }]);
  wsExtras["!cols"] = [12, 8, 9, 22, 24, 34, 28, 12].map((w) => ({ wch: w }));
  wsExtras["!freeze"] = { xSplit: 0, ySplit: 1 };
  XLSX.utils.book_append_sheet(wb, wsExtras, "Utilizações Extras");

  const r = rel.resumo;
  const wsResumo = XLSX.utils.json_to_sheet([
    { Indicador: "Data", Valor: formatarDataBR(rel.data) },
    { Indicador: "Total de viagens", Valor: r.totalViagens },
    { Indicador: "Veículos utilizados", Valor: r.veiculosUtilizados },
    { Indicador: "Pacientes transportados", Valor: r.totalPacientes },
    { Indicador: "Passageiros (pacientes + acompanhantes)", Valor: r.totalPassageiros },
    { Indicador: "Viagens com motorista nominal", Valor: r.viagensMotoristaNominal },
    { Indicador: "Viagens em Plantão", Valor: r.viagensPlantao },
    { Indicador: "Viagens com motorista externo", Valor: r.viagensMotoristaExterno },
    { Indicador: "Utilizações extras", Valor: r.utilizacoesExtras },
    { Indicador: "Total de utilizações de veículos no dia", Valor: r.totalUtilizacoesFrota },
  ]);
  wsResumo["!cols"] = [{ wch: 44 }, { wch: 16 }];
  XLSX.utils.book_append_sheet(wb, wsResumo, "Resumo");

  XLSX.writeFile(wb, nomeArquivo(rel.data, "xlsx"));
}

// ---------------- Relatório da Mesa ----------------

export type LinhaRelatorioMesa = {
  id: string;
  paciente: string;
  horarioSaida: string;
  localEmbarque: string;
  telefone: string;
};

export type GrupoRelatorioMesa = {
  id: string;
  motorista: string;
  veiculo: string;
  placa: string;
  destino: string;
  horarioInicial: string;
  pacientes: LinhaRelatorioMesa[];
};

export type RelatorioMesa = {
  data: string;
  grupos: GrupoRelatorioMesa[];
};

function formatarTelefoneMesa(valor: string): string {
  const digitos = valor.replace(/\D/g, "");
  if (digitos.length === 11) return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 7)}-${digitos.slice(7)}`;
  if (digitos.length === 10) return `(${digitos.slice(0, 2)}) ${digitos.slice(2, 6)}-${digitos.slice(6)}`;
  if (digitos.length === 9) return `${digitos.slice(0, 5)}-${digitos.slice(5)}`;
  if (digitos.length === 8) return `${digitos.slice(0, 4)}-${digitos.slice(4)}`;
  return valor;
}

function localEmbarqueDaMesa(p: Viagem["pacientes"][number]): string {
  const local = String(p.local_embarque ?? "").trim().toLowerCase();

  if (local === "praca") return TEXTO_EMBARQUE_PRACA;
  if (local === "polo") return TEXTO_EMBARQUE_POLO;
  if (local === "praca_polo") return TEXTO_EMBARQUE_LEGADO;

  const endereco = [p.logradouro, p.numero].filter(Boolean).join(", ");
  return endereco ? `RESIDÊNCIA - ${up(endereco)}` : "RESIDÊNCIA";
}

export function montarRelatorioDaMesa(data: string, viagens: Viagem[]): RelatorioMesa {
  const grupos = new Map<string, GrupoRelatorioMesa & { ids: Set<string>; destinos: Set<string> }>();

  for (const viagem of viagens) {
    const motorista = motoristaDaViagem(viagem);
    const chaveMotorista = viagem.motorista_ref || motorista;
    const idGrupo = `${viagem.veiculo_id}|${chaveMotorista}`;
    let grupo = grupos.get(idGrupo);

    if (!grupo) {
      grupo = {
        id: idGrupo,
        motorista,
        veiculo: up(viagem.veiculo_nome) || "—",
        placa: up(viagem.veiculo_placa) || "—",
        destino: "",
        horarioInicial: "",
        pacientes: [],
        ids: new Set<string>(),
        destinos: new Set<string>(),
      };
      grupos.set(idGrupo, grupo);
    }

    for (const paciente of viagem.pacientes) {
      const destino = up(paciente.municipio_destino);
      if (destino) grupo.destinos.add(destino);

      if (grupo.ids.has(paciente.id)) continue;
      grupo.ids.add(paciente.id);

      const horarioSaida = hhmm(paciente.horario_saida || viagem.horario_saida);
      grupo.pacientes.push({
        id: paciente.id,
        paciente: up(paciente.nome_paciente) || "—",
        horarioSaida,
        localEmbarque: localEmbarqueDaMesa(paciente),
        telefone: formatarTelefoneMesa(
          String(
            (paciente as typeof paciente & { telefone_viagem?: string | null }).telefone_viagem ||
              paciente.telefone ||
              "",
          ).trim(),
        ),
      });
    }
  }

  const resultado = [...grupos.values()].map(({ ids: _ids, destinos, ...grupo }) => {
    grupo.destino = [...destinos].join(" / ") || "—";
    grupo.pacientes.sort(
      (a, b) =>
        a.horarioSaida.localeCompare(b.horarioSaida) ||
        a.paciente.localeCompare(b.paciente, "pt-BR"),
    );
    grupo.horarioInicial = grupo.pacientes[0]?.horarioSaida ?? "";
    return grupo;
  });

  resultado.sort(
    (a, b) =>
      a.horarioInicial.localeCompare(b.horarioInicial) ||
      a.motorista.localeCompare(b.motorista, "pt-BR") ||
      a.veiculo.localeCompare(b.veiculo, "pt-BR"),
  );

  return { data, grupos: resultado };
}

function nomeArquivoMesa(data: string, ext: string) {
  const [y, m, d] = data.split("-");
  return `Relatorio_da_Mesa_${d}-${m}-${y}.${ext}`;
}

function cabecalhoRelatorioMesa(doc: jsPDF, data: string) {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("RELATÓRIO DA MESA", pageWidth / 2, 11, { align: "center" });
  doc.setFontSize(10);
  doc.text(`DATA: ${formatarDataBR(data)}`, pageWidth / 2, 18, { align: "center" });
}

export async function gerarRelatorioDaMesaPDF(rel: RelatorioMesa) {
  const { jsPDF, autoTable } = await carregarPDF();
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const margin = 10;
  const pageHeight = doc.internal.pageSize.getHeight();

  cabecalhoRelatorioMesa(doc, rel.data);
  let y = 27;

  if (rel.grupos.length === 0) {
    doc.setFont("helvetica", "normal");
    doc.setFontSize(10);
    doc.text("Nenhum paciente associado a viagens nesta data.", margin, y);
  }

  for (const grupo of rel.grupos) {
    // Reserva espaço para a identificação, o cabeçalho da tabela e linhas de pacientes.
    if (y + 50 > pageHeight - margin) {
      doc.addPage();
      cabecalhoRelatorioMesa(doc, rel.data);
      y = 27;
    }

    const desenharIdentificacaoGrupo = (topo: number) => {
      doc.setFont("helvetica", "bold");
      doc.setFontSize(9);
      doc.text(`MOTORISTA: ${grupo.motorista}`, margin, topo);
      doc.text(`VEÍCULO: ${grupo.veiculo}`, margin, topo + 5);
      doc.text(`PLACA: ${grupo.placa}`, margin, topo + 10);
      doc.text(`DESTINO: ${grupo.destino}`, margin, topo + 15);
    };

    desenharIdentificacaoGrupo(y);

    const paginaInicialTabela = doc.getNumberOfPages();
    autoTable(doc, {
      startY: y + 19,
      // Reserva o topo das páginas de continuação para repetir a identificação do grupo.
      margin: { top: 48, left: margin, right: margin, bottom: margin },
      head: [["PACIENTE", "HORÁRIO DE SAÍDA", "LOCAL DE EMBARQUE", "TELEFONE", "REGISTRO DO ATENDENTE"]],
      body: grupo.pacientes.map((p) => [
        p.paciente,
        p.horarioSaida,
        p.localEmbarque,
        p.telefone,
        "",
      ]),
      rowPageBreak: "avoid",
      styles: {
        fontSize: 8,
        cellPadding: 2,
        minCellHeight: 10,
        overflow: "linebreak",
        textColor: 20,
        lineColor: 120,
        lineWidth: 0.1,
        valign: "middle",
      },
      headStyles: { fillColor: [230, 230, 230], textColor: 20, fontStyle: "bold" },
      columnStyles: {
        0: { cellWidth: 42 },
        1: { cellWidth: 18, halign: "center" },
        2: { cellWidth: 62 },
        3: { cellWidth: 30 },
        4: { cellWidth: 38 },
      },
      didDrawPage: () => {
        cabecalhoRelatorioMesa(doc, rel.data);
        if (doc.getNumberOfPages() > paginaInicialTabela) {
          desenharIdentificacaoGrupo(27);
        }
      },
    });

    y = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 7;
  }

  doc.save(nomeArquivoMesa(rel.data, "pdf"));
}

export async function gerarRelatorioDaMesaExcel(rel: RelatorioMesa) {
  const XLSX = await import("xlsx");
  const aoa: (string | number)[][] = [[
    "MOTORISTA",
    "VEÍCULO",
    "PLACA",
    "DESTINO",
    "PACIENTE",
    "HORÁRIO DE SAÍDA",
    "LOCAL DE EMBARQUE",
    "REGISTRO DO ATENDENTE",
  ]];

  rel.grupos.forEach((grupo, grupoIndex) => {
    if (grupoIndex > 0) aoa.push(["", "", "", "", "", "", ""]);
    for (const paciente of grupo.pacientes) {
      aoa.push([
        grupo.motorista,
        grupo.veiculo,
        grupo.placa,
        grupo.destino,
        paciente.paciente,
        paciente.horarioSaida,
        paciente.localEmbarque,
        "",
      ]);
    }
  });

  if (rel.grupos.length === 0) aoa.push(["", "", "", "", "", "", "", ""]);

  const ws = XLSX.utils.aoa_to_sheet(aoa);
  ws["!cols"] = [28, 28, 14, 30, 34, 20, 52, 48].map((wch) => ({ wch }));
  ws["!freeze"] = { xSplit: 0, ySplit: 1 };
  ws["!autofilter"] = {
    ref: XLSX.utils.encode_range({
      s: { r: 0, c: 0 },
      e: { r: Math.max(1, aoa.length - 1), c: 6 },
    }),
  };

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Relatório da Mesa");
  XLSX.writeFile(wb, nomeArquivoMesa(rel.data, "xlsx"));
}
