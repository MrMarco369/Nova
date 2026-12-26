import { useEffect } from 'react';
import { CheckCircle2, Info, X } from 'lucide-react';

export interface ToastMessage {
  id: string;
  text: string;
  tone?: 'success' | 'info';
}

export function Toast({ toast, onDismiss }: { toast: ToastMessage | null; onDismiss: () => void }) {
  useEffect(() => {
    if (!toast) return;
    const t = window.setTimeout(onDismiss, 3200);
    return () => window.clearTimeout(t);
  }, [toast, onDismiss]);

  if (!toast) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed bottom-5 right-5 z-50 max-w-sm nova-enter"
    >
      <div className="flex items-center gap-2.5 rounded-xl border border-[#CBD2DF] bg-[#0F172A] px-4 py-3 text-sm text-white shadow-xl">
        {toast.tone === 'info' ? (
          <Info className="w-4 h-4 shrink-0 text-blue-300" />
        ) : (
          <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
        )}
        <span className="leading-snug">{toast.text}</span>
        <button
          type="button"
          onClick={onDismiss}
          aria-label="Dismiss notification"
          className="ml-1 rounded p-0.5 text-slate-400 hover:text-white transition-colors"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
