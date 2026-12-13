/**
 * Akıllı Fabrika son işleme zinciri (three/examples EffectComposer; motor vanilla Three.js olduğu için ayrı paket yok).
 *
 * Sıra: RenderPass (HalfFloat, MSAA) → GTAO (yalnız gerçekçi görünüm ve tam kalite; yarım çözünürlük) → bloom →
 * son geçiş (ton eşleme + sRGB + vinyet + gren tek tam ekran çizimde).
 *
 * Seçici bloom eşikle yapılır: tampon doğrusal HDR olduğundan yalnız 1'in üstüne çıkan ışıyan yüzeyler (LED, kaynak
 * arkı, tarama ışını, ikaz lambaları) eşiği geçer; gövdeler aydınlatılmış haliyle eşiğin altında kalır. Ayrı bir
 * "yalnız parlayanlar" sahnesi çizmek çizim çağrısını ikiye katlardı.
 *
 * Tuval saydamdır (arkada CSS degrade var): bloom bileşimi yalnız renge eklenir, alfayı değiştirmez; aksi halde boş
 * alanlar opak siyaha döner. GTAO normal geçişinde saydam, alfa maskeli ve kırpılan (çatı/duvar) yüzeyler gizlenir:
 * üzerine yazılan malzeme kırpma düzlemi ve alfa testi taşımadığından bunlar derinliği bozar.
 */
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { GTAOPass } from "three/examples/jsm/postprocessing/GTAOPass.js";
import { FullScreenQuad, Pass } from "three/examples/jsm/postprocessing/Pass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { HorizontalTiltShiftShader } from "three/examples/jsm/shaders/HorizontalTiltShiftShader.js";
import { VerticalTiltShiftShader } from "three/examples/jsm/shaders/VerticalTiltShiftShader.js";

const SON_VS = /* glsl */ `
  precision highp float;
  uniform mat4 modelViewMatrix; uniform mat4 projectionMatrix;
  attribute vec3 position; attribute vec2 uv;
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const SON_FS = /* glsl */ `
  precision highp float;
  uniform sampler2D tDiffuse;
  uniform float uVinyet; uniform float uGren; uniform float uT; uniform vec2 uCoz;
  #include <tonemapping_pars_fragment>
  #include <colorspace_pars_fragment>
  varying vec2 vUv;
  float hash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
  void main() {
    vec4 c = texture2D(tDiffuse, vUv);
    #if defined(ACES_FILMIC_TONE_MAPPING)
      c.rgb = ACESFilmicToneMapping(c.rgb);
    #elif defined(AGX_TONE_MAPPING)
      c.rgb = AgXToneMapping(c.rgb);
    #else
      c.rgb *= toneMappingExposure;
    #endif
    c = sRGBTransferOETF(c);
    vec2 q = (vUv - 0.5) * vec2(uCoz.x / uCoz.y, 1.0);
    c.rgb *= 1.0 - uVinyet * smoothstep(0.3, 1.0, length(q));
    // gren görüntü uzayında ve yalnız çizilmiş piksellerde: boş (saydam) alan CSS arka planını kirletmesin
    float n = hash(floor(vUv * uCoz) + floor(fract(uT * 3.7) * 61.0) * 17.0) - 0.5;
    c.rgb = max(c.rgb + n * uGren * c.a, 0.0);
    gl_FragColor = c;
  }
