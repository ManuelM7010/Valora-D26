import React, { useState } from 'react';
import {
  ArrowLeftRight,
  CalendarClock,
  ChevronLeft,
  ChevronRight,
  CreditCard,
  Eye,
  EyeOff,
  Inbox,
  LayoutDashboard,
  LogOut,
  Menu,
  Moon,
  PiggyBank,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sun,
  TrendingUp,
  Wallet,
  X,
} from 'lucide-react';
import { useAuth } from '../../context/AuthContext';
import { useValora } from '../../context/ValoraContext';
import type { AppView } from '../../types/domain';
import { monthLabelEs } from '../../utils/format';
import { PWAInstallButton } from '../shared/PWAInstallButton';

interface NavItem {
  id: AppView;
  label: string;
  shortLabel: string;
  icon: React.ComponentType<{ className?: string }>;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'dashboard', label: 'Resumen', shortLabel: 'Resumen', icon: LayoutDashboard },
  { id: 'drafts', label: 'Bandeja borradores', shortLabel: 'Bandeja', icon: Inbox },
  { id: 'cashflow', label: 'Flujo diario', shortLabel: 'Flujo', icon: TrendingUp },
  { id: 'transactions', label: 'Movimientos', shortLabel: 'Libro', icon: ArrowLeftRight },
  { id: 'cards', label: 'Tarjetas', shortLabel: 'Tarjetas', icon: CreditCard },
  { id: 'commitments', label: 'Compromisos', shortLabel: 'Fijos', icon: CalendarClock },
  { id: 'budget', label: 'Presupuesto', shortLabel: 'Presup.', icon: Wallet },
  { id: 'savings', label: 'Ahorros', shortLabel: 'Ahorros', icon: PiggyBank },
  { id: 'settings', label: 'Ajustes y datos', shortLabel: 'Ajustes', icon: Settings },
];

const VIEW_TITLES: Record<AppView, string> = {
  dashboard: 'Resumen patrimonial',
  drafts: 'Bandeja de borradores',
  cashflow: 'Flujo diario de caja',
  transactions: 'Movimientos',
  cards: 'Tarjetas y estados de cuenta',
  commitments: 'Compromisos y conciliación',
  budget: 'Presupuesto mensual',
  savings: 'Metas de ahorro',
  settings: 'Ajustes y respaldo',
};

const MOBILE_PRIMARY_IDS: AppView[] = ['dashboard', 'drafts', 'cashflow', 'transactions'];

