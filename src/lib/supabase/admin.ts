import { createClient } from '@supabase/supabase-js'
import { resilientSupabaseFetch } from './fastFetch'

const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder-kdca.supabase.co'
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY || 'placeholder-service-key'

export const supabaseAdmin = createClient(
  supabaseUrl,
  supabaseServiceKey,
  {
    global: {
      fetch: resilientSupabaseFetch,
    },
  }
)
