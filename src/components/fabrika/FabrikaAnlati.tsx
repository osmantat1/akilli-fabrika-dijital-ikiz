"use client";

/**
 * Sahne üstü anlatı kartları. `TurKarti`: açılış turunda kamera bir durağa varınca kayarak gelen istasyon bilgi kartı
 * (istasyon, tek satır açıklama, canlı metrik, önceki/sonraki okları); hareket azaltıldığında tur yalnız elle ilerler. `ArizaKarti`: arıza anlatısının
 * dört adımı (algılandı, etki, yapay zekâ önerisi, çözüldü); adım simülasyonun arıza olaylarından gelir, kart yalnız
 * okunabilsin diye her adımı en az birkaç saniye tutar (üst bileşen). İki kart da `data-fabrika-tur` taşır: içlerine
 * tıklamak ya da tuşa basmak turu kesmez.
 */
import { ChevronLeft, ChevronRight, Sparkles, X } from "lucide-react";
import type { Ozet } from "./fabrika-sim";
import { AI_TESHIS, TUR, enSapan } from "./fabrika-anlati";
import { AKSIYON_COZ, CAM, CAM_HATA, CAM_SOLUK, K, MAKINELER, ondalik, rgba } from "./fabrika-veri";

export const ARIZA_KART_W = 360;

const iki = (n: number) => String(n).padStart(2, "0");

/**
 * İstasyon bilgi kartı (tur): masaüstünde sağdan, dar ekranda alttan kayarak gelir. Oklar ve ilerleme noktaları turu
 * elle kontrole alır (otomatik ilerleme durur, kamera seçilen durağa gider); klavyede ←/→ aynı işi yapar.
 */
