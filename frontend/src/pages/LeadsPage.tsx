import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { EmptyState, ErrorState } from "../components/QueryState";
import { Sheet } from "../components/Sheet";
import { tr } from "../i18n";
import { api, downloadFile, problem } from "../lib/api";
import { useAuth } from "../lib/auth";
import { cn, initials } from "../lib/cn";
interface Lead { id: string; firstName: string; lastName: string; companyName?: string; email?: string; phone?: string; source: string; status: string }
interface Page { items: Lead[]; total: number; page: number; pageSize: number }
const SOURCES = ["Website", "Referral", "Exhibition", "Social", "ColdCall", "Partner", "Other"];
const STATUSES = ["New", "Contacted", "Qualified", "Unqualified", "Converted"];
const PILL: Record<string, string> = {
  New: "bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300",
  Contacted: "bg-amber-100 text-amber-800 dark:bg-amber-500/15 dark:text-amber-300",
  Qualified: "bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300",
  Unqualified: "bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300",
  Converted: "bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300",
};

function Avatar({ l }: { l: { firstName: string; lastName: string } }) {
  return <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#27BFCC] to-[#14315A] text-xs font-bold text-white">{initials(`${l.firstName} ${l.lastName}`)}</span>;
}

export default function LeadsPage() {
  const { t } = useTranslation(); const qc = useQueryClient(); const [sp, setSp] = useSearchParams();
  const [status, setStatus] = useState(""); const [page, setPage] = useState(1); const [open, setOpen] = useState(sp.get("new") === "1");
  const { user } = useAuth(); const canExport = user?.role !== "Rep";
  const q = sp.get("q") ?? "";
  const { data, isError, error, refetch } = useQuery({ queryKey: ["leads", status, page, q], queryFn: async () => (await api.get<Page>("/leads", { params: { status: status || undefined, page, q: q || undefined } })).data });

  // one tiny request per tab to show real counts (only `total` is used)
  const counts = useQueries({ queries: ["", ...STATUSES].map(s => ({ queryKey: ["leads", "count", s, q], queryFn: async () => (await api.get<Page>("/leads", { params: { status: s || undefined, q: q || undefined } })).data.total })) });
  const countOf = (s: string) => counts[["", ...STATUSES].indexOf(s)]?.data;

  const convert = useMutation({
    mutationFn: async (l: Lead) => {
      const board = (await api.get<{ stages: { id: string }[] }>("/deals/board")).data;
      const close = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
      return api.post(`/leads/${l.id}/convert`, { contact: { mode: "New" }, company: { mode: "New", name: l.companyName }, deal: { name: l.companyName ?? `${l.firstName} ${l.lastName}`, amount: 0, stageId: board.stages[0].id, expectedClose: close } });
    },
    onSuccess: () => { toast.success(t("saved")); void qc.invalidateQueries({ queryKey: ["leads"] }); void qc.invalidateQueries({ queryKey: ["board"] }); },
    onError: e => toast.error(problem(e)),
  });

  const [f, setF] = useState({ firstName: "", lastName: "", email: "", phone: "", companyName: "", source: "Website" });
  const create = useMutation({
    mutationFn: () => api.post("/leads", { ...f, email: f.email || null, phone: f.phone || null, companyName: f.companyName || null }),
    onSuccess: () => { toast.success(t("created")); setOpen(false); setF({ firstName: "", lastName: "", email: "", phone: "", companyName: "", source: "Website" }); void qc.invalidateQueries({ queryKey: ["leads"] }); },
    onError: e => toast.error(problem(e)),
  });
  const setLeadStatus = useMutation({
    mutationFn: (v: { id: string; status: string; unqualifiedReason?: string }) => api.put(`/leads/${v.id}/status`, { status: v.status, unqualifiedReason: v.unqualifiedReason }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["leads"] }), onError: e => toast.error(problem(e)),
  });
  const [pendingUnq, setPendingUnq] = useState<Lead | null>(null); const [unqReason, setUnqReason] = useState("");
  const statusSel = (l: Lead) => l.status === "Converted" ? <span className={cn("pill", PILL.Converted)}>{tr(t, "st", l.status)}</span> : (
    <select className={cn("pill min-h-0 cursor-pointer border-0 py-1.5 ps-3 pe-2 text-xs font-semibold", PILL[l.status])} aria-label={t("status")} value={l.status} onChange={e => {
      const s = e.target.value;
      if (s === "Unqualified") { setPendingUnq(l); return; }          // reason collected in an accessible dialog (no window.prompt)
      setLeadStatus.mutate({ id: l.id, status: s });
    }}>{STATUSES.filter(s => s !== "Converted").map(s => <option key={s} value={s}>{tr(t, "st", s)}</option>)}</select>
  );
  const submit = (e: FormEvent) => { e.preventDefault(); if (!create.isPending) create.mutate(); };
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <h1 className="me-auto text-xl font-semibold md:text-2xl">{t("leads")}</h1>
        {q && <button className="btn-ghost" onClick={() => setSp({})}>{q} ✕</button>}
        {canExport && <button className="btn-ghost" onClick={() => void downloadFile("/leads/export", "leads.csv").catch(e => toast.error(problem(e)))}>{t("exportCsv")}</button>}
        <button className="btn-primary" onClick={() => setOpen(true)}>{t("newLead")}</button>
      </div>

      <div role="tablist" aria-label={t("status")} className="flex gap-2 overflow-x-auto pb-1">
        {["", ...STATUSES].map(s => (
          <button key={s || "all"} role="tab" aria-selected={status === s} onClick={() => { setStatus(s); setPage(1); }}
            className={cn("inline-flex shrink-0 items-center gap-2 rounded-xl px-3.5 py-2 text-sm transition", status === s ? "bg-brand-soft font-semibold text-navy dark:bg-brand/20 dark:text-white" : "text-slate-600 hover:bg-white dark:text-slate-300 dark:hover:bg-white/5")}>
            {s ? tr(t, "st", s) : t("all")}
            <span className="tabular rounded-full bg-white/80 px-2 text-xs text-slate-600 dark:bg-white/10 dark:text-slate-300">{countOf(s) ?? "…"}</span>
          </button>
        ))}
      </div>

      {isError && <ErrorState error={error} onRetry={() => void refetch()} />}
      {!isError && !data && <div className="h-32 animate-pulse rounded-xl bg-slate-200 dark:bg-slate-800" />}
      {/* Phones: cards. md+: table */}
      <ul className="space-y-2 md:hidden">
        {data?.items.map(l => (
          <li key={l.id} className="card">
            <div className="flex items-center gap-3"><Avatar l={l} /><div><div className="font-medium">{l.firstName} {l.lastName}</div><div className="text-sm text-slate-500">{l.companyName}</div></div></div>
            <div className="mt-1 flex items-center justify-between text-sm">{statusSel(l)}{l.phone && <a className="btn-ghost" href={`tel:${l.phone}`}>{l.phone}</a>}</div>
            {l.status === "Qualified" && <button className="btn-primary mt-2 w-full" disabled={convert.isPending} onClick={() => convert.mutate(l)}>{t("convert")}</button>}
          </li>
        ))}
      </ul>
      <div className="card hidden overflow-x-auto p-0 md:block">
        <table className="w-full text-sm">
          <thead className="bg-slate-50 text-start text-slate-600 dark:bg-white/5 dark:text-slate-300"><tr>{[t("name"), t("company"), t("email"), t("source"), t("status"), ""].map((h, i) => <th key={i} className="px-4 py-3 text-start font-medium">{h}</th>)}</tr></thead>
          <tbody>
            {data?.items.map(l => (
              <tr key={l.id} className="border-t border-slate-100 hover:bg-slate-50/70 dark:border-white/5 dark:hover:bg-white/[0.03]">
                <td className="px-4 py-3"><div className="flex items-center gap-3"><Avatar l={l} /><span className="font-medium">{l.firstName} {l.lastName}</span></div></td><td className="px-4 py-3">{l.companyName}</td>
                <td className="px-4 py-3" dir="ltr">{l.email}</td><td className="px-4 py-3">{tr(t, "src", l.source)}</td><td className="px-4 py-3">{statusSel(l)}</td>
                <td className="px-4 py-3 text-end">{l.status === "Qualified" && <button className="btn-ghost" disabled={convert.isPending} onClick={() => convert.mutate(l)}>{t("convert")}</button>}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data && data.items.length === 0 && <EmptyState text={q || status ? t("noResults") : undefined} />}
      <div className="flex items-center justify-center gap-3">
        <button className="btn-ghost" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>‹</button><span className="tabular text-sm">{page} / {pages}</span>
        <button className="btn-ghost" disabled={page >= pages} onClick={() => setPage(p => p + 1)}>›</button>
      </div>

      <Sheet open={!!pendingUnq} onClose={() => { setPendingUnq(null); setUnqReason(""); }} title={t("unqualifiedReason")}>
        <form className="grid gap-3" onSubmit={e => {
          e.preventDefault();
          if (!pendingUnq || !unqReason.trim()) return;
          setLeadStatus.mutate({ id: pendingUnq.id, status: "Unqualified", unqualifiedReason: unqReason.trim() });
          setPendingUnq(null); setUnqReason("");
        }}>
          <textarea className="input h-24 py-2" required aria-label={t("unqualifiedReason")} value={unqReason} onChange={e => setUnqReason(e.target.value)} maxLength={300} />
          <button className="btn-primary" disabled={!unqReason.trim() || setLeadStatus.isPending}>{t("confirm")}</button>
        </form>
      </Sheet>

      <Sheet open={open} onClose={() => setOpen(false)} title={t("newLead")}>
        <form onSubmit={submit} className="grid gap-3 sm:grid-cols-2">
          <input className="input" required aria-label={t("firstName")} placeholder={t("firstName")} value={f.firstName} onChange={e => setF({ ...f, firstName: e.target.value })} />
          <input className="input" required aria-label={t("lastName")} placeholder={t("lastName")} value={f.lastName} onChange={e => setF({ ...f, lastName: e.target.value })} />
          <input className="input" type="email" dir="ltr" aria-label={t("email")} placeholder={t("email")} value={f.email} onChange={e => setF({ ...f, email: e.target.value })} />
          <input className="input" type="tel" dir="ltr" aria-label={t("phone")} placeholder={t("phone")} value={f.phone} onChange={e => setF({ ...f, phone: e.target.value })} />
          <input className="input" aria-label={t("company")} placeholder={t("company")} value={f.companyName} onChange={e => setF({ ...f, companyName: e.target.value })} />
          <select className="input" aria-label={t("source")} value={f.source} onChange={e => setF({ ...f, source: e.target.value })}>{SOURCES.map(s => <option key={s} value={s}>{tr(t, "src", s)}</option>)}</select>
          <button className="btn-primary sm:col-span-2" disabled={create.isPending}>{t("save")}</button>
        </form>
      </Sheet>
    </div>
  );
}
