import { beforeEach, describe, expect, it, mock } from "bun:test";
import { QueryClient, QueryObserver } from "@tanstack/react-query";

let filters: Array<[string, unknown]> = [];
let ranges: Array<[number, number]> = [];
let rows: Array<Record<string, unknown>> = [];
let failure: { message: string } | null = null;
let conditions: Array<[string, string]> = [];
const query = {
  select: () => { conditions = []; return query; },
  gte: (field: string, value: string) => { filters.push([`gte:${field}`, value]); conditions.push([`gte:${field}`, value]); return query; },
  lte: (field: string, value: string) => { filters.push([`lte:${field}`, value]); conditions.push([`lte:${field}`, value]); return query; },
  eq: (field: string, value: string) => { filters.push([`eq:${field}`, value]); conditions.push([`eq:${field}`, value]); return query; },
  order: () => query,
  range: (start: number, end: number) => { ranges.push([start, end]); return query; },
  then: (resolve: (result: { data: typeof rows; error: typeof failure }) => unknown) => {
    const range = ranges.at(-1);
    const selected = rows.filter((row) => conditions.every(([condition, value]) => {
      const [operation, field] = condition.split(":");
      const current = field ? row[field] : undefined;
      if (current === undefined) return true;
      return operation === "eq" ? current === value : operation === "gte" ? String(current) >= value : String(current) <= value;
    }));
    return Promise.resolve(resolve({ data: range ? selected.slice(range[0], range[1] + 1) : [], error: failure }));
  },
};
mock.module("@/integrations/supabase/client", () => ({ supabase: { from: () => query } }));
const { listarAgendamentosNoPeriodo, chaveAgendamentosPeriodo } = await import("../src/lib/agendamentosPeriodo");
const { listarAgendamentos } = await import("../src/lib/agendamentos");
const { calcularOcupacao, detectarConflitoHorario } = await import("../src/lib/veiculos");

beforeEach(() => { filters = []; ranges = []; rows = []; failure = null; });

