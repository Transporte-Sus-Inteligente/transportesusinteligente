/**
 * Exportações do Relatório de Apoio Logístico (PDF e Excel).
 * Arquivo separado dos exportadores existentes para não alterar nada em uso.
 * Somente leitura: recebe os dados já calculados e apenas formata.
 */
import * as XLSX from "xlsx";
import jsPDF from "jspdf";
import autoTable from "jspdf-autotable";
import { formatarDataBR } from "./exporters";
import { getAcompanhantes, type Agendamento } from "./agendamentos";
import { lugaresDeAgendamento, getRestricaoVeiculo, RESTRICAO_VEICULO_LABEL } from "./veiculos";
import { temMaqueiro, temCuidadosEspeciais, temComorbidade } from "./alertasOperacionais";
import {
  hhmm,
  type IndicadoresApoio,
  type LinhaAtencao,
  type LinhaFrota,
  type Pendencia,
  type PropostaTransporte,
  type ResumoMotoristas,
} from "./apoioLogistico";

export type PacoteApoio = {
  dataISO: string;
  escopo: string;
  filtrosResumo: string;
  rows: Agendamento[];
  indicadores: IndicadoresApoio;
  propostas: PropostaTransporte[];
  frota: LinhaFrota[];
  motoristas: ResumoMotoristas;
  atencoes: LinhaAtencao[];
  pendencias: Pendencia[];
  naoAlocados: { row: Agendamento; motivo: string }[];
};

function resumoIndicadores(i: IndicadoresApoio): string[][] {
  return [
    ["Agendamentos", String(i.agendamentos)],
    ["Pacientes", String(i.pacientes)],
    ["Acompanhantes", String(i.acompanhantes)],
    ["Total de passageiros", String(i.passageiros)],
    ["Municípios", String(i.municipios)],
    ["Unidades", String(i.unidades)],
    ["Sem veículo", String(i.semVeiculo)],
    ["Sem motorista", String(i.semMotorista)],
    ["Com maqueiro", String(i.comMaqueiro)],
    ["Com cuidados especiais", String(i.comCuidados)],
    ["Com comorbidade informada", String(i.comComorbidade)],
    ["Ambulância obrigatória", String(i.ambulanciaObrigatoria)],
    ["Prioridade de carro de passeio", String(i.prioridadePasseio)],
    ["Veículos já utilizados", String(i.veiculosUtilizados)],
    ["Motoristas já utilizados", String(i.motoristasUtilizados)],
    ["Veículos adicionais estimados", String(i.veiculosAdicionaisEstimados)],
    ["Motoristas simultâneos estimados", String(i.motoristasSimultaneos)],
  ];
}

function unidadesTexto(p: PropostaTransporte): string {
  return p.unidades.map((u) => `${u.unidade} (${u.horarios.join(", ")})`).join(" → ");
}

