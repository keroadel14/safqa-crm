import { expect, test } from "@playwright/test";
import { mockBackend, PASSWORD, signIn } from "./mock";

test.beforeEach(async ({ page }) => { await page.addInitScript(() => { if (!localStorage.getItem("lang")) localStorage.setItem("lang", "en"); }); });

test.describe("authentication", () => {
  test("shows the brand and only the configured social providers", async ({ page }) => {
    await mockBackend(page); await page.goto("/login");
    await expect(page.getByRole("heading", { name: /welcome back/i })).toBeVisible();
    await expect(page.getByRole("img", { name: "ORVEX" }).first()).toBeVisible();
    await expect(page.getByRole("link", { name: /google/i })).toHaveAttribute("href", "/api/v1/auth/external/google/start");
    await expect(page.getByRole("link", { name: /github/i })).toBeVisible();
  });

  test("rejects a wrong password, then signs in, survives a reload and signs out for good", async ({ page }) => {
    await mockBackend(page); await page.goto("/login");
    await page.getByLabel("Email").fill("admin@orvex.test"); await page.getByLabel("Password", { exact: true }).fill("wrong");
    await page.getByRole("button", { name: /sign in/i }).click();
    await expect(page.getByRole("alert")).toContainText(/invalid/i);

    await page.getByLabel("Password", { exact: true }).fill(PASSWORD); await page.getByRole("button", { name: /sign in/i }).click();
    await page.waitForURL("**/dashboard"); await expect(page.getByRole("heading", { level: 1 })).toContainText(/Kero/);
    expect(await page.evaluate(() => JSON.stringify({ ...localStorage }))).not.toContain("access-token");   // no token in JS-readable storage

    await page.reload(); await expect(page.getByRole("heading", { level: 1 })).toContainText(/Kero/);      // session restored from the cookie

    await page.getByRole("button", { name: /account/i }).click(); await page.getByRole("button", { name: /log ?out|sign out/i }).click();
    await page.waitForURL("**/login"); await page.reload(); await expect(page).toHaveURL(/\/login/);
  });

  test("redirects anonymous visitors from protected pages", async ({ page }) => {
    await mockBackend(page); await page.goto("/tasks"); await expect(page).toHaveURL(/\/login/);
  });
});

test.describe("dashboard", () => {
  test("shows real KPI figures with change badges, lead sources, activities and tasks", async ({ page }) => {
    await mockBackend(page); await signIn(page);
    await expect(page.getByText("1,248").first()).toBeVisible(); await expect(page.getByText("12.5%")).toBeVisible();
    await expect(page.getByText("3.1 pts")).toBeVisible();
    await expect(page.getByRole("heading", { name: /lead sources/i })).toBeVisible();
    await expect(page.getByText("Intro call")).toBeVisible(); await expect(page.getByText("Call Sarah")).toBeVisible();
  });
});

test.describe("language and theme", () => {
  test("switches to Arabic (RTL) and back without reloading, and persists dark mode", async ({ page }) => {
    await mockBackend(page); await signIn(page);
    await expect(page.locator("html")).toHaveAttribute("dir", "ltr");
    await page.getByRole("button", { name: "العربية" }).click();
    await expect(page.locator("html")).toHaveAttribute("dir", "rtl"); await expect(page.getByRole("heading", { level: 1 })).toContainText(/صباح|مساء/);
    await page.getByRole("button", { name: "English" }).click(); await expect(page.locator("html")).toHaveAttribute("dir", "ltr");

    await page.getByRole("button", { name: /dark mode/i }).click(); await expect(page.locator("html")).toHaveClass(/dark/);
    await page.reload(); await expect(page.locator("html")).toHaveClass(/dark/);
  });
});

