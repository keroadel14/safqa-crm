import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api, csrfHeaders, refreshSession, tokens, type Session, type SessionUser } from "./api";
export type User = SessionUser;
interface AuthCtx { user: User | null; ready: boolean; login(e: string, p: string): Promise<void>; completeExternal(code: string): Promise<void>; logout(): Promise<void> }
const Ctx = createContext<AuthCtx | null>(null);
export const useAuth = () => { const c = useContext(Ctx); if (!c) throw new Error("AuthProvider missing"); return c; };

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [ready, setReady] = useState(false);

  // Restore the session from the HttpOnly refresh cookie (nothing about the session is stored in JavaScript-readable storage).
  useEffect(() => {
    let live = true;
    void refreshSession().then(s => { if (!live) return; if (s) setUser(s.user); setReady(true); });
    return () => { live = false; };
  }, []);

  const accept = (s: Session) => { tokens.set(s.token); setUser(s.user); };
  const login = async (email: string, password: string) => { accept((await api.post<Session>("/auth/login", { email, password })).data); };
  const completeExternal = async (code: string) => { accept((await api.post<Session>("/auth/external/exchange", { code })).data); };
  // Wait for the server to revoke the refresh token and clear the cookie before leaving: otherwise a reload (or a
  // closed tab) right after "Sign out" can race the request and restore the session from the still-valid cookie.
  const logout = async () => {
    try { await api.post("/auth/logout", null, { headers: csrfHeaders }); }
    catch { /* offline or already signed out: still clear the local session */ }
    finally { tokens.clear(); setUser(null); }
  };
  return <Ctx.Provider value={{ user, ready, login, completeExternal, logout }}>{children}</Ctx.Provider>;
}