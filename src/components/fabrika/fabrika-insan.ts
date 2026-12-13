/**
 * Çalışan figürleri: prosedürel, stilize, düşük poligonlu (kask, yelek, iş kıyafeti). İskelet yok; her figür kalça,
 * gövde, omuz ve baş eklemlerinden oluşan basit bir hiyerarşi olarak her karede matrise çevrilir ve parça türü başına
 * tek InstancedMesh'e yazılır (bacak, kol, gövde, baş, kask, alet: toplam 6 çizim çağrısı, figür sayısından bağımsız).
 *
 * Pozlar: "dur" (ağırlık aktarımı, ara ara panele uzanan kol), "yuru" (bacak/kol salınımı, hafif sekme), "tamir"
 * (öne eğilme, iki kol önde, sağ elde alet, kısa vuruşlar), "cek" (transpalet kolunu tutarak yürüme).
 * Holografik görünümde parçalar tek bir yarı saydam ışıyan malzemeye geçer.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";

export type Poz = "dur" | "yuru" | "tamir" | "cek";
export type Figur = { x: number; z: number; yon: number; poz: Poz; faz: number; yelek: THREE.Color; kask: THREE.Color };

export const YELEK_OPERATOR = new THREE.Color("#c8e63a");
export const YELEK_TEKNISYEN = new THREE.Color("#ff7a1a");
export const KASK_OPERATOR = new THREE.Color("#ffd21f");
export const KASK_TEKNISYEN = new THREE.Color("#f4f6f8");

const KALCA = 0.92;

function renkli(g: THREE.BufferGeometry, r: number, gr: number, b: number) {
  const n = g.attributes.position.count;
  const c = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.set([r, gr, b], i * 3);
  g.setAttribute("color", new THREE.BufferAttribute(c, 3));
  return g.toNonIndexed();
}

function parcalar() {
  // bacak: pivot kalçada, pantolon + ayakkabı
  const bacak = mergeGeometries([
    renkli(new THREE.CylinderGeometry(0.078, 0.062, 0.82, 8).translate(0, -0.41, 0), 0.13, 0.17, 0.26),
    renkli(new THREE.BoxGeometry(0.12, 0.08, 0.24).translate(0, -0.86, 0.04), 0.06, 0.06, 0.07),
  ]);
  // kol: pivot omuzda, kol + el
  const kol = mergeGeometries([
    renkli(new THREE.CylinderGeometry(0.058, 0.048, 0.56, 7).translate(0, -0.28, 0), 0.14, 0.19, 0.29),
    renkli(new THREE.SphereGeometry(0.05, 7, 5).translate(0, -0.6, 0), 0.86, 0.66, 0.52),
  ]);
  // gövde: pivot kalçada; yelek (örnek rengiyle boyanır), reflektif bant, bel
  const gov = mergeGeometries([
    renkli(new THREE.BoxGeometry(0.4, 0.42, 0.23).translate(0, 0.33, 0), 1, 1, 1),
    renkli(new THREE.BoxGeometry(0.405, 0.045, 0.235).translate(0, 0.26, 0), 0.42, 0.42, 0.42),
    renkli(new THREE.BoxGeometry(0.36, 0.12, 0.21).translate(0, 0.06, 0), 0.22, 0.24, 0.3),
    renkli(new THREE.BoxGeometry(0.3, 0.06, 0.2).translate(0, 0.55, 0), 1, 1, 1),
  ]);
  // baş + boyun (ten rengi); pivot boyun dibinde
  const bas = mergeGeometries([new THREE.CylinderGeometry(0.045, 0.05, 0.08, 6).translate(0, 0.04, 0).toNonIndexed(), new THREE.SphereGeometry(0.105, 10, 8).translate(0, 0.17, 0).toNonIndexed()]);
  // kask: yarım küre + siperlik
  const kask = mergeGeometries([
    new THREE.SphereGeometry(0.122, 12, 6, 0, Math.PI * 2, 0, Math.PI / 2).translate(0, 0.2, 0).toNonIndexed(),
    new THREE.CylinderGeometry(0.14, 0.14, 0.015, 12).translate(0, 0.2, 0.025).toNonIndexed(),
  ]);
  // alet: anahtar/tornavida (koyu sap + çelik uç), elde
  const alet = mergeGeometries([
    renkli(new THREE.BoxGeometry(0.035, 0.035, 0.16), 0.08, 0.08, 0.09),
    renkli(new THREE.BoxGeometry(0.02, 0.02, 0.12).translate(0, 0, 0.13), 0.75, 0.77, 0.8),
  ]);
  return { bacak, kol, gov, bas, kask, alet };
}

export type Insanlar = {
  grup: THREE.Group;
  guncelle: (f: Figur[]) => void;
  /** true: gerçekçi malzemeler, false: holografik */
  gorunum: (gercek: boolean) => void;
  birak: () => void;
};

