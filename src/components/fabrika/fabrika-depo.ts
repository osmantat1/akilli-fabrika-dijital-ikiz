/**
 * Gerçekçi görünümde depo detayı (prosedürel, InstancedMesh): her dolu raf gözünde ahşap palet ve üstünde hizalı,
 * gözden göze değişen yük düzeni (iki katlı streçli koliler, tek kat büyük koliler, uzun koliler, küçük koli bloğu);
 * gözlerin altında tel ızgara raf tabanı, kirişte barkod etiket plakaları, koridor zemin şeritleri, koridor başında
 * dikkat taraması, AGV şarj istasyonu ve sevkiyatta paletleri tıra taşıyan transpalet. Doluluk simülasyonun depo yuvalarından gelir
 * (`dolu`): KPI'daki depo yüzdesiyle aynı veri. Matrisler yalnız doluluk değişince yazılır.
 * Hafif kademede ızgara, etiket ve streç katmanı kurulmaz.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { AGV_ROTA, DEPO, DEPO_YUVA, depoYuva } from "./fabrika-veri";

/** koli yerleşimi: [boy x, yükseklik, boy z, x, y (palet üstünden), z] */
type Koli = [number, number, number, number, number, number];
type Duzen = { koli: Koli[]; strec: [number, number, number] | null };

function izgara(nx: number, ny: number, nz: number, w: number, h: number, d: number, bosluk = 0.012): Koli[] {
  const l: Koli[] = [];
  const kw = w / nx - bosluk, kh = h / ny - bosluk, kd = d / nz - bosluk;
  for (let a = 0; a < nx; a++) for (let b = 0; b < ny; b++) for (let c = 0; c < nz; c++) l.push([kw, kh, kd, -w / 2 + (a + 0.5) * (w / nx), (b + 0.5) * (h / ny), -d / 2 + (c + 0.5) * (d / nz)]);
  return l;
}
const DUZENLER: Duzen[] = [
  { koli: izgara(2, 2, 2, 0.86, 0.54, 0.7), strec: [0.9, 0.56, 0.74] },
  { koli: izgara(2, 1, 2, 0.86, 0.36, 0.7), strec: null },
  { koli: izgara(1, 1, 2, 0.86, 0.5, 0.7), strec: null },
  { koli: izgara(3, 2, 2, 0.86, 0.48, 0.7), strec: [0.9, 0.5, 0.74] },
];
const KOLI_MAX = Math.max(...DUZENLER.map((d) => d.koli.length));
const PALET_Y = 0.12;

function paletGeo() {
  const p: THREE.BufferGeometry[] = [];
  // üst tahtalar (derinlik boyunca), takozlar, alt kızaklar
  for (let i = 0; i < 5; i++) p.push(new THREE.BoxGeometry(0.95, 0.022, 0.12).translate(0, PALET_Y - 0.011, -0.34 + i * 0.17));
  for (const x of [-0.4, 0, 0.4]) for (const z of [-0.34, 0, 0.34]) p.push(new THREE.BoxGeometry(0.1, 0.078, 0.12).translate(x, 0.022 + 0.039, z));
  for (const x of [-0.4, 0, 0.4]) p.push(new THREE.BoxGeometry(0.12, 0.022, 0.8).translate(x, 0.011, 0));
  return mergeGeometries(p.map((g) => g.toNonIndexed()));
}

function tuvalDoku(w: number, h: number, ciz: (g: CanvasRenderingContext2D) => void, tekrar = false) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  if (g) ciz(g);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (tekrar) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

export type DepoDetay = {
  grup: THREE.Group;
  /** transpaleti operatörün önüne koyar: (x, z) operatör, yon yürüyüş yönü (XZ, +x'ten), yuklu: palet taşınıyor */
  transpalet: (x: number, z: number, yon: number, yuklu: boolean) => void;
  guncelle: (dolu: Uint8Array) => void;
  tasinan: () => THREE.Object3D;
  ortam: (carpan: number) => void;
  /** kameranın depoya uzaklığı (m): uzakta görünmeyecek ince ayrıntı çizilmez */
  uzaklik: (d: number) => void;
  birak: () => void;
};

