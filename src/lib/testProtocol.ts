import { supabase } from "@/integrations/supabase/client";
import { listarAgendamentosPorTipo, associarAgendamentosAViagem, retirarDaViagem } from "@/lib/agendamentos";

export async function executarProtocoloTeste() {
  const dataTeste = new Date().toISOString().slice(0, 10);
  console.log(`--- INICIANDO PROTOCOLO AUTOMATIZADO (${dataTeste}) ---`);
  
  // 1. Verificar agendamentos disponíveis
  const agendamentos = await listarAgendamentosPorTipo("intermunicipal");
  const disponiveis = agendamentos.filter(a => a.data_viagem === dataTeste && !a.veiculo_id && a.status !== 'Cancelado');
  
  const countStart = disponiveis.length;
  console.log(`Passo 0: ${countStart} disponíveis inicialmente.`);

  if (countStart < 5) {
    console.error("ERRO: Massa de dados insuficiente para o teste (mínimo 5 agendamentos pendentes hoje).");
    return;
  }

  // Simulação de Viagem (veiculo_id fake ou real existente)
  const { data: veiculos } = await supabase.from("veiculos").select("id, nome, placa").limit(1);
  if (!veiculos || veiculos.length === 0) {
    console.error("ERRO: Nenhum veículo cadastrado.");
    return;
  }
  const v = veiculos[0];

  const viagemInfo = {
    veiculo_id: v.id,
    veiculo: v.nome,
    veiculo_placa: v.placa,
    motorista_id: null,
    motorista_nome: "MOTORISTA TESTE",
    motorista_telefone: null,
    horario_saida: "08:00",
    horario_retorno_previsto: null,
    local_saida: "BASE TESTE"
  };

  // Etapa A: Alocar 3
  const idsA = disponiveis.slice(0, 3).map(a => a.id);
  console.log(`Alocando 3 agendamentos: ${idsA.join(', ')}`);
  const resA = await associarAgendamentosAViagem(idsA, viagemInfo);
  console.log(`Resultado A: ${resA.ok.length} alocados, ${resA.erros.length} erros.`);

  // Etapa B: Alocar +2
  const disponiveisB = (await listarAgendamentosPorTipo("intermunicipal"))
    .filter(a => a.data_viagem === dataTeste && !a.veiculo_id && a.status !== 'Cancelado');
  console.log(`Restantes após A: ${disponiveisB.length} (Esperado: ${countStart - 3})`);
  
  const idsB = disponiveisB.slice(0, 2).map(a => a.id);
  console.log(`Alocando mais 2: ${idsB.join(', ')}`);
  const resB = await associarAgendamentosAViagem(idsB, viagemInfo);
  console.log(`Resultado B: ${resB.ok.length} alocados.`);

  // Etapa C: Retirar 1
  console.log(`Retirando 1 agendamento da viagem: ${idsA[0]}`);
  await retirarDaViagem(idsA[0]);
  
  const disponiveisFinal = (await listarAgendamentosPorTipo("intermunicipal"))
    .filter(a => a.data_viagem === dataTeste && !a.veiculo_id && a.status !== 'Cancelado');
  console.log(`Final após retirada: ${disponiveisFinal.length} (Esperado: ${countStart - 3 - 2 + 1})`);

  // Teste Concorrência (simulado)
  console.log("--- TESTE CONCORRÊNCIA (SIMULADO) ---");
  const alvo = disponiveisFinal[0];
  try {
    // Tenta alocar o mesmo em paralelo (simulado via duas chamadas consecutivas onde a primeira deve bloquear a segunda)
    const res1 = await associarAgendamentosAViagem([alvo.id], viagemInfo);
    console.log("Tentativa 1 (Operador A): Sucesso.");
    
    // Esta deve falhar pois o veiculo_id não é mais NULL
    const res2 = await associarAgendamentosAViagem([alvo.id], viagemInfo);
    console.log("Tentativa 2 (Operador B):", res2.erros[0]?.mensagem || "FALHA - Deveria ter retornado erro");
  } catch (e) {
    console.log("Tentativa 2 capturou erro esperado:", (e as Error).message);
  }
}
