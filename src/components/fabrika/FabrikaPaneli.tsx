"use client";

/**
 * Seçili varlığın telemetri paneli: kimlik ve durum, arıza simülasyonu düğmesi (arızadaysa kod, süre, kuyruk ve "Çöz"),
 * OEE halkası + kullanılabilirlik/performans/kalite çubukları, dört sensörün canlı değeri ve son 24 sn eğrisi (limit
 * çizgisiyle), makine açıldığında görünen iç bileşenler (sahnedeki numaralı işaretlerle eşleşir) ve bakım geçmişi.
 * Veri üst bileşenden saniyede birkaç kez `Ozet` olarak gelir; panel kendi zamanlayıcısını tutmaz. Kritik aksiyonlar
 * ("Arıza simüle et", "Çöz") dolu ve renkli, gezinme/kapatma düğmeleri çerçevelidir.
 */
import { Cizgi, Halka } from "./Grafik";
import { SEVIYE_RENK } from "./FabrikaHud";
import type { Ozet } from "./fabrika-sim";
import { AKSIYON_ARIZA, AKSIYON_COZ, DURUM_ETIKET, DURUM_RENK, K, MAKINELER, ondalik, rgba, sayi, sensorYaz } from "./fabrika-veri";

const TUR_RENK = { Planlı: K.camgobegi, Kestirimci: K.altin, Arıza: K.hata } as const;