export function TurKarti({
  durak,
  gorunur,
  oz,
  dar,
  azalt,
  elle,
  onAtla,
  onGit,
}: {
  durak: number;
  gorunur: boolean;
  oz: Ozet | null;
  dar: boolean;
  azalt: boolean;
  /** tur elle kontrolde (otomatik ilerleme durdu) */
  elle: boolean;
  onAtla: () => void;
  onGit: (durak: number) => void;
}) {
  const d = TUR[Math.min(durak, TUR.length - 1)];
  const m = MAKINELER[d.makine];
  const met = oz ? d.metrik(oz) : null;
  const okStil = (aktif: boolean) => ({
    color: aktif ? K.metin : rgba(K.buz, 0.3),
    border: `1px solid ${aktif ? rgba(K.camgobegi, 0.32) : rgba(K.buz, 0.1)}`,
    ["--tw-ring-color" as string]: K.altin,
  });
  return (
    <div
      data-fabrika-tur
      data-tur-karti
      data-gorunur={gorunur ? "1" : "0"}
      data-engel={gorunur ? "" : undefined}
      // ekran dışına çekilmişken düğmeleri odak almasın
      inert={!gorunur}
      className={`absolute z-30 ${dar ? "inset-x-3 bottom-[22px]" : "bottom-[96px] right-6 w-[380px]"}`}
      style={{
        opacity: gorunur ? 1 : 0,
        transform: gorunur || azalt ? "none" : dar ? "translateY(calc(100% + 30px))" : "translateX(calc(100% + 40px))",
        transition: azalt ? "none" : "opacity .45s ease, transform .65s cubic-bezier(.2,.8,.2,1)",
        pointerEvents: gorunur ? "auto" : "none",
      }}
    >
      <div className="relative overflow-hidden rounded-2xl px-4 pb-3 pt-3 md:px-5" style={{ ...CAM, border: `1px solid ${rgba(K.altinAcik, 0.38)}`, boxShadow: `0 24px 60px rgba(0,0,0,0.45), 0 0 26px ${rgba(K.altin, 0.12)}` }}>
        <i className="absolute inset-y-3 left-0 w-[3px] rounded-r" style={{ background: `linear-gradient(${K.altinAcik}, ${K.altin})` }} aria-hidden />
        <div className="flex items-center gap-2 font-mono text-[10px] tracking-[0.18em]" style={{ color: CAM_SOLUK }}>
          <span style={{ color: K.altinAcik }}>İSTASYON BİLGİ KARTI</span>
          <span className="tabular-nums">
            {iki(durak + 1)}/{iki(TUR.length)}
          </span>
          {elle && <span className="rounded px-1 py-px text-[8.5px]" style={{ color: K.camgobegi, border: `1px solid ${rgba(K.camgobegi, 0.35)}` }}>ELLE</span>}
          <button
            type="button"
            onClick={onAtla}
            aria-label="Turu bitir, kontrolü al"
            className="ml-auto flex h-7 items-center gap-1 rounded-full px-2.5 tracking-[0.12em] outline-none hover:bg-white/10 focus-visible:ring-2"
            style={{ color: K.metinOrta, ["--tw-ring-color" as string]: K.altin }}
          >
            ATLA
            <X size={12} aria-hidden />
          </button>
        </div>
        <div key={durak} className="fabrika-kart-gir" role="status" aria-live="polite">
          <div className="mt-1.5 font-mono text-[10.5px] tracking-[0.14em] md:text-[11px]" style={{ color: K.camgobegi }}>
            {m.kod} · {m.ad.toLocaleUpperCase("tr-TR")}
          </div>
          <div className="mt-0.5 flex items-end justify-between gap-3">
            <h2 className="font-display text-[24px] font-semibold leading-none tracking-[-0.01em] md:text-[30px]" style={{ color: K.metin }}>
              {d.baslik}
            </h2>
            {met && (
              <div className="shrink-0 text-right font-mono">
                <div className="text-[9px] tracking-[0.16em]" style={{ color: CAM_SOLUK }}>
                  {met.et}
                </div>
                <div className="flex items-center justify-end gap-1.5 text-[15px] font-semibold tabular-nums md:text-[17px]" style={{ color: K.altinAcik }}>
                  <i className={`h-1.5 w-1.5 rounded-full ${azalt ? "" : "fabrika-nabiz"}`} style={{ background: K.neon, boxShadow: `0 0 6px ${K.neon}` }} aria-hidden />
                  {met.deger}
                </div>
              </div>
            )}
          </div>
          <p className="mt-2 text-[12.5px] leading-snug md:text-[13px]" style={{ color: K.metinOrta }}>
            {d.metin}
          </p>
        </div>
        {/* önceki / sonraki ve ilerleme noktaları: tıklamak turu elle kontrole alır */}
        <div className="mt-2.5 flex items-center gap-2">
          <button
            type="button"
            data-tur-ok="geri"
            onClick={() => durak > 0 && onGit(durak - 1)}
            aria-disabled={durak === 0}
            aria-label="Önceki istasyon"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full outline-none hover:bg-white/10 focus-visible:ring-2"
            style={okStil(durak > 0)}
          >
            <ChevronLeft size={15} aria-hidden />
          </button>
          <span className="flex flex-1 items-center justify-center gap-1.5">
            {TUR.map((t, k) => (
              <button
                key={k}
                type="button"
                onClick={() => onGit(k)}
                aria-label={`${k + 1}. durak: ${MAKINELER[t.makine].kod}`}
                aria-current={k === durak ? "step" : undefined}
                className="grid h-6 place-items-center rounded-full outline-none focus-visible:ring-2"
                style={{ width: k === durak ? 26 : 14, ["--tw-ring-color" as string]: K.altin, transition: azalt ? "none" : "width .3s" }}
              >
                <i className="block h-[5px] w-full rounded-full" style={{ background: k === durak ? K.altinAcik : k < durak ? rgba(K.altin, 0.55) : rgba(K.buz, 0.2) }} />
              </button>
            ))}
          </span>
          <button
            type="button"
            data-tur-ok="ileri"
            onClick={() => durak + 1 < TUR.length && onGit(durak + 1)}
            aria-disabled={durak + 1 >= TUR.length}
            aria-label="Sonraki istasyon"
            className="grid h-8 w-8 shrink-0 place-items-center rounded-full outline-none hover:bg-white/10 focus-visible:ring-2"
            style={okStil(durak + 1 < TUR.length)}
          >
            <ChevronRight size={15} aria-hidden />
          </button>
        </div>
        {!dar && (
          <div className="mt-2 text-center font-mono text-[9.5px] tracking-[0.14em]" style={{ color: CAM_SOLUK }}>
            ← → İSTASYONLAR · SÜRÜKLEME YA DA BAŞKA TUŞ TURU BİTİRİR
          </div>
        )}
      </div>
    </div>
  );
}

