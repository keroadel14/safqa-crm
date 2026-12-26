import { useEffect, useRef } from "react";
import { useTranslation } from "react-i18next";
import { useNavigate, useSearchParams } from "react-router-dom";
import { AuthLayout } from "../components/AuthLayout";
import { useAuth } from "../lib/auth";

/** Landing page of Google/GitHub sign-in: swaps the one-time code (single use, 60 s) for a session. */
export default function AuthCallbackPage() {
  const { t } = useTranslation();
  const { completeExternal } = useAuth();
  const nav = useNavigate();
  const [params] = useSearchParams();
  const started = useRef(false);

  useEffect(() => {
    if (started.current) return;          // the code is single use: never exchange it twice (React StrictMode runs effects twice in dev)
    started.current = true;
    const code = params.get("code");
    window.history.replaceState(null, "", "/auth/callback");
    if (!code) { nav("/login?error=external_failed", { replace: true }); return; }
    completeExternal(code).then(() => nav("/dashboard", { replace: true })).catch(() => nav("/login?error=external_failed", { replace: true }));
  }, [completeExternal, nav, params]);

  return (
    <AuthLayout>
      <p role="status" className="py-8 text-center text-slate-300">{t("signingIn")}</p>
    </AuthLayout>
  );
}
