import React from 'react';
import { AuthGate } from './components/auth/AuthGate';
import { AppShell } from './components/layout/AppShell';
import { OfflineIndicator } from './components/shared/OfflineIndicator';
import { ToastStack } from './components/shared/ToastStack';
import { TransactionModal } from './components/shared/TransactionModal';
import { BudgetView } from './components/views/BudgetView';
import { CardsView } from './components/views/CardsView';
import { CashFlowView } from './components/views/CashFlowView';
import { CommitmentsView } from './components/views/CommitmentsView';
import { DashboardView } from './components/views/DashboardView';
import { DraftsInboxView } from './components/views/DraftsInboxView';
import { SavingsView } from './components/views/SavingsView';
import { SettingsView } from './components/views/SettingsView';
import { TransactionsView } from './components/views/TransactionsView';
import { AuthProvider, useAuth } from './context/AuthContext';
import { ValoraProvider, useValora } from './context/ValoraContext';

const ValoraRouter: React.FC = () => {
  const { user, isLoading: authLoading, signOut } = useAuth();
  const {
    activeView,
    isLoading,
    error,
    loadWarnings,
    dismissLoadWarnings,
    refresh,
    isQuickCreateOpen,
    quickCreatePreset,
    closeQuickCreate,
  } = useValora();

  if (authLoading) {
    return (
      <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 flex items-center justify-center">
        <div className="flex flex-col items-center gap-3">
          <img src="/icon.svg" alt="Valora" className="w-10 h-10 rounded-xl" />
          <p className="text-xs text-zinc-500">Verificando sesión...</p>
        </div>
      </div>
    );
  }

  if (!user) {
    return <AuthGate />;
  }

  const renderView = () => {
    if (error) {
      return (
        <div className="rounded-2xl border border-red-500/30 bg-red-50 dark:bg-red-950/30 p-6 max-w-2xl space-y-4">
          <div>
            <h2 className="font-display text-base font-semibold text-red-800 dark:text-red-200">
              Error al conectar con Supabase
            </h2>
            <p className="mt-1.5 text-xs text-red-700 dark:text-red-300 leading-relaxed">{error}</p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={refresh}
              className="rounded-lg bg-red-700 hover:bg-red-800 px-4 py-2 text-xs font-medium text-white cursor-pointer"
            >
              Reintentar sincronización
            </button>
            <button
              type="button"
              onClick={signOut}
              className="rounded-lg border border-red-500/30 px-4 py-2 text-xs font-medium text-red-800 dark:text-red-200 hover:bg-red-100/60 dark:hover:bg-red-900/40 cursor-pointer"
            >
              Cerrar sesión
            </button>
          </div>
        </div>
      );
    }

    if (isLoading) {
      return (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
            {[0, 1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-28 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 animate-pulse"
              />
            ))}
          </div>
          <div className="h-72 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 animate-pulse" />
        </div>
      );
    }

    switch (activeView) {
      case 'dashboard':
        return <DashboardView />;
      case 'drafts':
        return <DraftsInboxView />;
      case 'cashflow':
        return <CashFlowView />;
      case 'transactions':
        return <TransactionsView />;
      case 'cards':
        return <CardsView />;
      case 'commitments':
        return <CommitmentsView />;
      case 'budget':
        return <BudgetView />;
      case 'savings':
        return <SavingsView />;
      case 'settings':
        return <SettingsView />;
      default:
        return <DashboardView />;
    }
  };

  return (
    <AppShell>
      {loadWarnings.length > 0 && !error && (
        <div className="mb-6 rounded-2xl border border-amber-500/35 bg-amber-50 dark:bg-amber-950/30 p-4 text-xs text-amber-900 dark:text-amber-200 space-y-2">
          <div className="flex items-start justify-between gap-4">
            <p className="font-semibold">
              Algunas tablas de Supabase no pudieron cargarse ({loadWarnings.length}/10):
            </p>
            <button
              type="button"
              onClick={dismissLoadWarnings}
              className="text-amber-800 dark:text-amber-300 hover:underline shrink-0 cursor-pointer"
            >
              Ocultar
            </button>
          </div>
          <ul className="space-y-1 font-mono text-[11px] leading-relaxed">
            {loadWarnings.map((w) => (
              <li key={w.table}>
                • <strong>{w.table}</strong> ({w.code}): {w.message}
              </li>
            ))}
          </ul>
        </div>
      )}
      {renderView()}
      <TransactionModal open={isQuickCreateOpen} preset={quickCreatePreset} onClose={closeQuickCreate} />
    </AppShell>
  );
};

export default function App() {
  return (
    <AuthProvider>
      <ValoraProvider>
        <ValoraRouter />
        <ToastStack />
        <OfflineIndicator />
      </ValoraProvider>
    </AuthProvider>
  );
}
