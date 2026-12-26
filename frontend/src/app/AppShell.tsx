import { Activity, Bell, BarChart3, Building2, CalendarDays, ClipboardCheck, Package, ChevronDown, ChevronsLeft, ChevronsRight, FileText, Handshake, LayoutDashboard, Languages, ListChecks, LogOut, Menu, Moon, Plus, Search, Settings, Sun, Contact, Users, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
import { CommandPalette } from "../components/CommandPalette";
import { Logo, LogoMark } from "../components/Logo";
import { OfflineBanner } from "../components/QueryState";
import { Sheet } from "../components/Sheet";
import { tr } from "../i18n";
import { cn, initials } from "../lib/cn";
import { useAuth } from "../lib/auth";
import { useNotifications } from "../lib/notifications";
import { ShellSwitcher } from "./ShellSwitcher";
import { useShell } from "./ThemeLangProvider";
import { Drawer } from "../components/Drawer";

interface Item { to?: string; icon: LucideIcon; key: string; admin?: boolean; manager?: boolean; soon?: boolean }
// Modules that exist in the product vision but have no backend yet are shown as disabled ("Soon"), never as working links.
const GROUPS: Item[][] = [
  [
    { to: "/dashboard", icon: LayoutDashboard, key: "dashboard" },
    { to: "/leads", icon: Users, key: "leads" },
    { icon: Contact, key: "contacts", soon: true },
    { icon: Building2, key: "companies", soon: true },
    { to: "/deals", icon: Handshake, key: "deals" },
    { to: "/quotes", icon: FileText, key: "quotes" },
    { to: "/approvals", icon: ClipboardCheck, key: "approvals", manager: true },
    { to: "/products", icon: Package, key: "products", manager: true },
  ],
  [
    { to: "/activities", icon: Activity, key: "activities" },
    { to: "/tasks", icon: ListChecks, key: "tasks" },
    { icon: CalendarDays, key: "calendar", soon: true },
    { icon: BarChart3, key: "reports", soon: true },
    { to: "/settings", icon: Settings, key: "settings", admin: true },
  ],
];

export function AppShell() {
  const { t } = useTranslation(); const { user, logout } = useAuth(); const nav = useNavigate();
  const { notes, markRead, status } = useNotifications();
  const [collapsed, setCollapsed] = useState(() => localStorage.getItem("sidebar") === "1");
  const [menu, setMenu] = useState(false); const { theme, lang, toggleTheme, setLang } = useShell();
  const [palette, setPalette] = useState(false); const [bell, setBell] = useState(false); const [quick, setQuick] = useState(false); const [account, setAccount] = useState(false);
  const visible = (i: Item) => (!i.admin || user?.role === "Admin") && (!i.manager || user?.role !== "Rep");
  const real = GROUPS.flat().filter(i => i.to && visible(i)) as (Item & { to: string })[];
  const unread = notes.filter(n => !n.read).length;

  useEffect(() => {
    const h = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setPalette(p => !p); } };
    window.addEventListener("keydown", h); return () => window.removeEventListener("keydown", h);
  }, []);
  useEffect(() => {
    if (!bell && !account) return;
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") { setBell(false); setAccount(false); } };
    window.addEventListener("keydown", esc); return () => window.removeEventListener("keydown", esc);
  }, [bell, account]);
  const toggle = () => setCollapsed(c => { localStorage.setItem("sidebar", c ? "0" : "1"); return !c; });
  const doLogout = async () => { await logout(); nav("/login", { replace: true }); };
  const iconBtn = "relative inline-flex h-11 w-11 items-center justify-center rounded-xl border border-slate-200/80 bg-white/70 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10 md:h-10 md:w-10";
  const label = cn("hidden", !collapsed && "lg:inline");

  return (
    <div className="flex min-h-dvh flex-col"><OfflineBanner /><div className="flex min-h-dvh flex-1">
      {/* Sidebar: hidden on phones, icon rail on tablets, full on laptops (user-collapsible) */}
      <aside className={cn("sticky top-0 hidden h-dvh shrink-0 flex-col border-e border-slate-200/70 bg-white/80 backdrop-blur md:flex dark:border-white/5 dark:bg-[#0C1A2E]", collapsed ? "w-[4.5rem]" : "w-[4.5rem] lg:w-64")}>
        <Link to="/dashboard" aria-label={t("appName")} className="flex h-16 items-center px-4">
          <span className={cn("lg:hidden", !collapsed && "hidden")}><LogoMark className="h-8 w-auto" /></span>
          <span className={cn("hidden", !collapsed && "lg:inline-flex")}><Logo size="sm" /></span>
          {collapsed && <span className="hidden lg:inline-flex"><LogoMark className="h-8 w-auto" /></span>}
        </Link>
        <nav className="flex-1 space-y-1 overflow-y-auto px-3 py-2" aria-label={t("primaryNav")}>
          {GROUPS.map((g, gi) => (
            <div key={gi} className={cn("space-y-1", gi > 0 && "mt-3 border-t border-slate-200/70 pt-3 dark:border-white/5")}>
              {g.filter(visible).map(({ to, icon: Icon, key, soon }) => soon || !to ? (
                <div key={key} aria-disabled="true" title={`${t(key)} · ${t("soon")}`} className="flex h-11 cursor-not-allowed items-center gap-3 rounded-xl px-3 text-slate-400 dark:text-slate-500">
                  <Icon size={20} className="shrink-0" aria-hidden />
                  <span className={cn(label, "flex-1")}>{t(key)}</span>
                  <span className={cn("hidden rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-medium dark:bg-white/10", !collapsed && "lg:inline")}>{t("soon")}</span>
                </div>
              ) : (
                <NavLink key={key} to={to} className={({ isActive }) => cn("group relative flex h-11 items-center gap-3 rounded-xl px-3 text-slate-700 hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-white/5", isActive && "bg-brand-soft font-semibold text-navy hover:bg-brand-soft dark:bg-brand/20 dark:text-white dark:hover:bg-brand/20")}>
                  <Icon size={20} className="shrink-0" aria-hidden />
                  <span className={label}>{t(key)}</span>
                  <span role="tooltip" className={cn("pointer-events-none absolute start-full z-50 ms-2 whitespace-nowrap rounded bg-slate-900 px-2 py-1 text-xs text-white opacity-0 shadow group-hover:opacity-100", !collapsed && "lg:hidden")}>{t(key)}</span>
                </NavLink>
              ))}
            </div>
          ))}
        </nav>
        <button onClick={toggle} className="m-3 hidden h-10 items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-white/5 lg:flex" aria-label={t("toggleSidebar")}>
          {collapsed ? <ChevronsRight size={18} className="rtl:rotate-180" /> : <ChevronsLeft size={18} className="rtl:rotate-180" />}
        </button>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-16 items-center gap-2 border-b border-slate-200/60 bg-surface/80 px-3 backdrop-blur dark:border-white/5 dark:bg-surface-dark/80 md:px-6">
          <button className={cn(iconBtn, "md:hidden")} onClick={() => setMenu(true)} aria-label={t("menu")} aria-expanded={menu}><Menu size={20} /></button>
          <Link to="/dashboard" aria-label={t("appName")} className="md:hidden"><LogoMark className="h-8 w-auto" /></Link>
          <button onClick={() => setPalette(true)} className="mx-2 flex h-11 min-w-0 flex-1 items-center gap-2 rounded-xl border border-slate-200/80 bg-white/80 px-3 text-start text-sm text-slate-500 shadow-sm dark:border-white/10 dark:bg-white/5 md:h-10 md:max-w-md">
            <Search size={16} aria-hidden /><span className="truncate">{t("search")}</span><kbd className="ms-auto hidden rounded-md border border-slate-200 bg-slate-50 px-1.5 text-xs dark:border-white/10 dark:bg-white/5 lg:inline">Ctrl K</kbd>
          </button>
          <div className="ms-auto flex items-center gap-2">
            <div className="relative">
              <button className={iconBtn} aria-label={t("notifications")} aria-expanded={bell} onClick={() => { setBell(b => !b); setAccount(false); if (!bell) markRead(); }}>
                <Bell size={18} />{status !== "connected" && <span title={t("reconnecting")} className="absolute -start-0.5 -top-0.5 h-2.5 w-2.5 rounded-full bg-amber-500" />}{unread > 0 && <span className="absolute -end-1 -top-1 grid h-4 min-w-4 place-items-center rounded-full bg-red-500 px-1 text-[10px] font-semibold text-white">{unread}</span>}
              </button>
              {bell && (
                <div className="absolute end-0 mt-2 w-[min(20rem,calc(100vw-1.5rem))] rounded-2xl border border-slate-200 bg-card p-2 shadow-lg dark:border-white/10 dark:bg-card-dark">
                  {notes.length === 0 ? <p className="p-3 text-sm text-slate-500">{t("noNotes")}</p> :
                    <ul className="max-h-80 overflow-y-auto">{notes.map(n => <li key={n.id} className="rounded-lg p-2 text-sm hover:bg-slate-100 dark:hover:bg-white/5">{n.text}<div className="text-xs text-slate-500">{n.at.toLocaleTimeString()}</div></li>)}</ul>}
                </div>
              )}
            </div>
            <div className="hidden md:block"><ShellSwitcher /></div>
            <div className="relative hidden md:block">
              <button onClick={() => { setAccount(a => !a); setBell(false); }} aria-expanded={account} aria-label={t("account")}
                className="flex h-10 items-center gap-2 rounded-xl border border-slate-200/80 bg-white/70 ps-1 pe-2 hover:bg-slate-100 dark:border-white/10 dark:bg-white/5 dark:hover:bg-white/10">
                <span className="grid h-8 w-8 place-items-center rounded-full bg-gradient-to-br from-[#27BFCC] to-[#14315A] text-xs font-bold text-white">{initials(user?.fullName)}</span>
                <span className="hidden text-start leading-tight xl:block"><span className="block max-w-[10rem] truncate text-sm font-semibold">{user?.fullName}</span><span className="block text-xs text-slate-500">{user ? tr(t, "role", user.role) : ""}</span></span>
                <ChevronDown size={16} className="text-slate-500" aria-hidden />
              </button>
              {account && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => setAccount(false)} aria-hidden />
                  <div className="absolute end-0 z-50 mt-2 w-60 rounded-2xl border border-slate-200 bg-card p-2 shadow-lg dark:border-white/10 dark:bg-card-dark">
                    <div className="px-3 py-2"><div className="truncate font-medium">{user?.fullName}</div><div className="truncate text-xs text-slate-500" dir="ltr">{user?.email}</div></div>
                    <button onClick={() => void doLogout()} className="flex h-10 w-full items-center gap-2 rounded-lg px-3 text-sm hover:bg-slate-100 dark:hover:bg-white/5"><LogOut size={16} aria-hidden />{t("logout")}</button>
                  </div>
                </>
              )}
            </div>
          </div>
        </header>

        <main className="mx-auto w-full max-w-screen-2xl flex-1 p-3 pb-24 sm:p-4 md:p-6 md:pb-6 3xl:max-w-[1800px]"><Outlet /></main>
      </div>

      {/* Phone bottom navigation */}
      <nav className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-5 items-center border-t border-slate-200 bg-card pb-[env(safe-area-inset-bottom)] dark:border-white/5 dark:bg-card-dark md:hidden" aria-label={t("primaryNav")}>
        {real.slice(0, 2).map(({ to, icon: Icon, key }) => <BottomLink key={to} to={to} Icon={Icon} label={t(key)} />)}
        <button onClick={() => setQuick(true)} aria-label={t("quickActions")} className="mx-auto -mt-5 grid h-14 w-14 place-items-center rounded-full bg-gradient-to-br from-[#27BFCC] to-[#0B7F8F] text-white shadow-lg"><Plus size={26} /></button>
        {real.slice(2, 4).map(({ to, icon: Icon, key }) => <BottomLink key={to} to={to} Icon={Icon} label={t(key)} />)}
      </nav>
      <Sheet open={quick} onClose={() => setQuick(false)} title={t("quickActions")}>
        <div className="grid gap-2">
          <Link onClick={() => setQuick(false)} to="/leads?new=1" className="btn-primary">{t("newLead")}</Link>
          <Link onClick={() => setQuick(false)} to="/quotes" className="btn-ghost">{t("quoteBuilder")}</Link>
          <Link onClick={() => setQuick(false)} to="/deals" className="btn-ghost">{t("deals")}</Link>
        </div>
      </Sheet>
      <Drawer open={menu} onClose={() => setMenu(false)} title={t("menu")}>
        <div className="flex items-center gap-3 border-b border-white/10 p-4">
          <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-gradient-to-br from-[#27BFCC] to-[#14315A] font-bold text-white">{initials(user?.fullName)}</span>
          <div className="min-w-0"><div className="truncate font-medium text-white">{user?.fullName}</div><div className="truncate text-xs text-slate-400" dir="ltr">{user?.email} · {user?.role}</div></div>
        </div>
        <nav className="flex-1 space-y-1 overflow-y-auto p-2">
          {real.map(({ to, icon: Icon, key }) => (
            <NavLink key={to} to={to} onClick={() => setMenu(false)} className={({ isActive }) => cn("flex min-h-[48px] items-center gap-3 rounded-xl px-3 hover:bg-white/10", isActive && "bg-brand/20 font-semibold text-white")}><Icon size={20} aria-hidden />{t(key)}</NavLink>
          ))}
        </nav>
        <div className="space-y-2 border-t border-white/10 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
          <div className="grid grid-cols-2 gap-2">
            <button onClick={() => setLang(lang === "ar" ? "en" : "ar")} className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/20 hover:bg-white/10"><Languages size={18} />{lang === "ar" ? "English" : "العربية"}</button>
            <button onClick={toggleTheme} className="flex min-h-[44px] items-center justify-center gap-2 rounded-xl border border-white/20 hover:bg-white/10">{theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}{t("theme")}</button>
          </div>
          <button onClick={() => { setMenu(false); void doLogout(); }} className="flex min-h-[44px] w-full items-center justify-center gap-2 rounded-xl bg-white/10 hover:bg-white/20"><LogOut size={18} />{t("logout")}</button>
        </div>
      </Drawer>
      <CommandPalette open={palette} onClose={() => setPalette(false)} />
    </div></div>
  );
}

function BottomLink({ to, Icon, label }: { to: string; Icon: LucideIcon; label: string }) {
  return (
    <NavLink to={to} className={({ isActive }) => cn("flex min-h-[56px] flex-col items-center justify-center gap-0.5 text-[11px] text-slate-500", isActive && "font-semibold text-primary dark:text-brand")}>
      <Icon size={22} aria-hidden /><span className="max-w-full truncate px-1">{label}</span>
    </NavLink>
  );
}