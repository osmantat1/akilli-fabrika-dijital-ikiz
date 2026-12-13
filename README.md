# Akıllı Fabrika Dijital İkizi

Bir üretim tesisinin tarayıcıda çalışan, etkileşimli 3D dijital ikizi. CNC'den depoya yedi
varlık (CNC, iki robot kol, kalite kontrol, paketleme, AGV, akıllı depo) konveyör hattı
üzerinde birlikte çalışır. Bir makineye tıklayınca kabuğu açılır ve telemetri paneli gelir;
arıza simülasyonu hattı yavaşlatır, kuyruk biriktirir.

> Ekrandaki sayılar tarayıcıdaki simülasyon modelinden gelir; gerçek bir fabrikaya ya da canlı
> veriye bağlı değildir.

**Canlı site (AWS Amplify):** https://osman-tat.amplify.app/  
**Yedek:** https://fabrika.osmantat.com.tr

## Özellikler
- Gerçekçi fabrika salonu ve makineler: Blender'da modellendi, ortam kapatma (AO) pişirildi, GLB olarak yüklenir
- Tıklanabilir makineler, telemetri paneli, KPI şeridi (üretim/sa, OEE, enerji, hat hızı, depo)
- Arıza simülasyonu ve arıza anlatısı, olay akışı
- Gün döngüsü (gece/gündüz), hava durumu (açık, yağmur, sis), açılış turu
- Geçmişe dönüp zaman şeridinde oynatma
- Mobil, tablet ve masaüstü düzeni; WebGL yoksa yedek görünüm
- **Fiziksel | Dijital perdesi:** sürüklenen ayırıcının sağında aynı an dijital ikiz gölgelendiricisiyle (kenar parlaması, dünya ızgarası, tarama bandı) çizilir
- **Drone açılışı:** sahne hazır olunca kamera tesisin üstünden alçalır, çatı kalkar, kesit maket görünüme oturur
- **Arıza sinematiği:** dönen ikaz lambası huzmesi, kısa kamera sarsıntısı, ekran kenarında kırmızı nabız
- **IoT veri akışı:** makinelerden bulut düğümüne akan veri paketleri; arızalı makinenin hattı kırmızı
- **Maket modu:** tilt-shift ile minyatür maket görünümü
- **Sunum modu:** tek tıkla ~40 sn'lik anlatımlı akış (ikiz → perde → arıza → çözüm → toparlanma)
- Renk disiplini: normal durum soğuk tonlarda; kehribar yalnız uyarı, kırmızı yalnız arıza

## Teknoloji ve gerekçeleri
| Seçim | Neden |
|---|---|
| Next.js 16 + React 19 | Statik çıktı (tek sayfa), kolay yayın, TypeScript |
| Three.js (doğrudan, sarmalayıcısız) | Sahne, son işleme (bloom, GTAO) ve kare bütçesi üzerinde tam denetim |
| Blender + Python betikleri | Modeller kodla üretilir, tekrar üretilebilir (`scripts/fabrika-blender/uret.sh`) |
| GLB + meshopt sıkıştırma | 9 model toplam ~9 MB; tek seferde yüklenip holografik sahneden gerçekçiye geçer |
| Tailwind CSS 4 | Arayüz katmanı (HUD, paneller) için hızlı, tutarlı stil |
| GSAP | Kamera geçişleri ve açılış turu |

Performans: sahne görünmezken çizim durur, cihaz gücüne göre çözünürlük (DPR) uyarlanır,
gölge yalnız geniş ekranda ve seyrek güncellenir; zayıf cihazda hafif sahneye düşülür.

## Yapı
```
src/app/                    layout + tek sayfa
src/components/fabrika/     sahne (fabrika-3b.ts), simülasyon (fabrika-sim.ts), HUD ve paneller
public/fabrika/             GLB modeller + HDR ortam ışığı
scripts/fabrika-blender/    Blender model üretim betikleri
```

## Çalıştırma
```bash
npm install
npm run dev      # http://localhost:3000
npm run build && npm start
docker compose up -d --build   # http://127.0.0.1:3600
```

## Yarışma
Fırat Üniversitesi AWS Student Builder Group, Front-End Hackathon. Şartname özeti:
[docs/sartname.md](docs/sartname.md).

## İlgili sistemler
- Vault notu: `_Knowledge/Projeler/aws-yarisma.md`