export function insanlarKur(opt: { golgeli: boolean; enFazla: number; holoRenk: THREE.Color }): Insanlar {
  const N = opt.enFazla;
  const g = parcalar();
  const grup = new THREE.Group();
  grup.name = "insanlar";
  const kumas = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82, metalness: 0 });
  const ten = new THREE.MeshStandardMaterial({ color: "#d9a585", roughness: 0.7 });
  const plastik = new THREE.MeshStandardMaterial({ color: "#ffffff", roughness: 0.35, metalness: 0.05 });
  const holo = new THREE.MeshBasicMaterial({ color: opt.holoRenk, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false });
  const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, n: number, renk = false) => {
    const m = new THREE.InstancedMesh(geo, mat, n);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    if (renk) m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3).fill(1), 3).setUsage(THREE.DynamicDrawUsage);
    m.castShadow = opt.golgeli;
    m.frustumCulled = false;
    m.count = 0;
    grup.add(m);
    return m;
  };
  const bacak = mesh(g.bacak, kumas, N * 2);
  const kol = mesh(g.kol, kumas, N * 2);
  const gov = mesh(g.gov, kumas, N, true);
  const bas = mesh(g.bas, ten, N);
  const kask = mesh(g.kask, plastik, N, true);
  const alet = mesh(g.alet, kumas, N);
  const gercekMat = new Map<THREE.InstancedMesh, THREE.Material>([
    [bacak, kumas],
    [kol, kumas],
    [gov, kumas],
    [bas, ten],
    [kask, plastik],
    [alet, kumas],
  ]);

  const kok = new THREE.Matrix4(), govM = new THREE.Matrix4(), kalca = new THREE.Matrix4(), boyun = new THREE.Matrix4(), m = new THREE.Matrix4(), r = new THREE.Matrix4(), tr = new THREE.Matrix4();
  const e = new THREE.Euler();
  const q = new THREE.Quaternion();
  const bir = new THREE.Vector3(1, 1, 1);
  const Y_EKSEN = new THREE.Vector3(0, 1, 0);
  const v = new THREE.Vector3();
  const donus = (x: number, y: number, z: number) => r.makeRotationFromEuler(e.set(x, y, z, "YXZ"));

  function guncelle(f: Figur[]) {
    const n = Math.min(N, f.length);
    let ka = 0, al = 0;
    for (let i = 0; i < n; i++) {
      const p = f[i];
      const s = p.faz;
      // yerel +z ileri: dünya yönü (cos yon, sin yon)
      const th = Math.PI / 2 - p.yon;
      let bacakA = 0, bacakB = 0, kolA = 0.06, kolB = 0.06, egil = 0, sek = 0, yana = 0, basD = 0, kolYanA = 0.12, kolYanB = -0.12;
      if (p.poz === "yuru" || p.poz === "cek") {
        const w = Math.sin(s);
        bacakA = w * 0.55;
        bacakB = -w * 0.55;
        sek = Math.abs(Math.cos(s)) * 0.035;
        if (p.poz === "yuru") {
          kolA = -w * 0.5;
          kolB = w * 0.5;
        } else {
          // transpalet kolu önde, iki el kavrıyor
          kolA = kolB = -0.85;
          kolYanA = 0.05;
          kolYanB = -0.05;
          egil = 0.08;
        }
      } else if (p.poz === "dur") {
        yana = Math.sin(s * 0.45) * 0.025;
        basD = Math.sin(s * 0.23) * 0.35;
        // ara ara sağ kol panele uzanır
        const pano = Math.max(0, Math.sin(s * 0.31));
        kolA = -pano * pano * 1.15;
      } else if (p.poz === "tamir") {
        egil = 0.55;
        bacakA = -0.28;
        bacakB = -0.18;
        const vurus = Math.sin(s * 5.5) * 0.18;
        kolA = -1.25 + vurus;
        kolB = -1.05 - vurus * 0.4;
        kolYanA = 0.02;
        kolYanB = -0.02;
        basD = Math.sin(s * 0.7) * 0.15;
      }
      q.setFromAxisAngle(Y_EKSEN, th);
      kok.compose(v.set(p.x, sek, p.z), q, bir);
      // kalça: hafif yana ağırlık aktarımı
      tr.makeTranslation(yana, KALCA - egil * 0.12, 0);
      kalca.multiplyMatrices(kok, tr);
      // bacaklar (pivot kalçada)
      for (const [k, a] of [[-1, bacakA], [1, bacakB]] as const) {
        tr.makeTranslation(k * 0.1, 0, 0);
        bacak.setMatrixAt(i * 2 + (k < 0 ? 0 : 1), m.multiplyMatrices(kalca, tr).multiply(donus(a, 0, 0)));
      }
      // gövde: öne eğilme
      govM.multiplyMatrices(kalca, donus(egil, 0, 0));
      gov.setMatrixAt(i, govM);
      gov.setColorAt(i, p.yelek);
      // kollar (omuz 0,5 m yukarıda)
      for (const [k, a, y] of [[1, kolA, kolYanA], [-1, kolB, kolYanB]] as const) {
        tr.makeTranslation(k * 0.235, 0.52, 0);
        const omuz = m.multiplyMatrices(govM, tr).multiply(donus(a, 0, -k * Math.abs(y) - (k > 0 ? 0.04 : -0.04)));
        kol.setMatrixAt(i * 2 + (k > 0 ? 0 : 1), omuz);
        // alet: sağ elde, yalnız onarımda
        if (k > 0 && p.poz === "tamir") {
          tr.makeTranslation(0, -0.62, 0.05);
          alet.setMatrixAt(al++, m.multiplyMatrices(omuz, tr).multiply(donus(-0.4, 0, 0)));
        }
      }
      // baş + kask (boyun 0,58 m)
      tr.makeTranslation(0, 0.58, 0);
      boyun.multiplyMatrices(govM, tr).multiply(donus(-egil * 0.5, basD, 0));
      bas.setMatrixAt(i, boyun);
      kask.setMatrixAt(ka, boyun);
      kask.setColorAt(ka++, p.kask);
    }
    bacak.count = kol.count = n * 2;
    gov.count = bas.count = n;
    kask.count = ka;
    alet.count = al;
    for (const x of [bacak, kol, gov, bas, kask, alet]) x.instanceMatrix.needsUpdate = true;
    if (gov.instanceColor) gov.instanceColor.needsUpdate = true;
    if (kask.instanceColor) kask.instanceColor.needsUpdate = true;
  }

  return {
    grup,
    guncelle,
    gorunum(gercek) {
      for (const [x, mat] of gercekMat) {
        x.material = gercek ? mat : holo;
        x.castShadow = gercek && opt.golgeli;
      }
    },
    birak() {
      for (const x of Object.values(g)) x.dispose();
      for (const x of [kumas, ten, plastik, holo]) x.dispose();
      for (const x of gercekMat.keys()) x.dispose();
    },
  };
}
