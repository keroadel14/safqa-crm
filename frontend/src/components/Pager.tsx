import { ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslation } from "react-i18next";

/** Prev/next controls for server-paged lists. Renders nothing for a single page. */
export function Pager({ page, total, pageSize, onPage }: { page: number; total: number; pageSize: number; onPage: (p: number) => void }) {
  const { t } = useTranslation();
  const pages = Math.max(1, Math.ceil(total / pageSize));
  if (pages <= 1) return null;
  return (
    <div className="flex items-center justify-center gap-3 pt-1">
      <button className="btn-ghost px-3" disabled={page <= 1} onClick={() => onPage(page - 1)} aria-label={t("prevPage")}><ChevronLeft size={18} className="rtl:rotate-180" /></button>
      <span className="tabular text-sm text-slate-600 dark:text-slate-300">{t("pageOf", { page, pages })}</span>
      <button className="btn-ghost px-3" disabled={page >= pages} onClick={() => onPage(page + 1)} aria-label={t("nextPage")}><ChevronRight size={18} className="rtl:rotate-180" /></button>
    </div>
  );
}
