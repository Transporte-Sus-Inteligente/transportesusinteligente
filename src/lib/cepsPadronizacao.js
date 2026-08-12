export function normalizarString(s) {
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
export function ehCorrespondenciaSegura(paciente, ref) {
    if (!ref.logradouro || !ref.municipio)
        return false;
    const pRua = normalizarString(paciente.logradouro || "");
    const rRua = normalizarString(ref.logradouro || "");
    const pMun = normalizarString(paciente.cidade || "");
    const rMun = normalizarString(ref.municipio || "");
    return pRua === rRua && pMun === rMun;
}