export function exportarApoioPDF(pacote: PacoteApoio) {
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  const largura = doc.internal.pageSize.getWidth();

  doc.setFontSize(14);
  doc.text("Relatório de Apoio Logístico", 40, 40);
  doc.setFontSize(9);
  doc.text(
    `Data: ${pacote.dataISO ? formatarDataBR(pacote.dataISO) : "todas"} · ${pacote.escopo}`,
    40, 56,
  );
  doc.text(pacote.filtrosResumo || "Sem filtros adicionais", 40, 70, { maxWidth: largura - 80 });

  autoTable(doc, {
    startY: 86,
    head: [["Resumo executivo", "Valor"]],
    body: resumoIndicadores(pacote.indicadores),
    styles: { fontSize: 8 },
    headStyles: { fillColor: [30, 64, 175] },
    columnStyles: { 1: { halign: "right" } },
  });

  autoTable(doc, {
    head: [["Tipo de veículo", "Necessários", "Já atribuídos", "Pendentes", "Observação"]],
    body: pacote.frota.map((f) => [
      f.label, String(f.necessarios), String(f.disponiveis), String(f.pendentes),
      f.recomendacao ? "Quantidade recomendada, não obrigatória" : "Obrigatória",
    ]),
    styles: { fontSize: 8 },
    headStyles: { fillColor: [22, 101, 52] },
  });

  autoTable(doc, {
    head: [["Período", "Veículos simultâneos", "Motoristas definidos", "Motoristas pendentes"]],
    body: pacote.motoristas.periodos.map((p) => [
      p.periodo, String(p.veiculosSimultaneos), String(p.motoristasDefinidos), String(p.motoristasPendentes),
    ]),
    styles: { fontSize: 8 },
    headStyles: { fillColor: [124, 45, 18] },
  });

  autoTable(doc, {
    head: [["Transporte", "Município", "Unidades / paradas", "Atendimento", "Saída", "Passageiros", "Veículo", "Motorista", "Pendências"]],
    body: pacote.propostas.map((p) => [
      p.codigo,
      p.municipio,
      unidadesTexto(p),
      `${p.atendimentoInicio}–${p.atendimentoFim}`,
      p.saidaSugerida ?? "Saída ainda não definida",
      `${p.qtdPacientes}p · ${p.acompanhantes}a · ${p.passageiros}pax`,
      p.veiculoDefinido
        ? `${p.veiculoDefinido.nome}${p.veiculoDefinido.placa ? ` (${p.veiculoDefinido.placa})` : ""}`
        : p.veiculoRecomendado
          ? `Sugestão: ${p.veiculoRecomendado.nome} (cap. ${p.veiculoRecomendado.capacidade})`
          : `Capacidade mínima ${p.capacidadeNecessaria}`,
      p.motoristaDefinido?.nome ?? "Pendente",
      p.pendencias.join("; ") || "—",
    ]),
    styles: { fontSize: 7, cellPadding: 3 },
    headStyles: { fillColor: [15, 23, 42] },
  });

  if (pacote.atencoes.length > 0) {
    autoTable(doc, {
      head: [["Paciente", "Horário", "Município", "Unidade", "Passageiros", "Alertas", "Observação de transporte"]],
      body: pacote.atencoes.map((a) => [
        a.paciente, a.horario, a.municipio, a.unidade, String(a.passageiros),
        a.alertas.join("; "), a.observacao || "—",
      ]),
      styles: { fontSize: 7 },
      headStyles: { fillColor: [153, 27, 27] },
    });
  }

  if (pacote.pendencias.length > 0) {
    autoTable(doc, {
      head: [["Severidade", "Pendência", "Qtd.", "Detalhe"]],
      body: pacote.pendencias.map((p) => [p.severidade, p.titulo, String(p.quantidade), p.detalhe]),
      styles: { fontSize: 8 },
      headStyles: { fillColor: [180, 83, 9] },
    });
  }

  if (pacote.naoAlocados.length > 0) {
    autoTable(doc, {
      head: [["Paciente", "Município", "Unidade", "Horário", "Passageiros", "Necessidade", "Motivo"]],
      body: pacote.naoAlocados.map(({ row, motivo }) => [
        row.nome_paciente, row.municipio_destino, row.unidade_destino,
        hhmm(row.horario_procedimento) || "—", String(lugaresDeAgendamento(row)),
        RESTRICAO_VEICULO_LABEL[getRestricaoVeiculo(row)], motivo,
      ]),
      styles: { fontSize: 7 },
      headStyles: { fillColor: [88, 28, 135] },
    });
  }

  doc.save(`apoio-logistico-${pacote.dataISO || "geral"}.pdf`);
}

