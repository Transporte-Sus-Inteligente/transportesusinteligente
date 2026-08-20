import { createFileRoute } from '@tanstack/react-router'

export const Route = createFileRoute('/api/public/debug-db')({
  server: {
    handlers: {
      GET: async () => {
        try {
          const { supabaseAdmin } = await import('@/integrations/supabase/client.server');
          
          // Listar policies da tabela agendamentos
          const { data: policies, error: errPol } = await supabaseAdmin
            .rpc('read_table_policies_debug' as any); 
            
          // Como provavelmente não tem RPC, vamos tentar ver se conseguimos ler pg_policies
          const { data: pgPol, error: errPg } = await supabaseAdmin
            .from('pg_policies' as any)
            .select('*')
            .eq('tablename', 'agendamentos');

          // Verificar triggers
          const { data: triggers, error: errTrig } = await supabaseAdmin
            .from('pg_trigger' as any)
            .select('tgname')
            .filter('tgrelid', 'eq', 'public.agendamentos' as any);

          return new Response(JSON.stringify({
            status: 'ok',
            policies: pgPol,
            error_policies: errPg,
            triggers: triggers,
            error_triggers: errTrig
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
