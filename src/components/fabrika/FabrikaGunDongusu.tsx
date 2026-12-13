"use client";

/**
 * Gün döngüsü kontrolü ve gökyüzü katmanları.
 *
 * `GunDongusuKart`: saat göstergesi (evre adı ve simgesiyle), döngüyü oynat/durdur, 24 saatlik kaydırıcı (izi
 * gökyüzü renkleriyle boyalı) ve hava seçimi (açık / yağmur / sis). Saat React'e ~4 Hz gelir; kaydırıcı sürüklenince
 * döngü duraklar, saat elle seçilir.
 *
 * `gokyuzuYaz`: rAF döngüsünden her karede çağrılır; React render etmeden kök elemana CSS değişkenleri yazar
 * (tepe/ufuk rengi, karanlık, güneş/ay konumu ve rengi, yıldız ve ufuk tonu ağırlığı). `GokKatmanlari` sahnenin
 * arkasında, `TonKatmani` sahnenin önünde bu değişkenleri okur.
 */
import { useState } from "react";
import { ChevronDown, CloudFog, CloudRain, Moon, Pause, Play, Sun, Sunrise, Sunset } from "lucide-react";
import type { HavaMod } from "./fabrika-hava";
import { type Evre, gokRenk, gunDurumu, rgbYaz, saatYaz } from "./fabrika-gun";
import { CAM, K, rgba } from "./fabrika-veri";

const EVRE_SIMGE: Record<Evre, typeof Sun> = { Şafak: Sunrise, Gündüz: Sun, "Gün batımı": Sunset, Gece: Moon };
const EVRE_RENK: Record<Evre, string> = { Şafak: "#ffb27a", Gündüz: K.sicakAcik, "Gün batımı": "#ff8f5a", Gece: K.buz };

/** kaydırıcı izi: 0-24 saat gökyüzü ufuk renkleri */
const IZ = `linear-gradient(90deg, ${Array.from({ length: 25 }, (_, h) => `${rgbYaz(gokRenk(h).ufuk)} ${((h / 24) * 100).toFixed(1)}%`).join(", ")})`;

/**
 * Değişkenler kök öğeye değil, yalnız onları okuyan iki katmana (`data-gok-katman`) yazılır: kökteki değişken
 * mirasla tüm ekranın (yüzlerce öğe) stilini her karede yeniden hesaplatıyordu. Yalnız değişen değer yazılır.
 */
type GokHedef = { katmanlar: HTMLElement[]; son: Map<string, string> };
const gokOnbellek = new WeakMap<HTMLElement, GokHedef>();

function gokHedef(el: HTMLElement): GokHedef {
  let h = gokOnbellek.get(el);
  if (!h || h.katmanlar.length === 0 || h.katmanlar.some((k) => !k.isConnected)) {
    h = { katmanlar: [...el.querySelectorAll<HTMLElement>("[data-gok-katman]")], son: new Map() };
    gokOnbellek.set(el, h);
  }
  return h;
}

