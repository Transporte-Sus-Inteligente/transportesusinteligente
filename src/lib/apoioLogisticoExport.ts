/**
 * Exportações do Relatório de Apoio Logístico (PDF e Excel).
 * Somente leitura: recebe os dados já calculados e apenas formata.
 * Não contém propostas de viagens, frota recomendada nem estimativas.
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
  horarioOuNaoDefinido,
  condicoesDoGrupo,
  narrativaMunicipio,
  type GrupoMunicipio,
  type IndicadoresApoio,
  type LinhaAtencao,
  type LinhaNecessidadeVeiculo,
  type Pendencia,
  type SituacaoLogistica,
} from "./apoioLogistico";
import {
  LEGENDA_LINHAS,
  AVISO_BLOCO_COMPARTILHADO,
  obterEstiloLinhaOperacional,
  obterBlocoDoAgendamento,
  obterTurnoLogistico,
  obterGrupoAtencao,
  GRUPO_ATENCAO_LABEL,
  type BlocoLogisticoAgrupado,
} from "./blocosLogisticos";

export type PacoteApoio = {
  dataISO: string;
  escopo: string;
  filtrosResumo: string;
  rows: Agendamento[];
  indicadores: IndicadoresApoio;
  grupos: GrupoMunicipio[];
  blocos: BlocoLogisticoAgrupado[];
  necessidades: LinhaNecessidadeVeiculo[];
  situacao: SituacaoLogistica;
  atencoes: LinhaAtencao[];
  pendencias: Pendencia[];
  incluirPacientes?: boolean;
};

/** Legenda visual — sempre com símbolo e texto, nunca somente cor. */
function legendaLinhas(): string[][] {
  return LEGENDA_LINHAS.map((l) => [l.simbolo, l.rotulo]);
}

/** Resumo por bloco e turno. */
function linhasBlocoTurno(blocos: BlocoLogisticoAgrupado[]) {
  const out: {
    bloco: string; turno: string; municipio: string;
    pacientes: number; acompanhantes: number; passageiros: number;
    primeiro: string; ultimo: string;
  }[] = [];
  for (const b of blocos) {
    for (const t of b.turnos) {
      for (const m of t.municipios) {
        out.push({
          bloco: b.bloco.nome,
          turno: t.turno.nome,
          municipio: m.municipio,
          pacientes: m.pacientes,
          acompanhantes: m.acompanhantes,
          passageiros: m.passageiros,
          primeiro: t.primeiroHorario,
          ultimo: t.ultimoHorario,
        });
      }
    }
  }
  return out;
}

/** Pacientes achatados com bloco, turno e condição visual. */
function linhasPacientesBloco(blocos: BlocoLogisticoAgrupado[]) {
  const out: (string | number)[][] = [];
  for (const b of blocos) {
    for (const t of b.turnos) {
      for (const g of t.gruposCondicao) {
        for (const r of g.pacientes) {
          const e = obterEstiloLinhaOperacional(r);
          out.push([
            b.bloco.nome, t.turno.nome, `${e.simbolo} ${e.rotulo}`, g.rotulo,
            r.nome_paciente, r.municipio_destino, r.unidade_destino,
            hhmm(r.horario_procedimento) || "Não definido",
            getAcompanhantes(r).length, lugaresDeAgendamento(r),
            RESTRICAO_VEICULO_LABEL[getRestricaoVeiculo(r)],
            temMaqueiro(r) ? "Sim" : "",
            temComorbidade(r) ? "Sim" : "",
            temCuidadosEspeciais(r) ? "Sim" : "",
            [r.veiculo, r.veiculo_placa].filter(Boolean).join(" · ") || "Não definido",
            r.motorista_nome ?? "Não definido",
          ]);
        }
      }
    }
  }
  return out;
}

