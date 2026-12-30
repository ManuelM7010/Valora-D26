import React, { useRef, useState } from 'react';
import { Download, Edit3, Plus, Trash2, Upload } from 'lucide-react';
import { useValora } from '../../context/ValoraContext';
import {
  buildExportEnvelope,
  downloadJsonFile,
  parseGenericBackupJson,
  type ParsedImportPreview,
} from '../../repositories/jsonPortability';
import { getEffectiveAccountOpeningDate } from '../../engine';
import type { Account, AccountType, Category, CategoryType } from '../../types/domain';
import { formatDateDMY, getTodayISO } from '../../utils/date';
import { centsToInputString, parseCurrencyToCents } from '../../utils/format';
import { Modal } from '../shared/Modal';
import { MoneyText } from '../shared/MoneyText';

const INPUT_CLASS =
  'w-full rounded-lg border border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-950 px-3 py-2 text-sm text-zinc-900 dark:text-zinc-100';
const LABEL_CLASS = 'block text-xs font-medium text-zinc-600 dark:text-zinc-400 mb-1.5';

export const SettingsView: React.FC = () => {
  const {
    data,
    theme,
    setTheme,
    notify,
    createAccount,
    updateAccount,
    deleteAccount,
    createCategory,
    updateCategory,
    deleteCategory,
    createCreditCard,
    createSavings,
    createCommitment,
    createTransaction,
    saveSettings,
    refresh,
  } = useValora();

  const [tab, setTab] = useState<'accounts' | 'categories' | 'preferences' | 'portability'>('accounts');

  /* Account modal state */
  const [accModalOpen, setAccModalOpen] = useState(false);
  const [editingAcc, setEditingAcc] = useState<Account | null>(null);
  const [accForm, setAccForm] = useState({
    name: '',
    type: 'banco' as AccountType,
    bankName: '',
    initialBalance: '0',
    initialDate: getTodayISO(),
  });

  /* Category modal state */
  const [catModalOpen, setCatModalOpen] = useState(false);
  const [editingCat, setEditingCat] = useState<Category | null>(null);
  const [catForm, setCatForm] = useState({
    name: '',
    type: 'gasto' as CategoryType,
    subcategories: '',
  });

  /* Preferences state */
  const [prefForm, setPrefForm] = useState({
    currency: data.settings?.currency ?? 'USD',
    currencySymbol: data.settings?.currencySymbol ?? '$',
    budgetAlertThreshold: String(data.settings?.budgetAlertThreshold ?? 80),
    liquidityStartDate: data.settings?.liquidityStartDate ?? '',
  });

  /* JSON Import state */
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [rawImportText, setRawImportText] = useState('');
  const [unitOverride, setUnitOverride] = useState<'auto' | 'cents' | 'decimal'>('auto');
  const [preview, setPreview] = useState<ParsedImportPreview | null>(null);
  const [importing, setImporting] = useState(false);

  const openNewAcc = () => {
    setEditingAcc(null);
    setAccForm({ name: '', type: 'banco', bankName: '', initialBalance: '0', initialDate: getTodayISO() });
    setAccModalOpen(true);
  };

  const openEditAcc = (acc: Account) => {
    setEditingAcc(acc);
    setAccForm({
      name: acc.name,
      type: acc.type,
      bankName: acc.bankName || '',
      initialBalance: centsToInputString(acc.initialBalanceCents),
      initialDate: (acc.initialDate || acc.openingDate || getTodayISO()).slice(0, 10),
    });
    setAccModalOpen(true);
  };

  const handleSaveAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    const payload = {
      name: accForm.name.trim(),
      type: accForm.type,
      bankName: accForm.bankName.trim() || null,
      initialBalanceCents: parseCurrencyToCents(accForm.initialBalance),
      initialDate: accForm.initialDate,
      color: editingAcc?.color ?? '#0F766E',
      isActive: editingAcc?.isActive ?? true,
    };
    if (editingAcc) await updateAccount(editingAcc.id, payload);
    else await createAccount(payload);
    setAccModalOpen(false);
  };

  const openNewCat = () => {
    setEditingCat(null);
    setCatForm({ name: '', type: 'gasto', subcategories: '' });
    setCatModalOpen(true);
  };

  const openEditCat = (cat: Category) => {
    setEditingCat(cat);
    setCatForm({
      name: cat.name,
      type: cat.type,
      subcategories: cat.subcategories.join(', '),
    });
    setCatModalOpen(true);
  };

  const handleSaveCategory = async (e: React.FormEvent) => {
    e.preventDefault();
    const subs = catForm.subcategories
      .split(',')
      .map((s) => s.trim())
      .filter(Boolean);
    const payload = {
      name: catForm.name.trim(),
      type: catForm.type,
      icon: editingCat?.icon ?? 'tag',
      color: editingCat?.color ?? '#475569',
      subcategories: subs,
      isSavingsCategory: editingCat?.isSavingsCategory ?? false,
      savingsAccountId: editingCat?.savingsAccountId ?? null,
    };
    if (editingCat) await updateCategory(editingCat.id, payload);
    else await createCategory(payload);
    setCatModalOpen(false);
  };

  const handleSavePrefs = async (e: React.FormEvent) => {
    e.preventDefault();
    await saveSettings({
      currency: prefForm.currency.trim() || 'USD',
      currencySymbol: prefForm.currencySymbol.trim() || '$',
      dateFormat: 'DD/MM/YYYY',
      budgetAlertThreshold: Math.min(100, Math.max(10, parseInt(prefForm.budgetAlertThreshold, 10) || 80)),
      theme,
      liquidityStartDate: prefForm.liquidityStartDate || null,
    });
  };

  const handleExport = () => {
    const env = buildExportEnvelope(data);
    downloadJsonFile(`valora-respaldo-${getTodayISO()}.json`, env);
    notify('Respaldo JSON descargado (montos en centavos).');
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const content = String(reader.result ?? '');
      setRawImportText(content);
      try {
        setPreview(parseGenericBackupJson(content, { amountUnitOverride: unitOverride }));
      } catch (err) {
        setPreview(null);
        notify(err instanceof Error ? err.message : 'Archivo JSON inválido.', 'error');
      }
    };
    reader.readAsText(file);
  };

  const reparse = (nextUnit: 'auto' | 'cents' | 'decimal') => {
    setUnitOverride(nextUnit);
    if (!rawImportText) return;
    try {
      setPreview(parseGenericBackupJson(rawImportText, { amountUnitOverride: nextUnit }));
    } catch {
      setPreview(null);
    }
  };

  const executeImport = async () => {
    if (!preview) return;
    setImporting(true);
    try {
      for (const acc of preview.accounts) await createAccount(acc);
      for (const card of preview.creditCards) await createCreditCard(card);
      for (const goal of preview.savingsAccounts) await createSavings(goal);
      for (const cat of preview.categories) await createCategory(cat);
      for (const com of preview.commitments) await createCommitment(com);
      for (const tx of preview.transactions) await createTransaction(tx);
      await refresh();
      setPreview(null);
      setRawImportText('');
      notify('Importación completada correctamente.');
    } catch {
      // Errors already toasted by context
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Segmented Navigation */}
      <div className="flex items-center gap-1 p-1 rounded-lg bg-zinc-200/70 dark:bg-zinc-900 border border-zinc-200 dark:border-zinc-800 w-fit max-w-full overflow-x-auto">
        {(
          [
            { id: 'accounts', label: 'Cuentas' },
            { id: 'categories', label: 'Categorías' },
            { id: 'preferences', label: 'Preferencias' },
            { id: 'portability', label: 'Importar / Exportar' },
          ] as const
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap transition-colors cursor-pointer ${
              tab === t.id
                ? 'bg-white dark:bg-zinc-800 text-zinc-900 dark:text-zinc-100'
                : 'text-zinc-600 dark:text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-200'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Accounts Tab */}
      {tab === 'accounts' && (
        <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
          <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold">Cuentas de efectivo y bancos</h2>
              <p className="text-xs text-zinc-500">Define el saldo inicial en centavos y su fecha base.</p>
            </div>
            <button
              type="button"
              onClick={openNewAcc}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 px-3.5 py-2 text-xs font-semibold text-white dark:text-zinc-950 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Nueva cuenta
            </button>
          </div>
          <div className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
            {data.accounts.length === 0 ? (
              <p className="py-10 text-center text-xs text-zinc-500">Aún no has agregado cuentas.</p>
            ) : (
              data.accounts.map((acc) => (
                <div key={acc.id} className="px-5 py-3.5 flex items-center justify-between gap-4 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium text-sm truncate">{acc.name}</p>
                    <p className="text-zinc-500">
                      {acc.type === 'efectivo' ? 'Efectivo' : acc.bankName || 'Banco'} · Apertura{' '}
                      {formatDateDMY(getEffectiveAccountOpeningDate(acc))}
                    </p>
                  </div>
                  <div className="flex items-center gap-3 shrink-0">
                    <MoneyText cents={acc.initialBalanceCents} className="font-semibold text-sm" />
                    <button
                      type="button"
                      onClick={() => openEditAcc(acc)}
                      aria-label="Editar cuenta"
                      className="p-1.5 text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteAccount(acc.id)}
                      aria-label="Eliminar cuenta"
                      className="p-1.5 text-zinc-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* Categories Tab */}
      {tab === 'categories' && (
        <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 overflow-hidden">
          <div className="px-5 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
            <div>
              <h2 className="font-display text-base font-semibold">Categorías y subcategorías</h2>
              <p className="text-xs text-zinc-500">Organiza tus ingresos y gastos.</p>
            </div>
            <button
              type="button"
              onClick={openNewCat}
              className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 px-3.5 py-2 text-xs font-semibold text-white dark:text-zinc-950 cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              Nueva categoría
            </button>
          </div>
          <div className="divide-y divide-zinc-100 dark:divide-zinc-800/70">
            {data.categories.length === 0 ? (
              <p className="py-10 text-center text-xs text-zinc-500">Sin categorías registradas todavía.</p>
            ) : (
              data.categories.map((cat) => (
                <div key={cat.id} className="px-5 py-3.5 flex items-center justify-between gap-4 text-xs">
                  <div className="min-w-0">
                    <p className="font-medium text-sm truncate">
                      {cat.name}{' '}
                      <span className="text-xs font-normal text-zinc-500">
                        · {cat.type === 'ingreso' ? 'Ingreso' : 'Gasto'}
                      </span>
                    </p>
                    {cat.subcategories.length > 0 && (
                      <p className="text-zinc-500 truncate">{cat.subcategories.join(' · ')}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openEditCat(cat)}
                      aria-label="Editar categoría"
                      className="p-1.5 text-zinc-400 hover:text-zinc-900 dark:hover:text-zinc-100 cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => deleteCategory(cat.id)}
                      aria-label="Eliminar categoría"
                      className="p-1.5 text-zinc-400 hover:text-red-600 dark:hover:text-red-400 cursor-pointer"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))
            )}
          </div>
        </section>
      )}

      {/* Preferences Tab */}
      {tab === 'preferences' && (
        <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 max-w-xl">
          <h2 className="font-display text-base font-semibold mb-1">Preferencias de la aplicación</h2>
          <p className="text-xs text-zinc-500 mb-5">Se sincronizan en la tabla app_settings de Supabase.</p>
          <form onSubmit={handleSavePrefs} className="space-y-4">
            <div className="grid grid-cols-2 gap-4">
              <div>
                <label className={LABEL_CLASS}>Moneda ISO</label>
                <input
                  value={prefForm.currency}
                  onChange={(e) => setPrefForm({ ...prefForm, currency: e.target.value.toUpperCase() })}
                  className={`${INPUT_CLASS} font-mono`}
                />
              </div>
              <div>
                <label className={LABEL_CLASS}>Símbolo</label>
                <input
                  value={prefForm.currencySymbol}
                  onChange={(e) => setPrefForm({ ...prefForm, currencySymbol: e.target.value })}
                  className={INPUT_CLASS}
                />
              </div>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={LABEL_CLASS}>Alerta de presupuesto (%)</label>
                <input
                  type="number"
                  min={10}
                  max={100}
                  value={prefForm.budgetAlertThreshold}
                  onChange={(e) => setPrefForm({ ...prefForm, budgetAlertThreshold: e.target.value })}
                  className={`${INPUT_CLASS} font-mono`}
                />
              </div>
              <div>
                <label className={LABEL_CLASS}>Inicio cálculo de liquidez</label>
                <input
                  type="date"
                  value={prefForm.liquidityStartDate}
                  onChange={(e) => setPrefForm({ ...prefForm, liquidityStartDate: e.target.value })}
                  className={INPUT_CLASS}
                />
              </div>
            </div>
            <div>
              <label className={LABEL_CLASS}>Tema visual</label>
              <div className="flex gap-2">
                {(['dark', 'light'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setTheme(mode)}
                    className={`px-4 py-2 rounded-lg text-xs font-medium border cursor-pointer ${
                      theme === mode
                        ? 'border-teal-600/50 bg-teal-50 dark:bg-teal-500/10 text-teal-800 dark:text-teal-300'
                        : 'border-zinc-200 dark:border-zinc-700 text-zinc-600 dark:text-zinc-400'
                    }`}
                  >
                    {mode === 'dark' ? 'Oscuro' : 'Claro'}
                  </button>
                ))}
              </div>
            </div>
            <button
              type="submit"
              className="rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 px-5 py-2 text-xs font-semibold text-white dark:text-zinc-950 cursor-pointer"
            >
              Guardar preferencias
            </button>
          </form>
        </section>
      )}

      {/* Import / Export Tab */}
      {tab === 'portability' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 flex flex-col justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-semibold">Exportar respaldo Valora</h2>
              <p className="mt-1.5 text-xs text-zinc-500 leading-relaxed">
                Descarga una copia portátil en JSON con las 10 tablas de tu patrimonio. Todos los montos se exportan en
                enteros (centavos) bajo el esquema genérico <code className="font-mono">valora.backup v1</code>.
              </p>
            </div>
            <button
              type="button"
              onClick={handleExport}
              className="inline-flex items-center justify-center gap-2 rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 px-4 py-2.5 text-xs font-semibold text-white dark:text-zinc-950 cursor-pointer w-fit"
            >
              <Download className="w-4 h-4" />
              Descargar JSON completo
            </button>
          </section>

          <section className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-6 space-y-4">
            <div>
              <h2 className="font-display text-base font-semibold">Importador JSON genérico</h2>
              <p className="mt-1.5 text-xs text-zinc-500 leading-relaxed">
                Compatible con respaldos de Valora y archivos JSON previos (claves en inglés o español). Convierte
                automáticamente los montos a centavos enteros antes de insertar en Supabase.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <input ref={fileInputRef} type="file" accept="application/json,.json" onChange={handleFileChange} className="hidden" />
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-lg border border-zinc-200 dark:border-zinc-700 px-4 py-2 text-xs font-medium hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <Upload className="w-3.5 h-3.5" />
                Seleccionar archivo JSON
              </button>

              <select
                value={unitOverride}
                onChange={(e) => reparse(e.target.value as 'auto' | 'cents' | 'decimal')}
                className="rounded-lg border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-xs"
              >
                <option value="auto">Unidad: Detectar automáticamente</option>
                <option value="cents">Unidad origen: Centavos (enteros)</option>
                <option value="decimal">Unidad origen: Dólares (decimales)</option>
              </select>
            </div>

            {preview && (
              <div className="rounded-xl border border-zinc-200 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 p-4 space-y-3 text-xs">
                <p className="font-medium">
                  Vista previa ({preview.isNativeBackup ? 'Respaldo Valora' : 'Formato genérico'} · Montos leídos en{' '}
                  <strong>{preview.detectedUnit === 'cents' ? 'centavos' : 'decimales → centavos'}</strong>)
                </p>
                <p className="text-zinc-500">
                  {preview.accounts.length} cuentas · {preview.creditCards.length} tarjetas ·{' '}
                  {preview.savingsAccounts.length} metas · {preview.categories.length} categorías ·{' '}
                  {preview.commitments.length} compromisos · {preview.transactions.length} movimientos
                </p>
                <button
                  type="button"
                  disabled={importing}
                  onClick={executeImport}
                  className="rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 px-4 py-2 text-xs font-semibold text-white dark:text-zinc-950 disabled:opacity-50 cursor-pointer"
                >
                  {importing ? 'Importando registros...' : 'Confirmar importación'}
                </button>
              </div>
            )}
          </section>
        </div>
      )}

      {/* Account Modal */}
      <Modal
        open={accModalOpen}
        onClose={() => setAccModalOpen(false)}
        title={editingAcc ? 'Editar cuenta' : 'Nueva cuenta'}
      >
        <form onSubmit={handleSaveAccount} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={LABEL_CLASS}>Nombre</label>
              <input
                required
                value={accForm.name}
                onChange={(e) => setAccForm({ ...accForm, name: e.target.value })}
                placeholder="Ej. Cuenta corriente"
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label className={LABEL_CLASS}>Tipo</label>
              <select
                value={accForm.type}
                onChange={(e) => setAccForm({ ...accForm, type: e.target.value as AccountType })}
                className={INPUT_CLASS}
              >
                <option value="banco">Banco</option>
                <option value="efectivo">Efectivo</option>
              </select>
            </div>
          </div>
          {accForm.type === 'banco' && (
            <div>
              <label className={LABEL_CLASS}>Institución bancaria</label>
              <input
                value={accForm.bankName}
                onChange={(e) => setAccForm({ ...accForm, bankName: e.target.value })}
                placeholder="Opcional"
                className={INPUT_CLASS}
              />
            </div>
          )}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={LABEL_CLASS}>Saldo inicial (USD)</label>
              <input
                required
                inputMode="decimal"
                value={accForm.initialBalance}
                onChange={(e) => setAccForm({ ...accForm, initialBalance: e.target.value })}
                className={`${INPUT_CLASS} font-mono text-right`}
              />
            </div>
            <div>
              <label className={LABEL_CLASS}>Fecha de apertura / base</label>
              <input
                type="date"
                required
                value={accForm.initialDate}
                onChange={(e) => setAccForm({ ...accForm, initialDate: e.target.value })}
                className={INPUT_CLASS}
              />
            </div>
          </div>
          <div className="flex justify-end gap-3 pt-3 border-t border-zinc-200 dark:border-zinc-800">
            <button
              type="button"
              onClick={() => setAccModalOpen(false)}
              className="rounded-lg border border-zinc-200 dark:border-zinc-700 px-4 py-2 text-xs font-medium cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 px-5 py-2 text-xs font-semibold text-white dark:text-zinc-950 cursor-pointer"
            >
              {editingAcc ? 'Guardar cambios' : 'Crear cuenta'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Category Modal */}
      <Modal
        open={catModalOpen}
        onClose={() => setCatModalOpen(false)}
        title={editingCat ? 'Editar categoría' : 'Nueva categoría'}
      >
        <form onSubmit={handleSaveCategory} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className={LABEL_CLASS}>Nombre</label>
              <input
                required
                value={catForm.name}
                onChange={(e) => setCatForm({ ...catForm, name: e.target.value })}
                placeholder="Ej. Alimentación"
                className={INPUT_CLASS}
              />
            </div>
            <div>
              <label className={LABEL_CLASS}>Tipo</label>
              <select
                value={catForm.type}
                onChange={(e) => setCatForm({ ...catForm, type: e.target.value as CategoryType })}
                className={INPUT_CLASS}
              >
                <option value="gasto">Gasto</option>
                <option value="ingreso">Ingreso</option>
              </select>
            </div>
          </div>
          <div>
            <label className={LABEL_CLASS}>Subcategorías (separadas por coma)</label>
            <input
              value={catForm.subcategories}
              onChange={(e) => setCatForm({ ...catForm, subcategories: e.target.value })}
              placeholder="Supermercado, Restaurantes, Café"
              className={INPUT_CLASS}
            />
          </div>
          <div className="flex justify-end gap-3 pt-3 border-t border-zinc-200 dark:border-zinc-800">
            <button
              type="button"
              onClick={() => setCatModalOpen(false)}
              className="rounded-lg border border-zinc-200 dark:border-zinc-700 px-4 py-2 text-xs font-medium cursor-pointer"
            >
              Cancelar
            </button>
            <button
              type="submit"
              className="rounded-lg bg-teal-700 hover:bg-teal-800 dark:bg-teal-500 dark:hover:bg-teal-400 px-5 py-2 text-xs font-semibold text-white dark:text-zinc-950 cursor-pointer"
            >
              {editingCat ? 'Guardar cambios' : 'Crear categoría'}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
};
