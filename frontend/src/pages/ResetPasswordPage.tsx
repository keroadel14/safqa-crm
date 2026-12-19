import { useEffect, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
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
      <div className="grid min-h-dvh place-items-center p-4">
        <div className="card w-full max-w-sm space-y-4 text-center">
          <p role="alert" className="text-sm text-red-600">{t("resetLinkInvalid")}</p>
          <Link to="/login" className="text-sm text-primary hover:underline">{t("backToLogin")}</Link>
        </div>
      </div>
    );

  return (
    <div className="grid min-h-dvh place-items-center p-4">
      <form onSubmit={submit} className="card w-full max-w-sm space-y-4">
        <h1 className="text-center text-xl font-semibold">{t("resetPassword")}</h1>
        <label className="block text-sm">
          {t("newPassword")}
          <input className="input mt-1" type="password" autoComplete="new-password" required minLength={8} value={newPassword} onChange={e => setNewPassword(e.target.value)} dir="ltr" />
        </label>
        <label className="block text-sm">
          {t("confirmPassword")}
          <input className="input mt-1" type="password" autoComplete="new-password" required minLength={8} value={confirmPassword} onChange={e => setConfirmPassword(e.target.value)} dir="ltr" />
        </label>
        {err && <p role="alert" className="text-sm text-red-600">{err}</p>}
        {msg && <p role="status" className="text-sm text-green-600">{msg}</p>}
        <button className="btn-primary w-full" disabled={busy}>{busy ? t("loading") : t("confirm")}</button>
        <Link to="/login" className="block text-center text-sm text-gray-500 hover:underline">{t("backToLogin")}</Link>
      </form>
    </div>
  );
}