function resumoIndicadores(i: IndicadoresApoio): string[][] {
  return [
    ["Agendamentos", String(i.agendamentos)],
    ["Pacientes", String(i.pacientes)],
    ["Acompanhantes", String(i.acompanhantes)],
    ["Total de passageiros", String(i.passageiros)],
    ["Municípios", String(i.municipios)],
    ["Unidades", String(i.unidades)],
    ["Com veículo", String(i.comVeiculo)],
    ["Sem veículo", String(i.semVeiculo)],
    ["Com motorista", String(i.comMotorista)],
    ["Sem motorista", String(i.semMotorista)],
    ["Passageiros com ambulância obrigatória", String(i.categorias.ambulancia.passageiros)],
    ["Passageiros com carro de passeio ou ambulância", String(i.categorias.passeioOuAmbulancia.passageiros)],
    ["Passageiros com prioridade de carro de passeio", String(i.categorias.prioridadePasseio.passageiros)],
    ["Passageiros sem restrição específica", String(i.categorias.semRestricao.passageiros)],
    ["Pacientes com ambulância obrigatória", String(i.ambulanciaObrigatoria)],
    ["Pacientes com carro de passeio ou ambulância", String(i.passeioOuAmbulancia)],
    ["Pacientes com prioridade de carro de passeio", String(i.prioridadePasseio)],
    ["Necessitam de maqueiro", String(i.comMaqueiro)],
    ["Possuem cuidados especiais", String(i.comCuidados)],
    ["Comorbidade informada", String(i.comComorbidade)],
  ];
}

function situacaoLinhas(s: SituacaoLogistica): string[][] {
  return [
    ["Agendamentos com veículo", String(s.comVeiculo)],
    ["Agendamentos sem veículo definido", String(s.semVeiculo)],
    ["Agendamentos com motorista", String(s.comMotorista)],
    ["Agendamentos sem motorista definido", String(s.semMotorista)],
    ["Com horário de saída definido", String(s.comSaida)],
    ["Sem horário de saída", String(s.semSaida)],
    ["Com horário de retorno definido", String(s.comRetorno)],
    ["Sem horário de retorno", String(s.semRetorno)],
    ["Com local de embarque", String(s.comEmbarque)],
    ["Sem local de embarque", String(s.semEmbarque)],
    ["Com transporte incompatível", String(s.transporteIncompativel)],
    
  ];
}

/** Linhas de "Demanda por horário e unidade" achatadas. */
function linhasHorarioUnidade(grupos: GrupoMunicipio[]) {
  const out: {
    municipio: string; horario: string; unidade: string;
    pacientes: number; passageiros: number; acompanhantes: number;
    prioridadePasseio: number; ambulancia: number; passeioOuAmbulancia: number; semRestricao: number;
    condicoes: string;
  }[] = [];
  for (const g of grupos) {
    for (const h of g.horarios) {
      for (const u of h.unidades) {
        out.push({
          municipio: g.municipio,
          horario: h.rotulo,
          unidade: u.unidade,
          pacientes: u.pacientes.length,
          passageiros: u.passageiros,
          acompanhantes: u.acompanhantes,
          prioridadePasseio: u.categorias.prioridadePasseio.passageiros,
          ambulancia: u.categorias.ambulancia.passageiros,
          passeioOuAmbulancia: u.categorias.passeioOuAmbulancia.passageiros,
          semRestricao: u.categorias.semRestricao.passageiros,
          condicoes: condicoesDoGrupo(u).join(" · ") || "Nenhuma condição especial",
        });
      }
    }
  }
  return out;
}

