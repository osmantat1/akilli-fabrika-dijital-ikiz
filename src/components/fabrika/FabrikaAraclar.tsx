"use client";

/**
 * Sahne araçları: kenarda ince ikon rayı (soru kutusu, ısı haritası, zaman çizelgesi, senaryo, ses) ve açılan dar paneller.
 * Varsayılan hâl kapalı; masaüstünde paneller rayın solunda dar, yarı saydam kutu, dar ekranda sahnenin en fazla
 * %35'ini kaplayan alt çekmece. Zaman çizelgesi masaüstünde altta tek satırlık şerit. Veriyi sahne üstüne yazı olarak
 * değil zemin boyası ve halka olarak gösterir; burada yalnız denetimler, küçük lejant ve sonuç rozetleri var.
 */
import { History, Layers, MessageSquareText, Pause, Play, SlidersHorizontal, Volume2, VolumeX, X } from "lucide-react";
import type { ReactNode } from "react";
import type { IsiMod } from "./fabrika-3b";
import type { SimParam } from "./fabrika-sim";
import { GECMIS_DK, type GecmisAriza, type SenaryoSonuc } from "./fabrika-senaryo";
import { CAM, K, MAKINELER, ondalik, rgba, sayi } from "./fabrika-veri";

export type Arac = "isi" | "zaman" | "senaryo" | "soru";

const halka = { ["--tw-ring-color" as string]: K.altin };

function RayDugme({ etiket, basili, isaret, onClick, children }: { etiket: string; basili: boolean; isaret?: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={basili}
      aria-label={etiket}
      title={etiket}
      className="relative grid h-9 w-9 place-items-center rounded-xl outline-none transition-colors hover:bg-white/10 focus-visible:ring-2"
      style={{ color: basili ? K.altinAcik : K.metinOrta, background: basili ? rgba(K.altin, 0.16) : "transparent", ...halka }}
    >
      {children}
      {isaret && <i className="absolute right-1.5 top-1.5 h-1.5 w-1.5 rounded-full" style={{ background: K.altinAcik, boxShadow: `0 0 6px ${K.altinAcik}` }} aria-hidden />}
    </button>
  );
}

export function AracRayi({
  arac,
  onArac,
  isiAcik,
  senaryoDegisti,
  gecmisMi,
  ses,
  onSes,
  dar,
}: {
  arac: Arac | null;
  onArac: (a: Arac) => void;
  isiAcik: boolean;
  senaryoDegisti: boolean;
  gecmisMi: boolean;
  ses: boolean;
  onSes: () => void;
  dar: boolean;
}) {
  return (
    <div
      role="toolbar"
      aria-label="Sahne araçları"
      aria-orientation={dar ? "horizontal" : "vertical"}
      data-engel=""
      className={`absolute z-30 flex gap-1 rounded-2xl p-1 ${dar ? "bottom-[160px] right-3 flex-row" : "bottom-[96px] right-6 flex-col"}`}
      style={CAM}
    >
      <RayDugme etiket="Soru sor (Ctrl+K)" basili={arac === "soru"} onClick={() => onArac("soru")}>
        <MessageSquareText size={16} aria-hidden />
      </RayDugme>
      <RayDugme etiket="Isı / verim haritası" basili={arac === "isi"} isaret={isiAcik} onClick={() => onArac("isi")}>
        <Layers size={16} aria-hidden />
      </RayDugme>
      <RayDugme etiket="Zaman çizelgesi (son 24 saat)" basili={arac === "zaman"} isaret={gecmisMi} onClick={() => onArac("zaman")}>
        <History size={16} aria-hidden />
      </RayDugme>
      <RayDugme etiket="Senaryo: ya şöyle olsaydı" basili={arac === "senaryo"} isaret={senaryoDegisti} onClick={() => onArac("senaryo")}>
        <SlidersHorizontal size={16} aria-hidden />
      </RayDugme>
      <RayDugme etiket={ses ? "Sesi kapat" : "Tesis sesini aç"} basili={ses} onClick={onSes}>
        {ses ? <Volume2 size={16} aria-hidden /> : <VolumeX size={16} aria-hidden />}
      </RayDugme>
    </div>
  );
}

