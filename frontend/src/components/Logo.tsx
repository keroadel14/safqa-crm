import { useId } from "react";
import { cn } from "../lib/cn";

/** The ORVEX mark: a rotated square built from three ribbons with a "V" that breaks out of it. */
export function LogoMark({ className }: { className?: string }) {
  const id = useId().replace(/:/g, "");
  const g = (n: string) => `url(#${id}${n})`;
  return (
    <svg viewBox="2 2 118 94" className={className} role="img" aria-label="ORVEX" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <linearGradient id={`${id}a`} gradientUnits="userSpaceOnUse" x1="4" y1="46" x2="44" y2="6"><stop offset="0" stopColor="#27AFBE" /><stop offset="1" stopColor="#5BDDE2" /></linearGradient>
        <linearGradient id={`${id}b`} gradientUnits="userSpaceOnUse" x1="48" y1="6" x2="78" y2="38"><stop offset="0" stopColor="#2F8DB0" /><stop offset="1" stopColor="#17497A" /></linearGradient>
        <linearGradient id={`${id}c`} gradientUnits="userSpaceOnUse" x1="5" y1="50" x2="44" y2="90"><stop offset="0" stopColor="#2FB0BC" /><stop offset="1" stopColor="#0E7A92" /></linearGradient>
        <linearGradient id={`${id}d`} gradientUnits="userSpaceOnUse" x1="58" y1="84" x2="112" y2="20"><stop offset="0" stopColor="#46CAD0" /><stop offset=".35" stopColor="#2E7FA8" /><stop offset="1" stopColor="#1A3562" /></linearGradient>
        <linearGradient id={`${id}e`} gradientUnits="userSpaceOnUse" x1="34" y1="36" x2="58" y2="82"><stop offset="0" stopColor="#1A98AE" /><stop offset="1" stopColor="#52D6DA" /></linearGradient>
      </defs>
      <polygon points="4.5,45.5 44.5,5.5 44.5,23.9 22.9,45.5" fill={g("a")} />
      <polygon points="47.5,5.5 78,36 68.8,45.2 47.5,23.9" fill={g("b")} />
      <polygon points="4.5,50.5 22.9,50.5 44.5,72.1 44.5,90.5" fill={g("c")} />
      <path d="M34 38 L56 82" stroke={g("e")} strokeWidth="11" fill="none" />
      <path d="M56 84 L111 21" stroke={g("d")} strokeWidth="11" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** Mark + "ORVEX / CRM" wordmark. `tone="light"` is for dark backgrounds (always white text). */
export function Logo({ size = "md", tone = "auto", showText = true, className }: { size?: "sm" | "md" | "lg"; tone?: "auto" | "light"; showText?: boolean; className?: string }) {
  const text = tone === "light" ? "text-white" : "text-navy dark:text-white";
  const sizes = { sm: ["h-8", "text-xl", "text-[9px]"], md: ["h-10", "text-2xl", "text-[10px]"], lg: ["h-16 sm:h-20", "text-4xl sm:text-5xl", "text-sm"] }[size];
  return (
    <span className={cn("inline-flex items-center gap-2.5", className)} dir="ltr">
      <LogoMark className={cn("w-auto shrink-0", sizes[0])} />
      {showText && (
        <span className={cn("flex flex-col items-center leading-none", text)}>
          <span className={cn("font-extrabold tracking-[0.16em]", sizes[1])}>ORVEX</span>
          <span className={cn("mt-1 flex w-full items-center gap-1.5 font-semibold tracking-[0.5em]", sizes[2])}>
            <span className="h-px flex-1 bg-current opacity-60" />CRM<span className="h-px flex-1 bg-current opacity-60" />
          </span>
        </span>
      )}
    </span>
  );
}
