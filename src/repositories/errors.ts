export class RepositoryError extends Error {
  public readonly code: string;
  public readonly details?: string;
  public readonly table?: string;

  constructor(message: string, code = 'UNKNOWN', details?: string, table?: string) {
    super(message);
    this.name = 'RepositoryError';
    this.code = code;
    this.details = details;
    this.table = table;
  }
}

export function normalizeSupabaseError(err: unknown, context: string, table?: string): RepositoryError {
  if (err instanceof RepositoryError) return err;
  const tableLabel = table ? ` [tabla: ${table}]` : '';

  if (err && typeof err === 'object') {
    const rec = err as { message?: string; code?: string; details?: string; hint?: string };
    const code = rec.code ?? 'DB_ERROR';
    const rawMsg = rec.message ?? 'Error inesperado en la base de datos.';
    const lowerMsg = rawMsg.toLowerCase();

    if (lowerMsg.includes('failed to fetch') || lowerMsg.includes('networkerror')) {
      return new RepositoryError(
        `No se pudo contactar al servidor de Supabase${tableLabel}. Verifica que VITE_SUPABASE_URL sea correcta, que el proyecto no esté pausado y que tengas conexión a internet.`,
        'NETWORK_ERROR',
        rec.details,
        table
      );
    }
    if (code === '42P01' || code === 'PGRST205') {
      return new RepositoryError(
        `La tabla no existe o aún no está en el esquema expuesto de Supabase${tableLabel}. Verifica que el SQL esté ejecutado en el esquema public.`,
        code,
        rec.hint || rec.details,
        table
      );
    }
    if (code === '42703' || code === 'PGRST204') {
      return new RepositoryError(
        `Una columna esperada no coincide con tu esquema SQL${tableLabel}: ${rawMsg}`,
        code,
        rec.hint || rec.details,
        table
      );
    }
    if (code === 'PGRST301' || code === 'PGRST302' || lowerMsg.includes('jwt')) {
      return new RepositoryError(
        `Tu sesión o clave pública de Supabase no es válida o expiró${tableLabel}. Cierra sesión e inicia de nuevo, y verifica VITE_SUPABASE_ANON_KEY.`,
        code,
        rec.hint || rec.details,
        table
      );
    }
    if (code === '23505') {
      if (rawMsg.includes('external_ref')) {
        return new RepositoryError(
          'Ya existe un movimiento con esa referencia externa (external_ref) en tu cuenta.',
          code,
          rec.details,
          table
        );
      }
      return new RepositoryError(`Registro duplicado al ${context}${tableLabel}.`, code, rec.details, table);
    }
    if (code === '23503') {
      return new RepositoryError(
        `No se pudo ${context}${tableLabel} porque existe una relación activa con otro registro.`,
        code,
        rec.details,
        table
      );
    }
    if (code === '42501') {
      return new RepositoryError(
        `Permiso denegado por las políticas de seguridad (RLS) al ${context}${tableLabel}. Verifica las políticas SELECT/INSERT/UPDATE/DELETE para auth.uid() = user_id.`,
        code,
        rec.hint || rec.details,
        table
      );
    }
    if (code === 'PGRST116') {
      return new RepositoryError(`No se encontró el registro solicitado al ${context}${tableLabel}.`, code, rec.details, table);
    }
    return new RepositoryError(`Error al ${context}${tableLabel} (${code}): ${rawMsg}`, code, rec.hint || rec.details, table);
  }
  return new RepositoryError(`Error inesperado al ${context}${tableLabel}.`, 'UNKNOWN', undefined, table);
}