export const ADIMLAR = ["ALGILANDI", "ETKİ", "AI ÖNERİSİ", "ÇÖZÜLDÜ"] as const;

/** teknisyenin canlı durumu (simülasyondan): yolda / onarımda */
function TeknisyenSatiri({ oz, i }: { oz: Ozet | null; i: number }) {
  const tk = oz?.teknisyen;
  if (!tk || tk.hedef !== i || tk.faz === "us" || tk.faz === "donuyor") return null;
  return (
    <p className="mt-1.5 flex items-center gap-1.5 font-mono text-[10.5px] tracking-[0.06em]" style={{ color: K.metinOrta }}>
      <i className="h-1.5 w-1.5 rounded-full" style={{ background: "#ff7a1a" }} aria-hidden />
      Teknisyen {tk.faz === "gidiyor" ? `yolda · varış ~${Math.max(1, Math.round(tk.eta))} sn` : `onarımda · ~${Math.ceil(tk.kalan)} sn`}
    </p>
  );
}

export function ArizaKarti({
  i,
  adim,
  sure,
  oz,
  dar,
  azalt,
  onCoz,
}: {
  i: number;
  adim: number;
  sure: string;
  oz: Ozet | null;
  dar: boolean;
  azalt: boolean;
  onCoz: () => void;
}) {
  const m = MAKINELER[i];
  const cozuldu = adim >= 3;
  const vurgu = cozuldu ? K.neon : CAM_HATA;
  const sap = oz && !cozuldu ? enSapan(oz, i) : null;
  const ai = AI_TESHIS[i];
  return (
    <div
      data-fabrika-tur
      data-engel=""
      className={`absolute z-30 ${dar ? "inset-x-3 bottom-[124px]" : "right-6 top-[92px]"}`}
      style={{ width: dar ? undefined : ARIZA_KART_W }}
    >
      <div
        className="relative overflow-hidden rounded-2xl px-4 pb-3.5 pt-3 backdrop-blur-md"
        style={{
          background: cozuldu ? "linear-gradient(160deg, rgba(6,40,30,0.86), rgba(3,14,20,0.9))" : "linear-gradient(160deg, rgba(52,10,20,0.9), rgba(14,6,16,0.92))",
          border: `1px solid ${rgba(vurgu, 0.5)}`,
          boxShadow: `0 24px 60px rgba(0,0,0,0.45), 0 0 30px ${rgba(vurgu, 0.16)}`,
          transition: azalt ? "none" : "background .6s, border-color .6s, box-shadow .6s",
        }}
      >
        <div className="flex items-center justify-between font-mono text-[10.5px] tracking-[0.12em]">
          <span style={{ color: vurgu }}>
            {m.kod} · {m.arizaKod}
          </span>
          <span className="tabular-nums" style={{ color: K.metinSoluk }}>
            {sure}
          </span>
        </div>
        {/* dört adımlı ilerleme: geçilen adımlar dolu, etkin adım parlak */}
        <ol className="mt-2 grid grid-cols-4 gap-1.5 font-mono text-[8.5px] tracking-[0.1em] md:text-[9px]" aria-label="Arıza adımları">
          {ADIMLAR.map((a, k) => (
            <li key={a} aria-current={k === adim ? "step" : undefined}>
              <i
                className="block h-[3px] rounded-full"
                style={{
                  background: k < adim ? rgba(k === 3 ? K.neon : K.altinAcik, 0.6) : k === adim ? vurgu : rgba(K.buz, 0.14),
                  boxShadow: k === adim ? `0 0 8px ${vurgu}` : "none",
                  transition: azalt ? "none" : "background .5s",
                }}
              />
              <span className="mt-1 block truncate" style={{ color: k === adim ? K.metin : k < adim ? K.metinOrta : K.metinSoluk }}>
                {a}
              </span>
            </li>
          ))}
        </ol>
        <div className="mt-2.5 min-h-[74px]" role="status" aria-live="polite">
          {adim === 0 && (
            <>
              <h3 className="text-[15px] font-semibold leading-tight" style={{ color: K.metin }}>
                Sensör sapması algılandı
              </h3>
              <p className="mt-1 text-[12.5px] leading-snug" style={{ color: K.metinOrta }}>
                {m.arizaMetin}.{" "}
                {sap && (
                  <>
                    {sap.ad} <b style={{ color: K.hata }}>{sap.deger}</b> (normal {sap.taban}, ×{ondalik(sap.oran, 1)}).
                  </>
                )}
              </p>
            </>
          )}
          {adim === 1 && (
            <>
              <h3 className="text-[15px] font-semibold leading-tight" style={{ color: K.metin }}>
                Hat güvenli moda alındı
              </h3>
              <div className="mt-2 grid grid-cols-3 gap-2 font-mono">
                {[
                  ["HAT HIZI", oz ? `%${Math.round(oz.hiz * 100)}` : "--"],
                  ["KUYRUK", oz ? `${oz.kuyruk} ürün` : "--"],
                  ["TESİS OEE", oz ? `%${ondalik(oz.oee * 100, 1)}` : "--"],
                ].map(([e, v]) => (
                  <div key={e}>
                    <div className="text-[8.5px] tracking-[0.14em]" style={{ color: K.metinSoluk }}>
                      {e}
                    </div>
                    <div className="text-[15px] font-semibold tabular-nums" style={{ color: K.altinAcik }}>
                      {v}
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
          {adim === 2 && (
            <>
              <h3 className="flex items-center gap-1.5 text-[15px] font-semibold leading-tight" style={{ color: K.metin }}>
                <Sparkles size={14} style={{ color: K.altinAcik }} aria-hidden />
                Yapay zekâ önerisi
                <span className="ml-auto font-mono text-[10px] font-normal tracking-[0.1em]" style={{ color: K.metinSoluk }}>
                  güven %{Math.round(ai.guven * 100)}
                </span>
              </h3>
              <p className="mt-1 text-[12px] leading-snug" style={{ color: K.metinOrta }}>
                <span style={{ color: K.metinSoluk }}>Kök neden: </span>
                {ai.neden}
              </p>
              <p className="mt-1 text-[12px] leading-snug" style={{ color: K.metin }}>
                <span style={{ color: K.metinSoluk }}>Öneri: </span>
                {ai.oneri}
              </p>
              <TeknisyenSatiri oz={oz} i={i} />
              {oz?.teknisyen.onay ? (
                <div className="mt-2.5 flex h-8 items-center justify-center gap-2 rounded-full font-mono text-[10.5px] tracking-[0.12em]" role="status" style={{ color: K.neon, border: `1px solid ${rgba(K.neon, 0.45)}` }}>
                  <i className={`h-1.5 w-1.5 rounded-full ${azalt ? "" : "fabrika-nabiz"}`} style={{ background: K.neon }} aria-hidden />
                  ÖNERİ ONAYLANDI · {oz.teknisyen.faz === "tamir" ? `UYGULANIYOR ~${Math.ceil(oz.teknisyen.kalan)} SN` : `TEKNİSYEN YOLDA ~${Math.max(1, Math.round(oz.teknisyen.eta))} SN`}
                </div>
              ) : (
              <button
                type="button"
                onClick={onCoz}
                data-aksiyon="coz"
                className="mt-2.5 h-8 w-full rounded-full font-mono text-[10.5px] font-semibold tracking-[0.14em] outline-none transition-[filter] hover:brightness-110 focus-visible:ring-2"
                style={{ ...AKSIYON_COZ, ["--tw-ring-color" as string]: K.buz }}
              >
                ÖNERİYİ UYGULA · ÇÖZ
              </button>
              )}
            </>
          )}
          {cozuldu && (
            <>
              <h3 className="text-[15px] font-semibold leading-tight" style={{ color: K.neon }}>
                Arıza çözüldü
              </h3>
              <p className="mt-1 text-[12.5px] leading-snug" style={{ color: K.metinOrta }}>
                {m.arizaKod} giderildi, hat normal hıza dönüyor. Duruş süresi {sure}.
              </p>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
