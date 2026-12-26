import { useEffect, useId, useRef, useState } from "react";
import { cn } from "../lib/cn";

/** Smooth path through points (Catmull-Rom -> cubic Bezier). */
function smooth(pts: [number, number][]): string {
  if (pts.length < 2) return pts.length ? `M${pts[0][0]} ${pts[0][1]}` : "";
  let d = `M${pts[0][0]} ${pts[0][1]}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i - 1] ?? pts[i], p1 = pts[i], p2 = pts[i + 1], p3 = pts[i + 2] ?? p2;
    const c1 = [p1[0] + (p2[0] - p0[0]) / 6, p1[1] + (p2[1] - p0[1]) / 6], c2 = [p2[0] - (p3[0] - p1[0]) / 6, p2[1] - (p3[1] - p1[1]) / 6];
    d += ` C${c1[0]} ${c1[1]} ${c2[0]} ${c2[1]} ${p2[0]} ${p2[1]}`;
  }
  return d;
}

/** Tiny trend line for KPI cards. Real data only: renders nothing when there are fewer than two points. */
export function Sparkline({ values, className, color = "#16B4C4" }: { values: number[]; className?: string; color?: string }) {
  const id = useId().replace(/:/g, "");
  if (values.length < 2 || values.every(v => v === values[0])) return null;
  const w = 100, h = 36, min = Math.min(...values), max = Math.max(...values);
  const pts = values.map((v, i): [number, number] => [(i / (values.length - 1)) * w, h - 3 - ((v - min) / (max - min)) * (h - 6)]);
  const line = smooth(pts);
  return (
    <svg viewBox={`0 0 ${w} ${h}`} preserveAspectRatio="none" className={cn("h-9 w-24", className)} aria-hidden>
      <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".28" /><stop offset="1" stopColor={color} stopOpacity="0" /></linearGradient></defs>
      <path d={`${line} L${w} ${h} L0 ${h} Z`} fill={`url(#${id})`} />
      <path d={line} fill="none" stroke={color} strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinecap="round" />
    </svg>
  );
}

export interface Series { name: string; values: number[]; color: string }

/** Two-line area chart (e.g. weighted vs total pipeline per month). Measures its container so text stays readable on phones. */
export function AreaChart({ labels, series, format, axisFormat, ariaLabel }: { labels: string[]; series: Series[]; format: (n: number) => string; axisFormat: (n: number) => string; ariaLabel: string }) {
  const id = useId().replace(/:/g, "");
  const box = useRef<HTMLDivElement>(null);
  const [W, setW] = useState(640);
  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const apply = () => setW(Math.max(260, Math.round(el.clientWidth || 640)));
    apply();
    if (typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(apply);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const H = W < 420 ? 210 : 250, L = 46, R = 22, T = 12, B = 30;
  const max = Math.max(1, ...series.flatMap(s => s.values));
  const nice = Math.pow(10, Math.floor(Math.log10(max))), top = Math.ceil(max / nice) * nice;
  const x = (i: number) => L + (labels.length < 2 ? (W - L - R) / 2 : (i / (labels.length - 1)) * (W - L - R));
  const y = (v: number) => T + (1 - v / top) * (H - T - B);
  const ticks = [0, 1, 2, 3, 4].map(i => (top / 4) * i);
  return (
    <div ref={box} className="w-full">
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} className="block max-w-full" role="img" aria-label={ariaLabel}>
        <defs>{series.map((s, i) => <linearGradient key={i} id={`${id}${i}`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={s.color} stopOpacity=".25" /><stop offset="1" stopColor={s.color} stopOpacity="0" /></linearGradient>)}</defs>
        {ticks.map(tk => (
          <g key={tk}>
            <line x1={L} x2={W - R} y1={y(tk)} y2={y(tk)} className="stroke-slate-200 dark:stroke-white/10" strokeWidth="1" />
            <text x={L - 8} y={y(tk) + 4} textAnchor="end" className="fill-slate-500 text-[11px]">{axisFormat(tk)}</text>
          </g>
        ))}
        {labels.map((l, i) => <text key={`${l}${i}`} x={x(i)} y={H - 9} textAnchor={i === labels.length - 1 && labels.length > 1 ? "end" : "middle"} className="fill-slate-500 text-[11px]">{l}</text>)}
        {series.map((s, si) => {
          const pts = s.values.map((v, i): [number, number] => [x(i), y(v)]);
          const line = smooth(pts);
          return (
            <g key={s.name}>
              {si === 0 && pts.length > 1 && <path d={`${line} L${pts[pts.length - 1][0]} ${y(0)} L${pts[0][0]} ${y(0)} Z`} fill={`url(#${id}${si})`} />}
              <path d={line} fill="none" stroke={s.color} strokeWidth="2.5" strokeLinecap="round" />
              {pts.map((p, i) => <circle key={i} cx={p[0]} cy={p[1]} r="3.5" fill={s.color} className="stroke-white dark:stroke-[#0F1D31]" strokeWidth="2"><title>{`${s.name} · ${labels[i]}: ${format(s.values[i])}`}</title></circle>)}
            </g>
          );
        })}
      </svg>
    </div>
  );
}

export interface Slice { label: string; value: number; color: string }

/** Donut with a centre label. Slices with value 0 are skipped. */
export function Donut({ slices, centerValue, centerLabel, ariaLabel }: { slices: Slice[]; centerValue: string; centerLabel: string; ariaLabel: string }) {
  const total = slices.reduce((s, x) => s + x.value, 0);
  const r = 42, c = 2 * Math.PI * r;
  let acc = 0;
  return (
    <svg viewBox="0 0 120 120" className="h-40 w-40 shrink-0 -rotate-90" role="img" aria-label={ariaLabel}>
      <circle cx="60" cy="60" r={r} fill="none" className="stroke-slate-100 dark:stroke-white/10" strokeWidth="16" />
      {total > 0 && slices.filter(s => s.value > 0).map(s => {
        const len = (s.value / total) * c;
        const el = <circle key={s.label} cx="60" cy="60" r={r} fill="none" stroke={s.color} strokeWidth="16" strokeDasharray={`${Math.max(0, len - 1.5)} ${c - Math.max(0, len - 1.5)}`} strokeDashoffset={-acc}><title>{`${s.label}: ${s.value}`}</title></circle>;
        acc += len; return el;
      })}
      <g className="rotate-90" style={{ transformOrigin: "60px 60px" }}>
        <text x="60" y="60" textAnchor="middle" className="fill-navy text-[20px] font-bold dark:fill-white">{centerValue}</text>
        <text x="60" y="77" textAnchor="middle" className="fill-slate-500 text-[9px]">{centerLabel}</text>
      </g>
    </svg>
  );
}
