"use client";

/**
 * Tesis geneli göstergeler: üstte KPI şeridi (üretim/saat, OEE, enerji eğrileriyle; hat hızı, depo doluluğu, toplam
 * üretim, saat) ve sol altta olay akışı. İkisi de üst bileşenin saniyede birkaç kez aldığı `Ozet`'ten çizilir.
 * Saat yalnız istemcide yazılır (sunucu çıktısıyla fark olmasın). Şeridin sağ ucunda gündüz/gece anahtarı var
 * (WebGL yoksa gizlenir); yanında açılış turunu yeniden başlatan "Turu izle" düğmesi.
 *
 * KPI durum noktası: rakam boyanmaz, etiketin yanında eşik tabanlı küçük nokta yanar (yeşil iyi, sarı dikkat, kırmızı
 * kritik; kritikte hafif nabız ve ince uyarı ikonu, hareket azaltıldığında sabit). Eşikler: OEE ≥%85 / %70-85 / <%70;
 * üretim seçili düzenin darboğaz tavanına oranı (≥%85 / %70-85 / <%70); enerji birim üretim başına Wh (≤95 / ≤125 /
 * üstü); hat hızı (≥%95 / ≥%70 / altı); depo doluluğu (≤%85 / ≤%95 / üstü, %10 altı da dikkat).
 */
import { Moon, Play, Square, Sun, TriangleAlert } from "lucide-react";
import { Cizgi } from "./Grafik";
import type { Ozet, Seviye } from "./fabrika-sim";
import { CAM, CAM_HATA, CAM_SOLUK, K, ondalik, rgba, sayi } from "./fabrika-veri";

export const SEVIYE_RENK: Record<Seviye, string> = {
  BİLGİ: K.camgobegi,
  UYARI: K.uyari,
  ARIZA: K.hata,
  TAMAM: K.neon,
};

export type KpiDurum = "iyi" | "dikkat" | "kritik";
const DURUM_RENGI: Record<KpiDurum, string> = { iyi: K.neon, dikkat: K.altinAcik, kritik: K.hata };
const esik = (v: number, iyi: number, dikkat: number, buyukIyi = true): KpiDurum =>
  buyukIyi ? (v >= iyi ? "iyi" : v >= dikkat ? "dikkat" : "kritik") : v <= iyi ? "iyi" : v <= dikkat ? "dikkat" : "kritik";

/** tesis göstergelerinin eşik durumları (null: veri yok) */
export function kpiDurumlari(oz: Ozet | null) {
  if (!oz) return null;
  const whAdet = oz.uretimSa > 1 ? (oz.enerji * 1000) / oz.uretimSa : Infinity;
  return {
    uretim: esik(oz.uretimSa / Math.max(1, oz.hedefSa), 0.85, 0.7),
    oee: esik(oz.oee, 0.85, 0.7),
    enerji: esik(whAdet, 95, 125, false),
    whAdet,
    hiz: esik(oz.hiz, 0.95, 0.7),
    depo: oz.depo < 0.1 ? ("dikkat" as KpiDurum) : esik(oz.depo, 0.85, 0.95, false),
  };
}

function DurumNoktasi({ durum, ipucu }: { durum?: KpiDurum; ipucu?: string }) {
  if (!durum) return null;
  const r = DURUM_RENGI[durum];
  return (
    <span className="inline-flex items-center gap-0.5" data-kpi-durum={durum} title={ipucu}>
      <i className={`inline-block h-[6px] w-[6px] shrink-0 rounded-full ${durum === "kritik" ? "fabrika-nabiz" : ""}`} style={{ background: r, boxShadow: `0 0 6px ${rgba(r, 0.8)}` }} aria-hidden />
      {durum === "kritik" && <TriangleAlert size={9} strokeWidth={2.2} style={{ color: CAM_HATA }} aria-hidden />}
      <span className="sr-only">durum {durum}</span>
    </span>
  );
}

function Ayrac({ ek = "" }: { ek?: string }) {
  return <i className={`h-7 w-px shrink-0 ${ek}`} style={{ background: rgba(K.camgobegi, 0.18) }} aria-hidden />;
}

/** küçük oynamalar testere dişi gibi görünmesin: ölçek ortalamanın en az ±%8'i kadar açılır */
function aralik(seri: number[]) {
  if (!seri.length) return { min: undefined, max: undefined };
  const ort = seri.reduce((s, v) => s + v, 0) / seri.length;
  const pay = Math.abs(ort) * 0.08;
  return { min: Math.min(Math.min(...seri), ort - pay), max: Math.max(Math.max(...seri), ort + pay) };
}

