import { carregarPDF } from "@/lib/carregarPDF";
import type jsPDF from "jspdf";
import { getAcompanhantes, type Agendamento } from "./agendamentos";
import type { Veiculo } from "./veiculos";

import { formatarDataBR } from "./formatarData";
export { formatarDataBR } from "./formatarData";

function acompString(r: Agendamento) {
  const list = getAcompanhantes(r);
  if (list.length === 0) return "";
  return list.map((a, i) => {
    const nome = (a.nome ?? "").trim() || "(a preencher)";
    return `${i + 1}) ${nome}${a.vinculo ? ` (${a.vinculo})` : ""}${a.cpf ? ` CPF ${a.cpf}` : ""}`;
  }).join(" | ");
}

export async function exportarExcel(rows: Agendamento[], nome = "agendamentos", veiculos: Veiculo[] = []) {
  const XLSX = await import("xlsx");
  const vMap = new Map(veiculos.map((v) => [v.id, v]));
  // Calcula ocupação por veículo + data
  const ocup = new Map<string, { ocupados: number; capacidade: number }>();
  for (const r of rows) {
    if (!r.veiculo_id) continue;
    const key = `${r.veiculo_id}|${r.data_viagem}`;
    const cap = vMap.get(r.veiculo_id)?.capacidade ?? 0;
    const cur = ocup.get(key) ?? { ocupados: 0, capacidade: cap };
    cur.ocupados += 1 + getAcompanhantes(r).length;
    cur.capacidade = cap;
    ocup.set(key, cur);
  }

  const data = rows.map((r) => {
    const acomp = getAcompanhantes(r);
    const key = r.veiculo_id ? `${r.veiculo_id}|${r.data_viagem}` : "";
    const oc = key ? ocup.get(key) : undefined;
    return {
      "Data da viagem": formatarDataBR(r.data_viagem),
      "Horário": r.horario_procedimento.slice(0, 5),
      "Município de destino": r.municipio_destino,
      "Unidade SUS de destino": r.unidade_destino,
      "Paciente": r.nome_paciente,
      "CPF": r.cpf,
      "Idade": r.idade ?? "",
      "Data de nascimento": r.data_nascimento ? formatarDataBR(r.data_nascimento) : "",
      "CEP": r.cep ?? "",
      "CNS": r.cns ?? "",
      "Raça/Cor": r.raca_cor ?? "",
      "Telefone": r.telefone,
      "Procedimento": r.procedimento,
      "Unidade solicitante": r.unidade_solicitante,
      "Horário de saída": r.horario_saida ? r.horario_saida.slice(0, 5) : "",
      "Local de saída": r.local_saida ?? "",
      "Acompanhantes": acompString(r),
      "Nº acompanhantes": acomp.length,
      "Total de passageiros (pac+acomp)": 1 + acomp.length,
      "Veículo": r.veiculo ?? "",
      "Placa": r.veiculo_placa ?? "",
      "Motorista": r.motorista_nome ?? "",
      "Telefone do motorista": r.motorista_telefone ?? "",
      "Capacidade do veículo": oc ? oc.capacidade || "" : "",
      "Ocupação do veículo (data)": oc ? `${oc.ocupados}` : "",
      "Vagas restantes": oc && oc.capacidade ? Math.max(0, oc.capacidade - oc.ocupados) : "",
      "Observação da viagem": r.observacao_viagem ?? "",
      "Observações": r.observacoes ?? "",
      "Status": r.status,
    };
  });

  const totalPacientes = rows.length;
  const totalAcomp = rows.reduce((s, r) => s + getAcompanhantes(r).length, 0);
  data.push({} as never);
  data.push({
    "Data da viagem": "TOTAIS",
    "Paciente": `${totalPacientes} pacientes`,
    "Nº acompanhantes": totalAcomp,
    "Status": `${totalPacientes + totalAcomp} passageiros`,
  } as never);

  const ws = XLSX.utils.json_to_sheet(data);
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Agendamentos");
  XLSX.writeFile(wb, `${nome}-${new Date().toISOString().slice(0, 10)}.xlsx`);
}

