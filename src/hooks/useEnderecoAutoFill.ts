import { useState } from "react";
import { buscarCepLocal } from "@/lib/ceps.functions";
import { normalizarCEP } from "@/lib/cep";
import { toast } from "sonner";

export function useEnderecoAutoFill() {
  const [loading, setLoading] = useState(false);

  const buscarEndereco = async (cep: string) => {
    const cepNorm = normalizarCEP(cep);
    if (cepNorm.length !== 8) return null;

    setLoading(true);
    try {
      // 1. Tentar base local
      const local = await buscarCepLocal({ data: { cep: cepNorm } });
      if (local) {
        setLoading(false);
        return {
          logradouro: local.logradouro || "",
          bairro: local.bairro || "",
          cidade: local.municipio || "",
          estado: local.uf || "",
          origem: "local" as const
        };
      }

      // 2. Tentar ViaCEP se não encontrar localmente
      const res = await fetch(`https://viacep.com.br/ws/${cepNorm}/json/`);
      const data = await res.json();

      if (data.erro) {
        setLoading(false);
        return null;
      }

      setLoading(false);
      return {
        logradouro: data.logradouro || "",
        bairro: data.bairro || "",
        cidade: data.localidade || "",
        estado: data.uf || "",
        origem: "viacep" as const
      };
    } catch (err) {
      setLoading(false);
      console.error("Erro ao buscar CEP:", err);
      return null;
    }
  };

  return { buscarEndereco, loading };
}
