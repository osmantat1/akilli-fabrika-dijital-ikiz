/**
 * Sevkiyat sahnesi (gerçekçi görünüm): salonun sağ duvarındaki seksiyonel kapının dışında asfalt rampa alanı,
 * prosedürel tır (çekici + alçak tabanlı dorse, arka kapılar) ve dorsedeki paletler.
 *
 * Tır, simülasyonun sevkiyat fazına göre konumlanır: yanaşmada Bezier yol boyunca geri manevrayla kapıya gelir,
 * çıkışta aynı yoldan ileri gider. Duvardaki kapı salon modelinin parçası olduğundan açılması gölgelendiriciyle yapılır:
 * salon duvar malzemelerine kapı açıklığında, açıklık oranı kadar alttan yukarı kesme (discard) eklenir; kapı yukarı
 * sarılıyor gibi görünür ve arkasındaki rampa, tır ve yükleme görünür olur.
 */
import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { Sevkiyat } from "./fabrika-ekip";

/** kapı açıklığı (salon.py: x1 = 17,6; three z -1,6 .. 2,4; yükseklik 4,2) */
const KAPI = { x: 17.35, z0: -1.6, z1: 2.4, h: 4.2 };
const DORSE_L = 8.2, DORSE_W = 2.5, DORSE_Y = 0.3, DORSE_H = 2.55;
/** dorse arka ucunun yolu (XZ): uzaktan geri manevrayla rampaya */
const YOL = [new THREE.Vector2(46, 8), new THREE.Vector2(31, 8), new THREE.Vector2(25.5, 0.4), new THREE.Vector2(17.7, 0.4)];

function bezier(u: number, o: THREE.Vector2) {
  const [a, b, c, d] = YOL, k = 1 - u;
  return o.set(
    k * k * k * a.x + 3 * k * k * u * b.x + 3 * k * u * u * c.x + u * u * u * d.x,
    k * k * k * a.y + 3 * k * k * u * b.y + 3 * k * u * u * c.y + u * u * u * d.y,
  );
}

const kutu = (sx: number, sy: number, sz: number, x: number, y: number, z: number) => new THREE.BoxGeometry(sx, sy, sz).translate(x, y, z).toNonIndexed();
const teker = (x: number, z: number, r: number) => new THREE.CylinderGeometry(r, r, 0.28, 14).rotateX(Math.PI / 2).translate(x, r, z).toNonIndexed();