/** Planilha de Viagem: uma aba por veículo, com pacientes, acompanhantes e bloco de assinatura. */
export async function exportarPlanilhaViagem(rows: Agendamento[], veiculos: Veiculo[], dataISO: string) {
  const XLSX = await import("xlsx");
  const wb = XLSX.utils.book_new();
  const vMap = new Map(veiculos.map((v) => [v.id, v]));
  const porVeiculo = new Map<string, Agendamento[]>();
  for (const r of rows) {
    if (r.data_viagem !== dataISO) continue;
    const key = r.veiculo_id ?? "__sem__";
    if (!porVeiculo.has(key)) porVeiculo.set(key, []);
    porVeiculo.get(key)!.push(r);
  }
  if (porVeiculo.size === 0) {
    XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([["Sem agendamentos na data"]]), "Vazio");
  }
  for (const [vid, lista] of porVeiculo) {
    const v = vid === "__sem__" ? null : vMap.get(vid) ?? null;
    const titulo = v ? `${v.nome} · ${v.placa}` : "Sem veículo atribuído";
    const aoa: (string | number)[][] = [];
    aoa.push(["PLANILHA DE VIAGEM"]);
    aoa.push([`Data: ${formatarDataBR(dataISO)}`]);
    aoa.push([`Veículo: ${titulo}`]);
    aoa.push([`Motorista: ${v?.motorista_nome ?? "—"}  ·  Tel.: ${v?.motorista_telefone ?? "—"}`]);
    aoa.push([`Capacidade: ${v?.capacidade ?? "—"} lugares`]);
    aoa.push([]);
    aoa.push(["#", "Paciente", "CPF", "Endereço", "Bairro", "Cidade", "Telefone", "Procedimento", "Destino", "Acompanhante(s)", "Comorbidades"]);
    lista.forEach((r, i) => {
      const endereco = [r.logradouro, r.numero, r.complemento].filter(Boolean).join(", ");
      aoa.push([
        i + 1,
        r.nome_paciente,
        r.cpf,
        endereco,
        r.bairro ?? "",
        r.cidade ?? "",
        r.telefone,
        r.procedimento,
        `${r.municipio_destino} - ${r.unidade_destino}`,
        acompString(r) || "—",
        r.comorbidades ?? "",
      ]);
    });
    aoa.push([]);
    aoa.push(["ACOMPANHANTES ADICIONAIS (preenchimento manual)"]);
    aoa.push(["#", "Nome", "CPF", "Vínculo com paciente"]);
    aoa.push([1, "", "", ""]);
    aoa.push([2, "", "", ""]);
    aoa.push([3, "", "", ""]);
    aoa.push([]);
    aoa.push([]);
    aoa.push(["Motorista"]);
    aoa.push(["Assinatura: _______________________________________"]);
    aoa.push([]);
    aoa.push(["Responsável pela Divisão de Veículos"]);
    aoa.push(["Assinatura: _______________________________________"]);
    const ws = XLSX.utils.aoa_to_sheet(aoa);
    ws["!cols"] = [{ wch: 4 }, { wch: 28 }, { wch: 14 }, { wch: 30 }, { wch: 18 }, { wch: 16 }, { wch: 14 }, { wch: 24 }, { wch: 28 }, { wch: 30 }, { wch: 24 }];
    const safe = (titulo || "Veiculo").replace(/[^A-Za-z0-9 _-]/g, "").slice(0, 28) || "Veiculo";
    XLSX.utils.book_append_sheet(wb, ws, safe);
  }
  XLSX.writeFile(wb, `planilha-viagem-${dataISO}.xlsx`);
}

