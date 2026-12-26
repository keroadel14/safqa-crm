import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CalendarClock, Mail, MessageCircle, Phone, Plus, StickyNote, type LucideIcon } from "lucide-react";
import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { LinkPicker, type Link } from "../components/LinkPicker";
import { Pager } from "../components/Pager";
import { EmptyState, ErrorState } from "../components/QueryState";
import { Sheet } from "../components/Sheet";
import { tr } from "../i18n";
import { api, problem } from "../lib/api";
import { cn, fmtDateTime } from "../lib/cn";

export interface ActivityRow { id: string; type: string; subject: string; occurredAt: string; dealName?: string; leadName?: string }
interface Page { items: ActivityRow[]; total: number; page: number; pageSize: number }
export const TYPE_ICON: Record<string, LucideIcon> = { Call: Phone, Meeting: CalendarClock, Email: Mail, WhatsApp: MessageCircle, Note: StickyNote };
const TYPES = ["Call", "Meeting", "Email", "WhatsApp", "Note"];
const PAGE_SIZE = 20;
const localInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

export default function ActivitiesPage() {
  const { t, i18n } = useTranslation(); const qc = useQueryClient();
  const [type, setType] = useState(""); const [page, setPage] = useState(1); const [open, setOpen] = useState(false);
  const [form, setForm] = useState({ type: "Call", subject: "", at: localInput(new Date()) }); const [link, setLink] = useState<Link>({});
  const { data, isError, error, refetch } = useQuery({ queryKey: ["activities", type, page], queryFn: async () => (await api.get<Page>("/activities", { params: { type: type || undefined, page, pageSize: PAGE_SIZE } })).data });
  const create = useMutation({
    mutationFn: () => api.post("/activities", { type: form.type, subject: form.subject.trim(), occurredAt: new Date(form.at).toISOString(), ...link }),
    onSuccess: () => {
      toast.success(t("created")); setOpen(false); setForm(f => ({ ...f, subject: "" })); setLink({});
      for (const k of ["activities", "dashboard", "leads"]) void qc.invalidateQueries({ queryKey: [k] });
    },
    onError: e => toast.error(problem(e)),
  });
  const submit = (e: FormEvent) => { e.preventDefault(); if (form.subject.trim() && !create.isPending) create.mutate(); };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold md:text-2xl">{t("activities")}</h1>
        <button className="btn-primary" onClick={() => setOpen(true)}><Plus size={18} aria-hidden />{t("logActivity")}</button>
      </div>
      <div role="tablist" className="flex gap-2 overflow-x-auto pb-1">
        {["", ...TYPES].map(x => (
          <button key={x || "all"} role="tab" aria-selected={type === x} onClick={() => { setType(x); setPage(1); }}
            className={cn("shrink-0 rounded-xl px-3.5 py-2 text-sm", type === x ? "bg-brand-soft font-semibold text-navy dark:bg-brand/20 dark:text-white" : "text-slate-600 hover:bg-white dark:text-slate-300 dark:hover:bg-white/5")}>
            {x ? tr(t, "at", x) : t("all")}
          </button>
        ))}
      </div>
      {isError && <ErrorState error={error} onRetry={() => void refetch()} />}
      {!isError && !data && <div className="h-32 animate-pulse rounded-2xl bg-slate-200 dark:bg-white/5" />}
      {data && data.items.length === 0 && <EmptyState text={t("noActivities")} />}
      {data && data.items.length > 0 && (
        <ul className="card divide-y divide-slate-100 p-0 dark:divide-white/5">
          {data.items.map(a => {
            const Icon = TYPE_ICON[a.type] ?? StickyNote;
            return (
              <li key={a.id} className="flex items-start gap-3 p-3 sm:p-4">
                <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand-soft text-primary dark:bg-brand/20 dark:text-brand"><Icon size={18} aria-hidden /></span>
                <div className="min-w-0 flex-1">
                  <div className="font-medium">{a.subject}</div>
                  <div className="flex flex-wrap gap-x-3 text-xs text-slate-500"><span>{tr(t, "at", a.type)}</span><span className="tabular">{fmtDateTime(a.occurredAt, i18n.language)}</span>{a.leadName && <span>{a.leadName}</span>}{a.dealName && <span>{a.dealName}</span>}</div>
                </div>
              </li>
            );
          })}
        </ul>
      )}
      {data && <Pager page={page} total={data.total} pageSize={PAGE_SIZE} onPage={setPage} />}

      <Sheet open={open} onClose={() => setOpen(false)} title={t("logActivity")}>
        <form className="grid gap-3" onSubmit={submit}>
          <label className="block text-sm">{t("activityType")}
            <select className="input mt-1" value={form.type} onChange={e => setForm({ ...form, type: e.target.value })}>{TYPES.map(x => <option key={x} value={x}>{tr(t, "at", x)}</option>)}</select>
          </label>
          <label className="block text-sm">{t("subject")}<input className="input mt-1" required maxLength={300} value={form.subject} onChange={e => setForm({ ...form, subject: e.target.value })} /></label>
          <label className="block text-sm">{t("occurredAt")}<input className="input mt-1" type="datetime-local" required value={form.at} onChange={e => setForm({ ...form, at: e.target.value })} dir="ltr" /></label>
          <LinkPicker value={link} onChange={setLink} />
          <button className="btn-primary" disabled={!form.subject.trim() || create.isPending}>{t("add")}</button>
        </form>
      </Sheet>
    </div>
  );
}
