import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Search } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Pager } from "../components/Pager";
import { EmptyState, ErrorState } from "../components/QueryState";
import { Sheet } from "../components/Sheet";
import { api, problem } from "../lib/api";
import { cn, money } from "../lib/cn";

export interface ProductRow { id: string; name: string; sku: string; unitPrice: number; currency: string; vatRate: number; isActive: boolean }
interface Page { items: ProductRow[]; total: number; page: number; pageSize: number }
const PAGE_SIZE = 20;
const EMPTY = { name: "", sku: "", unitPrice: 0, currency: "SAR", vatRate: 15, isActive: true };

export default function ProductsPage() {
  const { t, i18n } = useTranslation(); const qc = useQueryClient();
  const [q, setQ] = useState(""); const [inactive, setInactive] = useState(false); const [page, setPage] = useState(1);
  const [editing, setEditing] = useState<ProductRow | "new" | null>(null); const [f, setF] = useState(EMPTY);
  const { data, isError, error, refetch } = useQuery({ queryKey: ["products-admin", q, inactive, page], queryFn: async () => (await api.get<Page>("/products/manage", { params: { q: q || undefined, includeInactive: inactive, page, pageSize: PAGE_SIZE } })).data });
  const open = (p: ProductRow | "new") => { setEditing(p); setF(p === "new" ? EMPTY : { name: p.name, sku: p.sku, unitPrice: p.unitPrice, currency: p.currency, vatRate: p.vatRate, isActive: p.isActive }); };
  const save = useMutation({
    mutationFn: async () => {
      if (editing === "new") await api.post("/products", { name: f.name, sku: f.sku, unitPrice: f.unitPrice, currency: f.currency, vatRate: f.vatRate });
      else await api.put(`/products/${(editing as ProductRow).id}`, f);
    },
    onSuccess: () => { toast.success(t("saved")); setEditing(null); void qc.invalidateQueries({ queryKey: ["products-admin"] }); void qc.invalidateQueries({ queryKey: ["products"] }); },
    onError: e => toast.error(problem(e)),
  });
  const submit = (e: FormEvent) => { e.preventDefault(); if (!save.isPending) save.mutate(); };
  const valid = f.name.trim() && f.sku.trim() && f.unitPrice >= 0 && f.vatRate >= 0 && f.vatRate <= 100 && f.currency.length === 3;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold md:text-2xl">{t("products")}</h1>
        <button className="btn-primary" onClick={() => open("new")}><Plus size={18} aria-hidden />{t("newProduct")}</button>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative min-w-0 flex-1 sm:max-w-sm">
          <Search size={16} aria-hidden className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className="input ps-9" aria-label={t("searchProducts")} placeholder={t("searchProducts")} value={q} onChange={e => { setQ(e.target.value); setPage(1); }} />
        </div>
        <label className="flex min-h-[44px] items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5" checked={inactive} onChange={e => { setInactive(e.target.checked); setPage(1); }} />{t("showInactive")}</label>
      </div>
      {isError && <ErrorState error={error} onRetry={() => void refetch()} />}
      {!isError && !data && <div className="h-32 animate-pulse rounded-2xl bg-slate-200 dark:bg-white/5" />}
      {data && data.items.length === 0 && <EmptyState text={q ? t("noResults") : undefined} />}
      {data && data.items.length > 0 && (
        <div className="card overflow-x-auto p-0">
          <table className="w-full min-w-[40rem] text-sm">
            <thead className="bg-slate-50 text-slate-600 dark:bg-white/5 dark:text-slate-300"><tr>{[t("name"), t("sku"), t("unitPrice"), t("vat"), t("status"), ""].map((h, i) => <th key={i} className="px-4 py-3 text-start font-medium">{h}</th>)}</tr></thead>
            <tbody>{data.items.map(p => (
              <tr key={p.id} className="border-t border-slate-100 dark:border-white/5">
                <td className="px-4 py-3 font-medium">{p.name}</td><td className="px-4 py-3 font-mono text-xs" dir="ltr">{p.sku}</td>
                <td className="tabular px-4 py-3">{money(p.unitPrice, p.currency, i18n.language)}</td><td className="tabular px-4 py-3">{p.vatRate}%</td>
                <td className="px-4 py-3"><span className={cn("pill", p.isActive ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300" : "bg-slate-200 text-slate-600 dark:bg-white/10 dark:text-slate-300")}>{p.isActive ? t("active") : t("inactive")}</span></td>
                <td className="px-4 py-3 text-end"><button className="btn-ghost px-3" aria-label={`${t("edit")} ${p.name}`} onClick={() => open(p)}><Pencil size={16} /></button></td>
              </tr>))}</tbody>
          </table>
        </div>
      )}
      {data && <Pager page={page} total={data.total} pageSize={PAGE_SIZE} onPage={setPage} />}

      <Sheet open={editing !== null} onClose={() => setEditing(null)} title={editing === "new" ? t("newProduct") : t("editProduct")}>
        <form className="grid gap-3" onSubmit={submit}>
          <label className="block text-sm">{t("name")}<input className="input mt-1" required maxLength={200} value={f.name} onChange={e => setF({ ...f, name: e.target.value })} /></label>
          <label className="block text-sm">{t("sku")}<input className="input mt-1" required maxLength={64} value={f.sku} onChange={e => setF({ ...f, sku: e.target.value })} dir="ltr" /></label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm">{t("unitPrice")}<input className="input tabular mt-1" type="number" min={0} step="any" required value={f.unitPrice} onChange={e => setF({ ...f, unitPrice: +e.target.value })} dir="ltr" /></label>
            <label className="block text-sm">{t("currency")}<input className="input mt-1 uppercase" required maxLength={3} minLength={3} value={f.currency} onChange={e => setF({ ...f, currency: e.target.value.toUpperCase() })} dir="ltr" /></label>
          </div>
          <label className="block text-sm">{t("vat")} %<input className="input tabular mt-1" type="number" min={0} max={100} step="any" required value={f.vatRate} onChange={e => setF({ ...f, vatRate: +e.target.value })} dir="ltr" /></label>
          {editing !== "new" && <label className="flex min-h-[44px] items-center gap-2 text-sm"><input type="checkbox" className="h-5 w-5" checked={f.isActive} onChange={e => setF({ ...f, isActive: e.target.checked })} />{t("active")}</label>}
          <button className="btn-primary" disabled={!valid || save.isPending}>{t("save")}</button>
        </form>
      </Sheet>
    </div>
  );
}
