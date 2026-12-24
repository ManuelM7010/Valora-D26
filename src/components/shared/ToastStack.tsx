import React from 'react';
import { AlertCircle, CheckCircle2, Info, X } from 'lucide-react';
import { useValora } from '../../context/ValoraContext';

export const ToastStack: React.FC = () => {
  const { toasts, dismissToast } = useValora();
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-20 lg:bottom-5 right-4 z-[60] flex flex-col gap-2 max-w-sm w-[calc(100vw-2rem)] pointer-events-none">
      {toasts.map((toast) => {
        const isError = toast.tone === 'error';
        const isInfo = toast.tone === 'info';
        return (
          <div
            key={toast.id}
            role="status"
            className={`pointer-events-auto flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-xs font-medium ${
              isError
                ? 'border-red-500/30 bg-red-50 dark:bg-red-950/95 text-red-800 dark:text-red-200'
                : isInfo
                  ? 'border-zinc-200 dark:border-zinc-700 bg-white dark:bg-zinc-900 text-zinc-800 dark:text-zinc-100'
                  : 'border-teal-600/30 bg-teal-50 dark:bg-zinc-900 text-teal-900 dark:text-teal-200'
            }`}
          >
            {isError ? (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400" />
            ) : isInfo ? (
              <Info className="w-4 h-4 shrink-0 mt-0.5 text-zinc-500" />
            ) : (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5 text-teal-600 dark:text-teal-400" />
            )}
            <span className="flex-1 leading-relaxed">{toast.text}</span>
            <button
              type="button"
              onClick={() => dismissToast(toast.id)}
              aria-label="Descartar aviso"
              className="p-0.5 rounded opacity-70 hover:opacity-100 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
};
