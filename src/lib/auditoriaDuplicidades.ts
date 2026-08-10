import { supabase } from "@/integrations/supabase/client";
import { getAcompanhantes, type Agendamento } from "./agendamentos";
import * as XLSX from "xlsx";
import { formatarDataBR } from "./exporters";

/**
 * Módulo especializado na exportação de auditoria para identificação de duplicidades.
 * Cumpre os requisitos da FEATURE — EXPORTAR EM EXCEL TODOS OS PACIENTES AGENDADOS.
 */

export async function exportarAuditoriaDuplicidades() {
  // 1. Buscar TODOS os pacientes que têm pelo menos um agendamento
  // Usamos uma subquery ou um join. Como RLS está ativo, o client-side select filtrará pelo que o usuário pode ver.
  // O requisito pede "todos os pacientes que possuam pelo menos um agendamento no banco".
  
  const { data: agendamentos, error: errAgend } = await supabase
    .from("agendamentos")
    .select("*")
    .order("data_viagem", { ascending: false });

  if (errAgend) throw errAgend;

  const pacienteIds = Array.from(new Set(agendamentos.map(a => a.paciente_id)));

  // Buscar dados dos pacientes em lotes para performance
  const { data: pacientes, error: errPac } = await supabase
    .from("pacientes")
    .select("*")
    .in("id", pacienteIds);

  if (errPac) throw errPac;

  const pacientesMap = new Map(pacientes.map(p => [p.id, p]));

  // --- ABA 1: Pacientes Agendados ---
  const abaPacientes = pacientes.map(p => {
    const agsDoPaciente = agendamentos.filter(a => a.paciente_id === p.id);
    const passados = agsDoPaciente.filter(a => a.data_viagem < new Date().toISOString().slice(0, 10));
    const futuros = agsDoPaciente.filter(a => a.data_viagem >= new Date().toISOString().slice(0, 10));
    
    return {
      "ID do paciente": p.id,
      "Nome": p.nome,
      "CPF": String(p.cpf || "").replace(/\D/g, ""), // Garantir 11 dígitos sem pontuação
      "CPF formatado": p.cpf || "",
      "Cartão SUS": String(p.cns || ""),
      "Telefone": p.telefone || "",
      "Data de nascimento": p.data_nascimento ? formatarDataBR(p.data_nascimento) : "",
      "CEP": p.cep || "",
      "Logradouro": p.logradouro || "",
      "Número": p.numero || "",
      "Complemento": p.complemento || "",
      "Bairro": p.bairro || "",
      "Cidade": p.cidade || "",
      "UF": p.uf || "RJ",
      "Comorbidades": p.comorbidades || "",
      "Data de criação do cadastro": p.created_at ? new Date(p.created_at).toLocaleString("pt-BR") : "",
      "Data da última atualização": p.updated_at ? new Date(p.updated_at).toLocaleString("pt-BR") : "",
      "Quantidade total de agendamentos": agsDoPaciente.length,
      "Primeiro agendamento": agsDoPaciente.length > 0 ? formatarDataBR(agsDoPaciente[agsDoPaciente.length - 1].data_viagem) : "",
      "Último agendamento": agsDoPaciente.length > 0 ? formatarDataBR(agsDoPaciente[0].data_viagem) : "",
      "Quantidade de agendamentos futuros": futuros.length,
      "Quantidade de agendamentos passados": passados.length
    };
  });

  // --- ABA 2: Todos os Agendamentos ---
  const abaAgendamentos = agendamentos.map(a => {
    const p = pacientesMap.get(a.paciente_id);
    const acomp = getAcompanhantes(a as unknown as Agendamento);
    return {
      "ID do agendamento": a.id,
      "ID do paciente": a.paciente_id,
      "Nome do paciente": a.nome_paciente,
      "CPF": String(a.cpf || "").replace(/\D/g, ""),
      "Cartão SUS": String(a.cns || ""),
      "Data": formatarDataBR(a.data_viagem),
      "Horário": (a.horario_procedimento || "").slice(0, 5),
      "Procedimento": a.procedimento,
      "Município de realização": a.municipio_destino,
      "Unidade de realização": a.unidade_destino,
      "Status": a.status,
      "Observações": a.observacoes || "",
      "Quantidade de acompanhantes": acomp.length,
      "Total de passageiros": 1 + acomp.length,
      "Necessidade de veículo": a.restricao_veiculo || "Não informada",
      "Maqueiro": a.necessita_maqueiro ? "Sim" : "Não",
      "Comorbidades/cuidados de transporte": a.observacoes_comorbidades_transporte || "",
      "Veículo": a.veiculo || "",
      "Placa": a.veiculo_placa || "",
      "Motorista": a.motorista_nome || "",
      "Saída": a.horario_saida ? a.horario_saida.slice(0, 5) : "",
      "Retorno": a.horario_retorno_previsto ? a.horario_retorno_previsto.slice(0, 5) : "",
      "Local de embarque": a.local_saida || "",
      "Data de criação": a.created_at ? new Date(a.created_at).toLocaleString("pt-BR") : "",
      "Data da última alteração": a.updated_at ? new Date(a.updated_at).toLocaleString("pt-BR") : ""
    };
  });

  // --- ABA 3: Possíveis Duplicidades ---
  const duplicidades: any[] = [];
  const grupos = new Map<string, string[]>(); // key -> IDs de pacientes

  // Normalização para comparação
  const norm = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/\s+/g, "");
  const digits = (s: string) => s.replace(/\D/g, "");

  // Agrupar por CPF
  pacientes.forEach(p => {
    const cpf = digits(p.cpf || "");
    if (cpf && cpf.length === 11) {
      const key = `CPF-${cpf}`;
      if (!grupos.has(key)) grupos.set(key, []);
      grupos.get(key)!.push(p.id);
    }
  });

  // Agrupar por CNS
  pacientes.forEach(p => {
    const cns = digits(p.cns || "");
    if (cns && cns.length >= 10) {
      const key = `CNS-${cns}`;
      if (!grupos.has(key)) grupos.set(key, []);
      grupos.get(key)!.push(p.id);
    }
  });

  // Agrupar por Nome + Data Nasc
  pacientes.forEach(p => {
    const nome = norm(p.nome);
    const dn = p.data_nascimento || "";
    if (nome && dn) {
      const key = `NM-DN-${nome}-${dn}`;
      if (!grupos.has(key)) grupos.set(key, []);
      grupos.get(key)!.push(p.id);
    }
  });

  let grupoCount = 1;
  for (const [key, ids] of grupos.entries()) {
    const uniqueIds = Array.from(new Set(ids));
    if (uniqueIds.length > 1) {
      const gLabel = `DUP-${String(grupoCount++).padStart(3, '0')}`;
      const motivo = key.startsWith("CPF-") ? "Mesmo CPF" : key.startsWith("CNS-") ? "Mesmo Cartão SUS" : "Nome + Data Nascimento";
      const confianca = key.startsWith("CPF-") ? "Alta" : key.startsWith("CNS-") ? "Intermediária" : "Necessita revisão";

      for (const id of uniqueIds) {
        const p = pacientesMap.get(id)!;
        const ags = agendamentos.filter(a => a.paciente_id === id);
        duplicidades.push({
          "Grupo": gLabel,
          "Nível de confiança": confianca,
          "Motivo": motivo,
          "ID do paciente": p.id,
          "Nome": p.nome,
          "CPF": digits(p.cpf || ""),
          "Cartão SUS": String(p.cns || ""),
          "Data de nascimento": p.data_nascimento ? formatarDataBR(p.data_nascimento) : "",
          "Telefone": p.telefone || "",
          "CEP": p.cep || "",
          "Quantidade de agendamentos": ags.length,
          "Cadastro criado em": p.created_at ? new Date(p.created_at).toLocaleString("pt-BR") : "",
          "Último agendamento": ags.length > 0 ? formatarDataBR(ags[0].data_viagem) : ""
        });
      }
    }
  }

  // --- ABA 4: Resumo ---
  const cpfsUnicos = new Set(pacientes.map(p => digits(p.cpf || "")).filter(c => c.length === 11)).size;
  const cnsUnicos = new Set(pacientes.map(p => digits(p.cns || "")).filter(c => c.length >= 10)).size;
  const semCpf = pacientes.filter(p => !digits(p.cpf || "")).length;
  
  const resumo = [
    { "Indicador": "Total de registros de pacientes agendados", "Valor": pacientes.length },
    { "Indicador": "CPFs únicos (11 dígitos)", "Valor": cpfsUnicos },
    { "Indicador": "Pacientes sem CPF", "Valor": semCpf },
    { "Indicador": "Cartões SUS únicos", "Valor": cnsUnicos },
    { "Indicador": "Pacientes com mais de um agendamento", "Valor": pacientes.filter(p => agendamentos.filter(a => a.paciente_id === p.id).length > 1).length },
    { "Indicador": "Total de agendamentos", "Valor": agendamentos.length },
    { "Indicador": "Pacientes em possíveis duplicidades", "Valor": new Set(duplicidades.map(d => d["ID do paciente"])).size },
    { "Indicador": "Grupos com mesmo CPF", "Valor": Array.from(grupos.keys()).filter(k => k.startsWith("CPF-") && grupos.get(k)!.length > 1).length },
    { "Indicador": "Grupos com mesmo Cartão SUS", "Valor": Array.from(grupos.keys()).filter(k => k.startsWith("CNS-") && grupos.get(k)!.length > 1).length },
    { "Indicador": "Grupos que necessitam revisão manual", "Valor": Array.from(grupos.keys()).filter(k => k.startsWith("NM-DN-") && grupos.get(k)!.length > 1).length }
  ];

  // --- Gerar Arquivo ---
  const wb = XLSX.utils.book_new();
  
  // Função auxiliar para forçar colunas como texto
  const addSheet = (data: any[], name: string, textColumns: string[]) => {
    const ws = XLSX.utils.json_to_sheet(data);
    
    // Configurar formato de texto para colunas sensíveis (CPF, CNS)
    const range = XLSX.utils.decode_range(ws['!ref']!);
    const headerRow = 0;
    
    for (let C = range.s.c; C <= range.e.c; ++C) {
      const address = XLSX.utils.encode_col(C) + "1";
      const cell = ws[address];
      if (cell && textColumns.includes(cell.v)) {
        for (let R = range.s.r + 1; R <= range.e.r; ++R) {
          const target = XLSX.utils.encode_cell({ r: R, c: C });
          if (ws[target]) {
            ws[target].t = 's'; // Force type string
            ws[target].z = '@'; // Text format
          }
        }
      }
    }
    
    XLSX.utils.book_append_sheet(wb, ws, name);
  };

  addSheet(abaPacientes, "Pacientes Agendados", ["CPF", "Cartão SUS"]);
  addSheet(abaAgendamentos, "Todos os Agendamentos", ["CPF", "Cartão SUS"]);
  addSheet(duplicidades, "Possíveis Duplicidades", ["CPF", "Cartão SUS"]);
  addSheet(resumo, "Resumo", []);

  const dataStr = new Date().toLocaleDateString("pt-BR").replace(/\//g, "-");
  XLSX.writeFile(wb, `Pacientes_Agendados_Auditoria_Duplicidades_${dataStr}.xlsx`);
  
  return {
    pacientes: pacientes.length,
    agendamentos: agendamentos.length,
    cpfsUnicos,
    semCpf,
    gruposDuplicidade: grupoCount - 1
  };
}
