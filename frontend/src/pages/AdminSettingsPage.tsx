import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, Pencil, Plus } from "lucide-react";
import { useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { toast } from "sonner";
import { ErrorState } from "../components/QueryState";
import { Sheet } from "../components/Sheet";
import { tr } from "../i18n";
import { api, problem } from "../lib/api";
import { cn, fmtDateTime } from "../lib/cn";

interface UserRow { id: string; email: string; fullName: string; role: string; teamId?: string; isActive: boolean; discountLimitPct: number }
interface Team { id: string; name: string; managerId?: string | null }
interface Rule { id: string; source?: string | null; teamId?: string | null; strategy: string }
const SOURCES = ["Website", "Referral", "Exhibition", "Social", "ColdCall", "Partner", "Other"];
interface Stage { id: string; name: string; nameAr: string; position: number; kind: string; defaultProbability: number }
interface Audit { id: number; entityType: string; action: string; at: string; oldValues?: string; newValues?: string }
const TABS = ["users", "teams", "routing", "stages", "audit"] as const;
const Table = ({ head, children }: { head: string[]; children: ReactNode }) => (
  <div className="card overflow-x-auto p-0"><table className="w-full min-w-[32rem] text-sm"><thead className="bg-slate-50 text-slate-600 dark:bg-white/5 dark:text-slate-300"><tr>{head.map(h => <th key={h} className="px-4 py-3 text-start font-medium">{h}</th>)}</tr></thead><tbody className="[&>tr]:border-t [&>tr]:border-slate-200 dark:[&>tr]:border-slate-800 [&_td]:px-4 [&_td]:py-3">{children}</tbody></table></div>
);

function Users() {
  const { t } = useTranslation(); const qc = useQueryClient(); const [open, setOpen] = useState(false);
  const { data = [], isError, error, refetch } = useQuery({ queryKey: ["a-users"], queryFn: async () => (await api.get<UserRow[]>("/admin/users")).data });
  const [f, setF] = useState({ email: "", password: "", fullName: "", role: "Rep", discountLimitPct: 10 });
  const create = useMutation({ mutationFn: () => api.post("/admin/users", f), onSuccess: () => { toast.success(t("created")); setOpen(false); void qc.invalidateQueries({ queryKey: ["a-users"] }); }, onError: e => toast.error(problem(e)) });
  const toggle = useMutation({
    mutationFn: (u: UserRow) => api.put(`/admin/users/${u.id}`, { fullName: u.fullName, role: u.role, teamId: u.teamId ?? null, isActive: !u.isActive, discountLimitPct: u.discountLimitPct }),
    onSuccess: () => void qc.invalidateQueries({ queryKey: ["a-users"] }), onError: e => toast.error(problem(e)),
  });
  return (
    <div className="space-y-3">
      <button className="btn-primary" onClick={() => setOpen(true)}>{t("add")}</button>
      {isError && <ErrorState error={error} onRetry={() => void refetch()} />}
      <Table head={[t("name"), t("email"), t("role"), t("active")]}>
        {data.map(u => <tr key={u.id}><td>{u.fullName}</td><td dir="ltr">{u.email}</td><td>{tr(t, "role", u.role)}</td><td><input type="checkbox" className="h-5 w-5" checked={u.isActive} disabled={toggle.isPending} onChange={() => toggle.mutate(u)} aria-label={t("active")} /></td></tr>)}
      </Table>
      <Sheet open={open} onClose={() => setOpen(false)} title={t("users")}>
        <form className="grid gap-3" onSubmit={e => { e.preventDefault(); create.mutate(); }}>
          <input className="input" required aria-label={t("name")} placeholder={t("name")} value={f.fullName} onChange={e => setF({ ...f, fullName: e.target.value })} />
          <input className="input" required type="email" dir="ltr" aria-label={t("email")} placeholder={t("email")} value={f.email} onChange={e => setF({ ...f, email: e.target.value })} />
          <input className="input" required type="password" dir="ltr" autoComplete="new-password" minLength={8} aria-label={t("password")} placeholder={t("password")} value={f.password} onChange={e => setF({ ...f, password: e.target.value })} />
          <select className="input" aria-label={t("role")} value={f.role} onChange={e => setF({ ...f, role: e.target.value })}>{["Rep", "Manager", "Admin"].map(r => <option key={r} value={r}>{tr(t, "role", r)}</option>)}</select>
          <input className="input" type="number" min={0} max={100} aria-label={t("discountLimit")} value={f.discountLimitPct} onChange={e => setF({ ...f, discountLimitPct: +e.target.value })} />
          <button className="btn-primary" disabled={create.isPending}>{t("save")}</button>
        </form>
      </Sheet>
    </div>
  );
}

function Teams() {
  const { t } = useTranslation(); const qc = useQueryClient(); const [name, setName] = useState("");
  const [edit, setEdit] = useState<Team | null>(null); const [en, setEn] = useState(""); const [em, setEm] = useState("");
  const { data = [], isError, error, refetch } = useQuery({ queryKey: ["a-teams"], queryFn: async () => (await api.get<Team[]>("/admin/teams")).data });
  const users = useQuery({ queryKey: ["a-users"], queryFn: async () => (await api.get<UserRow[]>("/admin/users")).data });
  const inv = () => void qc.invalidateQueries({ queryKey: ["a-teams"] });
  const add = useMutation({ mutationFn: () => api.post("/admin/teams", { name, managerId: null }), onSuccess: () => { setName(""); inv(); }, onError: e => toast.error(problem(e)) });
  const del = useMutation({ mutationFn: (id: string) => api.delete(`/admin/teams/${id}`), onSuccess: inv, onError: e => toast.error(problem(e)) });
  const save = useMutation({ mutationFn: () => api.put(`/admin/teams/${edit!.id}`, { name: en.trim(), managerId: em || null }), onSuccess: () => { toast.success(t("saved")); setEdit(null); inv(); }, onError: e => toast.error(problem(e)) });
  const managers = (users.data ?? []).filter(u => u.isActive && u.role !== "Rep");
  const mgrName = (id?: string | null) => users.data?.find(u => u.id === id)?.fullName ?? "—";
  const open = (x: Team) => { setEdit(x); setEn(x.name); setEm(x.managerId ?? ""); };
  return (
    <div className="space-y-3">
      <form className="flex gap-2" onSubmit={e => { e.preventDefault(); if (name.trim()) add.mutate(); }}><input className="input" aria-label={t("name")} placeholder={t("name")} value={name} onChange={e => setName(e.target.value)} /><button className="btn-primary" disabled={add.isPending}>{t("add")}</button></form>
      {isError && <ErrorState error={error} onRetry={() => void refetch()} />}
      <Table head={[t("name"), t("manager"), ""]}>{data.map(x => <tr key={x.id}><td className="px-4 py-3">{x.name}</td><td className="px-4 py-3">{mgrName(x.managerId)}</td><td className="px-4 py-2 text-end whitespace-nowrap">
        <button className="btn-ghost px-3" aria-label={`${t("edit")} ${x.name}`} onClick={() => open(x)}><Pencil size={16} /></button>
        <button className="btn-ghost px-3" aria-label={t("remove")} disabled={del.isPending} onClick={() => { if (window.confirm(t("confirmDelete"))) del.mutate(x.id); }}>✕</button></td></tr>)}</Table>
      <Sheet open={!!edit} onClose={() => setEdit(null)} title={t("editTeam")}>
        <form className="grid gap-3" onSubmit={e => { e.preventDefault(); if (en.trim() && !save.isPending) save.mutate(); }}>
          <label className="block text-sm">{t("name")}<input className="input mt-1" required maxLength={80} value={en} onChange={e => setEn(e.target.value)} /></label>
          <label className="block text-sm">{t("manager")}<select className="input mt-1" value={em} onChange={e => setEm(e.target.value)}><option value="">{t("noManager")}</option>{managers.map(u => <option key={u.id} value={u.id}>{u.fullName}</option>)}</select></label>
          <button className="btn-primary" disabled={!en.trim() || save.isPending}>{t("save")}</button>
        </form>
      </Sheet>
    </div>
  );
}

/** Lead routing rules: the most specific rule wins (source+team > source > catch-all); round robin spreads leads over active reps. */
function RoutingRules() {
  const { t } = useTranslation(); const qc = useQueryClient();
  const [open, setOpen] = useState(false); const [f, setF] = useState({ source: "", teamId: "", strategy: "RoundRobin" });
  const rules = useQuery({ queryKey: ["a-rules"], queryFn: async () => (await api.get<Rule[]>("/admin/routing-rules")).data });
  const teams = useQuery({ queryKey: ["a-teams"], queryFn: async () => (await api.get<Team[]>("/admin/teams")).data });
  const inv = () => void qc.invalidateQueries({ queryKey: ["a-rules"] });
  const add = useMutation({ mutationFn: () => api.post("/admin/routing-rules", { source: f.source || null, teamId: f.teamId || null, strategy: f.strategy }), onSuccess: () => { toast.success(t("created")); setOpen(false); inv(); }, onError: e => toast.error(problem(e)) });
  const del = useMutation({ mutationFn: (id: string) => api.delete(`/admin/routing-rules/${id}`), onSuccess: inv, onError: e => toast.error(problem(e)) });
  const teamName = (id?: string | null) => id ? teams.data?.find(x => x.id === id)?.name ?? "—" : t("anyTeam");
  return (
    <div className="space-y-3">
      <button className="btn-primary" onClick={() => setOpen(true)}><Plus size={18} aria-hidden />{t("newRule")}</button>
      {rules.isError && <ErrorState error={rules.error} onRetry={() => void rules.refetch()} />}
      <Table head={[t("source"), t("team"), t("strategy"), ""]}>{(rules.data ?? []).map(r => <tr key={r.id}>
        <td className="px-4 py-3">{r.source ? tr(t, "src", r.source) : t("anySource")}</td><td className="px-4 py-3">{teamName(r.teamId)}</td><td className="px-4 py-3">{tr(t, "strat", r.strategy)}</td>
        <td className="px-4 py-2 text-end"><button className="btn-ghost px-3" aria-label={t("remove")} disabled={del.isPending} onClick={() => { if (window.confirm(t("confirmDelete"))) del.mutate(r.id); }}>✕</button></td></tr>)}</Table>
      <Sheet open={open} onClose={() => setOpen(false)} title={t("newRule")}>
        <form className="grid gap-3" onSubmit={e => { e.preventDefault(); if (!add.isPending) add.mutate(); }}>
          <label className="block text-sm">{t("source")}<select className="input mt-1" value={f.source} onChange={e => setF({ ...f, source: e.target.value })}><option value="">{t("anySource")}</option>{SOURCES.map(s => <option key={s} value={s}>{tr(t, "src", s)}</option>)}</select></label>
          <label className="block text-sm">{t("team")}<select className="input mt-1" value={f.teamId} onChange={e => setF({ ...f, teamId: e.target.value })}><option value="">{t("anyTeam")}</option>{(teams.data ?? []).map(x => <option key={x.id} value={x.id}>{x.name}</option>)}</select></label>
          <label className="block text-sm">{t("strategy")}<select className="input mt-1" value={f.strategy} onChange={e => setF({ ...f, strategy: e.target.value })}>{["RoundRobin", "Manual"].map(s => <option key={s} value={s}>{tr(t, "strat", s)}</option>)}</select></label>
          <button className="btn-primary" disabled={add.isPending}>{t("add")}</button>
        </form>
      </Sheet>
    </div>
  );
}

function Stages() {
  const { t, i18n } = useTranslation(); const qc = useQueryClient();
  const { data = [], isError, error, refetch } = useQuery({ queryKey: ["a-stages"], queryFn: async () => (await api.get<Stage[]>("/admin/stages")).data });
  const [n, setN] = useState({ name: "", nameAr: "", p: 30 });
  const inv = () => { void qc.invalidateQueries({ queryKey: ["a-stages"] }); void qc.invalidateQueries({ queryKey: ["board"] }); };
  const reorder = useMutation({ mutationFn: (ids: string[]) => api.put("/admin/stages/reorder", { stageIds: ids }), onSuccess: inv, onError: e => toast.error(problem(e)) });
  const add = useMutation({ mutationFn: () => api.post("/admin/stages", { name: n.name, nameAr: n.nameAr, defaultProbability: n.p, kind: "Open", isActive: true }), onSuccess: () => { setN({ name: "", nameAr: "", p: 30 }); inv(); }, onError: e => toast.error(problem(e)) });
  const prob = useMutation({ mutationFn: (s: Stage) => api.put(`/admin/stages/${s.id}`, { name: s.name, nameAr: s.nameAr, defaultProbability: s.defaultProbability, kind: s.kind, isActive: true }), onSuccess: inv, onError: e => toast.error(problem(e)) });
  const move = (i: number, d: number) => { const ids = data.map(s => s.id); [ids[i], ids[i + d]] = [ids[i + d], ids[i]]; reorder.mutate(ids); };
  return (
    <div className="space-y-3">
      <form className="grid gap-2 sm:grid-cols-[1fr_1fr_6rem_auto]" onSubmit={e => { e.preventDefault(); add.mutate(); }}>
        <input className="input" required aria-label={t("nameEn")} placeholder={t("nameEn")} value={n.name} onChange={e => setN({ ...n, name: e.target.value })} />
        <input className="input" required aria-label={t("nameAr")} placeholder={t("nameAr")} value={n.nameAr} onChange={e => setN({ ...n, nameAr: e.target.value })} />
        <input className="input" type="number" min={0} max={100} aria-label="%" value={n.p} onChange={e => setN({ ...n, p: +e.target.value })} /><button className="btn-primary" disabled={add.isPending}>{t("add")}</button>
      </form>
      {isError && <ErrorState error={error} onRetry={() => void refetch()} />}
      <ul className="space-y-2">
        {data.map((s, i) => (
          <li key={s.id} className="card flex items-center gap-2 p-3">
            <span className="tabular w-6 text-slate-500">{s.position}</span><span className="min-w-0 flex-1 truncate">{i18n.language === "ar" ? s.nameAr : s.name} <span className="text-xs text-slate-500">({s.kind})</span></span>
            <input className="input w-20" type="number" min={0} max={100} defaultValue={s.defaultProbability} aria-label="%" onBlur={e => { const v = +e.target.value; if (v !== s.defaultProbability) prob.mutate({ ...s, defaultProbability: v }); }} />
            <button className="btn-ghost px-3" disabled={i === 0} onClick={() => move(i, -1)} aria-label={t("up")}><ArrowUp size={16} /></button>
            <button className="btn-ghost px-3" disabled={i === data.length - 1} onClick={() => move(i, 1)} aria-label={t("down")}><ArrowDown size={16} /></button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function AuditLog() {
  const { t, i18n } = useTranslation(); const [page, setPage] = useState(1);
  const { data, isError, error, refetch } = useQuery({ queryKey: ["a-audit", page], queryFn: async () => (await api.get<{ items: Audit[]; total: number; pageSize: number }>("/admin/audit-logs", { params: { page } })).data });
  const pages = data ? Math.max(1, Math.ceil(data.total / data.pageSize)) : 1;
  return (
    <div className="space-y-3">
      {isError && <ErrorState error={error} onRetry={() => void refetch()} />}
      <Table head={[t("colAt"), t("colEntity"), t("colAction"), t("colChanges")]}>
        {data?.items.map(a => <tr key={a.id}><td className="whitespace-nowrap tabular">{fmtDateTime(a.at, i18n.language)}</td><td>{a.entityType}</td><td>{a.action}</td><td className="max-w-xs truncate font-mono text-xs" dir="ltr" title={a.newValues}>{a.newValues ?? a.oldValues}</td></tr>)}
      </Table>
      <div className="flex items-center justify-center gap-3"><button className="btn-ghost" disabled={page <= 1} onClick={() => setPage(p => p - 1)}>‹</button><span className="tabular text-sm">{page} / {pages}</span><button className="btn-ghost" disabled={page >= pages} onClick={() => setPage(p => p + 1)}>›</button></div>
      <span className="sr-only">{t("audit")}</span>
    </div>
  );
}

export default function AdminSettingsPage() {
  const { t } = useTranslation(); const [tab, setTab] = useState<(typeof TABS)[number]>("users");
  return (
    <div className="space-y-4">
      <h1 className="text-xl font-semibold md:text-2xl">{t("settings")}</h1>
      <div role="tablist" className="-mx-3 flex gap-2 overflow-x-auto px-3 sm:mx-0 sm:px-0">
        {TABS.map(k => <button key={k} role="tab" aria-selected={tab === k} onClick={() => setTab(k)} className={cn("min-h-[44px] shrink-0 rounded-full border px-4 text-sm md:min-h-10", tab === k ? "border-primary bg-primary text-white" : "border-slate-300 dark:border-slate-700")}>{t(k)}</button>)}
      </div>
      {tab === "users" && <Users />}{tab === "teams" && <Teams />}{tab === "routing" && <RoutingRules />}{tab === "stages" && <Stages />}{tab === "audit" && <AuditLog />}
    </div>
  );
}