export function gokyuzuYaz(el: HTMLElement | null, saat: number | null, hava: HavaMod) {
  if (!el) return;
  const h = gokHedef(el);
  const st = {
    setProperty(k: string, v: string) {
      if (h.son.get(k) === v) return;
      h.son.set(k, v);
      for (const x of h.katmanlar) x.style.setProperty(k, v);
    },
  };
  if (saat === null) {
    st.setProperty("--gok-a", "0");
    st.setProperty("--ton-a", "0");
    st.setProperty("--yildiz-a", "0");
    st.setProperty("--gunes-a", "0");
    st.setProperty("--hava-a", "0");
    return;
  }
  const g = gunDurumu(saat);
  const { tepe, ufuk } = gokRenk(saat);
  st.setProperty("--gok-tepe", rgbYaz(tepe));
  st.setProperty("--gok-ufuk", rgbYaz(ufuk));
  // gündüz gökyüzü katmanı yarı saydam (koyu lacivert marka zemini altta seçilsin), gece koyuluk artar
  // saydamlıklar %1 adımla yazılır: geçişler saniyeler sürer, fark görünmez; tam ekran katmanlar her karede
  // yeniden boyanmaz (değer ancak birkaç karede bir değişir)
  st.setProperty("--gok-a", (0.42 + 0.3 * g.sicak + 0.22 * g.gece).toFixed(2));
  // güneş (gündüz) ya da ay (gece) diski: sağda doğar, solda batar
  const gunduz = g.yuk >= 0;
  const b = gunduz ? g.aci : g.aci - Math.PI;
  // %0.1 adım (~1 px): disk yumuşak hale olduğu için fark görünmez, değer her karede değişmez
  st.setProperty("--gunes-x", `${(50 + Math.cos(b) * 46).toFixed(1)}%`);
  st.setProperty("--gunes-y", `${(78 - Math.sin(b) * 66).toFixed(1)}%`);
  // ton katmanının çok geniş, yumuşak gradyanı için %1 adım yeterli (tam ekran yeniden boyama seyrekleşir)
  st.setProperty("--ton-x", `${(50 + Math.cos(b) * 46).toFixed(0)}%`);
  st.setProperty("--ton-y", `${(78 - Math.sin(b) * 66).toFixed(0)}%`);
  st.setProperty("--gunes-renk", gunduz ? (g.sicak > 0.45 ? "rgba(255,150,80,0.95)" : "rgba(255,236,190,0.9)") : "rgba(196,214,255,0.8)");
  const ufukSon = Math.min(1, Math.abs(g.yuk) / 0.08);
  const bulut = hava === "acik" ? 1 : 0.35;
  st.setProperty("--gunes-a", (ufukSon * bulut * (gunduz ? 1 : 0.55)).toFixed(2));
  st.setProperty("--yildiz-a", (g.gece * (hava === "acik" ? 0.9 : 0.25)).toFixed(2));
  st.setProperty("--ton-a", (g.sicak * 0.55 * bulut).toFixed(2));
  st.setProperty("--hava-a", hava === "acik" ? "0" : hava === "yagmur" ? (0.35 + 0.2 * g.gece).toFixed(2) : (0.5 - 0.2 * g.gece).toFixed(2));
  st.setProperty("--hava-renk", hava === "yagmur" ? "rgba(30,44,66,0.55)" : `rgba(${g.gece > 0.5 ? "60,78,110" : "200,214,228"},0.42)`);
}

/** sahnenin arkasında: gökyüzü gradyanı, yıldızlar, güneş/ay halesi */
export function GokKatmanlari() {
  return (
    <div data-gok-katman className="pointer-events-none absolute inset-0 overflow-hidden" aria-hidden>
      <div className="absolute inset-0" style={{ background: "linear-gradient(to bottom, var(--gok-tepe, transparent), var(--gok-ufuk, transparent) 78%)", opacity: "var(--gok-a, 0)" }} />
      <div
        className="absolute inset-x-0 top-0 h-[70%]"
        style={{
          opacity: "var(--yildiz-a, 0)",
          backgroundImage:
            "radial-gradient(1.2px 1.2px at 12% 18%, #fff 50%, transparent 51%), radial-gradient(1px 1px at 27% 42%, #dfe9ff 50%, transparent 51%), radial-gradient(1.4px 1.4px at 44% 12%, #fff 50%, transparent 51%), radial-gradient(1px 1px at 63% 30%, #cfe0ff 50%, transparent 51%), radial-gradient(1.3px 1.3px at 78% 9%, #fff 50%, transparent 51%), radial-gradient(1px 1px at 88% 36%, #e6eeff 50%, transparent 51%), radial-gradient(1px 1px at 6% 52%, #cfe0ff 50%, transparent 51%), radial-gradient(1.1px 1.1px at 36% 64%, #fff 50%, transparent 51%), radial-gradient(1px 1px at 55% 50%, #dfe9ff 50%, transparent 51%), radial-gradient(1.2px 1.2px at 94% 58%, #fff 50%, transparent 51%)",
          backgroundSize: "340px 260px",
          maskImage: "linear-gradient(to bottom, black 30%, transparent)",
          WebkitMaskImage: "linear-gradient(to bottom, black 30%, transparent)",
        }}
      />
      <div
        className="absolute h-[46vmin] w-[46vmin] -translate-x-1/2 -translate-y-1/2 rounded-full"
        style={{
          left: "var(--gunes-x, 50%)",
          top: "var(--gunes-y, 50%)",
          opacity: "var(--gunes-a, 0)",
          background: "radial-gradient(circle, var(--gunes-renk, transparent) 0%, transparent 8%, transparent 9%), radial-gradient(circle, var(--gunes-renk, transparent) 0%, rgba(0,0,0,0) 62%)",
          filter: "blur(2px)",
          mixBlendMode: "screen",
          // kendi katmanında: güneş kaydıkça alttaki tam ekran gökyüzü katmanı her karede yeniden boyanmaz
          willChange: "transform",
        }}
      />
    </div>
  );
}

