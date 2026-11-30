import { describe, expect, it } from "bun:test";
import { formatarDataBR } from "../src/lib/formatarData";

describe("formatação de datas preservada na extração", () => {
  it("mantém a data de calendário sem conversão de fuso", () => {
    expect(formatarDataBR("2026-11-30")).toBe("30/11/2026");
  });

  it("preserva o comportamento legado para entrada vazia", () => {
    expect(formatarDataBR("")).toBe("undefined/undefined/");
  });

  it("não introduz normalização de partes nem validação nova", () => {
    expect(formatarDataBR("2026-1-2")).toBe("2/1/2026");
    expect(formatarDataBR("2026-11-30T12:00:00")).toBe("30T12:00:00/11/2026");
  });
});