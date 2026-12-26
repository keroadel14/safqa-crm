import type { Page, Route } from "@playwright/test";

type Role = "Admin" | "Manager" | "Rep";
export const PASSWORD = "Passw0rd!";
const users: Record<Role, { id: string; email: string; fullName: string; role: Role; organizationId: string }> = {
  Admin: { id: "u-admin", email: "admin@orvex.test", fullName: "Kero Adel", role: "Admin", organizationId: "o1" },
  Manager: { id: "u-mgr", email: "manager@orvex.test", fullName: "Mariam Al-Saud", role: "Manager", organizationId: "o1" },
  Rep: { id: "u-rep", email: "ahmed@orvex.test", fullName: "Ahmed Khalil", role: "Rep", organizationId: "o1" },
};
const paged = <T,>(items: T[]) => ({ items, total: items.length, page: 1, pageSize: 25 });
const json = (route: Route, body: unknown, status = 200) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

/** An in-memory fake of the ORVEX API. `session` simulates the HttpOnly refresh cookie: set by login, cleared by logout. */
export async function mockBackend(page: Page, role: Role = "Admin") {
  const s = {
    session: false, role,
    tasks: [{ id: "t1", title: "Call Sarah", dueAt: new Date(Date.now() + 864e5).toISOString(), state: "Open", overdue: false }] as Record<string, unknown>[],
    products: [{ id: "p1", name: "Support plan", sku: "SUP-1", unitPrice: 100, currency: "SAR", vatRate: 15, isActive: true }] as Record<string, unknown>[],
    pending: [
      { id: "q1", number: "QT-1001", dealName: "Acme rollout", total: 9000, currency: "SAR", createdAt: new Date().toISOString(), maxDiscountPct: 25, ownerName: "Ahmed", isMine: false, status: "PendingApproval" },
      { id: "q2", number: "QT-1002", dealName: "Beta upgrade", total: 4000, currency: "SAR", createdAt: new Date().toISOString(), maxDiscountPct: 18, ownerName: "Sarah", isMine: false, status: "PendingApproval" },
    ] as Record<string, unknown>[],
    teams: [{ id: "tm1", name: "Sales A", managerId: null }] as Record<string, unknown>[],
    rules: [] as Record<string, unknown>[],
    leads: [{ id: "l1", firstName: "Aya", lastName: "Hassan", companyName: "NextGen", email: "aya@nextgen.com", source: "Website", status: "New" }] as Record<string, unknown>[],
    calls: [] as string[],
  };
  const me = () => users[s.role];

  await page.route(/\/api\/v1\//, async route => {
    const req = route.request(); const url = new URL(req.url()); const p = url.pathname.replace("/api/v1", ""); const m = req.method(); const key = `${m} ${p}`;
    s.calls.push(key);
    const body = req.postData() ? JSON.parse(req.postData()!) : {};

    if (key === "POST /auth/login") {
      if (body.password !== PASSWORD) return json(route, { title: "INVALID_CREDENTIALS", detail: "Invalid e-mail or password" }, 401);
      s.session = true; return json(route, { token: "access-token", refreshToken: "", user: me() });
    }
    if (key === "POST /auth/refresh") return s.session ? json(route, { token: "access-token", refreshToken: "", user: me() }) : json(route, {}, 401);
    if (key === "POST /auth/logout") { s.session = false; return route.fulfill({ status: 204 }); }
    if (key === "GET /auth/external/providers") return json(route, ["google", "github"]);

    if (key === "GET /dashboard") return json(route, { overdueTasks: 1, meetingsToday: 2, uncontactedLeads: 3, uncontactedBreached: 1, stalledDeals: 4, weightedForecast: 125430, openPipeline: 412000, currency: "SAR",
      forecast: [["2027-01", 50000, 90000], ["2027-02", 70000, 120000], ["2027-03", 98000, 160000]].map(([month, weighted, total]) => ({ month, weighted, total })) });
    if (key === "GET /dashboard/overview") {
      const mt = (total: number, changePct: number | null) => ({ total, current: 10, previous: 8, changePct, trend: [1, 3, 2, 5, 4, 6] });
      return json(route, { leads: mt(1248, 12.5), deals: mt(342, 18.2), revenue: mt(125430, 22.8), conversion: mt(27.4, 3.1), currency: "SAR", leadSources: [{ source: "Website", count: 520 }, { source: "Social", count: 400 }, { source: "Referral", count: 200 }, { source: "Other", count: 128 }] });
    }
    if (key === "GET /deals/board") return json(route, { stages: [{ id: "s1", name: "Prospect", nameAr: "محتمل", position: 1, kind: "Open", defaultProbability: 10 }], deals: [{ id: "d1", number: "DL-1", name: "Acme", companyName: "Acme", amount: 1000, currency: "SAR", stageId: "s1", probability: 10, version: 1 }] });

    if (key === "GET /tasks") { const st = url.searchParams.get("state"); return json(route, paged(st ? s.tasks.filter(t => t.state === st) : s.tasks)); }
    if (key === "POST /tasks") { s.tasks.push({ id: `t${s.tasks.length + 1}`, title: body.title, dueAt: body.dueAt, state: "Open", overdue: false }); return json(route, {}); }
    if (m === "PUT" && /^\/tasks\/[^/]+\/state$/.test(p)) { const t = s.tasks.find(x => x.id === p.split("/")[2]); if (t) t.state = body.state; return json(route, {}); }
    if (key === "GET /activities") return json(route, paged([{ id: "a1", type: "Call", subject: "Intro call", occurredAt: new Date().toISOString(), leadName: "Aya Hassan" }]));
    if (key === "GET /leads") return json(route, { items: s.leads, total: s.leads.length, page: 1, pageSize: 25 });
    if (key === "POST /leads") { s.leads.unshift({ id: `l${s.leads.length + 1}`, firstName: body.firstName, lastName: body.lastName, companyName: body.companyName, email: body.email, source: body.source, status: "New" }); return json(route, {}); }

    if (key === "GET /products/manage") return json(route, paged(s.products));
    if (key === "GET /products") return json(route, s.products);
    if (key === "POST /products") { s.products.push({ id: `p${s.products.length + 1}`, ...body, isActive: true }); return json(route, {}); }
    if (key === "GET /quotes") return json(route, paged(url.searchParams.get("status") === "PendingApproval" ? s.pending : []));
    if (m === "POST" && /^\/quotes\/[^/]+\/(approve|reject)$/.test(p)) { const id = p.split("/")[2]; s.pending = s.pending.filter(q => q.id !== id); return json(route, {}); }

    if (key === "GET /admin/teams") return json(route, s.teams);
    if (m === "PUT" && p.startsWith("/admin/teams/")) { Object.assign(s.teams[0], { name: body.name, managerId: body.managerId }); return json(route, s.teams[0]); }
    if (key === "GET /admin/users") return json(route, [{ id: "u-mgr", fullName: "Mariam Al-Saud", email: "manager@orvex.test", role: "Manager", isActive: true, discountLimitPct: 20, teamId: null }]);
    if (key === "GET /admin/routing-rules") return json(route, s.rules);
    if (key === "POST /admin/routing-rules") { s.rules.push({ id: `r${s.rules.length + 1}`, source: body.source, teamId: body.teamId, strategy: body.strategy }); return json(route, {}); }
    if (p.startsWith("/admin/")) return json(route, []);
    return json(route, {});
  });
  return s;
}

export async function signIn(page: Page, role: Role = "Admin") {
  await page.goto("/login");
  await page.getByLabel("Email").fill(users[role].email);
  await page.getByLabel("Password", { exact: true }).fill(PASSWORD);
  await page.getByRole("button", { name: /sign in/i }).click();
  await page.waitForURL("**/dashboard");
}