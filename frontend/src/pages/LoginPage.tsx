import { ArrowRight, Eye, EyeOff, Github, Lock, Mail } from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AuthLayout } from "../components/AuthLayout";
import { api, problem } from "../lib/api";
import { useAuth } from "../lib/auth";

const GoogleG = () => (
  <svg viewBox="0 0 48 48" width="18" height="18" aria-hidden><path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.5 5.4 2.6 13.2l7.9 6.1C12.4 13.5 17.7 9.5 24 9.5z" /><path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.3 5.7c4.3-4 6.9-9.9 6.9-17.1z" /><path fill="#FBBC05" d="M10.5 28.7c-.5-1.4-.8-2.9-.8-4.7s.3-3.3.8-4.7l-7.9-6.1C.9 16.4 0 20.1 0 24s.9 7.6 2.6 10.8l7.9-6.1z" /><path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.3-5.7c-2 1.4-4.9 2.3-8.6 2.3-6.3 0-11.6-4-13.5-9.8l-7.9 6.1C6.5 42.6 14.6 48 24 48z" /></svg>
);
const field = "input ps-10 border-white/10 bg-white/5 text-slate-100 focus:border-brand focus:outline-none";

export default function LoginPage() {
  const { t } = useTranslation();
  const { login } = useAuth();
  const nav = useNavigate();

  const [mode, setMode] = useState<"login" | "reset">("login");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [show, setShow] = useState(false);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [providers, setProviders] = useState<string[]>([]);
  const [params] = useSearchParams();

  // Google / GitHub buttons appear only for providers the server has configured; failures come back as ?error=<code>
  useEffect(() => {
    let live = true;
    api.get<string[]>("/auth/external/providers").then(r => { if (live) setProviders(r.data); }).catch(() => undefined);
    const code = params.get("error");
    if (code) { setErr(t(`extErr_${code}`, { defaultValue: t("extErr_external_failed") })); window.history.replaceState(null, "", "/login"); }
    return () => { live = false; };
  }, [params, t]);

  const submitLogin = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setErr("");
    try {
      await login(email, password);
      nav("/dashboard");
    } catch (x) {
      setErr(problem(x));
    } finally {
      setBusy(false);
    }
  };

  const submitForgot = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setErr("");
    setMsg("");
    try {
      await api.post("/auth/forgot-password", { email });
      setMsg(t("resetLinkSent"));      // same message whether or not the account exists
    } catch (x) {
      setErr(problem(x));
    } finally {
      setBusy(false);
    }
  };

  const emailField = (
    <div>
      <label htmlFor="login-email" className="mb-1 block text-sm text-slate-300">{t("email")}</label>
      <div className="relative">
        <Mail size={18} aria-hidden className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />
        <input id="login-email" className={field} type="email" autoComplete="username" required value={email} onChange={e => setEmail(e.target.value)} dir="ltr" />
      </div>
    </div>
  );

  return (
    <AuthLayout>
      {mode === "login" ? (
        <form onSubmit={submitLogin} className="space-y-4">
          <div>
            <h1 className="text-2xl font-bold">{t("welcomeBack")}</h1>
            <p className="mt-1 text-sm text-slate-300">{t("signInSubtitle")}</p>
          </div>
          {emailField}
          <div>
            <div className="mb-1 flex items-center justify-between text-sm">
              <label htmlFor="login-password" className="text-slate-300">{t("password")}</label>
              <button type="button" onClick={() => { setMode("reset"); setErr(""); setMsg(""); }} className="text-brand hover:underline">
                {t("forgotPassword")}
              </button>
            </div>
            <div className="relative">
              <Lock size={18} aria-hidden className="pointer-events-none absolute start-3 top-1/2 -translate-y-1/2 text-slate-400" />
              <input id="login-password" className={`${field} pe-11`} type={show ? "text" : "password"} autoComplete="current-password" required value={password} onChange={e => setPassword(e.target.value)} dir="ltr" />
              <button type="button" onClick={() => setShow(s => !s)} aria-label={show ? t("hidePassword") : t("showPassword")} aria-pressed={show}
                className="absolute end-1 top-1/2 grid h-9 w-9 -translate-y-1/2 place-items-center rounded-lg text-slate-400 hover:text-white">
                {show ? <EyeOff size={18} /> : <Eye size={18} />}
              </button>
            </div>
          </div>
          {err && <p role="alert" className="text-sm text-red-400">{err}</p>}
          <button className="btn-primary w-full" disabled={busy}>{busy ? t("loading") : <>{t("signIn")}<ArrowRight size={18} className="rtl:rotate-180" aria-hidden /></>}</button>
          {providers.length > 0 && (
            <>
              <div className="flex items-center gap-3 text-xs text-slate-400"><span className="h-px flex-1 bg-white/10" />{t("orContinueWith")}<span className="h-px flex-1 bg-white/10" /></div>
              <div className="grid gap-2 sm:grid-cols-2">
                {providers.includes("google") && <a href="/api/v1/auth/external/google/start" className="btn-ghost border-white/15 text-slate-100 hover:bg-white/10"><GoogleG />Google</a>}
                {providers.includes("github") && <a href="/api/v1/auth/external/github/start" className="btn-ghost border-white/15 text-slate-100 hover:bg-white/10"><Github size={18} aria-hidden />GitHub</a>}
              </div>
            </>
          )}
        </form>
      ) : (
        <form onSubmit={submitForgot} className="space-y-4">
          <div>
            <h1 className="text-2xl font-bold">{t("resetPassword")}</h1>
          </div>
          {emailField}
          {err && <p role="alert" className="text-sm text-red-400">{err}</p>}
          {msg && <p role="status" className="text-sm text-emerald-400">{msg}</p>}
          <button className="btn-primary w-full" disabled={busy}>{busy ? t("loading") : t("sendResetLink")}</button>
          <button type="button" onClick={() => { setMode("login"); setErr(""); setMsg(""); }} className="w-full text-center text-sm text-slate-400 hover:text-white">
            {t("backToLogin")}
          </button>
        </form>
      )}
    </AuthLayout>
  );
}
