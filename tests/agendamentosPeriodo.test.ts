import { beforeEach, describe, expect, it, mock } from "bun:test";
import { QueryClient, QueryObserver } from "@tanstack/react-query";

let filters: Array<[string, unknown]> = [];
let ranges: Array<[number, number]> = [];
let rows: Array<Record<string, unknown>> = [];
let failure: { message: string } | null = null;
const query = {
  select: () => query,
  gte: (field: string, value: string) => { filters.push([`gte:${field}`, value]); return query; },
  lte: (field: string, value: string) => { filters.push([`lte:${field}`, value]); return query; },
  eq: (field: string, value: string) => { filters.push([`eq:${field}`, value]); return query; },
  order: () => query,
  range: (start: number, end: number) => { ranges.push([start, end]); return query; },
  then: (resolve: (result: { data: typeof rows; error: typeof failure }) => unknown) => {
    const range = ranges.at(-1);
    return Promise.resolve(resolve({ data: range ? rows.slice(range[0], range[1] + 1) : [], error: failure }));
  },
};
mock.module("@/integrations/supabase/client", () => ({ supabase: { from: () => query } }));
const { listarAgendamentosNoPeriodo, chaveAgendamentosPeriodo } = await import("../src/lib/agendamentosPeriodo");

beforeEach(() => { filters = []; ranges = []; rows = []; failure = null; });

describe("consulta restrita ao período sem mudar critérios", () => {
  it("consulta Base no dia selecionado sem excluir outros tipos ou cancelados dos leitores", async () => {
    rows = [
      { id: "a", tipo_transporte: "intermunicipal", status: "Confirmado" },
      { id: "b", tipo_transporte: "municipal", status: "Cancelado" },
    ];
    const result = await listarAgendamentosNoPeriodo("2026-11-30", "2026-11-30", "todos");
    expect(filters).toEqual([["gte:data_viagem", "2026-11-30"], ["lte:data_viagem", "2026-11-30"]]);
    expect(result.map((r) => r.id)).toEqual(["a", "b"]);
    expect(chaveAgendamentosPeriodo("base", "2026-11-30", "2026-11-30", "todos"))
      .toEqual(["agendamentos", "base", "todos", "2026-11-30", "2026-11-30"]);
    expect(chaveAgendamentosPeriodo("base", "2026-11-30", "2026-11-30", "todos"))
      .not.toEqual(chaveAgendamentosPeriodo("base", "2026-12-01", "2026-12-01", "todos"));
  });

  it("atualiza a consulta diária ativa após invalidação operacional de alocação e retirada", async () => {
    const client = new QueryClient();
    const key = chaveAgendamentosPeriodo("base", "2026-11-30", "2026-11-30", "todos");
    const observer = new QueryObserver(client, {
      queryKey: key,
      queryFn: () => listarAgendamentosNoPeriodo("2026-11-30", "2026-11-30", "todos"),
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