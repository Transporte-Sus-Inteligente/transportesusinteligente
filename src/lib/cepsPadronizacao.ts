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
    .replace(/\bEST\b/g, "ESTRADA");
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