export async function gerarRelatorioPDF(rows: Agendamento[], inicio: string, fim?: string) {
  const { jsPDF, autoTable } = await carregarPDF();
  const dataRef = inicio;
  const periodoLabel = !fim || fim === inicio ? formatarDataBR(inicio) : `${formatarDataBR(inicio)} a ${formatarDataBR(fim)}`;
  const doc = new jsPDF({ orientation: "landscape" });
  doc.setFontSize(14);
  doc.text("Secretaria Municipal de Saúde · Barra do Piraí", 14, 15);
  doc.setFontSize(11);
  doc.text(`Relatório de Transporte de Pacientes — ${periodoLabel}`, 14, 22);

  const totalPacientes = rows.length;
  const totalAcomp = rows.reduce((s, r) => s + getAcompanhantes(r).length, 0);
  doc.setFontSize(9);
  doc.text(
    `Pacientes: ${totalPacientes}  ·  Acompanhantes: ${totalAcomp}  ·  Total de passageiros: ${totalPacientes + totalAcomp}`,
    14, 28,
  );

  // Agrupar por data > município > unidade
  const grupos = new Map<string, Map<string, Map<string, Agendamento[]>>>();
  for (const r of rows) {
    if (!grupos.has(r.data_viagem)) grupos.set(r.data_viagem, new Map());
    const dia = grupos.get(r.data_viagem)!;
    if (!dia.has(r.municipio_destino)) dia.set(r.municipio_destino, new Map());
    const m = dia.get(r.municipio_destino)!;
    if (!m.has(r.unidade_destino)) m.set(r.unidade_destino, []);
    m.get(r.unidade_destino)!.push(r);
  }

  let y = 34;
  for (const [dia, municipios] of grupos) {
    doc.setFontSize(12);
    doc.setTextColor(0);
    doc.text(`Data: ${formatarDataBR(dia)}`, 14, y);
    y += 5;
    for (const [mun, unidades] of municipios) {
      doc.setFontSize(11);
      doc.setTextColor(40, 80, 130);
      doc.text(`Município: ${mun}`, 18, y);
      y += 5;
      for (const [unidade, lista] of unidades) {
        doc.setFontSize(9);
        doc.setTextColor(20);
        doc.text(`Unidade: ${unidade}`, 22, y);
        y += 2;
      autoTable(doc, {
        startY: y,
        styles: { fontSize: 7, cellPadding: 1.5 },
        headStyles: { fillColor: [40, 80, 130] },
        head: [["Hora", "Paciente", "CPF", "Idade", "CEP", "CNS", "Raça/Cor", "Procedimento", "Acomp.", "Veículo / Motorista"]],
        body: lista.map((r) => [
          r.horario_procedimento.slice(0, 5),
          r.nome_paciente,
          r.cpf,
          r.idade ?? "",
          r.cep ?? "",
          r.cns ?? "",
          r.raca_cor ?? "",
          r.procedimento,
          acompString(r) || "—",
          [r.veiculo, r.veiculo_placa, r.motorista_nome].filter(Boolean).join(" · ") || "—",
        ]),
      });
      // @ts-expect-error lastAutoTable is added by autotable plugin
      y = (doc.lastAutoTable?.finalY ?? y) + 6;
      if (y > 190) { doc.addPage(); y = 15; }
      }
    }
  }

  doc.setFontSize(8);
  doc.setTextColor(100);
  doc.text(`Emitido em ${new Date().toLocaleString("pt-BR")}`, 14, 200);

  const fileTag = !fim || fim === inicio ? dataRef : `${inicio}_a_${fim}`;
  doc.save(`relatorio-transporte-${fileTag}.pdf`);
}

/** Relatório de uma viagem específica (data + veículo + motorista + horário de saída). */
import type { Viagem } from "./viagens";
import { ordemSugeridaRota, agruparParadasRota } from "./proximidade";

