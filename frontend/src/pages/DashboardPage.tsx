import { useQuery } from "@tanstack/react-query";
import { AlertTriangle, ArrowDownRight, ArrowUpRight, CalendarClock, Clock, Handshake, Target, TrendingUp, UserPlus, Users, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { AreaChart, Donut, Sparkline } from "../components/Charts";
import { ErrorState } from "../components/QueryState";
import type { Deal, Stage } from "../features/deals/DealsBoard";
import { tr } from "../i18n";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { cn, fmtDateTime, money, moneyCompact } from "../lib/cn";
import { TYPE_ICON, type ActivityRow } from "./ActivitiesPage";
import type { TaskRow } from "./TasksPage";

interface Dash { overdueTasks: number; meetingsToday: number; uncontactedLeads: number; uncontactedBreached: number; stalledDeals: number; weightedForecast: number; openPipeline: number; currency: string; forecast: { month: string; weighted: number; total: number }[] }
interface Metric { total: number; current: number; previous: number; changePct: number | null; trend: number[] }
interface Overview { leads: Metric; deals: Metric; revenue: Metric; conversion: Metric; leadSources: { source: string; count: number }[]; currency: string }
interface Board { stages: Stage[]; deals: Deal[] }
interface Page<T> { items: T[]; total: number }
const PALETTE = ["#16B4C4", "#2E7FA8", "#1A3562", "#6FD6DE", "#5B8DB8", "#0E7A92", "#8FA7C4", "#3FC9D0"];

/** "2027-03" -> "Mar 27" / Arabic equivalent (Gregorian calendar). */
const monthLabel = (ym: string, lang: string) => new Intl.DateTimeFormat(lang === "ar" ? "ar-SA-u-ca-gregory" : "en-GB", { month: "short", year: "2-digit", timeZone: "UTC" }).format(new Date(`${ym}-01T00:00:00Z`));

/** Period-over-period change badge. null = nothing to compare against (never shown as 0). */
export function Delta({ pct, unit = "%", title }: { pct: number | null | undefined; unit?: string; title?: string }) {
  if (pct === null || pct === undefined) return <span className="text-xs text-slate-400" title={title}>—</span>;
  const up = pct >= 0;
  return (
    <span title={title} className={cn("inline-flex items-center gap-0.5 text-xs font-semibold", up ? "text-emerald-600 dark:text-emerald-400" : "text-red-600 dark:text-red-400")}>
      {up ? <ArrowUpRight size={14} aria-hidden /> : <ArrowDownRight size={14} aria-hidden />}<span className="tabular" dir="ltr">{Math.abs(pct)}{unit}</span>
      <span className="sr-only">{up ? "up" : "down"}</span>
    </span>
  );
}

function Kpi({ icon: Icon, tint, label, value, delta, spark, sub }: { icon: LucideIcon; tint: string; label: string; value: ReactNode; delta?: ReactNode; spark?: number[]; sub?: string }) {
  return (
    <div className="card flex items-center gap-3">
      <span className={cn("grid h-12 w-12 shrink-0 place-items-center rounded-full", tint)}><Icon size={22} aria-hidden /></span>
      <div className="min-w-0 flex-1">
        <div className="truncate text-sm text-slate-500 dark:text-slate-400">{label}</div>
        <div className="tabular truncate text-2xl font-bold text-navy dark:text-white">{value}</div>
        <div className="flex items-center gap-2">{delta}{sub && <span className="truncate text-xs text-slate-500">{sub}</span>}</div>
      </div>
      {spark && <Sparkline values={spark} className="hidden 2xl:block" />}
    </div>
  );
}

const Panel = ({ title, to, children }: { title: string; to?: string; children: ReactNode }) => {
  const { t } = useTranslation();
  return (
    <section className="card">
      <div className="mb-3 flex items-center justify-between"><h2 className="font-semibold text-navy dark:text-white">{title}</h2>{to && <Link to={to} className="text-sm text-primary hover:underline dark:text-brand">{t("viewAll")}</Link>}</div>
      {children}
    </section>
  );
};

export default function DashboardPage() {
  const { t, i18n } = useTranslation(); const { user } = useAuth(); const lang = i18n.language;
  const dash = useQuery({ queryKey: ["dashboard"], queryFn: async () => (await api.get<Dash>("/dashboard")).data });
  const ov = useQuery({ queryKey: ["dashboard", "overview"], queryFn: async () => (await api.get<Overview>("/dashboard/overview")).data });
  const board = useQuery({ queryKey: ["board"], queryFn: async () => (await api.get<Board>("/deals/board")).data });
  const tasks = useQuery({ queryKey: ["tasks", "Open", "dash"], queryFn: async () => (await api.get<Page<TaskRow>>("/tasks", { params: { state: "Open", pageSize: 5 } })).data });
  const acts = useQuery({ queryKey: ["activities", "dash"], queryFn: async () => (await api.get<Page<ActivityRow>>("/activities", { params: { pageSize: 5 } })).data });

  if (dash.isError && ov.isError) return <ErrorState error={dash.error} onRetry={() => { void dash.refetch(); void ov.refetch(); }} />;
  if (!dash.data && !ov.data) return <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">{[...Array(4)].map((_, i) => <div key={i} className="h-24 animate-pulse rounded-2xl bg-slate-200 dark:bg-white/5" />)}</div>;

  const d = dash.data, o = ov.data;
  const cur = o?.currency ?? d?.currency ?? "SAR";
  const hour = new Date().getHours();
  const greet = hour < 12 ? t("greetMorning") : hour < 18 ? t("greetAfternoon") : t("greetEvening");
  const first = user?.fullName?.split(" ")[0] ?? "";
  const num = new Intl.NumberFormat(lang === "ar" ? "ar-SA" : "en-US");
  const axis = new Intl.NumberFormat(lang === "ar" ? "ar-SA" : "en-US", { notation: "compact", maximumFractionDigits: 1 });
  const vs = t("vsPrev");

  const stages = (board.data?.stages ?? []).slice().sort((a, b) => a.position - b.position), deals = board.data?.deals ?? [];
  const stageSlices = stages.map((s, i) => ({ label: lang === "ar" ? s.nameAr : s.name, value: deals.filter(x => x.stageId === s.id).length, color: PALETTE[i % PALETTE.length] }));
  const srcTotal = o?.leadSources.reduce((s, x) => s + x.count, 0) ?? 0;
  const srcSlices = (o?.leadSources ?? []).map((s, i) => ({ label: tr(t, "src", s.source), value: s.count, color: PALETTE[i % PALETTE.length] }));
  const hasForecast = !!d?.forecast.some(f => f.total > 0);

  const attention: { icon: LucideIcon; label: string; value: number; tone: string; to?: string; sub?: string }[] = d ? [
    { icon: UserPlus, label: t("uncontacted"), value: d.uncontactedLeads, tone: "bg-sky-100 text-sky-700 dark:bg-sky-500/15 dark:text-sky-300", to: "/leads", sub: d.uncontactedBreached ? `${d.uncontactedBreached} ${t("breached")}` : undefined },
    { icon: Clock, label: t("stalled"), value: d.stalledDeals, tone: "bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300", to: "/deals" },
    { icon: AlertTriangle, label: t("overdue"), value: d.overdueTasks, tone: "bg-red-100 text-red-700 dark:bg-red-500/15 dark:text-red-300", to: "/tasks" },
    { icon: CalendarClock, label: t("meetings"), value: d.meetingsToday, tone: "bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300", to: "/activities" },
  ] : [];

  return (
    <div className="space-y-4 md:space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-navy dark:text-white md:text-3xl">{greet}{first && `${lang === "ar" ? "،" : ","} ${first}`}! <span aria-hidden>👋</span></h1>
        <p className="mt-1 text-slate-600 dark:text-slate-400">{t("dashSubtitle")}</p>
      </div>

      {o ? (
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          <Kpi icon={Users} tint="bg-sky-100 text-sky-600 dark:bg-sky-500/15 dark:text-sky-300" label={t("totalLeads")} value={num.format(o.leads.total)} delta={<Delta pct={o.leads.changePct} title={vs} />} spark={o.leads.trend} />
          <Kpi icon={Handshake} tint="bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300" label={t("totalDeals")} value={num.format(o.deals.total)} delta={<Delta pct={o.deals.changePct} title={vs} />} spark={o.deals.trend} />
          <Kpi icon={Target} tint="bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300" label={t("revenue")} value={moneyCompact(o.revenue.total, cur, lang)} delta={<Delta pct={o.revenue.changePct} title={vs} />} spark={o.revenue.trend} />
          <Kpi icon={TrendingUp} tint="bg-rose-100 text-rose-600 dark:bg-rose-500/15 dark:text-rose-300" label={t("conversionRate")} value={`${o.conversion.total}%`} delta={<Delta pct={o.conversion.changePct} unit=" pts" title={vs} />} spark={o.conversion.trend} />
        </div>
      ) : ov.isError ? <ErrorState error={ov.error} onRetry={() => void ov.refetch()} /> : null}

      <div className="grid gap-4 lg:grid-cols-3">
        <section className="card lg:col-span-2">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-semibold text-navy dark:text-white">{t("revenueForecast")}</h2>
            <div className="flex items-center gap-4 text-xs text-slate-500">
              <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#16B4C4]" />{t("weightedLegend")}</span>
              <span className="inline-flex items-center gap-1.5"><span className="h-2.5 w-2.5 rounded-full bg-[#9AA9BD]" />{t("totalLegend")}</span>
            </div>
          </div>
          {!d ? (dash.isError ? <p className="py-10 text-center text-sm text-red-600" role="alert">{t("loadFailed")}</p> : <div className="h-48 animate-pulse rounded-xl bg-slate-100 dark:bg-white/5" />)
            : hasForecast ? (
              <AreaChart ariaLabel={t("revenueForecast")} labels={d.forecast.map(f => monthLabel(f.month, lang))} format={n => money(n, cur, lang)} axisFormat={n => axis.format(n)}
                series={[{ name: t("weightedLegend"), values: d.forecast.map(f => f.weighted), color: "#16B4C4" }, { name: t("totalLegend"), values: d.forecast.map(f => f.total), color: "#9AA9BD" }]} />
            ) : <p className="py-16 text-center text-sm text-slate-500">{t("noForecast")}</p>}
          {d && <div className="mt-2 flex flex-wrap gap-x-6 gap-y-1 text-sm text-slate-600 dark:text-slate-400">
            <span>{t("openPipeline")}: <b className="tabular text-navy dark:text-white">{money(d.openPipeline, cur, lang)}</b></span>
            <span>{t("weightedForecast")}: <b className="tabular text-primary dark:text-brand">{money(d.weightedForecast, cur, lang)}</b></span>
          </div>}
        </section>

        <Panel title={t("leadSources")}>
          {ov.isError ? <p className="py-10 text-center text-sm text-red-600" role="alert">{t("loadFailed")}</p> : !o ? <div className="h-40 animate-pulse rounded-xl bg-slate-100 dark:bg-white/5" />
            : srcTotal === 0 ? <p className="py-10 text-center text-sm text-slate-500">{t("noData")}</p> : (
              <div className="flex flex-col items-center gap-4 sm:flex-row lg:flex-col xl:flex-row">
                <Donut slices={srcSlices} centerValue={num.format(srcTotal)} centerLabel={t("leads")} ariaLabel={t("leadSources")} />
                <ul className="w-full space-y-2 text-sm">
                  {srcSlices.map(s => <li key={s.label} className="flex items-center gap-2"><span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: s.color }} /><span className="truncate">{s.label}</span><b className="tabular ms-auto">{Math.round((s.value / srcTotal) * 100)}%</b></li>)}
                </ul>
              </div>
            )}
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Panel title={t("recentActivities")} to="/activities">
          {acts.isError ? <p className="py-6 text-center text-sm text-red-600" role="alert">{t("loadFailed")}</p> : !acts.data ? <div className="h-24 animate-pulse rounded-xl bg-slate-100 dark:bg-white/5" />
            : acts.data.items.length === 0 ? <p className="py-6 text-center text-sm text-slate-500">{t("noRecentActivity")}</p> : (
              <ul className="space-y-3">{acts.data.items.map(a => { const Icon = TYPE_ICON[a.type]; return (
                <li key={a.id} className="flex items-center gap-3">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-brand-soft text-primary dark:bg-brand/20 dark:text-brand">{Icon && <Icon size={16} aria-hidden />}</span>
                  <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{a.subject}</div><div className="truncate text-xs text-slate-500">{tr(t, "at", a.type)}{(a.leadName || a.dealName) && ` · ${a.leadName ?? a.dealName}`}</div></div>
                  <span className="tabular shrink-0 text-xs text-slate-500">{fmtDateTime(a.occurredAt, lang)}</span>
                </li>); })}</ul>
            )}
        </Panel>
        <Panel title={t("upcomingTasks")} to="/tasks">
          {tasks.isError ? <p className="py-6 text-center text-sm text-red-600" role="alert">{t("loadFailed")}</p> : !tasks.data ? <div className="h-24 animate-pulse rounded-xl bg-slate-100 dark:bg-white/5" />
            : tasks.data.items.length === 0 ? <p className="py-6 text-center text-sm text-slate-500">{t("noUpcomingTasks")}</p> : (
              <ul className="space-y-3">{tasks.data.items.map(k => (
                <li key={k.id} className="flex items-center gap-3">
                  <span className={cn("h-2.5 w-2.5 shrink-0 rounded-full", k.overdue ? "bg-red-500" : "bg-brand")} aria-hidden />
                  <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{k.title}</div>{(k.leadName || k.dealName) && <div className="truncate text-xs text-slate-500">{k.leadName ?? k.dealName}</div>}</div>
                  <span className={cn("tabular shrink-0 text-xs", k.overdue ? "font-semibold text-red-600 dark:text-red-400" : "text-slate-500")}>{fmtDateTime(k.dueAt, lang)}</span>
                </li>))}</ul>
            )}
        </Panel>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        {d && <section className="card lg:col-span-2">
          <h2 className="mb-3 font-semibold text-navy dark:text-white">{t("needsAttention")}</h2>
          <ul className="grid gap-3 sm:grid-cols-2">
            {attention.map(a => {
              const body = (<>
                <span className={cn("grid h-10 w-10 shrink-0 place-items-center rounded-xl", a.tone)}><a.icon size={20} aria-hidden /></span>
                <span className="min-w-0 flex-1"><span className="block truncate text-sm text-slate-600 dark:text-slate-300">{a.label}</span>{a.sub && <span className="block truncate text-xs font-medium text-red-600 dark:text-red-400">{a.sub}</span>}</span>
                <b className="tabular text-2xl text-navy dark:text-white">{a.value}</b>
              </>);
              const cls = "flex items-center gap-3 rounded-xl border border-slate-200/70 p-3 dark:border-white/10";
              return <li key={a.label}>{a.to ? <Link to={a.to} className={cn(cls, "hover:bg-slate-50 dark:hover:bg-white/5")}>{body}</Link> : <div className={cls}>{body}</div>}</li>;
            })}
          </ul>
        </section>}
        <Panel title={t("dealsByStage")}>
          {board.isError ? <p className="py-6 text-center text-sm text-red-600" role="alert">{t("loadFailed")}</p> : !board.data ? <div className="h-32 animate-pulse rounded-xl bg-slate-100 dark:bg-white/5" />
            : deals.length === 0 ? <p className="py-6 text-center text-sm text-slate-500">{t("noDealsYet")}</p> : (
              <div className="flex flex-col items-center gap-4 sm:flex-row lg:flex-col xl:flex-row">
                <Donut slices={stageSlices} centerValue={String(deals.length)} centerLabel={t("deals")} ariaLabel={t("dealsByStage")} />
                <ul className="w-full space-y-2 text-sm">{stageSlices.map(s => <li key={s.label} className="flex items-center gap-2"><span className="h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: s.color }} /><span className="truncate">{s.label}</span><b className="tabular ms-auto">{s.value}</b></li>)}</ul>
              </div>
            )}
        </Panel>
      </div>
    </div>
  );
}
