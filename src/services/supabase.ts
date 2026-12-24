import { createClient, type SupabaseClient } from '@supabase/supabase-js';

function cleanEnv(raw: string | undefined): string {
  return (raw ?? '').trim().replace(/^["']|["']$/g, '').trim();
}

const supabaseUrl = cleanEnv(import.meta.env.VITE_SUPABASE_URL as string | undefined).replace(/\/+$/, '');
const supabaseAnonKey = cleanEnv(import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined);

/**
 * Valida que las credenciales públicas mínimas de Supabase estén configuradas.
 * Nunca se expone service_role ni secretos en el cliente.
 */
export function isSupabaseConfigured(): boolean {
  if (!supabaseUrl || !supabaseAnonKey) return false;
  if (supabaseUrl.includes('TU-PROYECTO') || supabaseAnonKey.includes('TU_SUPABASE_ANON_KEY')) return false;
  try {
    const parsed = new URL(supabaseUrl);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export const supabaseConfigStatus = {
  isConfigured: isSupabaseConfigured(),
  hasUrl: Boolean(supabaseUrl && !supabaseUrl.includes('TU-PROYECTO')),
  hasAnonKey: Boolean(supabaseAnonKey && !supabaseAnonKey.includes('TU_SUPABASE_ANON_KEY')),
};

let clientInstance: SupabaseClient | null = null;

/**
 * Instancia única del cliente Supabase usando exclusivamente clave pública anon.
 * Devuelve null si las variables de entorno no están definidas para evitar fallos en tiempo de arranque.
 */
export function getSupabaseClient(): SupabaseClient | null {
  if (!isSupabaseConfigured()) return null;
  if (!clientInstance) {
    clientInstance = createClient(supabaseUrl, supabaseAnonKey, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: true,
        storageKey: 'valora_supabase_auth',
      },
    });
  }
  return clientInstance;
}

/**
 * Helper seguro que lanza un error controlado si se intenta consultar sin configuración.
 */
export function requireSupabaseClient(): SupabaseClient {
  const client = getSupabaseClient();
  if (!client) {
    throw new Error(
      'Supabase no está configurado. Define VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY en tus variables de entorno.'
    );
  }
  return client;
}

export const supabase = getSupabaseClient();
