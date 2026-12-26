import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { AuthLayout } from "../components/AuthLayout";
import { api, problem } from "../lib/api";

/** Landing page of the e-mailed reset link: /reset-password?email=...&token=... */
export default function ResetPasswordPage() {
  const { t } = useTranslation();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const [creds] = useState(() => ({ email: params.get("email") ?? "", token: params.get("token") ?? "" }));
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  // keep the token out of the address bar / history once read
  useEffect(() => { window.history.replaceState(null, "", "/reset-password"); }, []);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    if (newPassword !== confirmPassword) { setErr(t("passwordsDoNotMatch")); return; }
    setBusy(true); setErr(""); setMsg("");
    try {
      await api.post("/auth/reset-password", { email: creds.email, token: creds.token, newPassword });
      setMsg(t("resetSuccess"));
      setTimeout(() => nav("/login", { replace: true }), 2000);
    } catch (x) {
      setErr(problem(x));
    } finally {
      setBusy(false);
    }
  };

  if (!creds.email || !creds.token)
    return (
      <AuthLayout>
        <div className="space-y-4 text-center">
          <p role="alert" className="text-sm text-red-400">{t("resetLinkInvalid")}</p>
          <Link to="/login" className="text-sm text-brand hover:underline">{t("backToLogin")}</Link>
        </div>
      </AuthLayout>
    );

  const inp = "input mt-1 border-white/10 bg-white/5 text-slate-100 focus:border-brand focus:outline-none";
  return (
    <AuthLayout>
      <form onSubmit={submit} className="space-y-4">
        <h1 className="text-2xl font-bold">{t("resetPassword")}</h1>
        <label className="block text-sm text-slate-300">
          {t("newPassword")}
          <input className={inp} type="password" autoComplete="new-password" required minLength={8} value={newPassword} onChange={e => setNewPassword(e.target.value)} dir="ltr" />
        </label>
        <label className="block text-sm text-slate-300">
          {t("confirmPassword")}
          <input className={inp} type="password" autoComplete="new-password" required minLength={8} value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} dir="ltr" />
        </label>
        {err && <p role="alert" className="text-sm text-red-400">{err}</p>}
        {msg && <p role="status" className="text-sm text-emerald-400">{msg}</p>}
        <button className="btn-primary w-full" disabled={busy}>{busy ? t("loading") : t("confirm")}</button>
        <Link to="/login" className="block text-center text-sm text-slate-400 hover:text-white">{t("backToLogin")}</Link>
      </form>
    </AuthLayout>
  );
}
