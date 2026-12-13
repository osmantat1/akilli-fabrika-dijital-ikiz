/**
 * Doğal dille soru: Türkçe metni niyete eşler (dil modeli yok). Metin küçük harfe çevrilir, Türkçe karakterler
 * sadeleşir, kelimeler kök başlangıcıyla anahtar tablosuna karşılaştırılır; her niyet eşleşen köklerin puanını toplar,
 * en yüksek puanlı niyet (eşik üstündeyse) seçilir. Makine adı/kodu ayrıca aranır: "ROB-02 ne durumda" gibi.
 * Cevabın kendisi (kamera, kart, katman) üst bileşende canlı simülasyon verisinden kurulur.
 */
import { AGV_I, DEPO_I } from "./fabrika-veri";

export type Niyet = "dusukOee" | "darbogaz" | "makine" | "sicak" | "gecmis" | "depo" | "bakim" | "ariza" | "enerji";
export type SoruAnlam = { niyet: Niyet; makine: number | null; saat: number | null };

export const ORNEK_SORULAR = ["Darboğaz nerede?", "En sıcak makine hangisi?", "Bakımı yaklaşan makine?", "Son 6 saatte ne oldu?"];

export function sadelestir(s: string) {
  return s
    .toLocaleLowerCase("tr-TR")
    .replace(/ç/g, "c")
    .replace(/ğ/g, "g")
    .replace(/ı/g, "i")
    .replace(/ö/g, "o")
    .replace(/ş/g, "s")
    .replace(/ü/g, "u")
    .replace(/â/g, "a")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

/** niyet başına [kök, puan]; kök kelimenin başıyla eşleşir */
const TABLO: Record<Exclude<Niyet, "makine">, [string, number][]> = {
  dusukOee: [["duran", 3], ["durus", 3], ["duruyor", 2], ["dusuk", 2], ["verimsiz", 3], ["kotu", 2], ["zayif", 2], ["oee", 1.5], ["verim", 1.5], ["performans", 1.5]],
  darbogaz: [["darbogaz", 4], ["bogaz", 3], ["tikan", 3], ["yavaslat", 3], ["kisit", 2], ["kuyruk", 2], ["yigil", 2], ["birik", 2]],
  sicak: [["sicak", 3.5], ["isin", 3], ["derece", 2.5], ["hararet", 3], ["isi", 2], ["yuksek sicak", 1]],
  gecmis: [["dun", 4], ["gecmis", 3], ["oldu", 2.5], ["olmus", 2.5], ["once", 1.5], ["saat", 1], ["gece", 1.5], ["bugun", 1.5]],
  depo: [["depo", 2.5], ["doluluk", 3], ["dolu", 2], ["raf", 2], ["stok", 3], ["sevkiyat", 3], ["tir", 2], ["palet", 2]],
  bakim: [["bakim", 4], ["servis", 2.5], ["yaklas", 2], ["asinma", 3], ["saglik", 3], ["kestirim", 3], ["omur", 3], ["risk", 2]],
  ariza: [["ariza", 4], ["sorun", 3], ["hata", 3], ["alarm", 3], ["problem", 3], ["bozuk", 3], ["bozul", 3], ["sikinti", 2.5]],
  enerji: [["enerji", 4], ["elektrik", 3], ["tuketim", 3], ["tuketen", 3], ["kw", 3], ["guc", 2.5], ["watt", 3], ["harca", 2]],
};
const MAKINE_SOZ: [string, number][] = [
  ["cnc", 0], ["isleme", 0], ["freze", 0],
  ["rob01", 1], ["kaynak", 1],
  ["rob02", 2], ["montaj", 2],
  ["kal", 3], ["kalite", 3], ["muayene", 3], ["kamera", 3],
  ["pak", 4], ["paket", 4], ["koli", 4],
  ["agv", AGV_I], ["otonom", AGV_I], ["arac", AGV_I],
  ["dep01", DEPO_I], ["vinc", DEPO_I], ["istif", DEPO_I],
];
const MAKINE_FIIL: [string, number][] = [["git", 2], ["goster", 2], ["durum", 2.5], ["nasil", 1.5], ["bak", 1.5], ["ac", 1], ["odaklan", 2]];

export function soruAnla(metin: string): SoruAnlam | null {
  const s = sadelestir(metin);
  if (!s) return null;
  // "rob 02", "rob-02", "cnc 01" → tek kelime
  const birlesik = s.replace(/\b(rob|cnc|kal|pak|agv|dep)\s+0?(\d)\b/g, "$10$2");
  const kelimeler = birlesik.split(" ");
  const var_ = (kok: string) => (kok.includes(" ") ? birlesik.includes(kok) : kelimeler.some((k) => k.startsWith(kok)));

  let makine: number | null = null;
  for (const [k, i] of MAKINE_SOZ) {
    if (kelimeler.some((w) => w === k || (k.length > 3 && w.startsWith(k)))) {
      makine = i;
      break;
    }
  }
  const saatEs = birlesik.match(/son (\d+) saat/);
  let saat = saatEs ? Math.min(24, Math.max(1, Number(saatEs[1]))) : null;
  if (saat === null && var_("dun")) saat = 24;

  const puan: Partial<Record<Niyet, number>> = {};
  for (const [n, l] of Object.entries(TABLO) as [Exclude<Niyet, "makine">, [string, number][]][]) {
    let p = 0;
    for (const [k, w] of l) if (var_(k)) p += w;
    if (p) puan[n] = p;
  }
  if (saatEs) puan.gecmis = (puan.gecmis ?? 0) + 2;
  // "en" + üstünlük: en sıcak / en çok tüketen / en düşük
  if (makine !== null) {
    let p = 3;
    for (const [k, w] of MAKINE_FIIL) if (var_(k)) p += w;
    puan.makine = p;
    // makine adı geçen soruda tesis geneli niyetler (en sıcak, en düşük) zayıflar
    for (const n of ["dusukOee", "sicak", "enerji"] as const) if (puan[n]) puan[n]! -= 1.5;
  }
  // depo hem makine hem niyet: doluluk/sevkiyat geçiyorsa depo niyeti
  if (makine === DEPO_I && puan.depo) puan.depo += 1;
  if (var_("depo") && makine === null) makine = DEPO_I;

  let en: Niyet | null = null;
  for (const [n, p] of Object.entries(puan) as [Niyet, number][]) if (en === null || p > puan[en]!) en = n;
  if (en === null || puan[en]! < 2.5) return null;
  return { niyet: en, makine, saat };
}
