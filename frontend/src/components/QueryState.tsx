import { AlertTriangle, RefreshCw, WifiOff } from "lucide-react";
import type { AxiosError } from "axios";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

/** Consistent failure UI for any data-driven page: network / forbidden / generic, with a retry action. */
export function ErrorState({ error, onRetry }: { error: unknown; onRetry?: () => void }) {
  const { t } = useTranslation();
  const ax = error as AxiosError | undefined;
  const status = ax?.response?.status;
  const msg = status === 403 ? t("forbidden") : !ax?.response ? t("networkError") : t("loadFailed");
  return (
    <div role="alert" className="card flex flex-col items-center gap-3 py-8 text-center">
      <AlertTriangle size={28} className="text-red-600" aria-hidden />
      <p className="text-sm">{msg}</p>
      {onRetry && status !== 403 && <button className="btn-ghost" onClick={onRetry}><RefreshCw size={16} />{t("retry")}</button>}
    </div>
  );
}

export function EmptyState({ text }: { text?: string }) {
  const { t } = useTranslation();
  return <p className="card text-center text-slate-500">{text ?? t("noData")}</p>;
}

/** Banner shown while the browser reports no network connection. */
export function OfflineBanner() {
  const { t } = useTranslation();
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    const on = () => setOnline(true), off = () => setOnline(false);
    window.addEventListener("online", on); window.addEventListener("offline", off);
    return () => { window.removeEventListener("online", on); window.removeEventListener("offline", off); };
  }, []);
  if (online) return null;
  return <div role="status" className="flex items-center justify-center gap-2 bg-amber-500 px-3 py-1 text-sm text-black"><WifiOff size={16} />{t("offline")}</div>;
}