/** masaüstünde rayın solunda dar kutu, dar ekranda alt çekmece (sahnenin en fazla %35'i) */
export function AracPaneli({ baslik, dar, onKapat, children, genis = false }: { baslik: string; dar: boolean; onKapat: () => void; children: ReactNode; genis?: boolean }) {
  return (
    <section
      aria-label={baslik}
      data-arac-panel
      className={`absolute z-40 flex flex-col ${
        dar ? "inset-x-0 bottom-0 max-h-[35%] rounded-t-2xl px-4 pb-6 pt-2" : `bottom-[96px] right-[76px] rounded-2xl p-3.5 ${genis ? "w-[300px]" : "w-[252px]"}`
      }`}
      style={CAM}
    >
      {dar && <i className="mx-auto mb-1.5 block h-1 w-9 shrink-0 rounded-full" style={{ background: rgba(K.buz, 0.3) }} aria-hidden />}
      <div className="flex items-center justify-between font-mono text-[10px] tracking-[0.18em]" style={{ color: K.camgobegi }}>
        {baslik}
        <button type="button" onClick={onKapat} aria-label="Paneli kapat" className="grid h-7 w-7 place-items-center rounded-full outline-none hover:bg-white/10 focus-visible:ring-2" style={{ color: K.metinOrta, ...halka }}>
          <X size={13} aria-hidden />
        </button>
      </div>
      <div className="mt-1.5 min-h-0 overflow-y-auto" data-lenis-prevent>
        {children}
      </div>
    </section>
  );
}

export const ISI_MODLAR: { mod: IsiMod; ad: string; iyi: string; kotu: string }[] = [
  { mod: "oee", ad: "OEE", iyi: "yüksek", kotu: "düşük" },
  { mod: "sicaklik", ad: "Sıcaklık", iyi: "normal", kotu: "limite yakın" },
  { mod: "darbogaz", ad: "Darboğaz", iyi: "boşta", kotu: "darboğaz" },
];

function Cip({ secili, onClick, children }: { secili: boolean; onClick: () => void; children: ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={secili}
      className="h-7 rounded-full px-2.5 font-mono text-[10.5px] tracking-[0.06em] outline-none transition-colors hover:bg-white/10 focus-visible:ring-2"
      style={{ color: secili ? "#1a1003" : K.metin, background: secili ? K.altinAcik : rgba(K.mavi, 0.16), border: `1px solid ${secili ? K.altinAcik : rgba(K.camgobegi, 0.2)}`, ...halka }}
    >
      {children}
    </button>
  );
}

export function IsiSecim({ mod, onMod }: { mod: IsiMod | null; onMod: (m: IsiMod | null) => void }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      <Cip secili={mod === null} onClick={() => onMod(null)}>
        Kapalı
      </Cip>
      {ISI_MODLAR.map((m) => (
        <Cip key={m.mod} secili={mod === m.mod} onClick={() => onMod(m.mod)}>
          {m.ad}
        </Cip>
      ))}
    </div>
  );
}

/** küçük renk lejantı: yeşil iyi → amber → kırmızı kötü */
export function IsiLejant({ mod, className = "" }: { mod: IsiMod; className?: string }) {
  const m = ISI_MODLAR.find((x) => x.mod === mod)!;
  return (
    <div className={`flex items-center gap-2 font-mono text-[9.5px] tracking-[0.08em] ${className}`} style={{ color: K.metinSoluk }}>
      <span style={{ color: K.metinOrta }}>{m.ad.toLocaleUpperCase("tr-TR")}</span>
      <span>{m.iyi}</span>
      <i className="block h-1.5 w-16 rounded-full" style={{ background: "linear-gradient(90deg, #22d96b, #ff9e1a, #ff3342)" }} aria-hidden />
      <span>{m.kotu}</span>
    </div>
  );
}

