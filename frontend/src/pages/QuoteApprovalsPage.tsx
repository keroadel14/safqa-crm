import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { Pager } from "../components/Pager";
import { EmptyState, ErrorState } from "../components/QueryState";
import { Sheet } from "../components/Sheet";
import { api, problem } from "../lib/api";
import { useAuth } from "../lib/auth";
import { fmtDateTime, money } from "../lib/cn";

interface Row { id: string; number: string; dealName: string; total: number; currency: string; createdAt: string; maxDiscountPct: number; ownerName?: string; isMine: boolean }
interface Page { items: Row[]; total: number; page: number; pageSize: number }
const PAGE_SIZE = 15;

export default function QuoteApprovalsPage() {
  const { t, i18n } = useTranslation(); const { user } = useAuth(); const qc = useQueryClient();
  const [page, setPage] = useState(1); const [rejecting, setRejecting] = useState<Row | null>(null); const [reason, setReason] = useState("");
  const { data, isError, error, refetch } = useQuery({ queryKey: ["quotes", "pending", page], queryFn: async () => (await api.get<Page>("/quotes", { params: { status: "PendingApproval", page, pageSize: PAGE_SIZE } })).data });
  const done = (msg: string) => { toast.success(msg); setRejecting(null); setReason(""); void qc.invalidateQueries({ queryKey: ["quotes"] }); };
  const approve = useMutation({ mutationFn: (id: string) => api.post(`/quotes/${id}/approve`), onSuccess: () => done(t("approvedMsg")), onError: e => toast.error(problem(e)) });
  const reject = useMutation({ mutationFn: () => api.post(`/quotes/${rejecting!.id}/reject`, { reason: reason.trim() }), onSuccess: () => done(t("rejectedMsg")), onError: e => toast.error(problem(e)) });
  const submit = (e: FormEvent) => { e.preventDefault(); if (reason.trim() && !reject.isPending) reject.mutate(); };
  // an administrator may decide on any quote; everybody else may not decide on their own (the server enforces this too)
  const blocked = (r: Row) => r.isMine && user?.role !== "Admin";

  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold md:text-2xl">{t("approvals")}</h1>
      {isError && <ErrorState error={error} onRetry={() => void refetch()} />}
      {!isError && !data && <div className="h-32 animate-pulse rounded-2xl bg-slate-200 dark:bg-white/5" />}
      {data && data.items.length === 0 && <EmptyState text={t("noPending")} />}
      {data && data.items.length > 0 && (
        <ul className="grid gap-3 lg:grid-cols-2">
          {data.items.map(r => (
            <li key={r.id} className="card space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0"><div className="font-mono text-xs text-slate-500" dir="ltr">{r.number}</div><div className="truncate text-lg font-semibold">{r.dealName}</div></div>
                <div className="tabular text-lg font-bold text-primary dark:text-brand">{money(r.total, r.currency, i18n.language)}</div>
              </div>
              <dl className="grid grid-cols-2 gap-2 text-sm text-slate-600 dark:text-slate-300">
                <div><dt className="text-xs text-slate-500">{t("requestedBy")}</dt><dd>{r.ownerName ?? "—"}</dd></div>
                <div><dt className="text-xs text-slate-500">{t("maxDiscount")}</dt><dd className="tabular font-semibold text-amber-700 dark:text-amber-300">{r.maxDiscountPct}%</dd></div>
                <div className="col-span-2 text-xs text-slate-500 tabular">{fmtDateTime(r.createdAt, i18n.language)}</div>
              </dl>
              {blocked(r) && <p className="text-xs text-slate-500">{t("ownQuoteNote")}</p>}
              <div className="flex gap-2">
                <button className="btn-primary flex-1" disabled={blocked(r) || approve.isPending} onClick={() => approve.mutate(r.id)}><Check size={18} aria-hidden />{t("approve")}</button>
                <button className="btn-ghost flex-1" disabled={blocked(r)} onClick={() => setRejecting(r)}><X size={18} aria-hidden />{t("reject")}</button>
              </div>
            </li>
          ))}
        </ul>
      )}
      {data && <Pager page={page} total={data.total} pageSize={PAGE_SIZE} onPage={setPage} />}

      <Sheet open={!!rejecting} onClose={() => setRejecting(null)} title={`${t("reject")} ${rejecting?.number ?? ""}`}>
        <form className="grid gap-3" onSubmit={submit}>
          <label className="block text-sm">{t("rejectReason")}<textarea className="input mt-1 h-28 py-2" required maxLength={500} value={reason} onChange={e => setReason(e.target.value)} /></label>
          <button className="btn-primary" disabled={!reason.trim() || reject.isPending}>{t("confirmReject")}</button>
        </form>
      </Sheet>
    </div>
  );
}
