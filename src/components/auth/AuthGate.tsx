import React, { useState } from 'react';
import { AlertTriangle, Eye, EyeOff, Lock, Mail, Moon, ShieldCheck, Sun } from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useValora } from '../../context/ValoraContext';
import { supabaseConfigStatus } from '../../services/supabase';

export const AuthGate: React.FC = () => {
  const { signIn, signUp, isConfigured } = useAuth();
  const { theme, toggleTheme } = useValora();

  const [mode, setMode] = useState<'login' | 'signup'>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    if (!email.trim() || password.length < 6) {
      setError('Ingresa un correo válido y una contraseña de al menos 6 caracteres.');
      return;
    }
    setSubmitting(true);
    try {
      if (mode === 'login') {
        const res = await signIn(email, password);
        if (res.error) setError(res.error);
      } else {
        const res = await signUp(email, password);
        if (res.error) setError(res.error);
        else if (res.needsConfirmation) {
          setInfo('Cuenta creada. Revisa tu bandeja de correo para confirmar el acceso.');
          setMode('login');
        }
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 flex flex-col">
      <header className="flex items-center justify-between px-6 py-4 border-b border-zinc-200/80 dark:border-zinc-800/80">
        <div className="flex items-center gap-2.5">
          <img src="/icon.svg" alt="Valora" className="w-7 h-7 rounded-lg" />
          <span className="font-display text-lg font-semibold tracking-tight">Valora</span>
        </div>
        <button
          type="button"
          onClick={toggleTheme}
          aria-label="Cambiar tema"
          className="p-2 rounded-lg border border-zinc-200 dark:border-zinc-800 text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
        >
          {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
      </header>

      <main className="flex-1 grid lg:grid-cols-12 items-stretch">
        {/* Left editorial brand statement */}
        <section className="hidden lg:flex lg:col-span-6 flex-col justify-between p-12 xl:p-16 border-r border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900/40">
          <div className="max-w-md">
            <h1 className="font-display text-4xl xl:text-5xl font-semibold tracking-tight leading-[1.08] text-balance">
              Claridad exacta para cada centavo de tu patrimonio.
            </h1>
            <p className="mt-6 text-sm leading-relaxed text-zinc-600 dark:text-zinc-400">
              Valora unifica tu flujo diario de caja, ciclos reales de tarjetas de crédito, compromisos recurrentes,
              metas de ahorro y una bandeja de revisión para movimientos pendientes.
            </p>
          </div>

          <div className="grid grid-cols-3 gap-6 pt-8 border-t border-zinc-200 dark:border-zinc-800 max-w-lg">
            <div>
              <p className="font-mono text-lg font-semibold text-teal-700 dark:text-teal-400 tabular-nums">100%</p>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">Cálculo en enteros (centavos)</p>
            </div>
            <div>
              <p className="font-mono text-lg font-semibold text-zinc-900 dark:text-zinc-100 tabular-nums">10</p>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">Tablas aisladas con RLS</p>
            </div>
            <div>
              <p className="font-mono text-lg font-semibold text-zinc-900 dark:text-zinc-100">PWA</p>
              <p className="mt-1 text-xs text-zinc-500 dark:text-zinc-400">Instalable en móvil y PC</p>
            </div>
          </div>
        </section>

        {/* Right authentication card */}
        <section className="lg:col-span-6 flex items-center justify-center p-6 sm:p-10">
          <div className="w-full max-w-md">
            <div className="mb-8">
              <h2 className="font-display text-2xl font-semibold tracking-tight">
                {mode === 'login' ? 'Inicia sesión en Valora' : 'Crea tu cuenta en Valora'}
              </h2>
              <p className="mt-1.5 text-sm text-zinc-600 dark:text-zinc-400">
                {mode === 'login'
                  ? 'Sin sesión activa no se realiza ninguna consulta a la base de datos.'
                  : 'Regístrate con Supabase Auth para aislar tus registros con RLS.'}
              </p>
            </div>

            {!isConfigured && (
              <div className="mb-6 rounded-xl border border-amber-500/40 bg-amber-50 dark:bg-amber-950/35 p-4 text-xs text-amber-900 dark:text-amber-200 space-y-2">
                <div className="flex items-center gap-2 font-semibold">
                  <AlertTriangle className="w-4 h-4 shrink-0" />
                  <span>Faltan variables de entorno de Supabase</span>
                </div>
                <p className="leading-relaxed opacity-90">
                  Para conectar tu base de datos PostgreSQL de 10 tablas, configura estas variables públicas (sin{' '}
                  <code className="font-mono">service_role</code>) y reinicia o vuelve a desplegar:
                </p>
                <ul className="font-mono space-y-1 pt-1 text-[11px]">
                  <li>
                    {supabaseConfigStatus.hasUrl ? '✓' : '×'} VITE_SUPABASE_URL
                  </li>
                  <li>
                    {supabaseConfigStatus.hasAnonKey ? '✓' : '×'} VITE_SUPABASE_ANON_KEY
                  </li>
                </ul>
              </div>
            )}

            <div className="flex items-center gap-1 p-1 rounded-lg bg-zinc-200/70 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 mb-6">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError(null);
                  setInfo(null);
                }}
                className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  mode === 'login'
                    ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                Iniciar sesión
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setError(null);
                  setInfo(null);
                }}
                className={`flex-1 py-2 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                  mode === 'signup'
                    ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100'
                    : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
                }`}
              >
                Crear cuenta
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {error && (
                <div className="rounded-lg border border-red-500/30 bg-red-50 dark:bg-red-950/50 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300">
                  {error}
                </div>
              )}
              {info && (
                <div className="rounded-lg border border-teal-600/30 bg-teal-50 dark:bg-teal-950/40 px-3.5 py-2.5 text-xs text-teal-800 dark:text-teal-200">
                  {info}
                </div>
              )}

              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">
                  Correo electrónico
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="tu@correo.com"
                    className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 pl-9 pr-3 py-2.5 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5">Contraseña</label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPass ? 'text' : 'password'}
                    autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Mínimo 6 caracteres"
                    className="w-full rounded-lg border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 pl-9 pr-10 py-2.5 text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPass((s) => !s)}
                    aria-label={showPass ? 'Ocultar contraseña' : 'Ver contraseña'}
                    className="p-1.5 text-zinc-400 hover:text-zinc-700 dark:hover:text-zinc-200 absolute right-2 top-1/2 -translate-y-1/2 cursor-pointer"
                  >
                    {showPass ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={submitting || !isConfigured}
                className="w-full rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 py-2.5 text-sm font-semibold text-white dark:text-zinc-950 transition-colors disabled:opacity-50 cursor-pointer"
              >
                {submitting
                  ? 'Verificando...'
                  : mode === 'login'
                    ? 'Entrar a mi patrimonio'
                    : 'Registrar cuenta'}
              </button>
            </form>

            <div className="mt-8 flex items-center gap-2 text-xs text-zinc-500 dark:text-zinc-400">
              <ShieldCheck className="w-4 h-4 text-teal-600 dark:text-teal-400 shrink-0" />
              <span>Acceso protegido mediante Supabase Auth y políticas RLS por usuario.</span>
            </div>
          </div>
        </section>
      </main>
    </div>
  );
};
