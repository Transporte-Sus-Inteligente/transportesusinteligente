/**
 * Grupos logísticos de municípios (configuração operacional simples).
 *
 * Serve APENAS como sugestão de compartilhamento de viagem: estar no mesmo
 * grupo significa "pode ser considerado", nunca obrigação. Não altera a
 * tabela oficial de municípios/unidades nem qualquer agendamento.
 */

export type GrupoLogisticoMunicipios = {
  id: string;
  nome: string;
  municipios: string[];
  ativo: boolean;
};

const STORAGE_KEY = "grupos_logisticos_municipios";

/** Grupos iniciais — editáveis pela Administração (não são regra fixa). */
export const GRUPOS_PADRAO: GrupoLogisticoMunicipios[] = [
  {
    id: "medio-paraiba",
    nome: "Médio Paraíba",
    municipios: ["Volta Redonda", "Barra Mansa"],
    ativo: true,
  },
];

export function normalizarMunicipio(s: string | null | undefined): string {
  return (s ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .trim()
    .toLowerCase();
}

function isGrupo(v: unknown): v is GrupoLogisticoMunicipios {
  if (typeof v !== "object" || v === null) return false;
  const g = v as Record<string, unknown>;
  return (
    typeof g.id === "string" &&
    typeof g.nome === "string" &&
    Array.isArray(g.municipios) &&
    g.municipios.every((m) => typeof m === "string") &&
    typeof g.ativo === "boolean"
  );
}

export function listarGruposMunicipios(): GrupoLogisticoMunicipios[] {
  if (typeof window === "undefined") return GRUPOS_PADRAO;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return GRUPOS_PADRAO;
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return GRUPOS_PADRAO;
    const grupos = parsed.filter(isGrupo);
    return grupos.length > 0 ? grupos : GRUPOS_PADRAO;
  } catch {
    return GRUPOS_PADRAO;
  }
}

export function salvarGruposMunicipios(grupos: GrupoLogisticoMunicipios[]): void {
  if (typeof window === "undefined") return;
  window.localStorage.setItem(STORAGE_KEY, JSON.stringify(grupos));
}

/**
 * Municípios configurados como compatíveis/próximos do município informado
 * (não inclui o próprio município).
 */
export function municipiosProximos(municipio: string | null | undefined): string[] {
  const alvo = normalizarMunicipio(municipio);
  if (!alvo) return [];
  const out = new Map<string, string>();
  for (const g of listarGruposMunicipios()) {
    if (!g.ativo) continue;
    if (!g.municipios.some((m) => normalizarMunicipio(m) === alvo)) continue;
    for (const m of g.municipios) {
      const k = normalizarMunicipio(m);
      if (k && k !== alvo && !out.has(k)) out.set(k, m);
    }
  }
  return [...out.values()].sort((a, b) => a.localeCompare(b, "pt-BR"));
}

export function ehMunicipioProximo(
  municipioViagem: string | null | undefined,
  municipioAgendamento: string | null | undefined,
): boolean {
  const alvo = normalizarMunicipio(municipioAgendamento);
  return municipiosProximos(municipioViagem).some((m) => normalizarMunicipio(m) === alvo);
}
