"use client";

/**
 * Soru kutusu: tek satırlık giriş (Ctrl+K ya da araç rayından açılır), altında önerilen soru çipleri ve kısa cevap kartı.
 * Masaüstünde sahnenin üst ortasında dar şerit, dar ekranda KPI şeridinin altında tam genişlik. Cevap üst bileşende
 * canlı veriyle kurulur (`SoruCevap`); anlaşılmayan soruda örnek sorular önerilir.
 */
import { CornerDownLeft, MessageSquareText, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ORNEK_SORULAR } from "./fabrika-soru";
import { CAM, CAM_SOLUK, K, rgba } from "./fabrika-veri";

export type SoruCevap = { soru: string; baslik: string; metin: string; not?: string; anlasilmadi?: boolean; renk?: string };

const halka = { ["--tw-ring-color" as string]: K.altin };

export function SoruKutusu({ dar, cevap, onSor, onKapat }: { dar: boolean; cevap: SoruCevap | null; onSor: (metin: string) => void; onKapat: () => void }) {
  const [metin, setMetin] = useState("");
  const giris = useRef<HTMLInputElement | null>(null);
  useEffect(() => {
    giris.current?.focus({ preventScroll: true });
  }, []);
  const sor = (m: string) => {
    const t = m.trim();
    if (!t) return;
    setMetin(t);
    onSor(t);
  };
  const cipler = cevap?.anlasilmadi ? ORNEK_SORULAR.slice(0, 3) : ORNEK_SORULAR;
  return (
    <div
      data-arac-panel
      data-soru-kutusu
      data-engel=""
      className={`absolute z-40 ${dar ? "inset-x-3 top-[118px]" : "left-1/2 top-[90px] w-[min(540px,calc(100%-560px))] min-w-[400px] -translate-x-1/2"}`}
    >
      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          sor(metin);
        }}
        className="flex h-10 items-center gap-2 rounded-full pl-3.5 pr-1.5"
        style={{ ...CAM, border: `1px solid ${rgba(K.altinAcik, 0.4)}` }}
      >
        <MessageSquareText size={15} style={{ color: K.altinAcik }} aria-hidden />
        <label htmlFor="fabrika-soru" className="sr-only">
          Fabrikaya soru sorun
        </label>
        <input
          id="fabrika-soru"
          ref={giris}
          value={metin}
          onChange={(e) => setMetin(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Escape") {
              e.preventDefault();
              onKapat();
            }
          }}
          placeholder="Fabrikaya sorun: darboğaz nerede?"
          autoComplete="off"
          className="min-w-0 flex-1 bg-transparent text-[13px] outline-none placeholder:text-[#8fabcf]"
          style={{ color: K.metin }}
        />
        <button type="submit" aria-label="Sor" className="grid h-7 w-7 place-items-center rounded-full outline-none hover:bg-white/10 focus-visible:ring-2" style={{ color: K.metinOrta, ...halka }}>
          <CornerDownLeft size={14} aria-hidden />
        </button>
        <button type="button" onClick={onKapat} aria-label="Soru kutusunu kapat" className="grid h-7 w-7 place-items-center rounded-full outline-none hover:bg-white/10 focus-visible:ring-2" style={{ color: K.metinOrta, ...halka }}>
          <X size={14} aria-hidden />
        </button>
      </form>
      <div className={`mt-1.5 flex gap-1.5 pb-0.5 ${dar ? "overflow-x-auto [scrollbar-width:none]" : "flex-wrap"}`} aria-label="Önerilen sorular">
        {cipler.map((q) => (
          <button
            key={q}
            type="button"
            onClick={() => sor(q)}
            className="shrink-0 whitespace-nowrap rounded-full px-2.5 py-1 text-[11px] outline-none hover:bg-white/10 focus-visible:ring-2"
            style={{ ...CAM, color: K.metinOrta, ...halka }}
          >
            {q}
          </button>
        ))}
      </div>
      {cevap && (
        <div role="status" aria-live="polite" data-soru-cevap className="mt-1.5 rounded-xl px-3.5 py-2.5" style={{ ...CAM, borderColor: rgba(cevap.renk ?? K.camgobegi, 0.35) }}>
          <div className="font-mono text-[10px] tracking-[0.14em]" style={{ color: CAM_SOLUK }}>
            “{cevap.soru}”
          </div>
          <div className="mt-0.5 text-[13.5px] font-semibold leading-snug" style={{ color: cevap.renk ?? K.metin }}>
            {cevap.baslik}
          </div>
          <p className="mt-0.5 text-[12px] leading-snug" style={{ color: K.metinOrta }}>
            {cevap.metin}
          </p>
          {cevap.not && (
            <p className="mt-1 font-mono text-[10px] tracking-[0.08em]" style={{ color: CAM_SOLUK }}>
              {cevap.not}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
