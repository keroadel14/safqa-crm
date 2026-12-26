import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { Route, Routes } from "react-router-dom";
import { beforeEach, describe, expect, it } from "vitest";
import ActivitiesPage from "../pages/ActivitiesPage";
import DashboardPage from "../pages/DashboardPage";
import ProductsPage from "../pages/ProductsPage";
import QuoteApprovalsPage from "../pages/QuoteApprovalsPage";
import TasksPage from "../pages/TasksPage";
import { mockApi, renderAs } from "./utils";

beforeEach(() => { localStorage.setItem("lang", "en"); });
const paged = <T,>(items: T[]) => ({ items, total: items.length, page: 1, pageSize: 20 });
const task = (o: object = {}) => ({ id: "t1", title: "Call Sarah", dueAt: "2027-01-05T10:00:00Z", state: "Open", overdue: false, ...o });
const at = (path: string, el: React.ReactNode) => <Routes><Route path={path} element={el} /></Routes>;

describe("tasks", () => {
  it("lists tasks, marks one done and creates a new one with a UTC due date", async () => {
    let tasks = [task(), task({ id: "t2", title: "Send quote", overdue: true })];
    const calls = mockApi({
      "GET /tasks": () => paged(tasks),
      "PUT /tasks/t1/state": () => { tasks = tasks.filter(x => x.id !== "t1"); return {}; },
      "POST /tasks": () => ({}), "GET /deals/board": () => ({ deals: [] }), "GET /leads": () => ({ items: [] }),
    });
    renderAs(at("/", <TasksPage />), { path: "/" });
    expect(await screen.findByText("Call Sarah")).toBeInTheDocument();
    expect(screen.getByText("Overdue")).toBeInTheDocument();

    await userEvent.click(screen.getAllByRole("button", { name: /mark as done/i })[0]);
    await waitFor(() => expect(calls.some(c => c.key === "PUT /tasks/t1/state" && (c.body as { state: string }).state === "Done")).toBe(true));
    await waitFor(() => expect(screen.queryByText("Call Sarah")).toBeNull());

    await userEvent.click(screen.getByRole("button", { name: /new task/i }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.type(within(dialog).getByLabelText(/task title/i), "Prepare demo");
    await userEvent.click(within(dialog).getByRole("button", { name: /^add$/i }));
    await waitFor(() => expect(calls.some(c => c.key === "POST /tasks")).toBe(true));
    const body = calls.find(c => c.key === "POST /tasks")!.body as { title: string; dueAt: string };
    expect(body.title).toBe("Prepare demo"); expect(body.dueAt).toMatch(/Z$/);
  });

  it("shows an error state with retry when the API fails", async () => {
    mockApi({ "GET /tasks": () => Object.assign(new Error("x"), { response: { status: 500, data: {} } }) });
    renderAs(at("/", <TasksPage />));
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /retry/i })).toBeInTheDocument();
  });

  it("shows an empty state", async () => {
    mockApi({ "GET /tasks": () => paged([]) });
    renderAs(at("/", <TasksPage />));
    expect(await screen.findByText(/no tasks here/i)).toBeInTheDocument();
  });
});

describe("activities", () => {
  it("logs an activity linked to a lead", async () => {
    const calls = mockApi({
      "GET /activities": () => paged([{ id: "a1", type: "Call", subject: "Intro call", occurredAt: "2027-01-02T09:00:00Z", leadName: "Omar Khaled" }]),
      "POST /activities": () => ({}), "GET /deals/board": () => ({ deals: [] }), "GET /leads": () => ({ items: [{ id: "l1", firstName: "Omar", lastName: "Khaled" }] }),
    });
    renderAs(at("/", <ActivitiesPage />));
    expect(await screen.findByText("Intro call")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /log activity/i }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.type(within(dialog).getByLabelText(/subject/i), "Follow-up");
    await userEvent.selectOptions(await within(dialog).findByLabelText(/related lead/i), "l1");
    await userEvent.click(within(dialog).getByRole("button", { name: /^add$/i }));
    await waitFor(() => expect(calls.some(c => c.key === "POST /activities")).toBe(true));
    expect(calls.find(c => c.key === "POST /activities")!.body).toMatchObject({ type: "Call", subject: "Follow-up", leadId: "l1" });
  });
});

describe("products (manager screen)", () => {
  const p = { id: "p1", name: "Support plan", sku: "SUP-1", unitPrice: 100, currency: "SAR", vatRate: 15, isActive: true };
  it("validates the form and creates a product", async () => {
    const calls = mockApi({ "GET /products/manage": () => paged([p]), "POST /products": () => ({}) });
    renderAs(at("/", <ProductsPage />), { role: "Manager" });
    expect(await screen.findByText("Support plan")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: /new product/i }));
    const dialog = await screen.findByRole("dialog");
    const save = within(dialog).getByRole("button", { name: /^save$/i });
    expect(save).toBeDisabled();                                   // name / SKU required
    await userEvent.type(within(dialog).getByLabelText(/^name$/i), "Training");
    await userEvent.type(within(dialog).getByLabelText(/sku/i), "TRN-1");
    await waitFor(() => expect(save).toBeEnabled());
    await userEvent.click(save);
    await waitFor(() => expect(calls.some(c => c.key === "POST /products")).toBe(true));
    expect(calls.find(c => c.key === "POST /products")!.body).toMatchObject({ name: "Training", sku: "TRN-1", vatRate: 15 });
  });

  it("edits and deactivates an existing product", async () => {
    const calls = mockApi({ "GET /products/manage": () => paged([p]), "PUT /products/p1": () => ({}) });
    renderAs(at("/", <ProductsPage />), { role: "Admin" });
    await userEvent.click(await screen.findByRole("button", { name: /edit support plan/i }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.click(within(dialog).getByLabelText(/^active$/i));
    await userEvent.click(within(dialog).getByRole("button", { name: /^save$/i }));
    await waitFor(() => expect(calls.some(c => c.key === "PUT /products/p1")).toBe(true));
    expect(calls.find(c => c.key === "PUT /products/p1")!.body).toMatchObject({ isActive: false });
  });
});