describe("consulta restrita ao período sem mudar critérios", () => {
  it("preserva o escopo intermunicipal original da Base na mesma data com tipos mistos", async () => {
    rows = [
      { id: "a", data_viagem: "2026-11-30", tipo_transporte: "intermunicipal", status: "Confirmado", veiculo_id: "v", horario_saida: "08:00", horario_retorno_previsto: "12:00", acompanhantes: [{ nome: "Acompanhante" }] },
      { id: "b", data_viagem: "2026-11-30", tipo_transporte: "municipal", status: "Agendado", veiculo_id: "v", acompanhantes: [] },
      { id: "c", data_viagem: "2026-11-30", tipo_transporte: "hemodialise", status: "Agendado", veiculo_id: "v", acompanhantes: [] },
      { id: "d", data_viagem: "2026-12-01", tipo_transporte: "intermunicipal", status: "Agendado", acompanhantes: [] },
      { id: "e", data_viagem: "2026-11-30", tipo_transporte: "intermunicipal", status: "Agendado", veiculo_id: null, acompanhantes: [] },
      { id: "f", data_viagem: "2026-11-30", tipo_transporte: "intermunicipal", status: "Cancelado", veiculo_id: "v", acompanhantes: [] },
    ];
    const original = (await listarAgendamentos()).filter((r) => r.data_viagem === "2026-11-30");
    filters = [];
    const result = await listarAgendamentosNoPeriodo("2026-11-30", "2026-11-30", "intermunicipal");
    expect(filters).toEqual([["gte:data_viagem", "2026-11-30"], ["lte:data_viagem", "2026-11-30"], ["eq:tipo_transporte", "intermunicipal"]]);
    expect(result).toEqual(original);
    expect(result.map((r) => r.id)).toEqual(["a", "e", "f"]);
    const ativos = result.filter((r) => r.status !== "Cancelado");
    expect(ativos.length).toBe(2);
    expect(ativos.filter((r) => !r.veiculo_id).map((r) => r.id)).toEqual(["e"]);
    expect(ativos.filter((r) => r.veiculo_id).map((r) => r.id)).toEqual(["a"]);
    expect(calcularOcupacao({ capacidade: 4 }, result.filter((r) => r.veiculo_id === "v")))
      .toEqual(calcularOcupacao({ capacidade: 4 }, original.filter((r) => r.veiculo_id === "v")));
    expect(calcularOcupacao({ capacidade: 4 }, result.filter((r) => r.veiculo_id === "v")).restantes).toBe(2);
    expect(detectarConflitoHorario("v", "2026-11-30", "09:00", "13:00", null, result)?.id).toBe("a");
    expect(detectarConflitoHorario("v", "2026-11-30", "09:00", "13:00", null, result))
      .toEqual(detectarConflitoHorario("v", "2026-11-30", "09:00", "13:00", null, original));
    expect(chaveAgendamentosPeriodo("base", "2026-11-30", "2026-11-30", "intermunicipal"))
      .toEqual(["agendamentos", "base", "intermunicipal", "2026-11-30", "2026-11-30"]);
  });

  it("atualiza a consulta diária ativa após invalidação operacional de alocação e retirada", async () => {
    const client = new QueryClient();
    const key = chaveAgendamentosPeriodo("base", "2026-11-30", "2026-11-30", "intermunicipal");
    const observer = new QueryObserver(client, {
      queryKey: key,
      queryFn: () => listarAgendamentosNoPeriodo("2026-11-30", "2026-11-30", "intermunicipal"),
    });
    const unsubscribe = observer.subscribe(() => {});
    try {
      await observer.refetch();
      rows = [{ id: "a", veiculo_id: "veiculo", motorista_id: "motorista" }];
      await client.invalidateQueries({ queryKey: ["agendamentos"] });
      expect(client.getQueryData<Array<{ veiculo_id: string | null }>>(key)?.[0]?.veiculo_id).toBe("veiculo");
      rows = [{ id: "a", veiculo_id: null, motorista_id: null }];
      await client.invalidateQueries({ queryKey: ["agendamentos"] });
      expect(client.getQueryData<Array<{ veiculo_id: string | null }>>(key)?.[0]?.veiculo_id).toBeNull();
    } finally {
      unsubscribe();
      client.clear();
    }
  });

  it("filtra Dashboard com limites inclusivos e mantém todos os tipos e status", async () => {
    rows = [{ id: "cancelado", status: "Cancelado", tipo_transporte: "municipal" }];
    const result = await listarAgendamentosNoPeriodo("2026-11-01", "2026-11-30", "todos");
    expect(filters).toEqual([["gte:data_viagem", "2026-11-01"], ["lte:data_viagem", "2026-11-30"]]);
    expect(result[0]?.status).toBe("Cancelado");
    expect(result[0]?.tipo_transporte).toBe("municipal");
  });

  it("consulta Diárias somente no dia selecionado e no tipo intermunicipal", async () => {
    await listarAgendamentosNoPeriodo("2026-11-30", "2026-11-30", "intermunicipal");
    expect(filters).toEqual([
      ["gte:data_viagem", "2026-11-30"], ["lte:data_viagem", "2026-11-30"],
      ["eq:tipo_transporte", "intermunicipal"],
    ]);
  });

  it("não trunca períodos históricos maiores que mil registros", async () => {
    rows = Array.from({ length: 1001 }, (_, id) => ({ id: String(id) }));
    const result = await listarAgendamentosNoPeriodo("2026-01-01", "2026-11-30", "todos");
    expect(result.length).toBe(1001);
    expect(ranges).toEqual([[0, 999], [1000, 1999]]);
    expect(result[1000]?.id).toBe("1000");
  });

  it("preserva apresentação dos dados oficiais do paciente", async () => {
    rows = [{ nome_paciente: "Legado", telefone: "Antigo", bairro: "Antigo", pacientes: { nome: "Oficial", telefone: "Novo", bairro: "Centro" } }];
    const result = await listarAgendamentosNoPeriodo("2026-11-30", "2026-11-30", "todos");
    expect(result[0]?.nome_paciente).toBe("Oficial");
    expect(result[0]?.telefone).toBe("Novo");
    expect(result[0]?.bairro).toBe("Centro");
  });

  it("propaga falha de consulta sem devolver sucesso parcial", async () => {
    failure = { message: "Falha de leitura" };
    await expect(listarAgendamentosNoPeriodo("2026-11-30", "2026-11-30", "todos")).rejects.toEqual(failure);
  });

  it("separa períodos e tipos e mantém invalidação operacional pelo prefixo existente", async () => {
    const dashboard = chaveAgendamentosPeriodo("dashboard", "2026-11-01", "2026-11-30", "todos");
    const diaria = chaveAgendamentosPeriodo("diarias", "2026-11-30", "2026-11-30", "intermunicipal");
    expect(dashboard).not.toEqual(diaria);
    expect(dashboard).not.toEqual(chaveAgendamentosPeriodo("dashboard", "2026-11-30", "2026-11-30", "todos"));
    const client = new QueryClient();
    client.setQueryData(dashboard, []);
    client.setQueryData(diaria, []);
    await client.invalidateQueries({ queryKey: ["agendamentos"] });
    expect(client.getQueryState(dashboard)?.isInvalidated).toBe(true);
    expect(client.getQueryState(diaria)?.isInvalidated).toBe(true);
    client.clear();
  });
});