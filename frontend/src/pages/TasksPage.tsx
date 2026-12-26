import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Circle, Plus, RotateCcw, XCircle } from "lucide-react";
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

export interface TaskRow { id: string; title: string; dueAt: string; state: "Open" | "Done" | "Cancelled"; overdue: boolean; dealName?: string; leadName?: string }
interface Page { items: TaskRow[]; total: number; page: number; pageSize: number }
const TABS: { key: string; state?: string }[] = [{ key: "Open", state: "Open" }, { key: "Done", state: "Done" }, { key: "Cancelled", state: "Cancelled" }, { key: "all" }];
const PAGE_SIZE = 20;
const localInput = (d: Date) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

export default function TasksPage() {
  const { t, i18n } = useTranslation(); const qc = useQueryClient();
  const [tab, setTab] = useState("Open"); const [page, setPage] = useState(1);
  const [open, setOpen] = useState(false);
  const [title, setTitle] = useState(""); const [due, setDue] = useState(() => localInput(new Date(Date.now() + 864e5))); const [link, setLink] = useState<Link>({});
  const state = TABS.find(x => x.key === tab)?.state;
  const { data, isError, error, refetch } = useQuery({ queryKey: ["tasks", tab, page], queryFn: async () => (await api.get<Page>("/tasks", { params: { state, page, pageSize: PAGE_SIZE } })).data });
  const refresh = () => { void qc.invalidateQueries({ queryKey: ["tasks"] }); void qc.invalidateQueries({ queryKey: ["dashboard"] }); };
  const create = useMutation({
    mutationFn: () => api.post("/tasks", { title: title.trim(), dueAt: new Date(due).toISOString(), ...link }),
    onSuccess: () => { toast.success(t("created")); setOpen(false); setTitle(""); setLink({}); refresh(); },
    onError: e => toast.error(problem(e)),
  });
  const setState = useMutation({
    mutationFn: ({ id, s }: { id: string; s: string }) => api.put(`/tasks/${id}/state`, { state: s }),
    onSuccess: refresh, onError: e => toast.error(problem(e)),
  });
  const submit = (e: FormEvent) => { e.preventDefault(); if (title.trim() && due && !create.isPending) create.mutate(); };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h1 className="text-xl font-semibold md:text-2xl">{t("tasks")}</h1>
        <button className="btn-primary" onClick={() => setOpen(true)}><Plus size={18} aria-hidden />{t("newTask")}</button>
      </div>
      <div role="tablist" className="flex gap-2 overflow-x-auto pb-1">
        {TABS.map(x => (
          <button key={x.key} role="tab" aria-selected={tab === x.key} onClick={() => { setTab(x.key); setPage(1); }}
            className={cn("shrink-0 rounded-xl px-3.5 py-2 text-sm", tab === x.key ? "bg-brand-soft font-semibold text-navy dark:bg-brand/20 dark:text-white" : "text-slate-600 hover:bg-white dark:text-slate-300 dark:hover:bg-white/5")}>
            {x.state ? tr(t, "ts", x.state) : t("all")}
          </button>
        ))}
      </div>
      {isError && <ErrorState error={error} onRetry={() => void refetch()} />}
      {!isError && !data && <div className="h-32 animate-pulse rounded-2xl bg-slate-200 dark:bg-white/5" />}
      {data && data.items.length === 0 && <EmptyState text={t("noTasks")} />}
      {data && data.items.length > 0 && (
        <ul className="card divide-y divide-slate-100 p-0 dark:divide-white/5">
          {data.items.map(k => (
            <li key={k.id} className="flex items-center gap-3 p-3 sm:p-4">
              <button aria-label={k.state === "Open" ? t("markDone") : t("reopen")} disabled={setState.isPending}
                onClick={() => setState.mutate({ id: k.id, s: k.state === "Open" ? "Done" : "Open" })} className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-slate-400 hover:text-primary">
                {k.state === "Done" ? <CheckCircle2 className="text-emerald-500" /> : k.state === "Cancelled" ? <XCircle /> : <Circle />}
              </button>
              <div className="min-w-0 flex-1">
                <div className={cn("truncate font-medium", k.state !== "Open" && "text-slate-500 line-through")}>{k.title}</div>
                <div className="flex flex-wrap items-center gap-x-3 text-xs text-slate-500">
                  <span className={cn("tabular", k.overdue && "font-semibold text-red-600 dark:text-red-400")}>{fmtDateTime(k.dueAt, i18n.language)}</span>
                  {k.overdue && <span className="pill bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300">{t("overdueLabel")}</span>}
                  {k.leadName && <span>{k.leadName}</span>}{k.dealName && <span>{k.dealName}</span>}
                </div>
              </div>
              {k.state === "Open" && <button className="btn-ghost px-3" aria-label={t("cancelTask")} title={t("cancelTask")} disabled={setState.isPending} onClick={() => setState.mutate({ id: k.id, s: "Cancelled" })}><XCircle size={18} /></button>}
              {k.state !== "Open" && <button className="btn-ghost px-3" aria-label={t("reopen")} title={t("reopen")} disabled={setState.isPending} onClick={() => setState.mutate({ id: k.id, s: "Open" })}><RotateCcw size={18} /></button>}
            </li>
          ))}
        </ul>
      )}
      {data && <Pager page={page} total={data.total} pageSize={PAGE_SIZE} onPage={setPage} />}

      <Sheet open={open} onClose={() => setOpen(false)} title={t("newTask")}>
        <form className="grid gap-3" onSubmit={submit}>
          <label className="block text-sm">{t("taskTitle")}<input className="input mt-1" required maxLength={200} value={title} onChange={e => setTitle(e.target.value)} /></label>
          <label className="block text-sm">{t("dueAt")}<input className="input mt-1" type="datetime-local" required value={due} onChange={e => setDue(e.target.value)} dir="ltr" /></label>
          <LinkPicker value={link} onChange={setLink} />
          <button className="btn-primary" disabled={!title.trim() || !due || create.isPending}>{t("add")}</button>
        </form>
      </Sheet>
    </div>
  );
}