const saatYaz = (d: Date) => `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
export const dkZaman = (bitis: number, dk: number) => new Date(bitis - (GECMIS_DK - 1 - dk) * 60_000);

/** zaman çizelgesi: 24 saatlik iz, arıza anları kırmızı; sürükle = geri sar, ▶ 1x/10x/60x, CANLI = şimdiye dön */
export function ZamanSeridi({
  dk,
  oynat,
  arizalar,
  bitis,
  dar,
  onDk,
  onOynat,
  onCanli,
  onKapat,
}: {
  dk: number | null;
  oynat: number;
  arizalar: GecmisAriza[];
  bitis: number;
  dar: boolean;
  onDk: (dk: number) => void;
  onOynat: (h: number) => void;
  onCanli: () => void;
  onKapat?: () => void;
}) {
  const canli = dk === null;
  const deger = canli ? GECMIS_DK - 1 : dk;
  const etiket = canli ? "CANLI" : saatYaz(dkZaman(bitis, deger));
  return (
    <div className={`flex items-center gap-2 font-mono ${dar ? "flex-wrap" : ""}`}>
      <button
        type="button"
        onClick={onCanli}
        aria-pressed={canli}
        className="flex h-7 shrink-0 items-center gap-1.5 rounded-full px-2.5 text-[10px] tracking-[0.14em] outline-none focus-visible:ring-2"
        style={{ color: canli ? K.neon : K.metin, border: `1px solid ${canli ? rgba(K.neon, 0.5) : rgba(K.buz, 0.25)}`, ...halka }}
      >
        <i className="h-1.5 w-1.5 rounded-full" style={{ background: canli ? K.neon : K.metinSoluk, boxShadow: canli ? `0 0 6px ${K.neon}` : "none" }} aria-hidden />
        CANLI
      </button>
      <div className="flex shrink-0 items-center rounded-full p-0.5" style={{ border: `1px solid ${rgba(K.camgobegi, 0.2)}` }}>
        <button
          type="button"
          onClick={() => onOynat(oynat ? 0 : 60)}
          aria-label={oynat ? "Duraklat" : "Oynat"}
          className="grid h-6 w-6 place-items-center rounded-full outline-none hover:bg-white/10 focus-visible:ring-2"
          style={{ color: K.metin, ...halka }}
        >
          {oynat ? <Pause size={12} aria-hidden /> : <Play size={12} aria-hidden />}
        </button>
        {[1, 10, 60].map((h) => (
          <button
            key={h}
            type="button"
            onClick={() => onOynat(h)}
            aria-pressed={oynat === h}
            className="h-6 rounded-full px-1.5 text-[10px] tabular-nums outline-none focus-visible:ring-2"
            style={{ color: oynat === h ? "#1a1003" : K.metinOrta, background: oynat === h ? K.altinAcik : "transparent", ...halka }}
          >
            {h}x
          </button>
        ))}
      </div>
      <div className={`relative h-7 ${dar ? "order-last w-full" : "min-w-0 flex-1"}`}>
        <i className="absolute inset-x-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full" style={{ background: rgba(K.camgobegi, 0.2) }} aria-hidden />
        <i className="absolute left-0 top-1/2 h-[3px] -translate-y-1/2 rounded-full" style={{ width: `${(deger / (GECMIS_DK - 1)) * 100}%`, background: rgba(K.camgobegi, 0.55) }} aria-hidden />
        {arizalar.map((a) => (
          <i
            key={a.bas}
            className="absolute top-1/2 h-3 -translate-y-1/2 rounded-sm"
            title={`${MAKINELER[a.i].kod} ${MAKINELER[a.i].arizaKod}`}
            style={{ left: `${(a.bas / (GECMIS_DK - 1)) * 100}%`, width: `max(3px, ${((a.son - a.bas) / (GECMIS_DK - 1)) * 100}%)`, background: K.hata, boxShadow: `0 0 6px ${rgba(K.hata, 0.7)}` }}
            aria-hidden
          />
        ))}
        <i
          className="pointer-events-none absolute top-1/2 h-4 w-4 -translate-x-1/2 -translate-y-1/2 rounded-full"
          style={{ left: `${(deger / (GECMIS_DK - 1)) * 100}%`, background: canli ? K.neon : K.altinAcik, boxShadow: `0 0 0 3px ${rgba(canli ? K.neon : K.altin, 0.25)}` }}
          aria-hidden
        />
        <input
          type="range"
          min={0}
          max={GECMIS_DK - 1}
          step={1}
          value={Math.round(deger)}
          onChange={(e) => onDk(Number(e.target.value))}
          aria-label="Zaman çizelgesi: son 24 saat"
          aria-valuetext={canli ? "Canlı" : `Saat ${etiket}`}
          className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
        />
      </div>
      <span className="w-11 shrink-0 text-right text-[11px] font-semibold tabular-nums" style={{ color: canli ? K.neon : K.altinAcik }}>
        {etiket}
      </span>
      {onKapat && (
        <button type="button" onClick={onKapat} aria-label="Zaman çizelgesini kapat" className="grid h-7 w-7 shrink-0 place-items-center rounded-full outline-none hover:bg-white/10 focus-visible:ring-2" style={{ color: K.metinOrta, ...halka }}>
          <X size={13} aria-hidden />
        </button>
      )}
    </div>
  );
}

function Delta({ once, sonra, yuzde = false }: { once: number; sonra: number; yuzde?: boolean }) {
  const d = yuzde ? (sonra - once) * 100 : once ? ((sonra - once) / once) * 100 : 0;
  if (Math.abs(d) < 0.05) return <span style={{ color: K.metinSoluk }}>±0</span>;
  const iyi = d > 0;
  return (
    <span className="rounded px-1 text-[9.5px]" style={{ color: iyi ? K.neon : K.hata, background: rgba(iyi ? K.neon : K.hata, 0.12) }}>
      {d > 0 ? "+" : ""}
      {ondalik(d, 1)}
      {yuzde ? " puan" : "%"}
    </span>
  );
}

export function SenaryoPaneli({
  param,
  onParam,
  once,
  sonra,
  olcuyor,
}: {
  param: SimParam;
  onParam: (p: SimParam) => void;
  once: SenaryoSonuc | null;
  sonra: SenaryoSonuc | null;
  olcuyor: boolean;
}) {
  const satir = "flex items-center justify-between gap-2";
  return (
    <div className="space-y-2.5 text-[12px]" style={{ color: K.metinOrta }}>
      <label className="block">
        <span className={`${satir} font-mono text-[10px] tracking-[0.12em]`}>
          BANT HIZI <b className="tabular-nums" style={{ color: K.metin }}>%{Math.round(param.bant * 100)}</b>
        </span>
        <input
          type="range"
          min={60}
          max={140}
          step={5}
          value={Math.round(param.bant * 100)}
          onChange={(e) => onParam({ ...param, bant: Number(e.target.value) / 100 })}
          className="mt-1 w-full"
          style={{ accentColor: K.altinAcik }}
        />
      </label>
      <div className={satir}>
        <span className="font-mono text-[10px] tracking-[0.12em]">ROB-02 İKİNCİ ROBOT</span>
        <button
          type="button"
          role="switch"
          aria-checked={param.rob2}
          aria-label="ROB-02 istasyonuna ikinci robot"
          onClick={() => onParam({ ...param, rob2: !param.rob2 })}
          className="relative h-5 w-9 shrink-0 rounded-full outline-none focus-visible:ring-2"
          style={{ background: param.rob2 ? K.altinAcik : rgba(K.buz, 0.18), ...halka }}
        >
          <i className="absolute top-0.5 h-4 w-4 rounded-full bg-white transition-[left]" style={{ left: param.rob2 ? 18 : 2 }} aria-hidden />
        </button>
      </div>
      <div className={satir}>
        <span className="font-mono text-[10px] tracking-[0.12em]">VARDİYA</span>
        <div className="flex gap-1">
          {([1, 2, 3] as const).map((v) => (
            <Cip key={v} secili={param.vardiya === v} onClick={() => onParam({ ...param, vardiya: v })}>
              {v}
            </Cip>
          ))}
        </div>
      </div>
      <div className="rounded-xl p-2.5 font-mono text-[10.5px]" style={{ background: "rgba(2,8,20,0.45)", border: `1px solid ${rgba(K.camgobegi, 0.12)}` }} aria-live="polite">
        <div className="mb-1 flex justify-between text-[9px] tracking-[0.14em]" style={{ color: K.metinSoluk }}>
          <span>ÖLÇÜLEN · ŞİMDİKİ → SENARYO</span>
          {olcuyor && <span style={{ color: K.altinAcik }}>ÖLÇÜLÜYOR…</span>}
        </div>
        {once && sonra ? (
          <div className="space-y-1">
            <div className={satir}>
              <span>Üretim/sa</span>
              <span className="tabular-nums" style={{ color: K.metin }}>
                {sayi(once.uretimSa)} → {sayi(sonra.uretimSa)} <Delta once={once.uretimSa} sonra={sonra.uretimSa} />
              </span>
            </div>
            <div className={satir}>
              <span>OEE</span>
              <span className="tabular-nums" style={{ color: K.metin }}>
                %{ondalik(once.oee * 100, 1)} → %{ondalik(sonra.oee * 100, 1)} <Delta once={once.oee} sonra={sonra.oee} yuzde />
              </span>
            </div>
            <div className={satir}>
              <span>Günlük</span>
              <span className="tabular-nums" style={{ color: K.metin }}>
                {sayi(once.gunluk)} → {sayi(sonra.gunluk)} <Delta once={once.gunluk} sonra={sonra.gunluk} />
              </span>
            </div>
            <div className={satir}>
              <span>Darboğaz</span>
              <span style={{ color: once.darbogaz === sonra.darbogaz ? K.metin : K.uyari }}>
                {MAKINELER[once.darbogaz].kod} → {MAKINELER[sonra.darbogaz].kod}
              </span>
            </div>
          </div>
        ) : (
          <div style={{ color: K.metinSoluk }}>Ölçülüyor…</div>
        )}
      </div>
      {(param.bant !== 1 || param.rob2 || param.vardiya !== 2) && (
        <button type="button" onClick={() => onParam({ bant: 1, rob2: false, vardiya: 2 })} className="font-mono text-[10px] tracking-[0.14em] underline-offset-2 hover:underline" style={{ color: K.metinSoluk }}>
          ŞİMDİKİ DÜZENE DÖN
        </button>
      )}
    </div>
  );
}
