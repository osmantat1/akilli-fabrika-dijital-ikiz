/**
 * Hafif hava efektleri: yağmur çizgileri ve zemine yakın sis tabakası.
 *
 * Yağmur tek `LineSegments` çizimi; her damla iki köşe, düşüş ve rüzgâr eğimi tamamen köşe gölgelendiricide
 * `uT` ile hesaplanır (CPU'da her kare tampon yazılmaz). Sis iki yatay düzlem; değer gürültüsü (fbm) zamanla
 * kayar, kenarlara doğru söner. Her iki efekt de `guc` ile yumuşakça açılıp kapanır; güç 0 iken nesneler
 * gizlenir ve çizim maliyeti olmaz. Hareket azaltıldığında `uT` ilerlemez: damlalar ve sis yerinde durur.
 */
import * as THREE from "three";

export type HavaMod = "acik" | "yagmur" | "sis";

export type Hava = {
  grup: THREE.Group;
  /** t: motor zamanı, yagmur/sis: 0-1 güç, gece: 0-1 (gece sis daha koyu ve mavi) */
  guncelle: (t: number, yagmur: number, sis: number, gece: number) => void;
  birak: () => void;
};

const X0 = -17, X1 = 21, Z0 = -10, Z1 = 9, Y_UST = 13;

const YAGMUR_VS = /* glsl */ `
  attribute vec4 aDamla; // x, z, başlangıç y fazı, hız çarpanı
  attribute float aUc;   // 0 baş, 1 kuyruk
  uniform float uT; uniform float uBoy; uniform vec2 uRuzgar;
  varying float vUc; varying float vY;
  void main() {
    float h = ${Y_UST.toFixed(1)};
    float hiz = 13.0 * aDamla.w;
    float y = mod(aDamla.z * h - uT * hiz, h);
    vec3 p = vec3(aDamla.x, y, aDamla.y);
    // rüzgâr: damla düştükçe yana kayar; kuyruk düşüş yönünün tersine uzanır
    p.xz += uRuzgar * (h - y) * 0.08;
    vec3 yon = normalize(vec3(uRuzgar.x * 0.08, -1.0, uRuzgar.y * 0.08));
    p -= yon * aUc * uBoy * aDamla.w;
    vUc = aUc; vY = y;
    gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
  }
`;
const YAGMUR_FS = /* glsl */ `
  uniform vec3 uRenk; uniform float uGuc;
  varying float vUc; varying float vY;
  void main() {
    float a = (1.0 - vUc) * uGuc * smoothstep(0.0, 0.6, vY) * smoothstep(${Y_UST.toFixed(1)}, ${(Y_UST - 2.5).toFixed(1)}, vY);
    gl_FragColor = vec4(uRenk * a, a);
  }
`;

const SIS_VS = /* glsl */ `
  varying vec2 vW; varying vec2 vUv;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xz; vUv = uv;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const SIS_FS = /* glsl */ `
  uniform float uT; uniform float uGuc; uniform vec3 uRenk; uniform float uOlcek;
  varying vec2 vW; varying vec2 vUv;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float gurultu(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
  }
  float fbm(vec2 p) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 4; i++) { s += a * gurultu(p); p = p * 2.03 + vec2(1.7, 9.2); a *= 0.5; }
    return s;
  }
  void main() {
    vec2 p = vW * uOlcek;
    float n = fbm(p + vec2(uT * 0.05, uT * 0.018));
    n = fbm(p * 1.3 + n * 1.6 - vec2(uT * 0.03, 0.0));
    float kenar = smoothstep(0.0, 0.22, vUv.x) * smoothstep(1.0, 0.78, vUv.x) * smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.75, vUv.y);
    float a = smoothstep(0.32, 0.85, n) * kenar * uGuc;
    gl_FragColor = vec4(uRenk, a);
  }
`;

export function havaKur(opt: { hafif: boolean }): Hava {
  const grup = new THREE.Group();
  grup.name = "hava";
  const atilacak: { dispose: () => void }[] = [];
  const k = <T extends { dispose: () => void }>(x: T) => (atilacak.push(x), x);

  /* yağmur */
  const N = opt.hafif ? 1100 : 2600;
  const damla = new Float32Array(N * 2 * 4);
  const uc = new Float32Array(N * 2);
  let s = 11;
  const r = () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
  for (let i = 0; i < N; i++) {
    const x = X0 + r() * (X1 - X0), z = Z0 + r() * (Z1 - Z0), f = r(), v = 0.75 + r() * 0.5;
    for (let j = 0; j < 2; j++) {
      damla.set([x, z, f, v], (i * 2 + j) * 4);
      uc[i * 2 + j] = j;
    }
  }
  const yg = k(new THREE.BufferGeometry());
  yg.setAttribute("position", new THREE.BufferAttribute(new Float32Array(N * 2 * 3), 3));
  yg.setAttribute("aDamla", new THREE.BufferAttribute(damla, 4));
  yg.setAttribute("aUc", new THREE.BufferAttribute(uc, 1));
  const yu = { uT: { value: 0 }, uBoy: { value: 0.55 }, uRuzgar: { value: new THREE.Vector2(1.6, 0.6) }, uRenk: { value: new THREE.Color("#b8d4ff") }, uGuc: { value: 0 } };
  const yagmur = new THREE.LineSegments(
    yg,
    k(new THREE.ShaderMaterial({ vertexShader: YAGMUR_VS, fragmentShader: YAGMUR_FS, uniforms: yu, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending })),
  );
  yagmur.frustumCulled = false;
  yagmur.renderOrder = 6;
  yagmur.visible = false;
  grup.add(yagmur);

  /* sis: iki katman (zemin ve makine boyu) */
  const sisler: { m: THREE.Mesh; u: { uT: { value: number }; uGuc: { value: number }; uRenk: { value: THREE.Color }; uOlcek: { value: number } }; carpan: number }[] = [];
  for (const [y, olcek, carpan] of [
    [0.35, 0.16, 0.5],
    [1.5, 0.1, 0.32],
  ] as const) {
    const u = { uT: { value: 0 }, uGuc: { value: 0 }, uRenk: { value: new THREE.Color("#c9d6e4") }, uOlcek: { value: olcek } };
    const m = new THREE.Mesh(
      k(new THREE.PlaneGeometry(X1 - X0 + 8, Z1 - Z0 + 8).rotateX(-Math.PI / 2)),
      k(new THREE.ShaderMaterial({ vertexShader: SIS_VS, fragmentShader: SIS_FS, uniforms: u, transparent: true, depthWrite: false })),
    );
    m.position.set((X0 + X1) / 2, y, (Z0 + Z1) / 2);
    m.renderOrder = 5;
    m.frustumCulled = false;
    m.visible = false;
    grup.add(m);
    sisler.push({ m, u, carpan });
  }
  const sisGun = new THREE.Color("#d6e0ea"), sisGece = new THREE.Color("#3a4e74");

  return {
    grup,
    guncelle(t, yg0, sis, gece) {
      yu.uT.value = t;
      yu.uGuc.value = 0.55 * yg0 * (1 - 0.35 * gece);
      yagmur.visible = yg0 > 0.01;
      for (const x of sisler) {
        x.u.uT.value = t;
        x.u.uGuc.value = x.carpan * sis;
        x.u.uRenk.value.lerpColors(sisGun, sisGece, gece);
        x.m.visible = sis > 0.01;
      }
    },
    birak() {
      atilacak.forEach((x) => x.dispose());
    },
  };
}
