import { createFileRoute } from '@tanstack/react-router'
import { supabase } from '@/integrations/supabase/client'

export const Route = createFileRoute('/api/public/debug-db')({
  server: {
    handlers: {
      GET: async () => {
        try {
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
