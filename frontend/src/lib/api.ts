import axios, { AxiosError, type InternalAxiosRequestConfig } from "axios";

/** Access token lives in memory only (never localStorage). The refresh token is an HttpOnly cookie the browser sends by itself. */
let accessToken: string | null = null;
export const tokens = {
  get access() { return accessToken; },
  set(a: string) { accessToken = a; },
  clear() { accessToken = null; },
};
export interface SessionUser { id: string; email: string; fullName: string; role: "Admin" | "Manager" | "Rep"; organizationId: string }
export interface Session { token: string; user: SessionUser }

/** Custom header required by the cookie-based endpoints (a cross-site form/image request cannot send it). */
export const csrfHeaders = { "X-Requested-With": "orvex" };

export const api = axios.create({ baseURL: "/api/v1", withCredentials: true });
api.interceptors.request.use(c => { const t = tokens.access; if (t) c.headers.Authorization = `Bearer ${t}`; return c; });

let refreshing: Promise<Session | null> | null = null;
/** Silent refresh using the cookie. ONE in-flight call is shared by everyone (app start, parallel 401s, React StrictMode),
 *  so the rotating cookie is never presented twice. Resolves null when there is no valid session. */
export function refreshSession(): Promise<Session | null> {
  refreshing ??= axios.post<Session>("/api/v1/auth/refresh", null, { headers: csrfHeaders, withCredentials: true })
    .then(r => { tokens.set(r.data.token); return r.data; })
    .catch((): Session | null => null)
    .finally(() => { refreshing = null; });
  return refreshing;
}

api.interceptors.response.use(r => r, async (err: AxiosError) => {
  const orig = err.config as (InternalAxiosRequestConfig & { _retry?: boolean }) | undefined;
  if (err.response?.status === 401 && orig && !orig._retry && !orig.url?.includes("/auth/")) {
    orig._retry = true;
    const s = await refreshSession();
    if (s) { orig.headers.Authorization = `Bearer ${s.token}`; return api(orig); }
    tokens.clear(); location.assign("/login");
  }
  return Promise.reject(err);
});
export const problem = (e: unknown) => {
  const d = (e as AxiosError<{ detail?: string; title?: string }>).response?.data;
  return d?.detail ?? d?.title ?? (e as Error).message;
};

export async function downloadFile(path: string, filename: string) {
  const r = await api.get(path, { responseType: "blob" });
  const url = URL.createObjectURL(r.data as Blob);
  const a = document.createElement("a"); a.href = url; a.download = filename; a.click(); URL.revokeObjectURL(url);
}