`;

/** ton eşleme + sRGB + vinyet + gren: OutputPass'in yerine tek geçiş */
class SonPass extends Pass {
  u = {
    tDiffuse: { value: null as THREE.Texture | null },
    toneMappingExposure: { value: 1 },
    uVinyet: { value: 0.2 },
    uGren: { value: 0.018 },
    uT: { value: 0 },
    uCoz: { value: new THREE.Vector2(1, 1) },
  };
  mat = new THREE.RawShaderMaterial({ uniforms: this.u, vertexShader: SON_VS, fragmentShader: SON_FS, depthTest: false, depthWrite: false });
  quad = new FullScreenQuad(this.mat);
  private ton: THREE.ToneMapping = THREE.NoToneMapping;
  constructor() {
    super();
    this.tonEsle(THREE.ACESFilmicToneMapping);
  }
  tonEsle(t: THREE.ToneMapping) {
    if (t === this.ton) return;
    this.ton = t;
    this.mat.defines = { SRGB_TRANSFER: "" };
    if (t === THREE.ACESFilmicToneMapping) this.mat.defines.ACES_FILMIC_TONE_MAPPING = "";
    else if (t === THREE.AgXToneMapping) this.mat.defines.AGX_TONE_MAPPING = "";
    this.mat.needsUpdate = true;
  }
  setSize(w: number, h: number) {
    this.u.uCoz.value.set(w, h);
  }
  render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget) {
    this.u.tDiffuse.value = readBuffer.texture;
    renderer.setRenderTarget(this.renderToScreen ? null : writeBuffer);
    this.quad.render(renderer);
  }
  dispose() {
    this.mat.dispose();
    this.quad.dispose();
  }
}

type AoIc = { _renderPass: (r: THREE.WebGLRenderer, m: THREE.Material, t: THREE.WebGLRenderTarget | null) => void };

/**
 * GTAO yarım çözünürlükte ve iki karede bir hesaplanır (aradaki karede önceki AO dokusu yeniden harmanlanır): normal
 * geçişi sahneyi ikinci kez çizdiği için en pahalı adım bu; yörünge yavaş olduğundan bir karelik gecikme görünmez.
 * `herKare`: hareket azaltıldığında sahne yalnız etkileşimde tek kare çizilir, o kare her zaman taze AO almalı.
 * Normal/derinlik geçişinde `gizle()` listesindeki nesneler görünmez.
 */
class AoPass extends GTAOPass {
  gizle: () => THREE.Object3D[] = () => [];
  herKare = false;
  private gizli: THREE.Object3D[] = [];
  private kare = 0;
  render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget, readBuffer: THREE.WebGLRenderTarget, deltaTime: number, maskActive: boolean) {
    if (this.herKare || this.kare++ % 2 === 0) {
      super.render(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
      return;
    }
    const ic = this as unknown as AoIc;
    this.copyMaterial.uniforms.tDiffuse.value = readBuffer.texture;
    this.copyMaterial.blending = THREE.NoBlending;
    ic._renderPass(renderer, this.copyMaterial, writeBuffer);
    this.blendMaterial.uniforms.intensity.value = this.blendIntensity;
    this.blendMaterial.uniforms.tDiffuse.value = this.pdRenderTarget.texture;
    ic._renderPass(renderer, this.blendMaterial, writeBuffer);
  }
  _overrideVisibility() {
    for (const o of this.gizle())
      if (o.visible) {
        o.visible = false;
        this.gizli.push(o);
      }
  }
  _restoreVisibility() {
    for (const o of this.gizli) o.visible = true;
    this.gizli.length = 0;
  }
  setSize(w: number, h: number) {
    super.setSize(Math.max(1, Math.round(w / 2)), Math.max(1, Math.round(h / 2)));
  }
}

export type Efekt = {
  bloom: UnrealBloomPass;
  ao: AoPass | null;
  son: SonPass;
  /** sahnenin çizildiği ara tampon: ön derleme aynı çıktı ayarlarıyla (lineer, ton eşlemesiz) yapılsın diye */
  hedef: THREE.WebGLRenderTarget;
  /** maket modu: tilt-shift (odak bandı ekran ortasında, üst ve alt kenara doğru artan bulanıklık) */
  maket: (acik: boolean) => void;
  render: (dt: number) => void;
  boyut: (w: number, h: number, dpr: number) => void;
  birak: () => void;
};

/** HalfFloat renk tamponu çizilebilir değilse null döner; motor o zaman doğrudan (ton eşlemeli) çizer */
export function efektKur(renderer: THREE.WebGLRenderer, sahne: THREE.Scene, kam: THREE.PerspectiveCamera, opt: { ao: boolean; hafif: boolean; azalt: boolean }): Efekt | null {
  const ext = renderer.extensions;
  if (!ext.has("EXT_color_buffer_float") && !ext.has("EXT_color_buffer_half_float")) return null;

  const hedef = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: opt.hafif ? 2 : 4 });
  const composer = new EffectComposer(renderer, hedef);
  composer.addPass(new RenderPass(sahne, kam));

  let ao: AoPass | null = null;
  if (opt.ao) {
    ao = new AoPass(sahne, kam, 1, 1);
    ao.updateGtaoMaterial({ radius: 0.45, distanceExponent: 1.4, thickness: 1.2, scale: 1, samples: 10, distanceFallOff: 1, screenSpaceRadius: false });
    ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 4, rings: 2, samples: 6 });
    ao.herKare = opt.azalt;
    ao.blendIntensity = 0.85;
    ao.enabled = false;
    composer.addPass(ao);
  }

  const bloom = new UnrealBloomPass(new THREE.Vector2(1, 1), 0.5, 0.45, 1);
  // bileşim yalnız renge eklenir (One, One), alfa korunur: saydam tuvalde ışıma CSS arka planın üstüne eklenir
  const bm = bloom.blendMaterial;
  bm.blending = THREE.CustomBlending;
  bm.blendEquation = THREE.AddEquation;
  bm.blendSrc = THREE.OneFactor;
  bm.blendDst = THREE.OneFactor;
  bm.blendSrcAlpha = THREE.ZeroFactor;
  bm.blendDstAlpha = THREE.OneFactor;
  // eşik parlaklık yerine en güçlü kanala bakar: kırmızı ikaz lambası (düşük parlaklık, yüksek R) da ışısın; geniş
  // yumuşak geçiş eşiği az aşan büyük yüzeylerin (gündüz pencereleri) tamamını ışımaya katmaz
  const hp = bloom.materialHighPassFilter;
  hp.fragmentShader = hp.fragmentShader.replace("float v = luminance( texel.xyz );", "float v = max( texel.r, max( texel.g, texel.b ) );");
  hp.needsUpdate = true;
  (bloom.highPassUniforms as { smoothWidth: { value: number } }).smoothWidth.value = 0.6;
  composer.addPass(bloom);

  // tilt-shift iki geçiş (yatay + dikey); kapalıyken composer bunları atlar, maliyet yok
  const tiltY = new ShaderPass(HorizontalTiltShiftShader);
  const tiltD = new ShaderPass(VerticalTiltShiftShader);
  tiltY.enabled = tiltD.enabled = false;
  composer.addPass(tiltY);
  composer.addPass(tiltD);
  let gW = 1, gH = 1;
  const MAKET_BULANIK = 9;
  const tiltAyarla = () => {
    tiltY.uniforms.h.value = MAKET_BULANIK / gW;
    tiltD.uniforms.v.value = MAKET_BULANIK / gH;
    tiltY.uniforms.r.value = tiltD.uniforms.r.value = 0.48;
  };

  const son = new SonPass();
  composer.addPass(son);

  return {
    bloom,
    ao,
    son,
    hedef,
    maket(acik) {
      tiltAyarla();
      tiltY.enabled = tiltD.enabled = acik;
    },
    render(dt) {
      composer.render(dt);
    },
    boyut(w, h, dpr) {
      composer.setPixelRatio(dpr);
      composer.setSize(w, h);
      gW = Math.max(1, w * dpr);
      gH = Math.max(1, h * dpr);
      tiltAyarla();
    },
    birak() {
      for (const p of composer.passes) p.dispose();
      composer.dispose();
      hedef.dispose();
    },
  };
}

/** saydam tuvalde katkılı çizim: renk eklenir, alfa değişmez */
export function katkiliYap<T extends THREE.Material>(m: T): T {
  m.transparent = true;
  m.depthWrite = false;
  m.blending = THREE.CustomBlending;
  m.blendEquation = THREE.AddEquation;
  m.blendSrc = THREE.OneFactor;
  m.blendDst = THREE.OneFactor;
  m.blendSrcAlpha = THREE.ZeroFactor;
  m.blendDstAlpha = THREE.OneFactor;
  return m;
}