describe("quote approvals", () => {
  const row = (o: object) => ({ id: "q1", number: "QT-1001", dealName: "Acme rollout", total: 9000, currency: "SAR", createdAt: "2027-01-01T10:00:00Z", maxDiscountPct: 25, ownerName: "Ahmed", isMine: false, ...o });
  it("approves a rep's quote", async () => {
    const calls = mockApi({ "GET /quotes": () => paged([row({})]), "POST /quotes/q1/approve": () => ({}) });
    renderAs(at("/", <QuoteApprovalsPage />), { role: "Manager" });
    await userEvent.click(await screen.findByRole("button", { name: /approve/i }));
    await waitFor(() => expect(calls.some(c => c.key === "POST /quotes/q1/approve")).toBe(true));
    expect(calls.find(c => c.key === "GET /quotes")!.params).toMatchObject({ status: "PendingApproval" });
  });

  it("requires a reason to reject", async () => {
    const calls = mockApi({ "GET /quotes": () => paged([row({})]), "POST /quotes/q1/reject": () => ({}) });
    renderAs(at("/", <QuoteApprovalsPage />), { role: "Manager" });
    await userEvent.click(await screen.findByRole("button", { name: /^reject$/i }));
    const dialog = await screen.findByRole("dialog");
    const confirm = within(dialog).getByRole("button", { name: /confirm rejection/i });
    expect(confirm).toBeDisabled();
    await userEvent.type(within(dialog).getByLabelText(/reason for rejection/i), "Discount too high");
    await userEvent.click(confirm);
    await waitFor(() => expect(calls.find(c => c.key === "POST /quotes/q1/reject")?.body).toEqual({ reason: "Discount too high" }));
  });

  it("blocks a manager from deciding on their own quote, but not an admin", async () => {
    mockApi({ "GET /quotes": () => paged([row({ isMine: true })]) });
    const { unmount } = renderAs(at("/", <QuoteApprovalsPage />), { role: "Manager" });
    const btn = await screen.findByRole("button", { name: /approve/i });
    expect(btn).toBeDisabled(); expect(screen.getByText(/cannot decide on your own quote/i)).toBeInTheDocument();
    unmount();
    mockApi({ "GET /quotes": () => paged([row({ isMine: true })]) });
    renderAs(at("/", <QuoteApprovalsPage />), { role: "Admin" });
    expect(await screen.findByRole("button", { name: /approve/i })).toBeEnabled();
  });
});

describe("dashboard", () => {
  const metric = (total: number, changePct: number | null) => ({ total, current: 10, previous: 8, changePct, trend: [1, 2, 3, 4, 5, 6] });
  const base = {
    "GET /dashboard": () => ({ overdueTasks: 2, meetingsToday: 1, uncontactedLeads: 4, uncontactedBreached: 1, stalledDeals: 3, weightedForecast: 5000, openPipeline: 20000, currency: "SAR", forecast: [] }),
    "GET /deals/board": () => ({ stages: [], deals: [] }),
    "GET /tasks": () => paged([task({ title: "Renew contract" })]),
    "GET /activities": () => paged([{ id: "a1", type: "Meeting", subject: "Kick-off", occurredAt: "2027-01-02T09:00:00Z" }]),
  };
  it("shows real KPIs with change vs the previous period, lead sources, recent activities and upcoming tasks", async () => {
    mockApi({ ...base, "GET /dashboard/overview": () => ({ leads: metric(1248, 12.5), deals: metric(342, -4.2), revenue: metric(125430, null), conversion: metric(27.4, 3.1), currency: "SAR", leadSources: [{ source: "Website", count: 60 }, { source: "Referral", count: 40 }] }) });
    renderAs(at("/", <DashboardPage />));
    expect(await screen.findByText("1,248")).toBeInTheDocument();
    expect(screen.getByText("12.5%")).toBeInTheDocument();             // up
    expect(screen.getByText("4.2%")).toBeInTheDocument();              // down
    expect(screen.getByText("27.4%")).toBeInTheDocument();
    expect(screen.getByText("3.1 pts")).toBeInTheDocument();           // rates change in percentage points
    expect(screen.getByText("Website")).toBeInTheDocument(); expect(screen.getByText("60%")).toBeInTheDocument();
    expect(await screen.findByText("Kick-off")).toBeInTheDocument();
    expect(await screen.findByText("Renew contract")).toBeInTheDocument();
  });

  it("never invents a change figure when there is nothing to compare", async () => {
    mockApi({ ...base, "GET /dashboard/overview": () => ({ leads: metric(5, null), deals: metric(1, null), revenue: metric(0, null), conversion: metric(0, null), currency: "SAR", leadSources: [] }) });
    renderAs(at("/", <DashboardPage />));
    expect((await screen.findAllByText("—")).length).toBeGreaterThanOrEqual(4);
  });
});