/** sahnenin önünde: şafak/gün batımı ufuk tonu ve kapalı hava pusu (tıklamayı engellemez) */
export function TonKatmani() {
  return (
    <div data-gok-katman className="pointer-events-none absolute inset-0" aria-hidden>
      <div
        className="absolute inset-0"
        style={{
          opacity: "var(--ton-a, 0)",
          background: "radial-gradient(90% 80% at var(--ton-x, 50%) var(--ton-y, 80%), rgba(255,140,70,0.55), rgba(255,110,80,0.18) 45%, transparent 75%)",
          mixBlendMode: "soft-light",
        }}
      />
      <div className="absolute inset-0" style={{ opacity: "var(--hava-a, 0)", background: "linear-gradient(to top, var(--hava-renk, transparent), transparent 70%)" }} />
    </div>
  );
}

export function GunDongusuKart({
  saat,
  aktif,
  oynuyor,
  hava,
  azalt,
  dar,
  onOynat,
  onSaat,
  onHava,
}: {
  saat: number;
  /** döngü motoru sürüyor mu (false: el ile gündüz/gece anahtarı) */
  aktif: boolean;
  oynuyor: boolean;
  hava: HavaMod;
  azalt: boolean;
  dar: boolean;
  onOynat: () => void;
  onSaat: (h: number) => void;
  onHava: (h: HavaMod) => void;
}) {
  // dar ekranda kart kapalı başlar (yalnız saat ve oynat); dokununca kaydırıcı ve hava açılır
  const [acik, setAcik] = useState(false);
  const genis = !dar || acik;
  const g = gunDurumu(saat);
  const Simge = EVRE_SIMGE[g.evre];
  const renk = EVRE_RENK[g.evre];
  const HAVA: { id: HavaMod; ad: string; S: typeof Sun }[] = [
    { id: "acik", ad: "Açık", S: Sun },
    { id: "yagmur", ad: "Yağmur", S: CloudRain },
    { id: "sis", ad: "Sis", S: CloudFog },
  ];
  return (
    <div className={`rounded-xl backdrop-blur-md ${dar ? "px-2.5 py-2" : "px-3 py-2.5"}`} style={{ ...CAM, background: "rgba(4,14,30,0.72)" }} role="group" aria-label="Gün döngüsü ve hava">
      <div className="flex items-center gap-2.5">
        <span className="grid h-8 w-8 shrink-0 place-items-center rounded-full" style={{ background: rgba(renk, 0.14), boxShadow: `0 0 16px ${rgba(renk, 0.35)}`, border: `1px solid ${rgba(renk, 0.4)}` }}>
          <Simge size={15} style={{ color: renk }} aria-hidden />
        </span>
        <button
          type="button"
          data-gun-ac
          disabled={!dar}
          aria-expanded={genis}
          aria-label={dar ? (acik ? "Gün döngüsü ayarlarını gizle" : "Gün döngüsü ayarlarını göster") : undefined}
          onClick={() => setAcik(!acik)}
          className="min-w-0 flex-1 rounded-md text-left leading-tight focus-visible:outline-none focus-visible:ring-2 disabled:cursor-default"
          style={{ ["--tw-ring-color" as string]: K.sicak }}
        >
          <div className="flex items-center gap-1 font-mono text-[9.5px] tracking-[0.2em]" style={{ color: K.metinSoluk }}>
            {aktif ? "GÜN DÖNGÜSÜ" : "EL İLE"}
            {dar && <ChevronDown size={11} aria-hidden style={{ transform: acik ? "rotate(180deg)" : "none", transition: azalt ? "none" : "transform .3s" }} />}
          </div>
          <div className="flex items-baseline gap-2">
            <span className="font-mono text-[17px] font-semibold tabular-nums" style={{ color: K.metin }}>
              {saatYaz(saat)}
            </span>
            <span className="truncate text-[11.5px]" style={{ color: renk }}>
              {g.evre}
            </span>
          </div>
        </button>
        <button
          type="button"
          data-dongu-dugme
          onClick={onOynat}
          aria-pressed={aktif && oynuyor}
          aria-label={aktif && oynuyor ? "Gün döngüsünü duraklat" : "Gün döngüsünü oynat"}
          className="grid h-8 w-8 shrink-0 place-items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2"
          style={{ color: K.metin, border: `1px solid ${rgba(K.camgobegi, 0.3)}`, background: aktif && oynuyor ? rgba(K.camgobegi, 0.16) : "transparent", ["--tw-ring-color" as string]: K.sicak }}
        >
          {aktif && oynuyor ? <Pause size={13} aria-hidden /> : <Play size={13} aria-hidden />}
        </button>
      </div>
      {genis && (
        <>
      <label className="mt-2 block">
        <span className="sr-only">Günün saati</span>
        <input
          type="range"
          data-saat-kaydirici
          min={0}
          max={1439}
          step={1}
          value={Math.floor(saat * 60) % 1440}
          aria-valuetext={`${saatYaz(saat)}, ${g.evre}`}
          onChange={(e) => onSaat(Number(e.target.value) / 60)}
          className="fab-saat h-1.5 w-full cursor-pointer appearance-none rounded-full"
          style={{ background: IZ }}
        />
      </label>
      <div className="mt-1 flex justify-between font-mono text-[9px] tabular-nums" style={{ color: K.metinSoluk }} aria-hidden>
        <span>00</span>
        <span>06</span>
        <span>12</span>
        <span>18</span>
        <span>24</span>
      </div>
      <div className="mt-2 grid grid-cols-3 gap-1 rounded-lg p-0.5" style={{ background: "rgba(3,12,26,0.6)", border: `1px solid ${rgba(K.camgobegi, 0.12)}` }} role="radiogroup" aria-label="Hava">
        {HAVA.map(({ id, ad, S }) => {
          const sec = hava === id;
          return (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={sec}
              data-hava={id}
              onClick={() => onHava(id)}
              className={`flex items-center justify-center gap-1 rounded-md py-1 text-[10.5px] focus-visible:outline-none focus-visible:ring-2 ${azalt ? "" : "transition-colors"}`}
              style={{ color: sec ? K.metin : K.metinSoluk, background: sec ? rgba(K.camgobegi, 0.16) : "transparent", ["--tw-ring-color" as string]: K.sicak }}
            >
              <S size={11} aria-hidden />
              {ad}
            </button>
          );
        })}
      </div>
        </>
      )}
    </div>
  );
}

/** kaydırıcı başparmağı (Tailwind ile biçimlenemeyen sözde öğeler) */
export const SAAT_STIL = `
.fab-saat::-webkit-slider-thumb{-webkit-appearance:none;width:14px;height:14px;border-radius:50%;background:#fff;border:2px solid ${K.sicak};box-shadow:0 0 10px ${rgba(K.sicak, 0.7)}}
.fab-saat::-moz-range-thumb{width:12px;height:12px;border-radius:50%;background:#fff;border:2px solid ${K.sicak};box-shadow:0 0 10px ${rgba(K.sicak, 0.7)}}
`;
