import { act, render, renderHook, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import i18n from "../i18n";
import { ShellProvider, useShell } from "../app/ThemeLangProvider";
import { ShellSwitcher } from "../app/ShellSwitcher";
import { ErrorState } from "../components/QueryState";
import { fmtDateTime, money } from "../lib/cn";

describe("language & direction", () => {
  it("switches ar <-> en with dir/lang on <html>, persisted, without reload", async () => {
    localStorage.setItem("lang", "ar");
    render(<ShellProvider><ShellSwitcher /></ShellProvider>);
    expect(document.documentElement.dir).toBe("rtl");
    await userEvent.click(screen.getByRole("button", { name: "English" }));
    expect(document.documentElement.dir).toBe("ltr"); expect(document.documentElement.lang).toBe("en"); expect(localStorage.getItem("lang")).toBe("en");
    expect(i18n.t("dashboard")).toBe("Dashboard");
    await userEvent.click(screen.getByRole("button", { name: "العربية" }));
    expect(document.documentElement.dir).toBe("rtl"); expect(i18n.t("dashboard")).toBe("لوحة التحكم");
  });
  it("has a translation for every English key (and vice versa)", () => {
    const en = Object.keys(i18n.getResourceBundle("en", "translation")).sort(); const ar = Object.keys(i18n.getResourceBundle("ar", "translation")).sort();
    expect(ar).toEqual(en);
  });
  it("formats money and dates per language, Gregorian calendar for Arabic", () => {
    expect(money(1234.5, "SAR", "en")).toContain("1,234.50");
    expect(fmtDateTime("2026-12-16T10:00:00Z", "ar")).not.toMatch(/١٤٤٨|1448/);   // not Hijri
  });
});

describe("theme", () => {
  it("toggles the dark class and persists the choice", () => {
    localStorage.setItem("theme", "light");
    const { result } = renderHook(() => useShell(), { wrapper: ShellProvider });
    expect(document.documentElement.classList.contains("dark")).toBe(false);
    act(() => result.current.toggleTheme());
    expect(document.documentElement.classList.contains("dark")).toBe(true); expect(localStorage.getItem("theme")).toBe("dark");
  });
});

describe("error states", () => {
  it("distinguishes network, forbidden and server errors; no retry when forbidden", async () => {
    localStorage.setItem("lang", "en"); await i18n.changeLanguage("en");
    const { rerender } = render(<ErrorState error={new Error("net")} onRetry={() => undefined} />);
    expect(screen.getByRole("alert")).toHaveTextContent(/cannot reach the server/i); expect(screen.getByRole("button", { name: /retry/i })).toBeInTheDocument();
    rerender(<ErrorState error={{ response: { status: 403 } }} onRetry={() => undefined} />);
    expect(screen.getByRole("alert")).toHaveTextContent(/permission/i); expect(screen.queryByRole("button", { name: /retry/i })).toBeNull();
    rerender(<ErrorState error={{ response: { status: 500 } }} />);
    expect(screen.getByRole("alert")).toHaveTextContent(/went wrong/i);
  });
});
