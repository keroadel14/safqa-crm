import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { ShellSwitcher } from "../app/ShellSwitcher";
import { Logo } from "./Logo";

/** Shared split-screen layout of the sign-in / reset pages. Always dark (brand look), independent of the app theme. */
export function AuthLayout({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className="dark relative grid min-h-dvh overflow-hidden bg-[#071426] text-slate-100 lg:grid-cols-2">
      {/* decorative background: deep-blue gradient + light swoosh */}
      <div aria-hidden className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_20%_10%,#14335f_0%,#0a1b33_45%,#071426_100%)]" />
      <svg aria-hidden className="pointer-events-none absolute -start-24 bottom-0 h-[70%] w-[70%] rtl:-scale-x-100" viewBox="0 0 600 500" preserveAspectRatio="none">
        <defs><linearGradient id="sw" x1="0" y1="1" x2="1" y2="0"><stop offset="0" stopColor="#16B4C4" stopOpacity=".55" /><stop offset="1" stopColor="#16B4C4" stopOpacity="0" /></linearGradient></defs>
        <path d="M0 140 C 120 260, 260 440, 520 500 L0 500 Z" fill="url(#sw)" />
        <path d="M0 230 C 150 330, 270 460, 430 500 L0 500 Z" fill="#0B2A4A" opacity=".8" />
      </svg>

      <div className="absolute end-4 top-4 z-10"><ShellSwitcher /></div>

      <section className="relative hidden flex-col items-center justify-center gap-6 p-12 text-center lg:flex">
        <Logo size="lg" tone="light" />
        <p className="max-w-xs text-xl font-light leading-snug text-slate-200">{t("tagline")}</p>
      </section>

      <main className="relative z-[1] flex items-center justify-center p-4 sm:p-8">
        <div className="w-full max-w-md rounded-3xl border border-white/10 bg-white/[0.04] p-6 shadow-2xl backdrop-blur sm:p-8">
          <div className="mb-6 flex justify-center lg:hidden"><Logo size="md" tone="light" /></div>
          {children}
        </div>
      </main>
    </div>
  );
}
