/**
 * Gerçekçi görünüm: Blender'da gerçek ölçüde modellenmiş, ortam kapatması (AO) Cycles'ta bake edilmiş GLB'ler.
 * Kaynak betikler `scripts/fabrika-blender/`; her makine ve salon ayrı GLB (`public/fabrika/*.glb`).
 *
 * Holografik sahne her zaman kurulur ve yedek olarak kalır: simülasyon, ters kinematik ve seçim holografik
 * nesneleri sürer. Gerçekçi model yüklenince holografik görünür parçalar gizlenir, hareketli düğümler her karede
 * holografik eşlerinin yerel dönüşümünü kopyalar (hiyerarşi ve pivotlar betiklerde birebir aynı kurulur).
 *
 * Model sözleşmesi:
 * - `<KÖK>_kabuk_*` / `<KÖK>_kapi_*` düğümleri seçimde `yon` boyunca kayan kabuk parçalarıdır.
 * - `boya_acik` makinenin boyalı sacıdır: arızada koyu kırmızıya döner (gri boyada da somona kaçmasın diye renk
 *   tamamen değiştirilir, ortam yansıması kısılır), seçim/üzerinde hafif emisyon alır.
 * - `lamba_*` ikaz kulesi lensleri durumla yanar; `golge` düzlemi bake edilmiş temas gölgesidir.
 * Işık: HDRI (Poly Haven, CC0) PMREM ile ortam haritası olarak verilir; AO glTF occlusionTexture (ikinci UV).
 * Gece: `gece(g)` ortam haritası şiddetini tüm modellerde düşürür, pencereleri gece göğü rengine çeker; ekran, LED ve
 * ikaz lambalarının ışıması artar (bloom eşiğini rahat geçsinler).
 */
import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { HDRLoader } from "three/examples/jsm/loaders/HDRLoader.js";
import { MeshoptDecoder } from "three/examples/jsm/libs/meshopt_decoder.module.js";

export const GERCEK_ORTAM_HDR = "/fabrika/ortam-1k.hdr";
/** HDRI ortam şiddeti: sahnede yarım küre + yönlü ışık zaten var, boya fazla parlamasın */
const ORTAM = 0.75;
const KIRMIZI = new THREE.Color("#a50d0b");
const KIRMIZI_IS = new THREE.Color("#5c0302");
const LED_MAVI = new THREE.Color("#4fd1ff"), LED_AMBER = new THREE.Color("#ffb020"), LED_KIRMIZI = new THREE.Color("#ff2418");
/** gece ortam haritası çarpanı (gündüz 1) */
export const GECE_ORTAM = 0.16;
const PENCERE_GECE = new THREE.Color("#1a3566");
/** gecede ışıması değişen malzemeler: pencere söner, ekran ve LED'ler güçlenir */
const GECE_ADLARI = new Set(["pencere", "ekran", "ekran_kalite", "led", "led_tavan"]);
/**
 * Yüzeye yapışık ya da birkaç cm çıkıntılı parçalar (etiket, zemin şeridi, ekran, LED, buton) gölge haritasında
 * görünür iz bırakmaz; gölge geçişinde çizilmezler (gölge geçişindeki çizim çağrısı azalır, görüntü aynı kalır).
 */
const GOLGESIZ = /^(etiket|serit_|ekran|led|durum_led|buton_)/;

export type KabukParca = { o: THREE.Object3D; taban: THREE.Vector3; yon: THREE.Vector3 };
export type GercekDurum = {
  durum: string;
  /** motorun vurgu rengi (seçili altın, üzerinde buz); arızada kullanılmaz */
  renk: THREE.Color;
  /** 0 normal, 1 tam vurgu (seçim, üzerinde ya da arıza nabzı) */
  vurgu: number;
  soluk: number;
  t: number;
};
export type GercekModel = {
  kok: THREE.Object3D;
  dugum: Record<string, THREE.Object3D>;
  malzeme: Record<string, THREE.MeshStandardMaterial>;
  kabuk: KabukParca[];
  /** boya, soluklaştırma ve ikaz kulesi */
  durum: (d: GercekDurum) => void;
};
export type GercekYukleyici = {
  ortam: Promise<THREE.Texture>;
  model: (url: string, ayar?: { kabukYon?: Record<string, [number, number, number]>; golgeAl?: boolean; golgeVer?: boolean; ortamSiddet?: number }) => Promise<GercekModel>;
  /** 0 gündüz, 1 gece */
  gece: (g: number) => void;
  /** motorun kopyaladığı malzeme (ör. kırpma düzlemli kopya) gece ayarlarında aslını izler */
  esle: (asil: THREE.Material, kopya: THREE.Material) => void;
  birak: () => void;
};