export const AppShell: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const { user, signOut } = useAuth();
  const {
    activeView,
    setActiveView,
    selectedYear,
    selectedMonth,
    goToPrevMonth,
    goToNextMonth,
    privacyMode,
    togglePrivacyMode,
    theme,
    toggleTheme,
    searchQuery,
    setSearchQuery,
    draftCount,
    openQuickCreate,
    refresh,
    isLoading,
  } = useValora();

  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const handleSelectView = (view: AppView) => {
    setActiveView(view);
    setMobileMenuOpen(false);
  };

  const handleSearchKey = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Enter' && searchQuery.trim() && activeView !== 'transactions') {
      setActiveView('transactions');
    }
  };

  return (
    <div className="min-h-screen bg-zinc-50 dark:bg-zinc-950 text-zinc-900 dark:text-zinc-100 flex">
      {/* Desktop Sidebar (240px) */}
      <aside className="hidden lg:flex lg:w-60 lg:flex-col lg:fixed lg:inset-y-0 border-r border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950 z-30">
        <div className="h-16 flex items-center gap-2.5 px-5 border-b border-zinc-200 dark:border-zinc-800 shrink-0">
          <img src="/icon.svg" alt="Valora" className="w-7 h-7 rounded-lg shrink-0" />
          <span className="font-display text-lg font-semibold tracking-tight whitespace-nowrap shrink-0">
            Valora
          </span>
        </div>

        <nav className="flex-1 overflow-y-auto py-4 px-3 space-y-1">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectView(item.id)}
                className={`w-full flex items-center justify-between gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-teal-50 dark:bg-teal-500/10 text-teal-800 dark:text-teal-300'
                    : 'text-zinc-600 dark:text-zinc-400 hover:bg-zinc-100 dark:hover:bg-zinc-900 hover:text-zinc-900 dark:hover:text-zinc-100'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {item.id === 'drafts' && draftCount > 0 && (
                  <span className="font-mono text-[11px] font-semibold tabular-nums text-amber-700 dark:text-amber-400">
                    {draftCount}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-zinc-200 dark:border-zinc-800 space-y-2.5 shrink-0">
          <PWAInstallButton variant="sidebar" />
          <div className="px-2 pt-1 flex items-center justify-between gap-2">
            <span className="text-xs text-zinc-500 dark:text-zinc-400 truncate" title={user?.email ?? ''}>
              {user?.email ?? 'Usuario'}
            </span>
            <button
              type="button"
              onClick={signOut}
              title="Cerrar sesión"
              aria-label="Cerrar sesión"
              className="p-1.5 rounded-lg text-zinc-500 hover:text-red-600 dark:hover:text-red-400 hover:bg-zinc-100 dark:hover:bg-zinc-900 transition-colors shrink-0 cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </div>
        </div>
      </aside>

      {/* Main Layout */}
      <div className="flex-1 lg:pl-60 flex flex-col min-w-0">
        {/* Top Header */}
        <header className="sticky top-0 z-20 h-14 lg:h-16 border-b border-zinc-200 dark:border-zinc-800 bg-white/90 dark:bg-zinc-950/90 backdrop-blur-md px-4 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <img src="/icon.svg" alt="Valora" className="w-6 h-6 rounded-md lg:hidden shrink-0" />
            <h1 className="font-display text-base lg:text-lg font-semibold tracking-tight truncate">
              {VIEW_TITLES[activeView]}
            </h1>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {/* Period Selector */}
            <div className="hidden sm:flex items-center rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900">
              <button
                type="button"
                onClick={goToPrevMonth}
                aria-label="Mes anterior"
                className="p-1.5 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
              >
                <ChevronLeft className="w-4 h-4" />
              </button>
              <span className="px-2 text-xs font-medium whitespace-nowrap min-w-[104px] text-center">
                {monthLabelEs(selectedYear, selectedMonth)}
              </span>
              <button
                type="button"
                onClick={goToNextMonth}
                aria-label="Mes siguiente"
                className="p-1.5 text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
              >
                <ChevronRight className="w-4 h-4" />
              </button>
            </div>

            {/* Quick Search (Desktop) */}
            <div className="hidden xl:flex items-center relative">
              <Search className="w-3.5 h-3.5 text-zinc-400 absolute left-2.5" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                onKeyDown={handleSearchKey}
                placeholder="Buscar movimiento..."
                className="w-48 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-900 pl-8 pr-3 py-1.5 text-xs text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-400"
              />
            </div>

            <button
              type="button"
              onClick={refresh}
              disabled={isLoading}
              aria-label="Sincronizar datos"
              title="Sincronizar datos"
              className="hidden sm:inline-flex p-2 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-900 transition-colors cursor-pointer disabled:opacity-40"
            >
              <RefreshCw className={`w-4 h-4 ${isLoading ? 'animate-spin' : ''}`} />
            </button>

            <button
              type="button"
              onClick={togglePrivacyMode}
              aria-label={privacyMode ? 'Mostrar montos' : 'Ocultar montos'}
              title={privacyMode ? 'Mostrar montos' : 'Modo privacidad'}
              className="p-2 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
            >
              {privacyMode ? <EyeOff className="w-4 h-4 text-teal-600 dark:text-teal-400" /> : <Eye className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={toggleTheme}
              aria-label="Cambiar tema"
              title={theme === 'dark' ? 'Tema claro' : 'Tema oscuro'}
              className="p-2 rounded-lg text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100 hover:bg-zinc-100 dark:hover:bg-zinc-900 transition-colors cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>

            <button
              type="button"
              onClick={() => openQuickCreate()}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 px-3 lg:px-4 py-2 text-xs font-semibold text-white dark:text-zinc-950 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Nuevo</span>
            </button>
          </div>
        </header>

        {/* Mobile Period Strip */}
        <div className="sm:hidden flex items-center justify-between px-4 py-2 border-b border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-950">
          <button
            type="button"
            onClick={goToPrevMonth}
            aria-label="Mes anterior"
            className="p-1.5 rounded-md text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900"
          >
            <ChevronLeft className="w-4 h-4" />
          </button>
          <span className="text-xs font-medium">{monthLabelEs(selectedYear, selectedMonth)}</span>
          <button
            type="button"
            onClick={goToNextMonth}
            aria-label="Mes siguiente"
            className="p-1.5 rounded-md text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-900"
          >
            <ChevronRight className="w-4 h-4" />
          </button>
        </div>

        {/* Main Viewport */}
        <main className="flex-1 w-full max-w-[1440px] mx-auto px-4 sm:px-6 lg:px-8 py-6 pb-24 lg:pb-10">
          {children}
        </main>
      </div>

      {/* Mobile Bottom Tab Bar (56px height, well under 15% cap combined with 52px header) */}
      <nav
        aria-label="Navegación principal móvil"
        className="lg:hidden fixed bottom-0 inset-x-0 z-40 border-t border-zinc-200 dark:border-zinc-800 bg-white/95 dark:bg-zinc-950/95 backdrop-blur-md pb-safe"
      >
        <div className="grid grid-cols-5 h-14">
          {MOBILE_PRIMARY_IDS.map((id) => {
            const item = NAV_ITEMS.find((n) => n.id === id)!;
            const Icon = item.icon;
            const active = activeView === item.id;
            return (
              <button
                key={id}
                type="button"
                onClick={() => handleSelectView(id)}
                className={`relative flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium transition-colors cursor-pointer ${
                  active ? 'text-teal-700 dark:text-teal-400' : 'text-zinc-500 dark:text-zinc-400'
                }`}
              >
                <Icon className="w-5 h-5" />
                <span>{item.shortLabel}</span>
                {id === 'drafts' && draftCount > 0 && (
                  <span className="absolute top-1.5 right-3 font-mono text-[10px] font-semibold text-amber-600 dark:text-amber-400">
                    {draftCount}
                  </span>
                )}
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="flex flex-col items-center justify-center gap-0.5 text-[10px] font-medium text-zinc-500 dark:text-zinc-400 cursor-pointer"
          >
            <Menu className="w-5 h-5" />
            <span>Más</span>
          </button>
        </div>
      </nav>

      {/* Mobile Secondary Views Sheet */}
      {mobileMenuOpen && (
        <div
          className="lg:hidden fixed inset-0 z-50 flex items-end bg-black/55 backdrop-blur-sm"
          onClick={() => setMobileMenuOpen(false)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full rounded-t-2xl border-t border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 pb-8 space-y-4"
          >
            <div className="flex items-center justify-between">
              <span className="font-display text-base font-semibold">Más módulos</span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Cerrar menú"
                className="p-2 rounded-lg text-zinc-500 hover:bg-zinc-100 dark:hover:bg-zinc-800"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {NAV_ITEMS.filter((i) => !MOBILE_PRIMARY_IDS.includes(i.id)).map((item) => {
                const Icon = item.icon;
                const active = activeView === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectView(item.id)}
                    className={`flex items-center gap-2.5 rounded-xl border px-3.5 py-3 text-left text-xs font-medium cursor-pointer ${
                      active
                        ? 'border-teal-600/40 bg-teal-50 dark:bg-teal-500/10 text-teal-800 dark:text-teal-300'
                        : 'border-zinc-200 dark:border-zinc-800 text-zinc-700 dark:text-zinc-300'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </div>
            <div className="pt-3 border-t border-zinc-200 dark:border-zinc-800 space-y-3">
              <PWAInstallButton variant="sidebar" />
              <div className="flex items-center justify-between">
                <span className="text-xs text-zinc-500 truncate">{user?.email}</span>
                <button
                  type="button"
                  onClick={signOut}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-red-600 dark:text-red-400 cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  Cerrar sesión
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
