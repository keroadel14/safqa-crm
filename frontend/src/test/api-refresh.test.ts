import axios from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api, problem, tokens } from "../lib/api";

describe("api client", () => {
  beforeEach(() => { tokens.set("old-access", "old-refresh"); });

  it("attaches the bearer token", async () => {
    let seen = "";
    await api.get("/x", { adapter: async c => { seen = String(c.headers.Authorization); return { data: {}, status: 200, statusText: "", headers: {}, config: c }; } });
    expect(seen).toBe("Bearer old-access");
  });

  it("uses ONE refresh call for concurrent 401s, retries each request, and stores the rotated pair", async () => {
    const refresh = vi.spyOn(axios, "post").mockResolvedValue({ data: { token: "new-access", refreshToken: "new-refresh" } });
    const hits: string[] = [];
    const adapter = async (c: import("axios").InternalAxiosRequestConfig) => {
      hits.push(String(c.headers.Authorization));
      if (c.headers.Authorization === "Bearer old-access") return Promise.reject({ config: c, response: { status: 401, data: {}, headers: {}, config: c, statusText: "" }, isAxiosError: true });
      return { data: { ok: true }, status: 200, statusText: "", headers: {}, config: c };
    };
    const [a, b] = await Promise.all([api.get("/a", { adapter }), api.get("/b", { adapter })]);
    expect(a.data).toEqual({ ok: true }); expect(b.data).toEqual({ ok: true });
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(tokens.refresh).toBe("new-refresh"); expect(tokens.access).toBe("new-access");
  });

  it("extracts readable problem details and never throws on odd errors", () => {
    expect(problem({ response: { data: { detail: "Nope" } }, message: "m" })).toBe("Nope");
    expect(problem(new Error("boom"))).toBe("boom");
  });
});
