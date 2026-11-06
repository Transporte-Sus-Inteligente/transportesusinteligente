import { beforeEach, describe, expect, it, mock } from "bun:test";

let updatedPayload: unknown;
let readError: { message: string } | null = null;
const occurrence = {
  id: "ocorrencia-onix", veiculo_id: "onix-d81", tipo: "SINISTRO", motivo: "BATIDA",
  data_parada: "2026-07-16", hora_parada: null, observacao: "Original",
  data_retorno: null, hora_retorno: null, observacao_retorno: null,
  criado_por_user_id: null, created_at: "2026-07-16T00:00:00Z", updated_at: "2026-07-16T00:00:00Z",
};
let updating = false;
const filters: Array<[string, unknown]> = [];
const query = {
  select: () => query,
  eq: (column: string, value: unknown) => { filters.push([column, value]); return query; },
  is: (column: string, value: unknown) => { filters.push([column, value]); return query; },
  update: (payload: unknown) => { updatedPayload = payload; updating = true; return query; },
  single: async () => ({ data: updating ? { ...occurrence, ...(updatedPayload as object) } : occurrence, error: updating ? null : readError }),
};
mock.module("@/integrations/supabase/client", () => ({ supabase: {
  from: () => query, auth: { getUser: async () => ({ data: { user: { id: "operador" } }, error: null }) },
} }));
mock.module("@/lib/viagens", () => ({ agruparViagens: async () => [] }));
mock.module("@/lib/veiculos", () => ({ listarVeiculos: async () => [] }));
mock.module("@/lib/agendamentos", () => ({ listarAgendamentosPorTipo: async () => [] }));
const { registrarRetorno, getDisponibilidadeVeiculo } = await import("@/lib/historicoOperacional");

beforeEach(() => { updatedPayload = undefined; updating = false; readError = null; filters.length = 0; });
describe("retorno de intercorrência", () => {
  it("envia somente os três campos de retorno existentes e seleciona a ocorrência aberta", async () => {
    await registrarRetorno("ocorrencia-onix", { data_retorno: "2026-11-06", hora_retorno: "14:52", observacao_retorno: null });
    expect(updatedPayload).toEqual({ data_retorno: "2026-11-06", hora_retorno: "14:52", observacao_retorno: null });
    expect(filters).toContainEqual(["id", "ocorrencia-onix"]);
    expect(filters).toContainEqual(["data_retorno", null]);
  });
  it("não atualiza quando a leitura da ocorrência falha", async () => {
    readError = { message: "Falha de leitura" };
    await expect(registrarRetorno("ocorrencia-onix", { data_retorno: "2026-11-06", hora_retorno: "14:52" })).rejects.toMatchObject(readError);
    expect(updatedPayload).toBeUndefined();
  });
  it("preserva o bloqueio de retorno anterior à parada", async () => {
    await expect(registrarRetorno("ocorrencia-onix", { data_retorno: "2026-07-15", hora_retorno: "14:52" })).rejects.toThrow("anterior");
    expect(updatedPayload).toBeUndefined();
  });
  it("mantém indisponível quando outra ocorrência está aberta", () => {
    expect(getDisponibilidadeVeiculo([{ ...occurrence, data_retorno: "2026-11-06" }, { ...occurrence, id: "outra" }]).disponivel).toBe(false);
  });
  it("libera somente quando não restam ocorrências abertas", () => {
    expect(getDisponibilidadeVeiculo([{ ...occurrence, data_retorno: "2026-11-06" }]).disponivel).toBe(true);
  });
});