export function exportarApoioPDF(pacote: PacoteApoio) {
  const doc = new jsPDF({ orientation: "landscape", unit: "pt", format: "a4" });
  const largura = doc.internal.pageSize.getWidth();

  doc.setFontSize(14);
  doc.text("Relatório de Apoio Logístico — demanda do dia", 40, 40);
  doc.setFontSize(9);
  doc.text(
    `Data: ${pacote.dataISO ? formatarDataBR(pacote.dataISO) : "todas"} · ${pacote.escopo}`,
    40, 56,
  );
  doc.text(pacote.filtrosResumo || "Sem filtros adicionais", 40, 70, { maxWidth: largura - 80 });

  // 1. Resumo geral
  autoTable(doc, {
    startY: 86,
    head: [["Resumo geral da data", "Valor"]],
    body: resumoIndicadores(pacote.indicadores),
    styles: { fontSize: 8 },
    headStyles: { fillColor: [30, 64, 175] },
    columnStyles: { 1: { halign: "right" } },
  });

  // 2. Narrativa por município
  autoTable(doc, {
    head: [["Município", "Leitura da demanda"]],
    body: pacote.grupos.map((g) => [g.municipio, narrativaMunicipio(g)]),
    styles: { fontSize: 7.5, cellPadding: 3 },
    headStyles: { fillColor: [22, 101, 52] },
    columnStyles: { 0: { cellWidth: 110 } },
  });

  // 2. Legenda visual (símbolo + texto, funciona em preto e branco)
  autoTable(doc, {
    head: [["Símbolo", "Legenda visual das condições especiais"]],
    body: legendaLinhas(),
    styles: { fontSize: 8 },
    headStyles: { fillColor: [71, 85, 105] },
    columnStyles: { 0: { cellWidth: 50, halign: "center" } },
  });

  // 3. Blocos logísticos e turnos
  for (const b of pacote.blocos) {
    autoTable(doc, {
      head: [[`${b.bloco.nome} — ${b.pacientes} paciente(s) · ${b.passageiros} passageiro(s) · ${b.totalMunicipios} município(s)`]],
      body: b.bloco.tipo === "compartilhado" ? [[AVISO_BLOCO_COMPARTILHADO]] : [["Bloco individual — destino apresentado isoladamente."]],
      styles: { fontSize: 7.5 },
      headStyles: { fillColor: [30, 64, 175] },
    });

    for (const t of b.turnos) {
      autoTable(doc, {
        head: [[`${t.turno.nome} — ${t.pacientes} paciente(s) · ${t.acompanhantes} acompanhante(s) · ${t.passageiros} passageiro(s) · atendimentos entre ${t.primeiroHorario} e ${t.ultimoHorario}`]],
        body: [[t.narrativa]],
        styles: { fontSize: 7.5 },
        headStyles: { fillColor: [22, 101, 52] },
      });

      autoTable(doc, {
        head: [["Município", "Pacientes", "Acompanhantes", "Passageiros", "Unidades"]],
        body: t.municipios.map((m) => [m.municipio, String(m.pacientes), String(m.acompanhantes), String(m.passageiros), String(m.unidades)]),
        styles: { fontSize: 7 },
        headStyles: { fillColor: [15, 23, 42] },
      });

      autoTable(doc, {
        head: [["Condição", "Pacientes", "Passageiros"]],
        body: t.resumoCondicoes.map((l) => [l.condicao, String(l.pacientes), l.passageiros === null ? "—" : String(l.passageiros)]),
        styles: { fontSize: 7 },
        headStyles: { fillColor: [124, 45, 18] },
        columnStyles: { 1: { halign: "right" }, 2: { halign: "right" } },
      });

      for (const g of t.gruposCondicao) {
        autoTable(doc, {
          head: [[g.rotulo, "", "", "", "", "", "", ""]],
          body: g.pacientes.map((r) => {
            const e = obterEstiloLinhaOperacional(r);
            return [
              `${e.simbolo} ${r.nome_paciente}`,
              r.municipio_destino,
              r.unidade_destino,
              hhmm(r.horario_procedimento) || "Não definido",
              String(lugaresDeAgendamento(r)),
              e.badges.join(" · ") || "—",
              [r.veiculo, r.veiculo_placa].filter(Boolean).join(" · ") || "Não definido",
              r.motorista_nome ?? "Não definido",
            ];
          }),
          styles: { fontSize: 6.5, cellPadding: 2 },
          headStyles: { fillColor: g.grupo === "atencao" ? [153, 27, 27] : [71, 85, 105] },
        });
      }
    }
  }

  // 4. Tabela consolidada por município (necessidades em PASSAGEIROS)
  autoTable(doc, {
    head: [["Município", "Pacientes", "Acompanhantes", "Passageiros", "Prioridade passeio", "Ambulância", "Passeio ou ambulância", "Sem restrição", "Unidades", "Horários", "Sem veículo", "Consistência"]],
    body: pacote.grupos.map((g) => [
      g.municipio, String(g.pacientes), String(g.acompanhantes), String(g.passageiros),
      String(g.categorias.prioridadePasseio.passageiros),
      String(g.categorias.ambulancia.passageiros),
      String(g.categorias.passeioOuAmbulancia.passageiros),
      String(g.categorias.semRestricao.passageiros),
      String(g.unidades), `${g.menorHorario}–${g.maiorHorario}`, String(g.semVeiculo),
      g.categorias.consistente ? "OK" : `DIVERGÊNCIA (${g.categorias.somaCategorias} ≠ ${g.passageiros})`,
    ]),
    styles: { fontSize: 7 },
    headStyles: { fillColor: [22, 101, 52] },
  });

  // 4. Demanda por horário e unidade
  autoTable(doc, {
    head: [["Município", "Horário", "Unidade", "Pacientes", "Passageiros", "Acomp.", "Prioridade passeio", "Ambulância", "Passeio ou amb.", "Sem restrição", "Condições especiais"]],
    body: linhasHorarioUnidade(pacote.grupos).map((l) => [
      l.municipio, l.horario, l.unidade, String(l.pacientes), String(l.passageiros),
      String(l.acompanhantes), String(l.prioridadePasseio), String(l.ambulancia),
      String(l.passeioOuAmbulancia), String(l.semRestricao), l.condicoes,
    ]),
    styles: { fontSize: 7, cellPadding: 3 },
    headStyles: { fillColor: [15, 23, 42] },
  });

  // Necessidades de veículo registradas
  autoTable(doc, {
    head: [["Necessidade registrada", "Pacientes", "Passageiros", "Observação"]],
    body: pacote.necessidades.map((n) => [
      n.label, String(n.pacientes), String(n.passageiros),
      n.preferencia ? "Preferência operacional, não obrigação" : "Necessidade registrada",
    ]),
    styles: { fontSize: 8 },
    headStyles: { fillColor: [124, 45, 18] },
  });

  // 4. Condições especiais
  if (pacote.atencoes.length > 0) {
    autoTable(doc, {
      head: [["Paciente", "Município", "Unidade", "Horário", "Passageiros", "Condições", "Observações"]],
      body: pacote.atencoes.map((a) => [
        a.paciente, a.municipio, a.unidade, a.horario, String(a.passageiros),
        a.alertas.join(" · "), a.observacao || "—",
      ]),
      styles: { fontSize: 7 },
      headStyles: { fillColor: [153, 27, 27] },
    });
  }

  // 5. Situação atual da organização logística
  autoTable(doc, {
    head: [["Situação atual da organização logística", "Valor"]],
    body: situacaoLinhas(pacote.situacao),
    styles: { fontSize: 8 },
    headStyles: { fillColor: [30, 64, 175] },
    columnStyles: { 1: { halign: "right" } },
  });

  if (pacote.pendencias.length > 0) {
    autoTable(doc, {
      head: [["Severidade", "Pendência operacional", "Qtd.", "Detalhe"]],
      body: pacote.pendencias.map((p) => [p.severidade, p.titulo, String(p.quantidade), p.detalhe]),
      styles: { fontSize: 8 },
      headStyles: { fillColor: [180, 83, 9] },
    });
  }

  // 6. Lista detalhada dos pacientes (opcional)
  if (pacote.incluirPacientes) {
    autoTable(doc, {
      head: [["Paciente", "Município", "Unidade", "Atendimento", "Saída", "Retorno", "Procedimento", "Pax", "Acomp.", "Necessidade", "Veículo", "Motorista"]],
      body: pacote.rows.map((r) => [
        r.nome_paciente, r.municipio_destino, r.unidade_destino,
        hhmm(r.horario_procedimento) || "—",
        horarioOuNaoDefinido(r.horario_saida),
        horarioOuNaoDefinido(r.horario_retorno_previsto),
        r.procedimento ?? "—",
        String(lugaresDeAgendamento(r)), String(getAcompanhantes(r).length),
        RESTRICAO_VEICULO_LABEL[getRestricaoVeiculo(r)],
        [r.veiculo, r.veiculo_placa].filter(Boolean).join(" · ") || "Não definido",
        r.motorista_nome ?? "Não definido",
      ]),
      styles: { fontSize: 6.5, cellPadding: 2 },
      headStyles: { fillColor: [88, 28, 135] },
    });
  }

  doc.save(`apoio-logistico-${pacote.dataISO || "geral"}.pdf`);
}

