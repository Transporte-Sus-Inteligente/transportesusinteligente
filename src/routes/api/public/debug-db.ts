import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/public/debug-db')({
  server: {
    handlers: {
      GET: async () => {
        try {
          const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
          
          // Registro de teste: Luis Carlos Pereira ID: b9b55e11-c5f3-48d4-9b0e-928bb11ed1e1
          const testId = "b9b55e11-c5f3-48d4-9b0e-928bb11ed1e1";
          
          console.log("TESTE UPDATE ADMIN...");
          const { data, error } = await supabaseAdmin
            .from('agendamentos')
            .update({
              possui_diaria: true,
              valor_diaria: 230.17,
              diaria_atualizado_por: 'DEBUG_TEST'
            })
            .eq('id', testId)
            .select();

          return new Response(JSON.stringify({
            status: error ? 'error' : 'ok',
            error,
            data
          }), {
            headers: { 'Content-Type': 'application/json' }
          });
        } catch (e: any) {
          return new Response(JSON.stringify({ error: e.message }), { status: 500 });
        }
      }
    }
  }
})
