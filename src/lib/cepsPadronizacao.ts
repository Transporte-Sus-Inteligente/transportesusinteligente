import { normalizarCEP } from "./cep";

export function normalizarString(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toUpperCase()
    .replace(/[.,-]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/\bR\b/g, "RUA")
    .replace(/\bAV\b/g, "AVENIDA")
    .replace(/\bEST\b/g, "ESTRADA")
    .replace(/\bTRAV\b/g, "TRAVESSA")
    .replace(/\bPC\b/g, "PRACA");
}

export function extrairPartesEndereco(logradouro: string) {
  // Regex simplificada para separar logradouro de número/complemento
  // Ex: "Rua das Roseiras, 123" -> { nome: "RUA DAS ROSEIRAS", numero: "123" }
  const match = logradouro.match(/^(.+?)(?:,\s*(\d+))?(?:,\s*(.+))?$/);
  if (!match) return { nome: normalizarString(logradouro), numero: "", complemento: "" };
  return {
    nome: normalizarString(match[1]),
    numero: match[2] || "",
    complemento: match[3] || ""
  };
}

export function ehCorrespondenciaSegura(
  paciente: { logradouro: string | null; bairro: string | null; cidade: string | null; estado: string | null },
  ref: { logradouro: string | null; bairro: string | null; municipio: string | null; uf: string | null }
): boolean {
  if (!ref.logradouro || !ref.municipio) return false;
  
  const pRua = normalizarString(paciente.logradouro || "");
  const rRua = normalizarString(ref.logradouro || "");
  const pMun = normalizarString(paciente.cidade || "");
  const rMun = normalizarString(ref.municipio || "");
  
  return pRua === rRua && pMun === rMun;
}
