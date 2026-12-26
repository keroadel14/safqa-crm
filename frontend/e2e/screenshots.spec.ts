import { test } from "@playwright/test";
import { mockBackend, signIn } from "./mock";

// Generates the README screenshots from the real UI (API mocked, so the numbers are sample data). Run: SCREENSHOTS=1 npx playwright test screenshots
test.skip(!process.env.SCREENSHOTS, "set SCREENSHOTS=1 to regenerate docs/screenshots");
const out = (n: string) => `../docs/screenshots/${n}.png`;

test("screenshots", async ({ page }) => {
  test.setTimeout(120_000);
  await page.addInitScript(() => localStorage.setItem("lang", "en"));
  await mockBackend(page); await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/login"); await page.waitForLoadState("networkidle"); await page.screenshot({ path: out("login") });
  await signIn(page); await page.waitForLoadState("networkidle"); await page.screenshot({ path: out("dashboard-light"), fullPage: true });
  for (const [path, name] of [["/leads", "leads"], ["/tasks", "tasks"], ["/activities", "activities"], ["/deals", "deals"], ["/approvals", "approvals"], ["/products", "products"]] as const) {
    await page.goto(path); await page.waitForLoadState("networkidle"); await page.screenshot({ path: out(name) });
  }
  await page.goto("/settings"); await page.getByRole("tab", { name: /routing rules/i }).click(); await page.screenshot({ path: out("admin-routing") });
  await page.goto("/dashboard"); await page.getByRole("button", { name: /dark mode/i }).click(); await page.waitForLoadState("networkidle"); await page.screenshot({ path: out("dashboard-dark"), fullPage: true });
  await page.getByRole("button", { name: "العربية" }).click(); await page.waitForTimeout(400); await page.screenshot({ path: out("dashboard-arabic-rtl"), fullPage: true });
  await page.setViewportSize({ width: 390, height: 844 }); await page.waitForTimeout(400); await page.screenshot({ path: out("mobile-dashboard") });
  await page.goto("/leads"); await page.waitForLoadState("networkidle"); await page.screenshot({ path: out("mobile-leads") });
});
