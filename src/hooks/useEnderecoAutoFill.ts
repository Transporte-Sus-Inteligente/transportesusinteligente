import { useState, useEffect } from "react";
import { buscarCepLocal } from "@/lib/ceps.functions";
import { normalizarCEP } from "@/lib/cep";

export function useEnderecoAutoFill(
  cep: string,
  onFill: (dados: { logradouro: string; bairro: string; cidade: string; estado: string; cep?: string }) => void
) {
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    const c = normalizarCEP(cep);
    if (c.length !== 8) return;

    const timeout = setTimeout(async () => {
      setLoading(true);
      try {
        // Tenta base interna primeiro (Fonte Oficial)
        const res = await buscarCepLocal({ data: { cep: c } });
        if (res) {
          onFill({
            logradouro: res.logradouro || "",
            bairro: res.bairro || "",
            cidade: res.municipio || "",
            estado: res.uf || ""
          });
          return;
        }

        // Fallback ViaCEP
        const response = await fetch(`https://viacep.com.br/ws/${c}/json/`);
        const data = await response.json();
        if (data && !data.erro) {
          onFill({
            logradouro: data.logradouro,
            bairro: data.bairro,
            cidade: data.localidade,
            estado: data.uf
          });
        }
      } catch (error) {
        console.error("Erro ao buscar CEP:", error);
      } finally {
        setLoading(false);
      }
    }, 500);

    return () => clearTimeout(timeout);
  }, [cep]);

  return { loading };
}
