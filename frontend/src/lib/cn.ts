import { clsx, type ClassValue } from "clsx";
import { twMerge } from "tailwind-merge";
export const cn = (...i: ClassValue[]) => twMerge(clsx(i));
export const money = (n: number, cur: string, lang: string) =>
  new Intl.NumberFormat(lang === "ar" ? "ar-SA" : "en-US", { style: "currency", currency: cur, maximumFractionDigits: 2 }).format(n);
/** Gregorian dates in both languages (plain "ar-SA" would render the Hijri calendar). */
export const fmtDateTime = (d: string | Date, lang: string) =>
  new Date(d).toLocaleString(lang === "ar" ? "ar-SA-u-ca-gregory" : "en-GB", { day: "2-digit", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
/** Short currency for chart axes / KPI cards: 125K, 1.2M. */
export const moneyCompact = (n: number, cur: string, lang: string) =>
  new Intl.NumberFormat(lang === "ar" ? "ar-SA" : "en-US", { style: "currency", currency: cur, notation: "compact", maximumFractionDigits: 1 }).format(n);
export const initials = (name?: string) => (name ?? "").trim().split(/\s+/).slice(0, 2).map(w => w[0]?.toUpperCase() ?? "").join("") || "?";