export function exportarApoioExcel(pacote: PacoteApoio) {
  const wb = XLSX.utils.book_new();

  const resumo = [
    ["Relatório de Apoio Logístico"],
    ["Data", pacote.dataISO ? formatarDataBR(pacote.dataISO) : "todas"],
    ["Escopo", pacote.escopo],
    ["Filtros", pacote.filtrosResumo || "—"],
    [],
    ["Indicador", "Valor"],
    ...resumoIndicadores(pacote.indicadores),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(resumo), "Resumo");

  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(pacote.propostas.map((p) => ({
    "Transporte": p.codigo,
    "Município": p.municipio,
    "Necessidade": p.classe,
    "Janela": p.janelaRotulo,
    "Paradas (sequência)": unidadesTexto(p),
    "Atendimento início": p.atendimentoInicio,
    "Atendimento fim": p.atendimentoFim,
    "Saída": p.saidaSugerida ?? "Saída ainda não definida",
    "Retorno": p.retornoInformado ?? "Retorno ainda não definido",
    "Pacientes": p.qtdPacientes,
    "Acompanhantes": p.acompanhantes,
    "Passageiros": p.passageiros,
    "Capacidade necessária": p.capacidadeNecessaria,
    "Veículo definido": p.veiculoDefinido?.nome ?? "",
    "Veículo recomendado": p.veiculoRecomendado?.nome ?? "",
    "Motorista": p.motoristaDefinido?.nome ?? "",
    "Maqueiro": p.maqueiro,
    "Cuidados especiais": p.cuidados,
    "Prioridade de passeio": p.prioridade,
    "Prioridade atendida": p.prioridadeAtendida === null ? "—" : p.prioridadeAtendida ? "Sim" : "Não",
    "Pendências": p.pendencias.join("; "),
  }))), "Viagens propostas");

  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(pacote.rows.map((r) => ({
    "Paciente": r.nome_paciente,
    "Município": r.municipio_destino,
    "Unidade": r.unidade_destino,
    "Atendimento": hhmm(r.horario_procedimento) || "",
    "Saída": hhmm(r.horario_saida) || "Saída ainda não definida",
    "Retorno": hhmm(r.horario_retorno_previsto) || "Retorno ainda não definido",
    "Acompanhantes": getAcompanhantes(r).length,
    "Passageiros": lugaresDeAgendamento(r),
    "Necessidade de veículo": RESTRICAO_VEICULO_LABEL[getRestricaoVeiculo(r)],
    "Maqueiro": temMaqueiro(r) ? "Sim" : "",
    "Cuidados especiais": temCuidadosEspeciais(r) ? "Sim" : "",
    "Comorbidade informada": temComorbidade(r) ? "Sim" : "",
    "Local de embarque": r.local_saida ?? "",
    "Veículo": r.veiculo ?? "",
    "Placa": r.veiculo_placa ?? "",
    "Motorista": r.motorista_nome ?? "",
    "Status": r.status,
  }))), "Pacientes");

  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(pacote.frota.map((f) => ({
    "Tipo de veículo": f.label,
    "Necessários": f.necessarios,
    "Já atribuídos": f.disponiveis,
    "Pendentes": f.pendentes,
    "Observação": f.recomendacao ? "Quantidade recomendada, não obrigatória" : "Obrigatória",
  }))), "Necessidades de veículos");

  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(pacote.motoristas.periodos.map((p) => ({
    "Período": p.periodo,
    "Veículos simultâneos": p.veiculosSimultaneos,
    "Motoristas definidos": p.motoristasDefinidos,
    "Motoristas pendentes": p.motoristasPendentes,
  }))), "Motoristas");

  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(pacote.atencoes.map((a) => ({
    "Paciente": a.paciente,
    "Horário": a.horario,
    "Município": a.municipio,
    "Unidade": a.unidade,
    "Passageiros": a.passageiros,
    "Alertas": a.alertas.join("; "),
    "Observação de transporte": a.observacao,
  }))), "Atenções");

  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(pacote.pendencias.map((p) => ({
    "Severidade": p.severidade,
    "Pendência": p.titulo,
    "Quantidade": p.quantidade,
    "Detalhe": p.detalhe,
  }))), "Pendências");

  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(pacote.naoAlocados.map(({ row, motivo }) => ({
    "Paciente": row.nome_paciente,
    "Município": row.municipio_destino,
    "Unidade": row.unidade_destino,
    "Horário": hhmm(row.horario_procedimento) || "",
    "Passageiros": lugaresDeAgendamento(row),
    "Necessidade de veículo": RESTRICAO_VEICULO_LABEL[getRestricaoVeiculo(row)],
    "Motivo": motivo,
  }))), "Não alocados");

  XLSX.writeFile(wb, `apoio-logistico-${pacote.dataISO || "geral"}.xlsx`);
}