export function exportarApoioExcel(pacote: PacoteApoio) {
  const wb = XLSX.utils.book_new();

  const resumo = [
    ["Relatório de Apoio Logístico — demanda do dia"],
    ["Data", pacote.dataISO ? formatarDataBR(pacote.dataISO) : "todas"],
    ["Escopo", pacote.escopo],
    ["Filtros", pacote.filtrosResumo || "—"],
    [],
    ["Indicador", "Valor"],
    ...resumoIndicadores(pacote.indicadores),
    [],
    ["Necessidade registrada", "Pacientes", "Passageiros"],
    ...pacote.necessidades.map((n) => [n.label, String(n.pacientes), String(n.passageiros)]),
    [],
    ["Legenda visual", "Condição"],
    ...legendaLinhas(),
    [],
    ["Bloco", "Turno", "Pacientes", "Acompanhantes", "Passageiros", "Municípios", "Unidades"],
    ...pacote.blocos.flatMap((b) => b.turnos.map((t) => [
      b.bloco.nome, t.turno.nome, String(t.pacientes), String(t.acompanhantes),
      String(t.passageiros), String(t.totalMunicipios), String(t.totalUnidades),
    ])),
    [],
    ["Prioridade de carro de passeio é preferência operacional, não obrigação."],
    [AVISO_BLOCO_COMPARTILHADO],
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(resumo), "Resumo");

  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ["Bloco", "Turno", "Município", "Pacientes", "Acompanhantes", "Passageiros", "Primeiro horário", "Último horário"],
    ...linhasBlocoTurno(pacote.blocos).map((l) => [
      l.bloco, l.turno, l.municipio, String(l.pacientes), String(l.acompanhantes),
      String(l.passageiros), l.primeiro, l.ultimo,
    ]),
  ]), "Blocos e turnos");

  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet([
    ["Bloco", "Turno", "Condição visual", "Grupo", "Paciente", "Município", "Unidade", "Horário",
      "Acompanhantes", "Passageiros", "Critério de veículo", "Maqueiro", "Comorbidade", "Cuidado especial",
      "Veículo", "Motorista"],
    ...linhasPacientesBloco(pacote.blocos).map((l) => l.map((c) => String(c))),
  ]), "Pacientes por bloco");


  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(pacote.grupos.map((g) => ({
    "Município": g.municipio,
    "Pacientes": g.pacientes,
    "Acompanhantes": g.acompanhantes,
    "Passageiros": g.passageiros,
    "Unidades": g.unidades,
    "Primeiro horário": g.menorHorario,
    "Último horário": g.maiorHorario,
    "Com veículo": g.comVeiculo,
    "Sem veículo": g.semVeiculo,
    "Com motorista": g.comMotorista,
    "Sem motorista": g.semMotorista,
    "Passageiros — prioridade de passeio": g.categorias.prioridadePasseio.passageiros,
    "Passageiros — ambulância obrigatória": g.categorias.ambulancia.passageiros,
    "Passageiros — passeio ou ambulância": g.categorias.passeioOuAmbulancia.passageiros,
    "Passageiros — sem restrição": g.categorias.semRestricao.passageiros,
    "Soma das categorias": g.categorias.somaCategorias,
    "Consistência": g.categorias.consistente ? "OK" : "DIVERGÊNCIA",
    "Pacientes — ambulância obrigatória": g.ambulancia,
    "Pacientes — passeio ou ambulância": g.passeioOuAmbulancia,
    "Pacientes — prioridade de passeio": g.prioridade,
    "Maqueiro": g.maqueiro,
    "Comorbidades informadas": g.comorbidades,
    "Cuidados especiais": g.cuidados,
    "Leitura da demanda": narrativaMunicipio(g),
  }))), "Municípios");

  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(linhasHorarioUnidade(pacote.grupos).map((l) => ({
    "Município": l.municipio,
    "Horário": l.horario,
    "Unidade": l.unidade,
    "Pacientes": l.pacientes,
    "Passageiros": l.passageiros,
    "Acompanhantes": l.acompanhantes,
    "Passageiros — prioridade de passeio": l.prioridadePasseio,
    "Passageiros — ambulância obrigatória": l.ambulancia,
    "Passageiros — passeio ou ambulância": l.passeioOuAmbulancia,
    "Passageiros — sem restrição": l.semRestricao,
    "Condições especiais": l.condicoes,
  }))), "Horários e unidades");

  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(pacote.rows.map((r) => ({
    "Paciente": r.nome_paciente,
    "Município": r.municipio_destino,
    "Unidade": r.unidade_destino,
    "Procedimento": r.procedimento ?? "",
    "Atendimento": hhmm(r.horario_procedimento) || "",
    "Saída": horarioOuNaoDefinido(r.horario_saida),
    "Retorno": horarioOuNaoDefinido(r.horario_retorno_previsto),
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

  XLSX.utils.book_append_sheet(wb, XLSX.utils.json_to_sheet(pacote.atencoes.map((a) => ({
    "Paciente": a.paciente,
    "Município": a.municipio,
    "Unidade": a.unidade,
    "Horário": a.horario,
    "Passageiros": a.passageiros,
    "Condições": a.alertas.join(" · "),
    "Observações": a.observacao,
  }))), "Condições especiais");

  const pend = [
    ["Situação atual da organização logística", "Valor"],
    ...situacaoLinhas(pacote.situacao),
    [],
    ["Severidade", "Pendência", "Quantidade", "Detalhe"],
    ...pacote.pendencias.map((p) => [p.severidade, p.titulo, String(p.quantidade), p.detalhe]),
  ];
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(pend), "Pendências operacionais");

  XLSX.writeFile(wb, `apoio-logistico-${pacote.dataISO || "geral"}.xlsx`);
}
