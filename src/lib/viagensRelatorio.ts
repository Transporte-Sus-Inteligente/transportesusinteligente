import { supabase } from "@/integrations/supabase/client";
import type { Database } from "@/integrations/supabase/types";
import { getAcompanhantes, type Agendamento } from "@/lib/agendamentos";
import type { Veiculo } from "@/lib/veiculos";
import { viagemKey, parseViagemId, type Viagem } from "@/lib/viagens";
import { getModoMotorista, rotuloMotorista } from "@/lib/utilizacoesExtras";

/** Agrupador exclusivo de /viagens; mesmos campos e ordem do legado, pacientes em lote. */
export async function agruparViagensRelatorio(rows: Agendamento[], veiculos: Veiculo[]): Promise<Viagem[]> {
  const vmap = new Map(veiculos.map((v) => [v.id, v]));
  const mapa = new Map<string, Agendamento[]>();
  for (const r of rows) {
    if (r.status === "Cancelado") continue;
    const k = viagemKey(r);
    if (!k) continue;
    if (!mapa.has(k)) mapa.set(k, []);
    mapa.get(k)?.push(r);
  }

  // 1. Coletar IDs de motoristas para buscar matrículas
  const motoristaIds = Array.from(new Set(rows.map(a => a.motorista_id).filter(Boolean))) as string[];
  let motoristasMap = new Map<string, { id: string; matricula: string | null }>();
  if (motoristaIds.length > 0) {
    const { data: mData } = await supabase.from("motoristas").select("id, matricula").in("id", motoristaIds);
    if (mData) motoristasMap = new Map(mData.map(m => [m.id, m]));
  }

  // Uma leitura em lote para todas as viagens desta tela, com lotes limitados.
  const pacienteIds = Array.from(new Set([...mapa.values()].flatMap(lista =>
    lista.flatMap(a => a.paciente_id ? [a.paciente_id] : []))));
  const pacientesMap = new Map<string, Database["public"]["Tables"]["pacientes"]["Row"]>();
  for (let offset = 0; offset < pacienteIds.length; offset += 100) {
    const { data: pData } = await supabase.from("pacientes").select("*")
      .in("id", pacienteIds.slice(offset, offset + 100));
    // Preserva o fallback legado caso a leitura não devolva o cadastro.
    for (const p of pData ?? []) pacientesMap.set(p.id, p);
  }
  const viagens: Viagem[] = [];
  for (const [id, lista] of mapa) {
    const listaAtualizada = lista.map(a => {
      if (!a.paciente_id) return a;
      const p = pacientesMap.get(a.paciente_id);
      if (!p) return a;
      return {
        ...a,
        nome_paciente: p.nome,
        cpf: p.cpf,
        telefone: p.telefone || "",
        telefone_viagem:
          (a as Agendamento & { telefone_viagem?: string | null }).telefone_viagem ?? null,
        logradouro: p.logradouro,
        numero: p.numero,
        complemento: p.complemento,
        bairro: p.bairro,
        cidade: p.cidade,
        cns: p.cns,
        data_nascimento: p.data_nascimento,
        comorbidades: p.comorbidades
      };
    });

    listaAtualizada.sort((a, b) => a.horario_procedimento.localeCompare(b.horario_procedimento));
    const key = parseViagemId(id);
    if (!key) continue;
    const v = vmap.get(key.veiculo_id) ?? null;
    const first = listaAtualizada[0];
    if (!first) continue;
    const contUnidade = new Map<string, number>();
    const contMun = new Map<string, number>();
    for (const a of listaAtualizada) {
      contUnidade.set(a.unidade_destino, (contUnidade.get(a.unidade_destino) ?? 0) + 1);
      contMun.set(a.municipio_destino, (contMun.get(a.municipio_destino) ?? 0) + 1);
    }
    const topUnidade = [...contUnidade.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? first.unidade_destino;
    const topMun = [...contMun.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] ?? first.municipio_destino;
    viagens.push({
      ...key,
      id,
      modo_motorista: getModoMotorista(first),
      motorista_id: first.motorista_id ?? null,
      motorista_label: rotuloMotorista(first),
      motorista_nome: first.motorista_nome ?? "",
      motorista_matricula: first.motorista_id ? motoristasMap.get(first.motorista_id)?.matricula : null,
      veiculo: v,
      veiculo_nome: v?.nome ?? first.veiculo ?? "Veículo",
      veiculo_placa: v?.placa ?? first.veiculo_placa ?? "—",
      motorista_telefone: first.motorista_telefone ?? v?.motorista_telefone ?? "",
      unidade_destino_principal: topUnidade,
      municipio_destino_principal: topMun,
      municipios_destino: [...contMun.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "pt-BR")).map(([m]) => m),
      pacientes: listaAtualizada,
      total_pacientes: listaAtualizada.length,
      total_acompanhantes_solicitados: listaAtualizada.reduce((s, r) => s + getAcompanhantes(r).length, 0),
    });
  }
  viagens.sort((a, b) =>
    a.data_viagem.localeCompare(b.data_viagem) ||
    a.horario_saida.localeCompare(b.horario_saida) ||
    a.veiculo_nome.localeCompare(b.veiculo_nome),
  );
  return viagens;
}

