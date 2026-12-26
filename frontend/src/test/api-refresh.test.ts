import axios from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { api, csrfHeaders, problem, refreshSession, tokens } from "../lib/api";

const ok = (c: import("axios").InternalAxiosRequestConfig, data: unknown = {}) => ({ data, status: 200, statusText: "", headers: {}, config: c });
const unauthorized = (c: import("axios").InternalAxiosRequestConfig) => Promise.reject({ config: c, response: { status: 401, data: {}, headers: {}, config: c, statusText: "" }, isAxiosError: true });

describe("api client (cookie session)", () => {
  beforeEach(() => { tokens.set("old-access"); });
  afterEach(() => { tokens.clear(); });

  it("attaches the in-memory bearer token", async () => {
    let seen = "";
    await api.get("/x", { adapter: async c => { seen = String(c.headers.Authorization); return ok(c); } });
    expect(seen).toBe("Bearer old-access");
  });

  it("never writes tokens to JavaScript-readable storage", () => {
    tokens.set("secret");
    expect(JSON.stringify({ ...localStorage })).not.toContain("secret");
    expect(JSON.stringify({ ...sessionStorage })).not.toContain("secret");
  });

  it("refreshes with the cookie + CSRF header, ONCE for concurrent 401s, then retries every request", async () => {
    const refresh = vi.spyOn(axios, "post").mockResolvedValue({ data: { token: "new-access", user: {} } });
    const adapter = async (c: import("axios").InternalAxiosRequestConfig) => c.headers.Authorization === "Bearer old-access" ? unauthorized(c) : ok(c, { ok: true });
    const [a, b] = await Promise.all([api.get("/a", { adapter }), api.get("/b", { adapter })]);
    expect(a.data).toEqual({ ok: true }); expect(b.data).toEqual({ ok: true });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(refresh).toHaveBeenCalledWith("/api/v1/auth/refresh", null, expect.objectContaining({ headers: csrfHeaders, withCredentials: true }));
    expect(tokens.access).toBe("new-access");
  });

  it("shares one in-flight refresh between callers (app start + StrictMode)", async () => {
    const refresh = vi.spyOn(axios, "post").mockResolvedValue({ data: { token: "t", user: {} } });
    await Promise.all([refreshSession(), refreshSession()]);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it("sends the user to /login and rejects when the refresh fails", async () => {
    vi.spyOn(axios, "post").mockRejectedValue(new Error("401"));
    const assign = vi.fn(); vi.stubGlobal("location", { ...window.location, assign });
    await expect(api.get("/a", { adapter: async c => unauthorized(c) })).rejects.toBeTruthy();
    expect(assign).toHaveBeenCalledWith("/login"); expect(tokens.access).toBeNull();
    vi.unstubAllGlobals();
  });

  it("does not try to refresh failed /auth/ calls (e.g. a wrong password)", async () => {
    const refresh = vi.spyOn(axios, "post");
    await expect(api.post("/auth/login", {}, { adapter: async c => unauthorized(c) })).rejects.toBeTruthy();
    expect(refresh).not.toHaveBeenCalled();
  });

  it("extracts readable problem details and never throws on odd errors", () => {
    expect(problem({ response: { data: { detail: "Nope" } }, message: "m" })).toBe("Nope");
    expect(problem(new Error("boom"))).toBe("boom");
  });
});
