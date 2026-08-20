import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/public/debug-db')({
  server: {
    handlers: {
      GET: async () => {
        try {
          const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
          
          // Tentar ler colunas de information_schema.columns
          const { data: columns, error: errCols } = await supabaseAdmin
            .rpc('read_table_columns_debug'); 
            
          // Se não houver RPC, tentamos uma query direta no information_schema (admin pode)
          const { data: directCols, error: errDirect } = await supabaseAdmin
            .from('agendamentos' as any)
            .select('*')
            .limit(1);

          return new Response(JSON.stringify({
            status: 'ok',
            sample_keys: directCols && directCols.length > 0 ? Object.keys(directCols[0]) : [],
            error: errDirect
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