function tuval(w: number, h: number, ciz: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d");
  if (g) ciz(g);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

export type SevkiyatSahne = {
  grup: THREE.Group;
  /** salon duvar malzemesine kapı açıklığı kesmesi ekler */
  kapiBagla: (m: THREE.Material) => void;
  guncelle: (s: Sevkiyat, dt: number) => void;
  ortam: (c: number) => void;
  birak: () => void;
};

export function sevkiyatKur(opt: { golgeli: boolean; ortam: THREE.Texture | null; koliMat: THREE.Material }): SevkiyatSahne {
  const grup = new THREE.Group();
  grup.name = "sevkiyat";
  const atilacak: { dispose: () => void }[] = [];
  const k = <T extends { dispose: () => void }>(x: T) => (atilacak.push(x), x);
  const stdler: THREE.MeshStandardMaterial[] = [];
  const std = (p: THREE.MeshStandardMaterialParameters) => {
    const m = k(new THREE.MeshStandardMaterial({ envMap: opt.ortam, envMapIntensity: 0.6, ...p }));
    stdler.push(m);
    return m;
  };
  const uKapi = { value: 0 };

  /* rampa alanı: asfalt, kılavuz çizgiler, tampon takozları, rampa sacı */
  const asfaltDoku = k(
    tuval(512, 512, (g) => {
      g.fillStyle = "#3a3d40";
      g.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 2600; i++) {
        const v = 50 + Math.floor(Math.random() * 30);
        g.fillStyle = `rgb(${v},${v + 2},${v + 4})`;
        g.fillRect(Math.random() * 512, Math.random() * 512, 2, 2);
      }
      // kapıdan dışarı iki sarı kılavuz çizgi (z = -0,9 / 1,7) ve rampa önü tarama
      const zPx = (z: number) => ((z + 7.3) / 15.3) * 512;
      g.fillStyle = "#e2b521";
      for (const z of [-0.9, 1.7]) g.fillRect(0, zPx(z) - 3, 330, 6);
      g.fillStyle = "#d8dde2";
      g.fillRect(0, zPx(-7.0), 512, 4);
      g.fillRect(0, zPx(7.7), 512, 4);
    }),
  );
  const asfalt = new THREE.Mesh(k(new THREE.PlaneGeometry(16.4, 15.3).rotateX(-Math.PI / 2)), std({ map: asfaltDoku, roughness: 0.92 }));
  asfalt.position.set(17.6 + 8.2, -0.005, 0.35);
  asfalt.receiveShadow = opt.golgeli;
  const celik = std({ color: "#8a9096", roughness: 0.45, metalness: 0.7 });
  const kauc = std({ color: "#17191b", roughness: 0.85 });
  const rampa = new THREE.Mesh(k(new THREE.BoxGeometry(0.8, 0.04, 2.3).rotateZ(0.36).translate(17.42, 0.15, 0.4)), celik);
  const takoz = new THREE.Mesh(k(mergeGeometries([kutu(0.16, 0.36, 0.3, 17.68, 0.4, -0.75), kutu(0.16, 0.36, 0.3, 17.68, 0.4, 1.55)])), kauc);
  grup.add(asfalt, rampa, takoz);

  /* tır: kök = dorse arka ucu, yerel +x çekiciye doğru */
  const tir = new THREE.Group();
  const beyaz = std({ color: "#eef1f4", roughness: 0.45, metalness: 0.1 });
  const ic = std({ color: "#b9bfc5", roughness: 0.8, side: THREE.DoubleSide });
  const mavi = std({ color: "#1b63c9", roughness: 0.35, metalness: 0.3 });
  const koyu = std({ color: "#1c1f23", roughness: 0.7, metalness: 0.2 });
  const cam = std({ color: "#0e1a26", roughness: 0.08, metalness: 0.6 });
  const isik = k(new THREE.MeshStandardMaterial({ color: "#331100", emissive: "#ff8a2a", emissiveIntensity: 2.2 }));
  const t = 0.05, W = DORSE_W, L = DORSE_L, y0 = DORSE_Y, H = DORSE_H;
  // dorse kabuğu (arkası açık): taban, tavan, yanlar, ön
  const dorse = mergeGeometries([
    kutu(L, t, W, L / 2, y0 + H, 0),
    kutu(L, H, t, L / 2, y0 + H / 2, -W / 2),
    kutu(L, H, t, L / 2, y0 + H / 2, W / 2),
    kutu(t, H, W, L, y0 + H / 2, 0),
  ]);
  const taban = mergeGeometries([kutu(L, 0.12, W, L / 2, y0, 0)]);
  const serit = mergeGeometries([kutu(L * 0.92, 0.32, 0.012, L / 2, y0 + 0.7, -W / 2 - 0.03), kutu(L * 0.92, 0.32, 0.012, L / 2, y0 + 0.7, W / 2 + 0.03)]);
  const cX = L + 0.25;
  const cekici = mergeGeometries([kutu(2.2, 2.25, 2.4, cX + 1.1, 0.75 + 1.12, 0), kutu(0.6, 0.6, 2.3, cX + 2.4, 0.75, 0)]);
  const sasi = mergeGeometries([
    kutu(L + 2.6, 0.22, 1.1, (L + 2.6) / 2, 0.36, 0),
    teker(1.1, -1.05, 0.33), teker(1.1, 1.05, 0.33), teker(2.0, -1.05, 0.33), teker(2.0, 1.05, 0.33),
    teker(cX + 0.5, -1.05, 0.5), teker(cX + 0.5, 1.05, 0.5), teker(cX + 2.0, -1.05, 0.5), teker(cX + 2.0, 1.05, 0.5),
    kutu(0.1, 0.5, 2.3, cX + 2.75, 0.55, 0),
  ]);
  const camG = mergeGeometries([kutu(0.04, 0.95, 2.1, cX + 2.21, 2.25, 0), kutu(1.0, 0.7, 0.03, cX + 1.4, 2.25, -1.205), kutu(1.0, 0.7, 0.03, cX + 1.4, 2.25, 1.205)]);
  const isikG = mergeGeometries([kutu(0.04, 0.12, 0.3, -0.02, y0 + 0.35, -0.95), kutu(0.04, 0.12, 0.3, -0.02, y0 + 0.35, 0.95), kutu(0.04, 0.14, 0.4, cX + 2.73, 0.9, -0.85), kutu(0.04, 0.14, 0.4, cX + 2.73, 0.9, 0.85)]);
  for (const [geo, mat, golge] of [
    [dorse, beyaz, true],
    [taban, ic, true],
    [serit, mavi, false],
    [cekici, mavi, true],
    [sasi, koyu, true],
    [camG, cam, false],
    [isikG, isik, false],
  ] as const) {
    const me = new THREE.Mesh(k(geo), mat);
    me.castShadow = opt.golgeli && golge;
    tir.add(me);
  }
  // iç yüzeyler: dorse içi açık gri (kapılar açılınca görünür)
  const icYuz = new THREE.Mesh(k(new THREE.PlaneGeometry(L - 0.1, W - 0.1).rotateX(-Math.PI / 2).translate(L / 2, y0 + 0.065, 0)), ic);
  tir.add(icYuz);
  // arka kapılar: menteşe dorse arka köşelerinde
  const kapiGeo = k(new THREE.BoxGeometry(0.05, H - 0.05, W / 2 - 0.02));
  const kapilar = [-1, 1].map((s) => {
    const p = new THREE.Group();
    p.position.set(0, y0 + H / 2, (s * W) / 2);
    const me = new THREE.Mesh(kapiGeo, beyaz);
    me.position.set(0, 0, -s * (W / 4));
    me.castShadow = opt.golgeli;
    p.add(me);
    tir.add(p);
    return { p, s };
  });
  // dorsedeki paletler (12'ye kadar): palet tabanı + streçli yük
  const N_YUK = 12;
  const paletM = new THREE.InstancedMesh(k(new THREE.BoxGeometry(1.0, 0.14, 0.8)), std({ color: "#b48a5a", roughness: 0.85 }), N_YUK);
  const yukM = new THREE.InstancedMesh(k(new THREE.BoxGeometry(0.92, 0.9, 0.74)), opt.koliMat, N_YUK);
  for (const x of [paletM, yukM]) {
    x.count = 0;
    x.frustumCulled = false;
    tir.add(x);
  }
  tir.visible = false;
  grup.add(tir);

  const m4 = new THREE.Matrix4();
  let sonYuk = -1;
  const v2 = new THREE.Vector2(), v2b = new THREE.Vector2();
  let kapiAci = 0;

  function guncelle(s: Sevkiyat, dt: number) {
    uKapi.value = s.kapi;
    const y = s.yanasma;
    tir.visible = s.faz !== "yok";
    if (!tir.visible) return;
    // yanaşmada ve çıkışta yumuşak hızlanma/yavaşlama; yol parametresi aynı, yön tersine
    const u = y < 1 ? (y * y * (3 - 2 * y)) : 1;
    bezier(u, v2);
    bezier(Math.min(1, u + 0.01), v2b);
    // dorse arka ucu yolu izler; çekici hareket yönünün tersinde (geri manevra) ya da önünde (çıkış) kalır
    let dx = v2b.x - v2.x, dz = v2b.y - v2.y;
    if (Math.hypot(dx, dz) < 1e-5) {
      dx = -1;
      dz = 0;
    }
    const a = Math.atan2(dz, -dx);
    tir.position.set(v2.x, 0, v2.y);
    tir.rotation.y = a;
    // arka kapılar kapı açılırken açılır, yükleme bitince kapanır
    const hedef = s.faz === "acilis" || s.faz === "yukleme" ? 1 : 0;
    kapiAci += (hedef - kapiAci) * Math.min(1, dt * 1.6);
    for (const { p, s: sg } of kapilar) p.rotation.y = sg * kapiAci * 1.62;
    // yüklenen paletler: önden arkaya, iki sıra
    const n = s.faz === "yok" ? 0 : Math.min(N_YUK, s.yuklenen);
    if (n !== sonYuk) {
      sonYuk = n;
      for (let i = 0; i < n; i++) {
        const x = L - 0.75 - Math.floor(i / 2) * 1.15, z = i % 2 ? 0.6 : -0.6;
        paletM.setMatrixAt(i, m4.makeTranslation(x, y0 + 0.13, z));
        yukM.setMatrixAt(i, m4.makeTranslation(x, y0 + 0.2 + 0.45, z));
      }
      paletM.count = yukM.count = n;
      paletM.instanceMatrix.needsUpdate = yukM.instanceMatrix.needsUpdate = true;
    }
  }

  function kapiBagla(m: THREE.Material) {
    m.onBeforeCompile = (sh) => {
      sh.uniforms.uKapi = uKapi;
      sh.vertexShader = sh.vertexShader.replace("#include <common>", "#include <common>\nvarying vec3 vKapiD;").replace(
        "#include <project_vertex>",
        "#include <project_vertex>\nvKapiD = (modelMatrix * vec4(transformed, 1.0)).xyz;",
      );
      sh.fragmentShader = sh.fragmentShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vKapiD;\nuniform float uKapi;")
        .replace(
          "#include <clipping_planes_fragment>",
          `#include <clipping_planes_fragment>\nif (vKapiD.x > ${KAPI.x.toFixed(2)} && vKapiD.z > ${KAPI.z0.toFixed(2)} && vKapiD.z < ${KAPI.z1.toFixed(2)} && vKapiD.y < ${KAPI.h.toFixed(2)} * uKapi) discard;`,
        );
    };
    m.customProgramCacheKey = () => "kapi-acikligi";
    m.needsUpdate = true;
  }

  return {
    grup,
    kapiBagla,
    guncelle,
    ortam(c) {
      for (const m of stdler) m.envMapIntensity = 0.6 * c;
    },
    birak() {
      atilacak.forEach((x) => x.dispose());
      for (const x of [paletM, yukM]) x.dispose();
    },
  };
}
