import { useState } from "react";
import { buscarCepLocal } from "@/lib/ceps.functions";
import { normalizarCEP } from "@/lib/cep";

export type EnderecoResult = {
  logradouro: string;
  bairro: string;
  cidade: string;
  estado: string;
  origem: "local" | "externo";
};

export function useEnderecoAutoFill() {
  const [loading, setLoading] = useState(false);

  const buscarEndereco = async (cep: string): Promise<EnderecoResult | null> => {
    const c = normalizarCEP(cep);
    if (c.length !== 8) return null;

    setLoading(true);
    try {
      // 1. Tenta base interna primeiro (Fonte Oficial)
      const res = await buscarCepLocal({ data: { cep: c } });
      if (res) {
        return {
          logradouro: res.logradouro || "",
          bairro: res.bairro || "",
          cidade: res.municipio || "",
          estado: res.uf || "",
          origem: "local"
        };
      }

      // 2. Fallback ViaCEP
      const response = await fetch(`https://viacep.com.br/ws/${c}/json/`);
      const data = await response.json();
      if (data && !data.erro) {
        return {
          logradouro: data.logradouro || "",
          bairro: data.bairro || "",
          cidade: data.localidade || "",
          estado: data.uf || "",
          origem: "externo"
        };
      }
    } catch (error) {
      console.error("Erro ao buscar CEP:", error);
    } finally {
      setLoading(false);
    }
    return null;
  };

  return { loading, buscarEndereco };
}