test.describe("workflows", () => {
  test("creates a lead", async ({ page }) => {
    await mockBackend(page); await signIn(page); await page.goto("/leads");
    await page.getByRole("button", { name: /new lead/i }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel("First name").fill("Fatma"); await dialog.getByLabel("Last name").fill("Ali");
    await dialog.getByRole("button", { name: /^(save|add|create)/i }).click();
    await expect(page.getByRole("table").getByText("Fatma Ali")).toBeVisible();   // the same row also exists as a phone card
  });

  test("creates a task and marks it done", async ({ page }) => {
    await mockBackend(page); await signIn(page); await page.goto("/tasks");
    await page.getByRole("button", { name: /new task/i }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel(/task title/i).fill("Prepare demo"); await dialog.getByRole("button", { name: /^add$/i }).click();
    await expect(page.getByText("Prepare demo")).toBeVisible();
    await page.getByRole("button", { name: /mark as done/i }).last().click();
    await page.getByRole("tab", { name: "Done" }).click(); await expect(page.getByText("Prepare demo")).toBeVisible();
  });

  test("a manager manages products", async ({ page }) => {
    await mockBackend(page, "Manager"); await signIn(page, "Manager"); await page.goto("/products");
    await expect(page.getByText("Support plan")).toBeVisible();
    await page.getByRole("button", { name: /new product/i }).click();
    const dialog = page.getByRole("dialog");
    await dialog.getByLabel(/^name$/i).fill("Training day"); await dialog.getByLabel(/sku/i).fill("TRN-1");
    await dialog.getByRole("button", { name: /^save$/i }).click();
    await expect(page.getByText("Training day")).toBeVisible();
  });

  test("a manager approves one quote and rejects another with a reason", async ({ page }) => {
    await mockBackend(page, "Manager"); await signIn(page, "Manager"); await page.goto("/approvals");
    await expect(page.getByText("Acme rollout")).toBeVisible(); await expect(page.getByText("Beta upgrade")).toBeVisible();
    await page.getByRole("listitem").filter({ hasText: "Acme rollout" }).getByRole("button", { name: /approve/i }).click();
    await expect(page.getByText("Acme rollout")).toBeHidden();

    await page.getByRole("button", { name: /^reject$/i }).click();
    const dialog = page.getByRole("dialog");
    await expect(dialog.getByRole("button", { name: /confirm rejection/i })).toBeDisabled();
    await dialog.getByLabel(/reason for rejection/i).fill("Margin too low");
    await dialog.getByRole("button", { name: /confirm rejection/i }).click();
    await expect(page.getByText(/no quotes waiting/i)).toBeVisible();
  });

  test("reps cannot open manager or admin pages", async ({ page }) => {
    await mockBackend(page, "Rep"); await signIn(page, "Rep");
    for (const path of ["/approvals", "/products", "/settings"]) { await page.goto(path); await expect(page).toHaveURL(/\/dashboard/); }
    await expect(page.getByRole("link", { name: /approvals/i })).toHaveCount(0);
  });

  test("an admin edits a team and adds a routing rule", async ({ page }) => {
    await mockBackend(page); await signIn(page); await page.goto("/settings");
    await page.getByRole("tab", { name: /teams/i }).click();
    await page.getByRole("button", { name: /edit sales a/i }).click();
    let dialog = page.getByRole("dialog"); await dialog.getByLabel(/^name$/i).fill("Sales North"); await dialog.getByLabel(/manager/i).selectOption({ label: "Mariam Al-Saud" });
    await dialog.getByRole("button", { name: /^save$/i }).click();
    await expect(page.getByText("Sales North")).toBeVisible();

    await page.getByRole("tab", { name: /routing rules/i }).click();
    await page.getByRole("button", { name: /new rule/i }).click();
    dialog = page.getByRole("dialog"); await dialog.getByLabel(/source/i).selectOption("Website"); await dialog.getByRole("button", { name: /^add$/i }).click();
    await expect(page.getByRole("cell", { name: "Website" })).toBeVisible();
  });
});

test.describe("responsive", () => {
  for (const width of [320, 375, 425, 768, 1024, 1440, 1920]) {
    test(`no horizontal overflow at ${width}px`, async ({ page }) => {
      await mockBackend(page); await page.setViewportSize({ width, height: 900 }); await signIn(page);
      for (const path of ["/dashboard", "/leads", "/tasks", "/activities", "/deals"]) {
        await page.goto(path); await page.waitForLoadState("networkidle");
        const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
        expect(overflow, `${path} at ${width}px`).toBeLessThanOrEqual(1);
      }
    });
  }
});