export function depoDetayKur(opt: { koliMat: THREE.Material; golgeli: boolean; hafif: boolean; ortam: THREE.Texture | null }): DepoDetay {
  const grup = new THREE.Group();
  grup.name = "depo-detay";
  const atilacak: { dispose: () => void }[] = [];
  const k = <T extends { dispose: () => void }>(x: T) => (atilacak.push(x), x);
  const stdler: THREE.MeshStandardMaterial[] = [];
  const std = (p: THREE.MeshStandardMaterialParameters) => {
    const m = k(new THREE.MeshStandardMaterial({ envMap: opt.ortam, envMapIntensity: 0.7, ...p }));
    stdler.push(m);
    return m;
  };

  const ahsap = std({ color: "#b48a5a", roughness: 0.85 });
  // streç: ucuz saydam katman (ışıksız, yalnız ortam yansıması yok); yakın planda tüm yükü kapladığı için pahalı gölgelendirici kullanılmaz
  const strecMat = k(new THREE.MeshBasicMaterial({ color: "#dfe8ee", transparent: true, opacity: 0.22, depthWrite: false }));
  const kutu = k(new THREE.BoxGeometry(1, 1, 1));
  const palet = k(paletGeo());

  const paletler = new THREE.InstancedMesh(palet, ahsap, DEPO_YUVA);
  const koliler = new THREE.InstancedMesh(kutu, opt.koliMat, DEPO_YUVA * KOLI_MAX);
  const strec = opt.hafif ? null : new THREE.InstancedMesh(kutu, strecMat, DEPO_YUVA);
  // raftaki yükler gölge vermez ve almaz: raf gözü zaten gölgede kalıyor, yüzlerce örnekte gölge örneklemesi kare
  // süresine belirgin yük bindiriyordu. Görüş dışındayken depo hiç çizilmesin: sınır küresi örneklerden hesaplanır
  for (const m of [paletler, koliler]) m.frustumCulled = true;

  grup.add(paletler, koliler);
  if (strec) grup.add(strec);

  // koliler gözden göze hafif ton farkı (aynı karton dokusu)
  const renk = new THREE.Color();
  for (let i = 0; i < DEPO_YUVA * KOLI_MAX; i++) koliler.setColorAt(i, renk.setScalar(0.82 + ((i * 53) % 17) / 70));

  /* sabit detaylar: tel ızgara tabanlar, etiketler, zemin şeritleri; ızgara ve etiket yalnız yakın planda çizilir */
  const ince: THREE.Object3D[] = [];
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const v = new THREE.Vector3();
  const s = new THREE.Vector3();
  if (!opt.hafif) {
    const tel = k(
      tuvalDoku(
        64,
        64,
        (g) => {
          g.clearRect(0, 0, 64, 64);
          g.strokeStyle = "#9aa4ab";
          g.lineWidth = 3;
          for (let i = 0; i <= 64; i += 16) {
            g.beginPath();
            g.moveTo(i, 0);
            g.lineTo(i, 64);
            g.stroke();
          }
          g.lineWidth = 1.6;
          for (let i = 0; i <= 64; i += 8) {
            g.beginPath();
            g.moveTo(0, i);
            g.lineTo(64, i);
            g.stroke();
          }
        },
        true,
      ),
    );
    tel.repeat.set(4, 4);
    const izgaraMat = std({ map: tel, alphaTest: 0.4, transparent: false, metalness: 0.6, roughness: 0.45, side: THREE.FrontSide });
    const izgaraM = new THREE.InstancedMesh(k(new THREE.PlaneGeometry(1.08, 0.96).rotateX(-Math.PI / 2)), izgaraMat, DEPO_YUVA);
    const etiketDoku = k(
      tuvalDoku(128, 48, (g) => {
        g.fillStyle = "#f4f1e6";
        g.fillRect(0, 0, 128, 48);
        g.fillStyle = "#1d2630";
        for (let x = 8, i = 0; x < 84; i++) {
          const w = 1 + ((i * 7) % 3);
          g.fillRect(x, 8, w, 32);
          x += w + 1 + ((i * 5) % 2);
        }
        g.fillStyle = "#e0a21c";
        g.fillRect(92, 8, 28, 32);
      }),
    );
    const etiketM = new THREE.InstancedMesh(k(new THREE.PlaneGeometry(0.2, 0.075)), std({ map: etiketDoku, roughness: 0.6 }), DEPO_YUVA);
    for (let i = 0; i < DEPO_YUVA; i++) {
      const [x, y, z] = depoYuva(i);
      const taban = y - 0.25 + 0.04;
      m4.makeTranslation(x, taban + 0.002, z);
      izgaraM.setMatrixAt(i, m4);
      // etiket: kirişin koridora bakan yüzünde
      const yon = x < DEPO.koridor ? 1 : -1;
      q.setFromAxisAngle(v.set(0, 1, 0), (yon * Math.PI) / 2);
      m4.compose(v.set(x + yon * 0.6, taban - 0.05, z), q, s.set(1, 1, 1));
      etiketM.setMatrixAt(i, m4);
    }
    izgaraM.computeBoundingSphere();
    etiketM.computeBoundingSphere();
    grup.add(izgaraM, etiketM);
    ince.push(izgaraM, etiketM);
  }

  // koridor şeritleri: rafların önünde iki sarı çizgi; koridor ağzında sarı-siyah tarama
  const zA = DEPO.z0 - 0.5, zB = DEPO.z0 + DEPO.goz - 0.5;
  const sari = std({ color: "#e8b21f", roughness: 0.55 });
  const serit = (x: number) => new THREE.PlaneGeometry(0.07, zB - zA).rotateX(-Math.PI / 2).translate(x, 0.012, (zA + zB) / 2).toNonIndexed();
  grup.add(new THREE.Mesh(k(mergeGeometries([serit(DEPO.koridor - 0.62), serit(DEPO.koridor + 0.62)])), sari));
  const tarama = k(
    tuvalDoku(
      128,
      32,
      (g) => {
        g.fillStyle = "#151a1f";
        g.fillRect(0, 0, 128, 32);
        g.fillStyle = "#e8b21f";
        for (let x = -32; x < 160; x += 22) {
          g.beginPath();
          g.moveTo(x, 32);
          g.lineTo(x + 11, 32);
          g.lineTo(x + 27, 0);
          g.lineTo(x + 16, 0);
          g.fill();
        }
      },
      false,
    ),
  );
  const agiz = new THREE.Mesh(k(new THREE.PlaneGeometry(1.24, 0.3).rotateX(-Math.PI / 2)), std({ map: tarama, roughness: 0.6 }));
  agiz.position.set(DEPO.koridor, 0.013, zB + 0.2);
  grup.add(agiz);

  // AGV şarj istasyonu: rota köşesinde park alanı, duvar dibinde dolap ve yeşil gösterge
  const [px, pz] = AGV_ROTA[1];
  const ped = k(
    tuvalDoku(128, 128, (g) => {
      g.clearRect(0, 0, 128, 128);
      g.strokeStyle = "#39c86a";
      g.lineWidth = 6;
      g.strokeRect(6, 6, 116, 116);
      g.fillStyle = "#39c86a";
      g.beginPath();
      g.moveTo(70, 26);
      g.lineTo(46, 68);
      g.lineTo(62, 68);
      g.lineTo(56, 102);
      g.lineTo(84, 56);
      g.lineTo(67, 56);
      g.closePath();
      g.fill();
    }),
  );
  const pedM = new THREE.Mesh(k(new THREE.PlaneGeometry(1.15, 1.15).rotateX(-Math.PI / 2)), std({ map: ped, transparent: true, depthWrite: false, roughness: 0.6 }));
  pedM.position.set(px, 0.014, pz + 0.15);
  const dolap = new THREE.Mesh(k(new THREE.BoxGeometry(0.62, 0.95, 0.32)), std({ color: "#2c3740", roughness: 0.5, metalness: 0.4 }));
  dolap.position.set(px, 0.475, pz + 0.95);
  dolap.castShadow = opt.golgeli;
  const led = new THREE.Mesh(k(new THREE.BoxGeometry(0.4, 0.05, 0.02)), k(new THREE.MeshStandardMaterial({ color: "#0b2414", emissive: "#3dff8a", emissiveIntensity: 3 })));
  led.position.set(px, 0.78, pz + 0.785);
  const kol = new THREE.Mesh(k(new THREE.BoxGeometry(0.16, 0.08, 0.34)), std({ color: "#c9a227", roughness: 0.5 }));
  kol.position.set(px, 0.16, pz + 0.66);
  grup.add(pedM, dolap, led, kol);

  // transpalet (sevkiyatta operatörle depo ağzı ile tır arasında taşır): malzeme başına tek birleşik geometri; kol -x
  // ucunda, çatallar +x yönünde. Yük (palet, koliler, streç) yalnız taşırken görünür
  const tp = new THREE.Group();
  const tpYuk: THREE.Object3D[] = [];
  {
    const kutuG = (sx: number, sy: number, sz: number, x: number, y: number, z: number, rz = 0) =>
      new THREE.BoxGeometry(sx, sy, sz).rotateZ(rz).translate(x, y, z).toNonIndexed();
    const sariG = mergeGeometries([kutuG(1.1, 0.06, 0.16, 0, 0.06, -0.2), kutuG(1.1, 0.06, 0.16, 0, 0.06, 0.2), kutuG(0.22, 0.32, 0.56, -0.64, 0.2, 0)]);
    const siyahG = mergeGeometries([kutuG(0.05, 0.95, 0.05, -0.92, 0.62, 0, -0.42), kutuG(0.05, 0.05, 0.36, -1.12, 1.06, 0)]);
    const koliG = mergeGeometries(DUZENLER[0].koli.map(([w, h, d, x, y, z]) => kutuG(w, h, d, x + 0.05, 0.08 + PALET_Y + y, z)));
    const parcalar: [THREE.BufferGeometry, THREE.Material][] = [
      [k(sariG), std({ color: "#e3b021", roughness: 0.45, metalness: 0.3 })],
      [k(siyahG), std({ color: "#1b1f24", roughness: 0.7 })],
      [k(palet.clone().translate(0.05, 0.08, 0)), ahsap],
      [k(koliG), opt.koliMat],
    ];
    if (!opt.hafif) parcalar.push([k(new THREE.BoxGeometry(0.9, 0.56, 0.74).translate(0.05, 0.08 + PALET_Y + 0.28, 0)), strecMat]);
    parcalar.forEach(([g, m], j) => {
      const me = new THREE.Mesh(g, m);
      me.castShadow = opt.golgeli && m !== strecMat;
      tp.add(me);
      if (j >= 2) tpYuk.push(me);
    });
    tp.position.set(16.6, 0, 3.4);
    tp.rotation.y = 0.35;
    grup.add(tp);
  }

  /* doluluk → palet ve yükler (yalnız değişince) */
  const son = new Uint8Array(DEPO_YUVA).fill(2);
  const sifir = new THREE.Matrix4().makeScale(0, 0, 0);
  function guncelle(dolu: Uint8Array) {
    let degisti = false;
    for (let i = 0; i < DEPO_YUVA; i++) {
      if (son[i] === dolu[i]) continue;
      son[i] = dolu[i];
      degisti = true;
      const [x, y, z] = depoYuva(i);
      const taban = y - 0.25 + 0.04;
      const d = DUZENLER[(i * 7 + (i >> 3)) % DUZENLER.length];
      if (dolu[i]) {
        paletler.setMatrixAt(i, m4.makeTranslation(x, taban, z));
        for (let c = 0; c < KOLI_MAX; c++) {
          const kl = d.koli[c];
          if (!kl) koliler.setMatrixAt(i * KOLI_MAX + c, sifir);
          else koliler.setMatrixAt(i * KOLI_MAX + c, m4.compose(v.set(x + kl[3], taban + PALET_Y + kl[4], z + kl[5]), q.identity(), s.set(kl[0], kl[1], kl[2])));
        }
        if (strec) strec.setMatrixAt(i, d.strec ? m4.compose(v.set(x, taban + PALET_Y + d.strec[1] / 2, z), q.identity(), s.set(...d.strec)) : sifir);
      } else {
        paletler.setMatrixAt(i, sifir);
        for (let c = 0; c < KOLI_MAX; c++) koliler.setMatrixAt(i * KOLI_MAX + c, sifir);
        strec?.setMatrixAt(i, sifir);
      }
    }
    if (degisti) {
      paletler.instanceMatrix.needsUpdate = true;
      koliler.instanceMatrix.needsUpdate = true;
      if (strec) strec.instanceMatrix.needsUpdate = true;
      paletler.computeBoundingSphere();
      koliler.computeBoundingSphere();
      strec?.computeBoundingSphere();
    }
  }

  /** vincin taşıdığı yükün altına eklenecek palet (koli modelin kendi parçası) */
  function tasinan() {
    const p = new THREE.Mesh(palet, ahsap);
    p.position.y = -0.21 - PALET_Y;
    p.castShadow = opt.golgeli;
    return p;
  }

  return {
    grup,
    transpalet(x, z, yon, yuklu) {
      tp.position.set(x + Math.cos(yon) * 1.35, 0, z + Math.sin(yon) * 1.35);
      tp.rotation.y = -yon;
      for (const o of tpYuk) o.visible = yuklu;
    },
    guncelle,
    tasinan,
    uzaklik(d) {
      const g = d < 24;
      for (const o of ince) o.visible = g;
      // streç katmanı uzakta ayırt edilmiyor; saydam geçişten çıkar
      if (strec) strec.visible = d < 34;
    },
    /** gece: ortam yansıması salonla birlikte kısılır */
    ortam(c) {
      for (const m of stdler) m.envMapIntensity = 0.7 * c;
    },
    birak() {
      atilacak.forEach((x) => x.dispose());
    },
  };
}