function Ok({ yon }: { yon: 1 | -1 }) {
  return (
    <svg width="12" height="12" viewBox="0 0 12 12" aria-hidden>
      <path d={yon === 1 ? "M4 2l4 4-4 4" : "M8 2L4 6l4 4"} fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

export default function FabrikaPaneli({
  i,
  oz,
  azalt,
  dar,
  baslikRef,
  onKapat,
  onGez,
  onAriza,
  onCoz,
}: {
  i: number;
  oz: Ozet | null;
  azalt: boolean;
  dar: boolean;
  baslikRef: React.RefObject<HTMLHeadingElement | null>;
  onKapat: () => void;
  onGez: (yon: 1 | -1) => void;
  onAriza: (i: number) => void;
  onCoz: () => void;
}) {
  const m = MAKINELER[i];
  const durum = oz?.durum[i] ?? "calisiyor";
  const renk = DURUM_RENK[durum];
  const arizada = oz?.ariza === i;
  const baskaAriza = oz !== null && oz.ariza >= 0 && oz.ariza !== i;
  const o = oz?.oeeler[i];
  const deg = oz?.degerler[i];
  const seri = oz?.seri;
  const grafikW = dar ? 132 : 150;

  return (
    <div className="flex flex-col gap-3">
      {/* başlık */}
      <div className="flex items-start gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] tracking-[0.14em]">
            <span className="rounded-[4px] px-1.5 py-0.5" style={{ color: K.altinAcik, background: rgba(K.altin, 0.12), border: `1px solid ${rgba(K.altin, 0.4)}` }}>
              {m.kod}
            </span>
            <span className="inline-flex items-center gap-1.5 rounded-full px-2 py-0.5" style={{ color: renk, background: rgba(renk, 0.1), border: `1px solid ${rgba(renk, 0.35)}` }}>
              <i className={`inline-block h-1.5 w-1.5 rounded-full ${azalt ? "" : "fabrika-nabiz"}`} style={{ background: renk, boxShadow: `0 0 8px ${renk}` }} />
              {DURUM_ETIKET[durum].toLocaleUpperCase("tr-TR")}
            </span>
          </div>
          <h2 ref={baslikRef} tabIndex={-1} id="fabrika-panel-baslik" className="font-display mt-2 text-[21px] font-semibold leading-tight outline-none md:text-[24px]" style={{ color: K.metin }}>
            {m.ad}
          </h2>
          <p className="mt-0.5 text-[12.5px] leading-snug" style={{ color: K.metinOrta }}>
            {m.tur}
          </p>
        </div>
        <div className="flex shrink-0 items-center gap-1.5">
          {[-1, 1].map((y) => (
            <button
              key={y}
              type="button"
              onClick={() => onGez(y as 1 | -1)}
              aria-label={y === 1 ? "Sonraki varlık" : "Önceki varlık"}
              className="hidden h-9 w-9 place-items-center rounded-full transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2 md:grid"
              style={{ border: `1px solid ${rgba(K.camgobegi, 0.22)}`, color: K.metinOrta, outlineColor: K.altin }}
            >
              <Ok yon={y as 1 | -1} />
            </button>
          ))}
          <button
            type="button"
            onClick={onKapat}
            aria-label="Paneli kapat"
            className="grid h-9 w-9 place-items-center rounded-full transition-colors hover:bg-white/10 focus-visible:outline-2 focus-visible:outline-offset-2"
            style={{ border: `1px solid ${rgba(K.camgobegi, 0.3)}`, color: K.buz, outlineColor: K.altin }}
          >
            <svg width="14" height="14" viewBox="0 0 14 14" aria-hidden>
              <path d="M2 2l10 10M12 2L2 12" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      </div>

      {/* arıza */}
      {arizada ? (
        <div className="rounded-lg px-3.5 py-3" role="alert" style={{ background: `linear-gradient(120deg, ${rgba(K.hata, 0.2)}, ${rgba(K.hata, 0.06)})`, border: `1px solid ${rgba(K.hata, 0.55)}` }}>
          <div className="flex items-center justify-between gap-3">
            <div className="min-w-0">
              <div className="font-mono text-[10.5px] tracking-[0.16em]" style={{ color: K.hata }}>
                ARIZA · {m.arizaKod} · {oz ? `${Math.floor(oz.arizaT / 60)}:${String(Math.floor(oz.arizaT % 60)).padStart(2, "0")}` : ""}
              </div>
              <div className="mt-1 text-[13.5px] font-medium" style={{ color: K.metin }}>
                {m.arizaMetin}
              </div>
              <div className="mt-0.5 text-[11.5px]" style={{ color: K.metinOrta }}>
                Hat %{oz ? Math.round(oz.hiz * 100) : 100} hızda{oz && oz.kuyruk > 0 ? ` · ${oz.kuyruk} ürün kuyrukta` : ""}
              </div>
            </div>
            <button
              type="button"
              data-aksiyon="coz"
              onClick={onCoz}
              className="shrink-0 rounded-full px-4 py-2 font-mono text-[11px] font-semibold tracking-[0.14em] transition-[filter] hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2"
              style={{ ...AKSIYON_COZ, outlineColor: K.neon }}
            >
              ÇÖZ
            </button>
          </div>
        </div>
      ) : (
        <div className="flex items-center justify-between gap-3 rounded-lg px-3.5 py-2.5" style={{ background: rgba(K.hata, 0.06), border: `1px solid ${rgba(K.hata, 0.28)}` }}>
          <span className="min-w-0 text-[12px] leading-snug" style={{ color: K.metinOrta }}>
            {baskaAriza ? "Etkin arıza çözülür, bu varlıkta yenisi başlar" : `${m.arizaKod} · ${m.arizaMetin}`}
          </span>
          <button
            type="button"
            data-aksiyon="ariza"
            onClick={() => onAriza(i)}
            className="flex shrink-0 items-center gap-1.5 rounded-full px-3.5 py-2 font-mono text-[10.5px] font-semibold tracking-[0.14em] transition-[filter] hover:brightness-110 focus-visible:outline-2 focus-visible:outline-offset-2"
            style={{ ...AKSIYON_ARIZA, outlineColor: K.hata }}
          >
            <svg width="13" height="13" viewBox="0 0 24 24" aria-hidden>
              <path d="M12 3l9.5 17h-19L12 3z" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" />
              <path d="M12 10v4.5M12 17.2v.3" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
            </svg>
            ARIZA SİMÜLE ET
          </button>
        </div>
      )}

      {/* OEE */}
      <div className="flex items-center gap-4 rounded-lg px-3.5 py-3" style={{ background: "rgba(4,16,36,0.7)", border: `1px solid ${rgba(K.camgobegi, 0.14)}` }}>
        <Halka oran={o?.oee ?? 0} boyut={86} kalin={6} renk={arizada ? K.hata : K.camgobegi} iz={rgba(K.elektrik, 0.16)}>
          <span className="font-mono text-[18px] font-semibold tabular-nums leading-none" style={{ color: K.metin }}>
            {o ? Math.round(o.oee * 100) : "--"}
            <span className="text-[11px]" style={{ color: K.metinSoluk }}>
              %
            </span>
          </span>
          <span className="mt-1 font-mono text-[9px] tracking-[0.18em]" style={{ color: K.metinSoluk }}>
            OEE
          </span>
        </Halka>
        <div className="min-w-0 flex-1 space-y-1.5">
          {(
            [
              ["Kullanılabilirlik", o?.a],
              ["Performans", o?.p],
              ["Kalite", o?.q],
            ] as const
          ).map(([ad, v]) => (
            <div key={ad}>
              <div className="flex justify-between text-[11px]" style={{ color: K.metinOrta }}>
                <span>{ad}</span>
                <span className="font-mono tabular-nums" style={{ color: K.metin }}>
                  %{v !== undefined ? ondalik(v * 100, 1) : "--"}
                </span>
              </div>
              <div className="mt-0.5 h-1 overflow-hidden rounded-full" style={{ background: rgba(K.elektrik, 0.16) }}>
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${Math.max(0, Math.min(100, (v ?? 0) * 100))}%`,
                    background: arizada ? K.hata : `linear-gradient(90deg, ${K.mavi}, ${K.camgobegi})`,
                    transition: azalt ? "none" : "width .4s ease",
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      </div>

      {/* son olaylar: önce bu makinenin kayıtları, azsa hat geneli */}
      {(() => {
        const tum = oz?.olaylar ?? [];
        const kendi = tum.filter((x) => x.kod === m.kod);
        const liste = [...kendi, ...tum.filter((x) => x.kod !== m.kod)].slice(0, 4);
        return (
          <div className="rounded-lg px-3.5 py-2.5" data-son-olaylar style={{ background: "rgba(4,16,36,0.6)", border: `1px solid ${rgba(K.camgobegi, 0.12)}` }}>
            <div className="mb-2 flex items-center justify-between font-mono text-[10px] tracking-[0.16em]" style={{ color: K.metinSoluk }}>
              <span>SON OLAYLAR</span>
              <span>{kendi.length ? `${m.kod} · ${kendi.length}` : "HAT GENELİ"}</span>
            </div>
            {liste.length === 0 ? (
              <div className="text-[12px]" style={{ color: K.metinOrta }}>
                Kayıt yok
              </div>
            ) : (
              <ol className="relative space-y-1.5 pl-4">
                <i className="absolute bottom-1 left-[3px] top-1 w-px" style={{ background: rgba(K.camgobegi, 0.18) }} aria-hidden />
                {liste.map((x, k) => {
                  const rk = SEVIYE_RENK[x.seviye];
                  const benim = x.kod === m.kod;
                  return (
                    <li key={x.id} className={`relative ${k === 0 && !azalt ? "fabrika-olay-yeni" : ""}`} style={{ opacity: benim ? 1 : 0.72 }}>
                      <i className="absolute -left-4 top-[5px] h-[7px] w-[7px] rounded-full" style={{ background: rk, boxShadow: `0 0 6px ${rk}` }} aria-hidden />
                      <div className="flex items-center gap-2 font-mono text-[10.5px]" style={{ color: K.metinSoluk }}>
                        <span className="tabular-nums">{x.zaman.slice(0, 5)}</span>
                        <span style={{ color: rk }}>{x.seviye}</span>
                        <span className="ml-auto">{x.kod}</span>
                      </div>
                      <div className="mt-0.5 truncate text-[12px]" style={{ color: benim ? K.metin : K.metinOrta }} title={x.metin}>
                        {x.metin}
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </div>
        );
      })()}

      {/* sensörler */}
      <div>
        <div className="mb-1.5 flex items-center justify-between font-mono text-[10px] tracking-[0.16em]" style={{ color: K.metinSoluk }}>
          <span>CANLI SENSÖRLER</span>
          <span>SON 24 SN</span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          {m.sensorler.map((sn, j) => {
            const v = deg?.[j];
            const asim = sn.limit !== undefined && v !== undefined && v > sn.limit;
            const rk = asim ? K.hata : j === 0 ? K.altinAcik : K.camgobegi;
            return (
              <div key={sn.ad} className="overflow-hidden rounded-lg px-3 py-2.5" style={{ background: "rgba(4,16,36,0.72)", border: `1px solid ${asim ? rgba(K.hata, 0.5) : rgba(K.camgobegi, 0.12)}` }}>
                <div className="truncate text-[11px]" style={{ color: K.metinOrta }}>
                  {sn.ad}
                </div>
                <div className="mt-0.5 flex items-baseline gap-1">
                  <span className="font-mono text-[17px] font-semibold tabular-nums leading-none" style={{ color: asim ? K.hata : K.metin }}>
                    {v !== undefined ? sensorYaz(sn, v) : "--"}
                  </span>
                  <span className="font-mono text-[10px]" style={{ color: K.metinSoluk }}>
                    {sn.birim}
                  </span>
                </div>
                <div className="mt-2">
                  <Cizgi veri={seri?.[j] ?? []} w={grafikW} h={30} renk={rk} esik={sn.limit} esikRenk={K.hata} />
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* iç bileşenler */}
      <div className="rounded-lg px-3.5 py-2.5" style={{ background: "rgba(4,16,36,0.6)", border: `1px solid ${rgba(K.camgobegi, 0.12)}` }}>
        <div className="font-mono text-[10px] tracking-[0.16em]" style={{ color: K.metinSoluk }}>
          İÇ BİLEŞENLER · KABUK AÇIK
        </div>
        <ul className="mt-1.5 space-y-1">
          {m.ic.map((p, k) => (
            <li key={p.ad} className="flex items-center gap-2.5 text-[12px]">
              <span className="grid h-[18px] w-[18px] shrink-0 place-items-center rounded-full font-mono text-[10px] font-semibold" style={{ color: "#1a1003", background: K.altin }}>
                {k + 1}
              </span>
              <span className="flex-1 truncate" style={{ color: K.metin }}>
                {p.ad}
              </span>
              <span className="shrink-0 font-mono text-[11px] tabular-nums" style={{ color: K.metinOrta }}>
                {p.deger}
              </span>
            </li>
          ))}
        </ul>
      </div>

      {/* bakım: kestirimci sağlık + geçmiş */}
      <div className="rounded-lg px-3.5 py-2.5" data-bakim style={{ background: "rgba(4,16,36,0.6)", border: `1px solid ${rgba(K.camgobegi, 0.12)}` }}>
        {(() => {
          const h = oz?.saglik[i];
          const gun = oz?.bakimGun[i];
          const rk = h === undefined ? K.metinSoluk : h >= 0.6 ? K.neon : h >= 0.35 ? K.altinAcik : K.hata;
          return (
            <div className="mb-2.5 flex items-center gap-3 border-b pb-2.5" style={{ borderColor: rgba(K.camgobegi, 0.12) }}>
              <Halka oran={h ?? 0} boyut={44} kalin={4} renk={rk} iz={rgba(K.elektrik, 0.16)}>
                <span className="font-mono text-[11px] font-semibold tabular-nums" style={{ color: K.metin }}>
                  {h !== undefined ? Math.round(h * 100) : "--"}
                </span>
              </Halka>
              <div className="min-w-0 flex-1">
                <div className="font-mono text-[10px] tracking-[0.16em]" style={{ color: K.metinSoluk }}>
                  BAKIM · SAĞLIK %{h !== undefined ? Math.round(h * 100) : "--"}
                </div>
                <div className="mt-0.5 text-[13px] font-medium" style={{ color: rk }}>
                  {gun === undefined ? "--" : gun < 1 ? "Bakım gerekli" : `~${Math.round(gun)} gün içinde bakım`}
                </div>
                <div className="text-[11px]" style={{ color: K.metinOrta }}>
                  Son bakım {m.bakim[0]?.tarih ?? "--"} · aşınma tahmini sensör eğiliminden
                </div>
              </div>
            </div>
          );
        })()}
        <div className="flex items-center justify-between font-mono text-[10px] tracking-[0.16em]" style={{ color: K.metinSoluk }}>
          <span>BAKIM GEÇMİŞİ</span>
          <span>
            SONRAKİ PLANLI <span style={{ color: K.altinAcik }}>{m.sonrakiBakim}</span>
          </span>
        </div>
        <ol className="relative mt-2 space-y-2 pl-4">
          <i className="absolute bottom-1 left-[3px] top-1 w-px" style={{ background: rgba(K.camgobegi, 0.2) }} aria-hidden />
          {m.bakim.map((b) => (
            <li key={b.tarih + b.is} className="relative">
              <i className="absolute -left-4 top-[5px] h-[7px] w-[7px] rounded-full" style={{ background: TUR_RENK[b.tur], boxShadow: `0 0 6px ${TUR_RENK[b.tur]}` }} aria-hidden />
              <div className="flex items-center gap-2 font-mono text-[10.5px]" style={{ color: K.metinSoluk }}>
                <span className="tabular-nums">{b.tarih}</span>
                <span className="rounded px-1 py-px text-[9.5px] tracking-[0.08em]" style={{ color: TUR_RENK[b.tur], border: `1px solid ${rgba(TUR_RENK[b.tur], 0.4)}` }}>
                  {b.tur.toLocaleUpperCase("tr-TR")}
                </span>
                <span className="ml-auto tabular-nums">{b.sure}</span>
              </div>
              <div className="mt-0.5 text-[12px]" style={{ color: K.metin }}>
                {b.is}
              </div>
            </li>
          ))}
        </ol>
        <div className="mt-2 font-mono text-[10.5px]" style={{ color: K.metinSoluk }}>
          Toplam çalışma <span style={{ color: K.metinOrta }}>{sayi(m.calismaSaat)} sa</span>
        </div>
      </div>

      <div className="hidden items-center justify-between font-mono text-[10.5px] tracking-[0.08em] md:flex" style={{ color: K.metinSoluk }}>
        <span>Esc ile kapat</span>
        <span>← → varlıklar arası geçiş</span>
      </div>
    </div>
  );
}