function Kpi({ et, deger, birim, seri, renk, ek = "", dar, durum, ipucu }: { et: string; deger: string; birim?: string; seri?: number[]; renk: string; ek?: string; dar: boolean; durum?: KpiDurum; ipucu?: string }) {
  const { min, max } = aralik(seri ?? []);
  return (
    <div className={`flex shrink-0 items-center gap-2.5 ${ek}`}>
      <div>
        <div className="flex items-center gap-1.5 text-[9px] tracking-[0.18em] md:text-[9.5px]" style={{ color: CAM_SOLUK }}>
          {et}
          <DurumNoktasi durum={durum} ipucu={ipucu} />
        </div>
        <div className="flex items-baseline gap-1 whitespace-nowrap">
          <span className="text-[14px] font-semibold tabular-nums leading-tight md:text-[16px]" style={{ color: K.metin }}>
            {deger}
          </span>
          {birim && (
            <span className="text-[9.5px] md:text-[10px]" style={{ color: K.metinSoluk }}>
              {birim}
            </span>
          )}
        </div>
      </div>
      {seri && !dar && (
        <div className="hidden xl:block">
          <Cizgi veri={seri} w={64} h={24} renk={renk} kalin={1.3} min={min} max={max} />
        </div>
      )}
    </div>
  );
}

export function KpiSerit({
  oz,
  zaman,
  azalt,
  dar,
  gece = false,
  onGece,
  tur = false,
  onTur,
  gecmis,
}: {
  oz: Ozet | null;
  zaman: string | null;
  azalt: boolean;
  dar: boolean;
  gece?: boolean;
  onGece?: () => void;
  tur?: boolean;
  onTur?: () => void;
  /** geçmiş oynatılıyorsa o anın saati (SS:DD) */
  gecmis?: string;
}) {
  const ariza = oz !== null && oz.ariza >= 0;
  const d = kpiDurumlari(oz);
  return (
    <div
      className="flex h-[52px] w-full items-center gap-3 overflow-hidden rounded-2xl px-3.5 font-mono md:h-[58px] md:gap-4 md:px-4"
      style={{
        ...CAM,
        border: `1px solid ${ariza ? rgba(K.hata, 0.45) : rgba(K.camgobegi, 0.16)}`,
        transition: azalt ? "none" : "border-color .5s",
      }}
      role="status"
      aria-label="Tesis göstergeleri"
    >
      <div className="hidden shrink-0 flex-col justify-center xl:flex">
        <div className="flex items-center gap-2 text-[10px] tracking-[0.18em]" style={{ color: ariza ? K.hata : K.camgobegi }}>
          <i className={`inline-block h-1.5 w-1.5 rounded-full ${azalt ? "" : "fabrika-nabiz"}`} style={{ background: ariza ? K.hata : K.camgobegi, boxShadow: `0 0 8px ${ariza ? K.hata : K.camgobegi}` }} />
          {gecmis ? `GEÇMİŞ · ${gecmis}` : ariza ? "HAT-3 GÜVENLİ MOD" : "HAT-3 CANLI"}
        </div>
        <div className="mt-0.5 text-[9.5px] tracking-[0.14em]" style={{ color: CAM_SOLUK }}>
          7 VARLIK · VARDİYA B
        </div>
      </div>
      <Ayrac ek="hidden xl:block" />
      <Kpi et="ÜRETİM/SA" deger={oz ? sayi(oz.uretimSa) : "--"} birim="adet" seri={oz?.tesisSeri.uretim} renk={K.camgobegi} dar={dar} durum={d?.uretim} ipucu={oz ? `Darboğaz tavanı ${sayi(oz.hedefSa)} adet/sa` : undefined} />
      <Ayrac />
      <Kpi et="OEE" deger={oz ? `%${ondalik(oz.oee * 100, 1)}` : "--"} seri={oz?.tesisSeri.oee} renk={ariza ? K.hata : K.camgobegi} dar={dar} durum={d?.oee} ipucu="≥%85 iyi · %70-85 dikkat · <%70 kritik" />
      <Ayrac />
      <Kpi et="ENERJİ" deger={oz ? sayi(oz.enerji) : "--"} birim="kW" seri={oz?.tesisSeri.enerji} renk={K.altinAcik} dar={dar} durum={d?.enerji} ipucu={d && Number.isFinite(d.whAdet) ? `${Math.round(d.whAdet)} Wh/adet` : undefined} />
      <Ayrac ek="hidden lg:block" />
      <Kpi et="HAT HIZI" deger={oz ? `%${Math.round(oz.hiz * 100)}` : "--"} renk={K.camgobegi} ek="hidden lg:flex" dar={dar} durum={d?.hiz} />
      <Ayrac ek="hidden xl:block" />
      <Kpi et="DEPO" deger={oz ? `%${Math.round(oz.depo * 100)}` : "--"} renk={K.camgobegi} ek="hidden xl:flex" dar={dar} durum={d?.depo} />
      <Ayrac ek="hidden 2xl:block" />
      <Kpi et="BUGÜN" deger={oz ? sayi(oz.toplam) : "--"} birim="adet" renk={K.camgobegi} ek="hidden 2xl:flex" dar={dar} />
      <div className="ml-auto hidden shrink-0 text-right sm:block">
        <div className="text-[9.5px] tracking-[0.18em]" style={{ color: CAM_SOLUK }}>
          SAAT
        </div>
        <div className="text-[14px] font-semibold tabular-nums md:text-[15px]" style={{ color: K.altinAcik }}>
          {zaman ?? "--:--:--"}
        </div>
      </div>
      {onTur && (
        <button
          type="button"
          data-fabrika-tur
          onClick={onTur}
          aria-pressed={tur}
          aria-label={tur ? "Turu bitir" : "Turu izle: kamera üretim hattını baştan sona gezer"}
          title={tur ? "Turu bitir" : "Turu izle"}
          className="ml-auto flex h-8 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[10px] tracking-[0.14em] outline-none transition-colors hover:bg-white/10 focus-visible:ring-2 sm:ml-0 md:px-2.5 lg:px-3"
          style={{ color: tur ? K.altinAcik : K.metin, border: `1px solid ${tur ? rgba(K.altinAcik, 0.5) : rgba(K.camgobegi, 0.28)}`, ["--tw-ring-color" as string]: K.altin }}
        >
          {tur ? <Square size={11} aria-hidden /> : <Play size={12} aria-hidden />}
          <span className="hidden lg:inline">{tur ? "TURU BİTİR" : "TURU İZLE"}</span>
        </button>
      )}
      {onGece && (
        <button
          type="button"
          onClick={onGece}
          aria-pressed={gece}
          aria-label={gece ? "Gece modu açık, gündüze geç" : "Gece modunu aç"}
          title={gece ? "Gündüz" : "Gece"}
          className={`relative flex h-8 w-[60px] shrink-0 items-center rounded-full p-[3px] outline-none focus-visible:ring-2 ${onTur ? "" : "ml-auto sm:ml-0"}`}
          style={{
            background: gece ? "rgba(10,20,48,0.9)" : rgba(K.mavi, 0.22),
            border: `1px solid ${gece ? rgba(K.camgobegi, 0.35) : rgba(K.altinAcik, 0.35)}`,
            transition: azalt ? "none" : "background-color .6s, border-color .6s",
            ["--tw-ring-color" as string]: K.altin,
          }}
        >
          <Sun size={12} className="absolute left-[9px]" style={{ color: K.altinAcik, opacity: gece ? 0.35 : 0 }} aria-hidden />
          <Moon size={12} className="absolute right-[9px]" style={{ color: K.buz, opacity: gece ? 0 : 0.4 }} aria-hidden />
          <span
            className="grid h-[24px] w-[24px] place-items-center rounded-full"
            style={{
              transform: gece ? "translateX(28px)" : "none",
              background: gece ? K.buz : K.altinAcik,
              boxShadow: `0 0 12px ${gece ? rgba(K.camgobegi, 0.6) : rgba(K.altinAcik, 0.6)}`,
              transition: azalt ? "none" : "transform .5s cubic-bezier(.2,.8,.2,1), background-color .5s",
            }}
            aria-hidden
          >
            {gece ? <Moon size={13} style={{ color: "#0a1530" }} /> : <Sun size={13} style={{ color: "#3a2306" }} />}
          </span>
        </button>
      )}
    </div>
  );
}

