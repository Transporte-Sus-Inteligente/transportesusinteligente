import { createFileRoute } from '@tanstack/react-router'
import { supabase } from '@/integrations/supabase/client'

export const Route = createFileRoute('/api/public/debug-db')({
  server: {
    handlers: {
      GET: async () => {
        try {
          // 1. Verificar colunas
          const { data: cols, error: errCols } = await supabase.rpc('get_table_columns', { t_name: 'agendamentos' });
          
          // Se o RPC não existir (o que é provável), tentamos via query direta se possível, 
          // mas o cliente anon geralmente não pode ler information_schema.
          // Vamos tentar um UPDATE de teste em um registro fake ou ler um registro e ver o que volta.
          
          const { data: sample, error: errSample } = await supabase
            .from('agendamentos')
            .select('*')
            .limit(1)
            .single();

          return new Response(JSON.stringify({
            status: 'ok',
            sample_keys: sample ? Object.keys(sample) : [],
            sample_data: sample,
            error: errSample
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