export function gercekYukleyici(renderer: THREE.WebGLRenderer): GercekYukleyici {
  const dokular = new Set<THREE.Texture>();
  const malzemeler = new Set<THREE.Material>();
  const geometriler = new Set<THREE.BufferGeometry>();
  let envTex: THREE.Texture | null = null;
  let ortamK = 1, isimaK = 1, surum = 0;
  const ortamUygula: (() => void)[] = [];
  const geceMalz: { m: THREE.MeshStandardMaterial; ad: string; e: THREE.Color; i: number }[] = [];
  const camlar: THREE.MeshStandardMaterial[] = [];
  const kopyalar: [THREE.MeshStandardMaterial, THREE.MeshStandardMaterial][] = [];

  const pmrem = new THREE.PMREMGenerator(renderer);
  const ortam = new HDRLoader().loadAsync(GERCEK_ORTAM_HDR).then((hdr) => {
    hdr.mapping = THREE.EquirectangularReflectionMapping;
    const rt = pmrem.fromEquirectangular(hdr);
    hdr.dispose();
    pmrem.dispose();
    envTex = rt.texture;
    return rt.texture;
  });
  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);

  function model(url: string, ayar: { kabukYon?: Record<string, [number, number, number]>; golgeAl?: boolean; golgeVer?: boolean; ortamSiddet?: number } = {}): Promise<GercekModel> {
    const ortamS = ayar.ortamSiddet ?? ORTAM;
    return Promise.all([ortam, loader.loadAsync(url)]).then(([env, gltf]) => {
      const kok = gltf.scene;
      const malzeme: Record<string, THREE.MeshStandardMaterial> = {};
      const tabanlar: { m: THREE.MeshStandardMaterial; c: THREE.Color }[] = [];
      kok.traverse((o) => {
        const mesh = o as THREE.Mesh;
        if (!mesh.isMesh) return;
        geometriler.add(mesh.geometry);
        const liste = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        let golge = false;
        const yeni = liste.map((m0) => {
          const m = m0 as THREE.MeshStandardMaterial;
          for (const k of ["map", "normalMap", "roughnessMap", "metalnessMap", "aoMap", "emissiveMap", "alphaMap"] as const) if (m[k]) dokular.add(m[k]!);
          if (m.name === "golge") {
            // bake edilmiş temas gölgesi: yalnız alfa, siyah
            const g = new THREE.MeshBasicMaterial({ color: 0x000000, map: m.map, transparent: true, depthWrite: false, opacity: 0.85 });
            g.name = "golge";
            mesh.renderOrder = -1;
            golge = true;
            m.dispose();
            malzemeler.add(g);
            return g;
          }
          if (m.name === "cam") {
            const g = new THREE.MeshStandardMaterial({ color: "#dfe9ec", metalness: 0, roughness: 0.04, transparent: true, opacity: 0.2, envMap: env, envMapIntensity: 1.4, depthWrite: false });
            g.name = "cam";
            camlar.push(g);
            mesh.renderOrder = 3;
            m.dispose();
            malzemeler.add(g);
            return g;
          }
          // Blender malzemeleri çift yüzlü gelir; kapalı gövdede arka yüz gereksiz. Alfa maskeli tel kafes iki yandan görünür.
          if (!m.alphaTest) m.side = THREE.FrontSide;
          m.envMap = env;
          m.envMapIntensity = ortamS;
          if (m.aoMap) m.aoMapIntensity = 1;
          if (!malzeme[m.name]) {
            malzeme[m.name] = m;
            tabanlar.push({ m, c: m.color.clone() });
            if (GECE_ADLARI.has(m.name)) geceMalz.push({ m, ad: m.name, e: m.emissive.clone(), i: m.emissiveIntensity });
          }
          malzemeler.add(m);
          return m;
        });
        mesh.material = Array.isArray(mesh.material) ? yeni : yeni[0];
        mesh.castShadow = !!ayar.golgeVer && !golge && !liste.some((m) => m.name === "cam" || GOLGESIZ.test(m.name));
        mesh.receiveShadow = !!ayar.golgeAl && !golge;
      });
      const dugum: Record<string, THREE.Object3D> = {};
      const kabuk: KabukParca[] = [];
      kok.traverse((o) => {
        if (o.name) dugum[o.name] = o;
        const yon = ayar.kabukYon?.[o.name];
        if (yon) kabuk.push({ o, taban: o.position.clone(), yon: new THREE.Vector3(...yon) });
      });

      const boya = malzeme.boya_acik ?? null;
      const boyaTaban = boya ? boya.color.clone() : null;
      const tmpC = new THREE.Color();
      let sonSoluk = -1, sonF = 1, sonSurum = surum;
      const ortamYaz = () => {
        for (const x of tabanlar) x.m.envMapIntensity = ortamS * sonF * ortamK;
      };
      ortamUygula.push(ortamYaz);
      if (ortamK !== 1) ortamYaz();
      const durum = (d: GercekDurum) => {
        const f = 0.35 + 0.65 * d.soluk;
        if (Math.abs(d.soluk - sonSoluk) > 0.002 || sonSurum !== surum) {
          sonSoluk = d.soluk;
          sonSurum = surum;
          sonF = f;
          for (const x of tabanlar) x.m.color.copy(x.c).multiplyScalar(f);
          ortamYaz();
        }
        if (boya && boyaTaban) {
          if (d.durum === "ariza") {
            // gri boyanın üstüne karıştırmak somon verir: renk tamamen koyu kırmızı, beyaz yansıma kısılır
            boya.color.copy(KIRMIZI).multiplyScalar(f);
            boya.emissive.copy(KIRMIZI_IS).multiplyScalar((0.4 + 1.6 * (d.vurgu - 0.75)) * isimaK);
            boya.envMapIntensity = 0.25 * f * ortamK;
          } else {
            tmpC.copy(boyaTaban).multiplyScalar(f);
            boya.color.copy(tmpC);
            boya.emissive.copy(d.renk).multiplyScalar(0.07 * d.vurgu);
            boya.envMapIntensity = ortamS * f * ortamK;
          }
        }
        const yanip = Math.sin(d.t * 9) > 0;
        const L = malzeme;
        const k = isimaK;
        if (L.lamba_yesil) L.lamba_yesil.emissiveIntensity = d.durum === "calisiyor" ? 5 * k : 0;
        if (L.lamba_sari) L.lamba_sari.emissiveIntensity = d.durum === "bekliyor" ? 4 * k : 0;
        if (L.lamba_kirmizi) L.lamba_kirmizi.emissiveIntensity = d.durum === "ariza" ? (yanip ? 6 * k : 0.3) : 0;
        // durum LED şeritleri (AGV): çalışırken mavi, beklerken amber, arızada kırmızı yanıp söner
        if (L.durum_led) {
          L.durum_led.emissive.copy(d.durum === "ariza" ? LED_KIRMIZI : d.durum === "bekliyor" ? LED_AMBER : LED_MAVI);
          L.durum_led.emissiveIntensity = (d.durum === "ariza" ? (yanip ? 5 : 0.3) : 4) * k;
        }
      };
      return { kok, dugum, malzeme, kabuk, durum };
    });
  }

  return {
    ortam,
    model,
    gece(g) {
      ortamK = 1 + (GECE_ORTAM - 1) * g;
      isimaK = 1 + 0.5 * g;
      surum++;
      ortamUygula.forEach((f) => f());
      for (const c of camlar) c.envMapIntensity = 1.4 * ortamK;
      for (const x of geceMalz) {
        if (x.ad === "pencere") {
          x.m.emissive.lerpColors(x.e, PENCERE_GECE, g);
          x.m.emissiveIntensity = x.i * (1 - 0.6 * g);
        } else x.m.emissiveIntensity = x.i * isimaK;
      }
      for (const [a, k] of kopyalar) {
        k.envMapIntensity = a.envMapIntensity;
        k.emissive.copy(a.emissive);
        k.emissiveIntensity = a.emissiveIntensity;
      }
    },
    esle(asil, kopya) {
      const a = asil as THREE.MeshStandardMaterial, k = kopya as THREE.MeshStandardMaterial;
      if (a.isMeshStandardMaterial && k.isMeshStandardMaterial) kopyalar.push([a, k]);
    },
    birak() {
      geometriler.forEach((g) => g.dispose());
      malzemeler.forEach((m) => m.dispose());
      dokular.forEach((t) => t.dispose());
      envTex?.dispose();
      ortam.then((t) => t.dispose()).catch(() => {});
    },
  };
}
