import { describe, expect, it, mock } from "bun:test";
import type { Agendamento } from "../src/lib/agendamentos";
import type { Veiculo } from "../src/lib/veiculos";

let patientReads = 0;
const pacientes = [
  { id: "p1", nome: "Oficial 1", cpf: "1", telefone: null, logradouro: "Rua 1", bairro: null },
  { id: "p2", nome: "Oficial 2", cpf: "2", telefone: "123", logradouro: "Rua 2", bairro: "Centro" },
];
mock.module("@/integrations/supabase/client", () => ({ supabase: {
  from: (table: string) => ({ select: () => ({ in: (_field: string, ids: string[]) => {
    if (table === "pacientes") patientReads++;
    return Promise.resolve({ data: table === "pacientes" ? pacientes.filter(p => ids.includes(p.id)) : [{ id: "m1", matricula: "123" }], error: null });
  } }) }),
} }));
const { agruparViagensRelatorio } = await import("../src/lib/viagensRelatorio");
const { agruparViagens } = await import("../src/lib/viagens");
const { calcularOcupacao, detectarConflitoHorario } = await import("../src/lib/veiculos");

function agendamento(id: string, pacienteId: string | null, saida: string, status: Agendamento["status"] = "Confirmado"): Agendamento {
  return {
    id, paciente_id: pacienteId, data_viagem: "2026-11-30", tipo_transporte: "intermunicipal", status,
    veiculo_id: "v1", motorista_id: "m1", motorista_nome: "Motorista", modo_motorista: "motorista_definido",
    horario_saida: saida, horario_retorno_previsto: "18:00", horario_procedimento: "10:00",
    nome_paciente: "Legado", municipio_destino: "RIO DE JANEIRO", unidade_destino: "Unidade",
    acompanhantes: id === "a" ? [{ nome: "Acompanhante" }] : [],
  } as Agendamento;
}

describe("agrupamento exclusivo do relatório de viagens", () => {
  it("preserva viagens, pacientes, acompanhantes, dados oficiais, vagas e conflitos com uma leitura em lote", async () => {
    const rows = [agendamento("a", "p1", "06:00"), agendamento("b", "p2", "07:00"), agendamento("c", null, "07:00"), agendamento("d", "p1", "08:00", "Cancelado")];
    const veiculos = [{ id: "v1", nome: "Veículo", placa: "ABC", capacidade: 4 }] as Veiculo[];
    patientReads = 0;
    const original = await agruparViagens(rows, veiculos);
    expect(patientReads).toBe(2);
    patientReads = 0;
    const atual = await agruparViagensRelatorio(rows, veiculos);
    expect(patientReads).toBe(1);
    expect(atual).toEqual(original);
    expect(atual.length).toBe(2);
    expect(atual.reduce((s, v) => s + v.total_pacientes, 0)).toBe(3);
    expect(atual.reduce((s, v) => s + v.total_acompanhantes_solicitados, 0)).toBe(1);
    expect(atual[0]?.pacientes[0]?.nome_paciente).toBe("Oficial 1");
    expect(calcularOcupacao({ capacidade: 4 }, atual[0]?.pacientes ?? []).restantes).toBe(2);
    expect(detectarConflitoHorario("v1", "2026-11-30", "09:00", "19:00", null, atual.flatMap(v => v.pacientes))?.id).toBe("a");
  });

  it("mantém paciente legado quando não existe cadastro e não consulta pacientes para lista vazia", async () => {
    const rows = [agendamento("legado", "ausente", "06:00")];
    expect(await agruparViagensRelatorio(rows, [])).toEqual(await agruparViagens(rows, []));
    patientReads = 0;
    expect(await agruparViagensRelatorio([], [])).toEqual([]);
    expect(patientReads).toBe(0);
  });
});