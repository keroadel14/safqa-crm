import { X } from "lucide-react";
import { useEffect, useRef, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { cn } from "../lib/cn";

/** Modal on sm+, bottom sheet (drawer) on phones. */
export function Sheet({ open, onClose, title, children, className }: { open: boolean; onClose(): void; title: string; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null); const { t } = useTranslation();
  // `onClose` is usually an inline arrow (new identity on every render). Keep it in a ref so the effect below runs ONLY when the dialog
  // opens/closes - otherwise every keystroke in a form re-ran it and pulled focus back to the dialog container.
  const closeRef = useRef(onClose);
  useEffect(() => { closeRef.current = onClose; });
  useEffect(() => {
    if (!open) return;
    const opener = document.activeElement as HTMLElement | null;
    const prevOverflow = document.body.style.overflow; document.body.style.overflow = "hidden";
    const h = (e: KeyboardEvent) => e.key === "Escape" && closeRef.current();
    window.addEventListener("keydown", h); ref.current?.focus();
    return () => { window.removeEventListener("keydown", h); document.body.style.overflow = prevOverflow; opener?.focus?.(); };
  }, [open]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 sm:items-center sm:p-4" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div ref={ref} tabIndex={-1} role="dialog" aria-modal="true" aria-label={title}
        className={cn("max-h-[90dvh] w-full overflow-y-auto overscroll-contain rounded-t-2xl bg-card p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] shadow-xl outline-none dark:bg-card-dark sm:max-w-lg sm:rounded-xl sm:pb-5", className)}>
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-lg font-semibold">{title}</h2>
          <button onClick={onClose} aria-label={t("close")} className="inline-flex h-11 w-11 items-center justify-center rounded-lg hover:bg-slate-100 dark:hover:bg-slate-800"><X size={20} /></button>
        </div>
        {children}
      </div>
    </div>
  );
}
