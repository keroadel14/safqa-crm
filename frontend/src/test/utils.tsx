import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import axios from "axios";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router-dom";
import { vi } from "vitest";
import { ShellProvider } from "../app/ThemeLangProvider";
import { api, type SessionUser } from "../lib/api";
import { AuthProvider } from "../lib/auth";

export const user = (role: SessionUser["role"]): SessionUser => ({ id: "u1", email: `${role.toLowerCase()}@example.com`, fullName: `${role} User`, role, organizationId: "o1" });

/** Renders `ui` inside the real providers. `role` simulates a valid refresh cookie; null simulates an anonymous visitor. */
export function renderAs(ui: ReactNode, { role = "Admin", path = "/" }: { role?: SessionUser["role"] | null; path?: string } = {}) {
  vi.spyOn(axios, "post").mockImplementation(async (url: string) => {
    if (String(url).includes("/auth/refresh")) {
      if (!role) throw new Error("no session");
      return { data: { token: "access-token", user: user(role) } };
    }
    throw new Error(`unexpected axios.post ${url}`);
  });
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={qc}><ShellProvider><AuthProvider><MemoryRouter initialEntries={[path]}>{ui}</MemoryRouter></AuthProvider></ShellProvider></QueryClientProvider>);
}

type Handler = (cfg?: { params?: Record<string, unknown> }, body?: unknown) => unknown;
/** Routes api.get/post/put/delete to in-memory handlers keyed "METHOD /path". Unknown routes fail the test loudly. */
export function mockApi(routes: Record<string, Handler>) {
  const calls: { key: string; body?: unknown; params?: unknown }[] = [];
  const call = (method: string) => async (url: string, a?: unknown, b?: unknown) => {
    const key = `${method} ${url}`; const h = routes[key];
    const [body, cfg] = method === "GET" || method === "DELETE" ? [undefined, a as never] : [a, b as never];
    calls.push({ key, body, params: (cfg as { params?: unknown } | undefined)?.params });
    if (!h) throw new Error(`unmocked ${key}`);
    const out = h(cfg, body); if (out instanceof Error) throw out;
    return { data: out };
  };
  vi.spyOn(api, "get").mockImplementation(call("GET") as never);
  vi.spyOn(api, "post").mockImplementation(call("POST") as never);
  vi.spyOn(api, "put").mockImplementation(call("PUT") as never);
  vi.spyOn(api, "delete").mockImplementation(call("DELETE") as never);
  return calls;
}