export async function gerarRelatorioViagemPDF(viagem: Viagem) {
  const { jsPDF, autoTable } = await carregarPDF();
  const doc = new jsPDF({ orientation: "portrait", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();

  doc.setFont("helvetica", "bold");
  doc.setFontSize(14);
  doc.text("ROTA SUGERIDA DA VIAGEM", pageWidth / 2, 14, { align: "center" });
  doc.setFontSize(10);
  doc.setFont("helvetica", "normal");
  doc.text("Secretaria Municipal de Saúde · Barra do Piraí", pageWidth / 2, 20, { align: "center" });

  // Bloco da viagem
  const blocoY = 26;
  doc.setDrawColor(180);
  doc.rect(10, blocoY, pageWidth - 20, 40);
  doc.setFontSize(10);
  const linhas: [string, string][] = [
    ["DATA:", formatarDataBR(viagem.data_viagem)],
    ["SAÍDA:", `${viagem.horario_saida.slice(0, 5)}   ·   RETORNO: ${viagem.horario_retorno_previsto?.slice(0, 5) || "—"}`],
    ["VEÍCULO:", `${viagem.veiculo_nome.toUpperCase()}   ·   PLACA: ${(viagem.veiculo_placa || "—").toUpperCase()}`],
    ["MOTORISTA:", `${(viagem.motorista_nome || "—").toUpperCase()}${viagem.motorista_telefone ? `   ·   TEL.: ${viagem.motorista_telefone}` : ""}`],
    ["DESTINO PRINCIPAL:", `${viagem.unidade_destino_principal} — ${viagem.municipio_destino_principal}`.toUpperCase()],
    ["PACIENTES / ACOMPANHANTES:", `${viagem.total_pacientes} paciente(s) · ${viagem.total_acompanhantes_solicitados} acompanhante(s)`],
  ];
  let ly = blocoY + 5;
  for (const [k, v] of linhas) {
    doc.setFont("helvetica", "bold");
    doc.text(k, 12, ly);
    doc.setFont("helvetica", "normal");
    doc.text(v, 55, ly);
    ly += 5.2;
  }

  // Ordem sugerida da rota — sem API externa
  const ordenados = ordemSugeridaRota(viagem.pacientes, (r) => ({
    municipio: r.municipio_destino,
    unidade: r.unidade_destino,
    bairro: null,
    cep: null,
    horario: r.horario_procedimento,
  }));

  // Paradas (município + unidade) — rota por parada, não por paciente
  const paradasIda = agruparParadasRota(viagem.pacientes, (r) => ({
    municipio: r.municipio_destino,
    unidade: r.unidade_destino,
    bairro: null,
    cep: null,
    horario: r.horario_procedimento,
  }));
  const paradasRetorno = [...paradasIda]
    .sort((a, b) => (a.ultimoHorario ?? "99:99").localeCompare(b.ultimoHorario ?? "99:99"))
    .map((p, i) => ({ ...p, ordem: i + 1 }));

  // Rota Sugerida — IDA (paradas)
  autoTable(doc, {
    startY: blocoY + 44,
    styles: { fontSize: 8, cellPadding: 1.8, valign: "top" },
    headStyles: { fillColor: [40, 80, 130], halign: "left" },
    head: [["ROTA SUGERIDA — IDA", "", "", "", "", ""]],
    body: [],
    theme: "plain",
  });
  autoTable(doc, {
    // @ts-expect-error lastAutoTable plugin
    startY: (doc.lastAutoTable?.finalY ?? blocoY + 44) + 1,
    styles: { fontSize: 8, cellPadding: 1.8, valign: "top" },
    headStyles: { fillColor: [40, 80, 130], halign: "left" },
    head: [["#", "MUNICÍPIO", "UNIDADE", "1º HOR.", "ÚLT.", "PACIENTES"]],
    body: paradasIda.map((p) => [
      String(p.ordem),
      p.municipio,
      p.unidade,
      p.primeiroHorario ?? "—",
      p.ultimoHorario ?? "—",
      `${p.quantidade} · ${p.itens.map((r) => r.nome_paciente).join(", ")}`,
    ]),
  });

  // Rota Sugerida — RETORNO (paradas)
  autoTable(doc, {
    // @ts-expect-error lastAutoTable plugin
    startY: (doc.lastAutoTable?.finalY ?? 100) + 4,
    styles: { fontSize: 8, cellPadding: 1.8, valign: "top" },
    headStyles: { fillColor: [80, 40, 130], halign: "left" },
    head: [["#", "MUNICÍPIO", "UNIDADE", "ÚLT. HOR.", "PACIENTES"]],
    body: paradasRetorno.map((p) => [
      String(p.ordem),
      p.municipio,
      p.unidade,
      p.ultimoHorario ?? "—",
      `${p.quantidade} · ${p.itens.map((r) => r.nome_paciente).join(", ")}`,
    ]),
  });

  // Tabela de pacientes na ordem sugerida
  autoTable(doc, {
    // @ts-expect-error lastAutoTable plugin
    startY: (doc.lastAutoTable?.finalY ?? 100) + 4,
    styles: { fontSize: 8, cellPadding: 1.8, valign: "top" },
    headStyles: { fillColor: [40, 80, 130], halign: "left" },
    head: [["#", "PACIENTE / CPF", "ACOMPANHANTE(S) / CPF", "ENDEREÇO / BAIRRO / CEP", "UNIDADE / DESTINO", "HORÁRIO"]],
    body: ordenados.map(({ item: r, ordem }) => {
      const endereco = [r.logradouro, r.numero, r.complemento].filter(Boolean).join(", ");
      const acomp = getAcompanhantes(r);
      const acompTxt = acomp.length === 0
        ? "—"
        : acomp.map((a, i) => `${i + 1}) ${a.nome ?? "(a preencher)"}${a.cpf ? ` · CPF ${a.cpf}` : ""}${a.vinculo ? ` (${a.vinculo})` : ""}`).join("\n");
      return [
        String(ordem),
        `${r.nome_paciente}\nCPF ${r.cpf}`,
        acompTxt,
        `${endereco || "—"}\n${r.bairro ?? "—"} · ${r.cidade ?? "—"}\nCEP ${r.cep ?? "—"}`,
        `${r.unidade_destino}\n${r.municipio_destino}`,
        r.horario_procedimento.slice(0, 5),
      ];
    }),
  });


  // Aviso de rota sugestiva
  // @ts-expect-error lastAutoTable plugin
  let yAviso: number = (doc.lastAutoTable?.finalY ?? 100) + 4;
  doc.setFont("helvetica", "italic");
  doc.setFontSize(8);
  doc.setTextColor(120, 60, 0);
  const aviso = "Rota SUGERIDA com prioridade por horário de compromisso e proximidade operacional (município → bairro → unidade → CEP). Validar com a logística antes da execução.";
  doc.text(aviso, 10, yAviso, { maxWidth: pageWidth - 20 });
  doc.setTextColor(0);

  // Bloco de assinatura por paciente (acompanhantes em branco para o motorista preencher)
  let y: number = yAviso + 8;

  for (let i = 0; i < viagem.pacientes.length; i++) {
    const r = viagem.pacientes[i];
    const qtdAcomp = getAcompanhantes(r).length;
    if (qtdAcomp === 0) continue;
    if (y > 250) { doc.addPage(); y = 15; }

    doc.setFont("helvetica", "bold");
    doc.setFontSize(9);
    doc.text(`PACIENTE ${i + 1}: ${r.nome_paciente.toUpperCase()} — ${qtdAcomp} ACOMPANHANTE(S)`, 10, y);
    y += 2;
    const linhasAcomp: string[][] = [];
    for (let n = 1; n <= qtdAcomp; n++) {
      linhasAcomp.push([`Acompanhante ${n}`, "", ""]);
    }
    autoTable(doc, {
      startY: y + 1,
      styles: { fontSize: 9, cellPadding: 3, minCellHeight: 8 },
      headStyles: { fillColor: [230, 230, 230], textColor: 20 },
      head: [["#", "NOME", "CPF"]],
      body: linhasAcomp,
      columnStyles: { 0: { cellWidth: 32 }, 1: { cellWidth: 100 }, 2: { cellWidth: 50 } },
    });
    // @ts-expect-error lastAutoTable plugin
    y = (doc.lastAutoTable?.finalY ?? y) + 4;
  }

  // Rodapé com assinaturas e observações
  if (y > 230) { doc.addPage(); y = 20; }
  y += 10;
  doc.setDrawColor(120);
  doc.line(15, y, 95, y);
  doc.line(115, y, 195, y);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text("Assinatura do Motorista", 35, y + 4);
  doc.text("Responsável pela Logística", 135, y + 4);

  y += 14;
  doc.setFont("helvetica", "bold");
  doc.text("OBSERVAÇÕES DA VIAGEM:", 10, y);
  y += 3;
  doc.setDrawColor(180);
  doc.rect(10, y, pageWidth - 20, 24);

  doc.setFontSize(7);
  doc.setTextColor(120);
  doc.text(`Emitido em ${new Date().toLocaleString("pt-BR")}`, 10, 290);

  const tag = `${viagem.data_viagem}_${viagem.veiculo_placa || viagem.veiculo_id.slice(0, 6)}_${viagem.horario_saida.replace(":", "")}`;
  doc.save(`relatorio-viagem-${tag}.pdf`);
}

// ============================================================================
// R.1 — RELATÓRIO COMPACTO (uso diário da logística; sem acompanhantes)
// ============================================================================

function cabecalhoViagemCompacto(doc: jsPDF, viagem: Viagem, titulo: string) {
  const pageWidth = doc.internal.pageSize.getWidth();
  doc.setFont("helvetica", "bold");
  doc.setFontSize(12);
  doc.text(titulo, pageWidth / 2, 10, { align: "center" });
  doc.setFontSize(8);
  doc.setFont("helvetica", "normal");
  doc.text("Secretaria Municipal de Saúde · Barra do Piraí", pageWidth / 2, 14, { align: "center" });

  doc.setDrawColor(180);
  doc.rect(8, 17, pageWidth - 16, 18);
  doc.setFontSize(8);
  const col1X = 10, col2X = pageWidth / 2 + 2;
  doc.setFont("helvetica", "bold"); doc.text("DATA:", col1X, 21); doc.setFont("helvetica", "normal"); doc.text(formatarDataBR(viagem.data_viagem), col1X + 14, 21);
  doc.setFont("helvetica", "bold"); doc.text("SAÍDA:", col2X, 21); doc.setFont("helvetica", "normal"); doc.text(`${viagem.horario_saida.slice(0, 5)}   ·   RETORNO: ${viagem.horario_retorno_previsto?.slice(0, 5) || "—"}`, col2X + 16, 21);
  doc.setFont("helvetica", "bold"); doc.text("VEÍCULO:", col1X, 26); doc.setFont("helvetica", "normal"); doc.text(`${viagem.veiculo_nome.toUpperCase()}  ·  PLACA ${(viagem.veiculo_placa || "—").toUpperCase()}`, col1X + 18, 26);
  doc.setFont("helvetica", "bold"); doc.text("MOTORISTA:", col2X, 26); doc.setFont("helvetica", "normal"); doc.text(`${(viagem.motorista_nome || "—").toUpperCase()}${viagem.motorista_telefone ? ` · ${viagem.motorista_telefone}` : ""}`, col2X + 22, 26);
  doc.setFont("helvetica", "bold"); doc.text("MUNICÍPIO:", col1X, 31); doc.setFont("helvetica", "normal"); doc.text(viagem.municipio_destino_principal.toUpperCase(), col1X + 20, 31);
  doc.setFont("helvetica", "bold"); doc.text("PACIENTES:", col2X, 31); doc.setFont("helvetica", "normal"); doc.text(String(viagem.total_pacientes), col2X + 22, 31);
}

export async function gerarRelatorioCompactoPDF(viagem: Viagem) {
  const { jsPDF, autoTable } = await carregarPDF();
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();

  cabecalhoViagemCompacto(doc, viagem, "RELATÓRIO COMPACTO DE VIAGEM");

  const ordenados = ordemSugeridaRota(viagem.pacientes, (r) => ({
    municipio: r.municipio_destino,
    unidade: r.unidade_destino,
    bairro: null,
    cep: null,
    horario: r.horario_procedimento,
  }));

  autoTable(doc, {
    startY: 38,
    margin: { left: 8, right: 8 },
    styles: { fontSize: 8, cellPadding: 1.5, valign: "middle" },
    headStyles: { fillColor: [40, 80, 130], halign: "left" },
    head: [["#", "PACIENTE", "CPF", "MUNICÍPIO DESTINO", "UNIDADE", "HORÁRIO", "STATUS", "OBSERVAÇÃO"]],
    body: ordenados.map(({ item: r, ordem }) => [
      String(ordem),
      r.nome_paciente,
      r.cpf,
      r.municipio_destino,
      r.unidade_destino,
      r.horario_procedimento.slice(0, 5),
      r.status ?? "—",
      (r.observacao_viagem ?? r.observacoes ?? "").toString(),
    ]),
    didDrawPage: () => cabecalhoViagemCompacto(doc, viagem, "RELATÓRIO COMPACTO DE VIAGEM"),
  });

  doc.setFontSize(7);
  doc.setTextColor(120);
  doc.text(`Emitido em ${new Date().toLocaleString("pt-BR")}`, 8, doc.internal.pageSize.getHeight() - 4);
  doc.text(`Pág. ${doc.getNumberOfPages()}`, pageWidth - 8, doc.internal.pageSize.getHeight() - 4, { align: "right" });

  const tag = `${viagem.data_viagem}_${viagem.veiculo_placa || viagem.veiculo_id.slice(0, 6)}_${viagem.horario_saida.replace(":", "")}`;
  doc.save(`relatorio-compacto-${tag}.pdf`);
}

// ============================================================================
// R.1 — LISTA DE EMBARQUE (para o motorista; com acompanhantes e espaços em branco)
// ============================================================================

export async function gerarListaEmbarquePDF(viagem: Viagem) {
  const { jsPDF, autoTable } = await carregarPDF();
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const pageWidth = doc.internal.pageSize.getWidth();

  cabecalhoViagemCompacto(doc, viagem, "LISTA DE EMBARQUE");

  const ordenados = ordemSugeridaRota(viagem.pacientes, (r) => ({
    municipio: r.municipio_destino,
    unidade: r.unidade_destino,
    bairro: null,
    cep: null,
    horario: r.horario_procedimento,
  }));

  autoTable(doc, {
    startY: 38,
    margin: { left: 6, right: 6 },
    styles: { fontSize: 8, cellPadding: 1.5, valign: "top", minCellHeight: 12 },
    headStyles: { fillColor: [180, 140, 30], halign: "left", fontSize: 7 },
    head: [[
      "#", "PACIENTE", "CPF", "MUNIC. DESTINO", "UNIDADE", "HORÁRIO",
      "ACOMPANHANTE(S)", "CPF ACOMP.",
      "ASSINATURA", "EMBARQUE", "DESEMB.", "OBSERVAÇÕES",
    ]],
    columnStyles: {
      0: { cellWidth: 8 },
      1: { cellWidth: 34 },
      2: { cellWidth: 22 },
      3: { cellWidth: 24 },
      4: { cellWidth: 30 },
      5: { cellWidth: 14 },
      6: { cellWidth: 30 },
      7: { cellWidth: 22 },
      8: { cellWidth: 28 },
      9: { cellWidth: 16 },
      10: { cellWidth: 16 },
      11: { cellWidth: "auto" },
    },
    body: ordenados.map(({ item: r, ordem }) => {
      const acomp = getAcompanhantes(r);
      const nomesAcomp = acomp.length === 0
        ? "—"
        : acomp.map((a, i) => `${i + 1}) ${a.nome ?? "(a preencher)"}${a.vinculo ? ` (${a.vinculo})` : ""}`).join("\n");
      const cpfsAcomp = acomp.length === 0
        ? "—"
        : acomp.map((a) => a.cpf || "—").join("\n");
      return [
        String(ordem),
        r.nome_paciente,
        r.cpf,
        r.municipio_destino,
        r.unidade_destino,
        r.horario_procedimento.slice(0, 5),
        nomesAcomp,
        cpfsAcomp,
        "", "", "", "",
      ];
    }),
    didDrawPage: () => cabecalhoViagemCompacto(doc, viagem, "LISTA DE EMBARQUE"),
  });

  // @ts-expect-error lastAutoTable plugin
  let y: number = (doc.lastAutoTable?.finalY ?? 40) + 6;
  if (y > 180) { doc.addPage(); y = 20; }
  doc.setDrawColor(120);
  doc.line(15, y + 8, 95, y + 8);
  doc.line(pageWidth - 95, y + 8, pageWidth - 15, y + 8);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.text("Assinatura do Motorista", 35, y + 12);
  doc.text("Responsável pela Logística", pageWidth - 75, y + 12);

  doc.setFontSize(7);
  doc.setTextColor(120);
  doc.text(`Emitido em ${new Date().toLocaleString("pt-BR")}`, 8, doc.internal.pageSize.getHeight() - 4);
  doc.text(`Pág. ${doc.getNumberOfPages()}`, pageWidth - 8, doc.internal.pageSize.getHeight() - 4, { align: "right" });

  const tag = `${viagem.data_viagem}_${viagem.veiculo_placa || viagem.veiculo_id.slice(0, 6)}_${viagem.horario_saida.replace(":", "")}`;
  doc.save(`lista-embarque-${tag}.pdf`);
}

// Alias explícito: o exportador atual é o "Relatório Completo" oficial.
export const gerarRelatorioCompletoPDF = gerarRelatorioViagemPDF;