/** olay akışı: ortak cam zemin; yazı renkleri açık gri salon üstünde de AA kontrastta (eski satırlar en fazla %20 söner) */
export function OlayAkisi({ oz }: { oz: Ozet | null }) {
  const olaylar = oz?.olaylar.slice(0, 4) ?? [];
  return (
    <div className="rounded-2xl p-2.5" data-olay-akisi style={CAM}>
      <div className="flex items-center justify-between px-1 pb-1.5 font-mono text-[10px] tracking-[0.18em]" style={{ color: CAM_SOLUK }}>
        <span>OLAY AKIŞI</span>
        <span>HAT-3</span>
      </div>
      <ol className="space-y-px font-mono text-[10.5px] leading-[1.45]" aria-live="polite" aria-relevant="additions">
        {olaylar.map((o, k) => (
          <li
            key={o.id}
            className="flex gap-2 rounded-md px-1.5 py-1"
            style={{ opacity: Math.max(0.8, 1 - k * 0.07), background: k === 0 && o.seviye === "ARIZA" ? rgba(K.hata, 0.14) : undefined }}
          >
            <span className="shrink-0 tabular-nums" style={{ color: CAM_SOLUK }}>
              {o.zaman.slice(0, 5)}
            </span>
            <span className="w-[42px] shrink-0" style={{ color: o.seviye === "ARIZA" ? CAM_HATA : SEVIYE_RENK[o.seviye] }}>
              {o.seviye}
            </span>
            <span className="min-w-0 flex-1 truncate" title={`${o.kod} ${o.metin}`} style={{ color: o.seviye === "ARIZA" ? CAM_HATA : K.metin }}>
              <span style={{ color: K.metinOrta }}>{o.kod}</span> {o.metin}
            </span>
          </li>
        ))}
      </ol>
    </div>
  );
}
