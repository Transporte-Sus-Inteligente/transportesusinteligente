import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";

export const atualizarDiariaViagem = createServerFn({ method: "POST" })
  .middleware([requireSupabaseAuth])
  .inputValidator((data) => z.object({
    ids: z.array(z.string()),
    possuiDiaria: z.boolean(),
    valorDiaria: z.number().nullable(),
    usuario: z.string(),
  }).parse(data))
  .handler(async ({ data, context }) => {
    const { supabase } = context;
    const { ids, possuiDiaria, valorDiaria, usuario } = data;
    
    const agora = new Date().toISOString();
    
    // 1. Buscar estados anteriores para o histórico
    const { data: anteriores, error: errAnt } = await supabase
      .from("agendamentos")
      .select("id, possui_diaria, valor_diaria")
      .in("id", ids);
      
    if (errAnt) throw errAnt;

    // 2. Atualizar em lote
    // Não enviamos km_inicial/km_final para garantir que o sistema não os altere
    const { error: errUpd } = await supabase
      .from("agendamentos")
      .update({
        possui_diaria: possuiDiaria,
        valor_diaria: valorDiaria,
        diaria_atualizado_por: usuario,
        diaria_atualizado_em: agora
      })
      .in("id", ids);

    if (errUpd) {
      console.error("ERRO TECNICO SUPABASE (UPDATE DIARIA):", {
        code: errUpd.code,
        message: errUpd.message,
        details: errUpd.details,
        hint: errUpd.hint,
        payload: { possui_diaria: possuiDiaria, valor_diaria: valorDiaria }
      });
      throw errUpd;
    }

    // 3. Registrar no histórico
    if (anteriores && anteriores.length > 0) {
      const registros = anteriores.map(ant => ({
        agendamento_id: ant.id,
        usuario_responsavel: usuario,
        acao: "Atualização de Diária da Viagem",
        dados_anteriores: { 
          possui_diaria: ant.possui_diaria, 
          valor_diaria: ant.valor_diaria
        } as any,
        dados_novos: { 
          possui_diaria: possuiDiaria, 
          valor_diaria: valorDiaria, 
          em: agora 
        } as any
      }));
      
      await supabase.from("historico_alteracoes").insert(registros);
    }

    return { success: true };

    return { success: true };
  });
