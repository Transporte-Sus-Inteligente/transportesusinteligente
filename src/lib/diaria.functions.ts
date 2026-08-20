import { createServerFn } from "@tanstack/react-start";
import { supabase } from "@/integrations/supabase/client";
import { z } from "zod";

export const atualizarDiariaViagem = createServerFn({ method: "POST" })
  .inputValidator((data) => z.object({
    ids: z.array(z.string()),
    possuiDiaria: z.boolean(),
    valorDiaria: z.number().nullable(),
    kmInicial: z.number().nullable().optional(),
    kmFinal: z.number().nullable().optional(),
    usuario: z.string(),
  }).parse(data))
  .handler(async ({ data }) => {
    const { ids, possuiDiaria, valorDiaria, kmInicial, kmFinal, usuario } = data;
    
    const agora = new Date().toISOString();
    
    // 1. Buscar estados anteriores para o histórico
    const { data: anteriores, error: errAnt } = await supabase
      .from("agendamentos")
      .select("id, possui_diaria, valor_diaria, km_inicial, km_final")
      .in("id", ids);
      
    if (errAnt) throw errAnt;

    // 2. Atualizar em lote
    const { error: errUpd } = await supabase
      .from("agendamentos")
      .update({
        possui_diaria: possuiDiaria,
        valor_diaria: valorDiaria,
        km_inicial: kmInicial,
        km_final: kmFinal,
        diaria_atualizado_por: usuario,
        diaria_atualizado_em: agora,
        km_informado_por: (kmInicial !== undefined || kmFinal !== undefined) ? usuario : undefined,
        km_informado_em: (kmInicial !== undefined || kmFinal !== undefined) ? agora : undefined
      })
      .in("id", ids);

    if (errUpd) throw errUpd;

    // 3. Registrar no histórico
    if (anteriores && anteriores.length > 0) {
      const registros = anteriores.map(ant => ({
        agendamento_id: ant.id,
        usuario_responsavel: usuario,
        acao: "Atualização de Diária da Viagem",
        dados_anteriores: { 
          possui_diaria: ant.possui_diaria, 
          valor_diaria: ant.valor_diaria,
          km_inicial: ant.km_inicial,
          km_final: ant.km_final 
        } as any,
        dados_novos: { 
          possui_diaria: possuiDiaria, 
          valor_diaria: valorDiaria, 
          km_inicial: kmInicial,
          km_final: kmFinal,
          em: agora 
        } as any
      }));
      
      await supabase.from("historico_alteracoes").insert(registros);
    }

    return { success: true };
  });
