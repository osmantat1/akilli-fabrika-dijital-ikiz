/**
 * Küçük SVG grafikler: çizgi (sparkline, isteğe bağlı dolgu ve eşik çizgisi) ve halka gösterge.
 * Veri saniyede birkaç kez gelir; yol dizesi her render'da yeniden kurulur (48 nokta, maliyet önemsiz).
 */
import { useId } from "react";

export function Cizgi({
  veri,
  w,
  h,
  renk,
  dolgu = true,
  esik,
  esikRenk,
  min,
  max,
  kalin = 1.5,
}: {
  veri: number[];
  w: number;
  h: number;
  renk: string;
  dolgu?: boolean;
  esik?: number;
  esikRenk?: string;
  min?: number;
  max?: number;
  kalin?: number;
}) {
  const id = useId();
  if (!veri.length) return <svg width={w} height={h} aria-hidden />;
  let lo = min ?? Math.min(...veri);
  let hi = max ?? Math.max(...veri);
  if (esik !== undefined && min === undefined) lo = Math.min(lo, esik);
  if (esik !== undefined && max === undefined) hi = Math.max(hi, esik);
  if (hi - lo < 1e-6) {
    hi += 1;
    lo -= 1;
  }
  const pad = 2;
  const x = (i: number) => (i / (veri.length - 1)) * w;
  const y = (v: number) => pad + (1 - (v - lo) / (hi - lo)) * (h - pad * 2);
  let d = "";
  veri.forEach((v, i) => (d += `${i ? "L" : "M"}${x(i).toFixed(1)} ${y(v).toFixed(1)}`));
  const son = veri[veri.length - 1];
  return (
    <svg width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="block overflow-visible" aria-hidden>
      <defs>
        <linearGradient id={id} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor={renk} stopOpacity={0.32} />
          <stop offset="100%" stopColor={renk} stopOpacity={0} />
        </linearGradient>
      </defs>
      {esik !== undefined && <line x1={0} x2={w} y1={y(esik)} y2={y(esik)} stroke={esikRenk ?? renk} strokeOpacity={0.55} strokeDasharray="3 3" strokeWidth={1} />}
      {dolgu && <path d={`${d}L${w} ${h}L0 ${h}Z`} fill={`url(#${id})`} />}
      <path d={d} fill="none" stroke={renk} strokeWidth={kalin} strokeLinejoin="round" strokeLinecap="round" />
      <circle cx={w} cy={y(son)} r={2.4} fill={renk} />
    </svg>
  );
}

export function Halka({ oran, boyut, renk, iz, kalin = 6, children }: { oran: number; boyut: number; renk: string; iz: string; kalin?: number; children?: React.ReactNode }) {
  const r = (boyut - kalin) / 2;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative shrink-0" style={{ width: boyut, height: boyut }}>
      <svg width={boyut} height={boyut} className="-rotate-90" aria-hidden>
        <circle cx={boyut / 2} cy={boyut / 2} r={r} fill="none" stroke={iz} strokeWidth={kalin} />
        <circle
          cx={boyut / 2}
          cy={boyut / 2}
          r={r}
          fill="none"
          stroke={renk}
          strokeWidth={kalin}
          strokeLinecap="round"
          strokeDasharray={`${(c * Math.max(0, Math.min(1, oran))).toFixed(1)} ${c.toFixed(1)}`}
          style={{ filter: `drop-shadow(0 0 4px ${renk})`, transition: "stroke-dasharray .4s ease" }}
        />
      </svg>
      <div className="absolute inset-0 flex flex-col items-center justify-center">{children}</div>
    </div>
  );
}
