/**
 * Tesis sesi: tamamen WebAudio ile üretilir, dosya indirilmez. Varsayılan kapalı; kullanıcı açınca (tarayıcı ses
 * bağlamını ancak bir etkileşimle başlatır) kurulur.
 *  - bant uğultusu: alçak geçiren süzgeçten geçmiş gürültü + 50 Hz testere dişi, hat hızıyla şiddetlenir
 *  - kaynak cızırtısı: seyrek darbeli gürültü tamponu, bant geçiren süzgeç; yalnız kaynak robotu işlerken
 *  - arıza alarmı: iki tonlu (660/880 Hz) kare dalga, arızalı makinenin konumundan
 * Her kaynağın seviyesi dinleyiciye (kameraya) uzaklıkla düşer; değişimler `setTargetAtTime` ile yumuşatılır.
 */
import { BANT_X, BANT_Y, MAKINELER } from "./fabrika-veri";

type Nokta = { x: number; y: number; z: number };
export type SesDurum = { kulak: Nokta; hiz: number; kaynak: boolean; ariza: number };

const uzaklikKazanc = (d: number, olcek: number) => 1 / (1 + (d / olcek) ** 2);

function gurultu(ctx: AudioContext, sn: number, seyrek = false) {
  const b = ctx.createBuffer(1, Math.floor(ctx.sampleRate * sn), ctx.sampleRate);
  const v = b.getChannelData(0);
  let son = 0;
  for (let i = 0; i < v.length; i++) {
    if (!seyrek) {
      // kahverengiye yakın gürültü: uğultu için alçak frekans ağırlıklı
      son = (son + 0.02 * (Math.random() * 2 - 1)) / 1.02;
      v[i] = son * 3.5;
    } else {
      // kısa çıtırtı patlamaları
      if (Math.random() < 0.0009) son = 0.6 + Math.random() * 0.4;
      son *= 0.993;
      v[i] = (Math.random() * 2 - 1) * son;
    }
  }
  return b;
}

export class FabrikaSes {
  private ctx: AudioContext;
  private bantG: GainNode;
  private kaynakG: GainNode;
  private alarmG: GainNode;
  private kaynaklar: AudioScheduledSourceNode[] = [];

  constructor() {
    const ctx = new AudioContext();
    this.ctx = ctx;
    const ana = ctx.createGain();
    ana.gain.value = 0.55;
    ana.connect(ctx.destination);

    this.bantG = ctx.createGain();
    this.bantG.gain.value = 0;
    this.bantG.connect(ana);
    const ug = ctx.createBufferSource();
    ug.buffer = gurultu(ctx, 2.5);
    ug.loop = true;
    const alt = ctx.createBiquadFilter();
    alt.type = "lowpass";
    alt.frequency.value = 220;
    ug.connect(alt).connect(this.bantG);
    const motor = ctx.createOscillator();
    motor.type = "sawtooth";
    motor.frequency.value = 50;
    const motorF = ctx.createBiquadFilter();
    motorF.type = "lowpass";
    motorF.frequency.value = 140;
    const motorG = ctx.createGain();
    motorG.gain.value = 0.18;
    motor.connect(motorF).connect(motorG).connect(this.bantG);

    this.kaynakG = ctx.createGain();
    this.kaynakG.gain.value = 0;
    this.kaynakG.connect(ana);
    const kv = ctx.createBufferSource();
    kv.buffer = gurultu(ctx, 3, true);
    kv.loop = true;
    const bant = ctx.createBiquadFilter();
    bant.type = "bandpass";
    bant.frequency.value = 3400;
    bant.Q.value = 0.7;
    kv.connect(bant).connect(this.kaynakG);

    this.alarmG = ctx.createGain();
    this.alarmG.gain.value = 0;
    this.alarmG.connect(ana);
    const ton = ctx.createOscillator();
    ton.type = "square";
    ton.frequency.value = 770;
    const lfo = ctx.createOscillator();
    lfo.type = "square";
    lfo.frequency.value = 1.6;
    const lfoG = ctx.createGain();
    lfoG.gain.value = 110;
    lfo.connect(lfoG).connect(ton.frequency);
    const tonF = ctx.createBiquadFilter();
    tonF.type = "lowpass";
    tonF.frequency.value = 2400;
    const tonG = ctx.createGain();
    tonG.gain.value = 0.12;
    ton.connect(tonF).connect(tonG).connect(this.alarmG);

    this.kaynaklar = [ug, motor, kv, ton, lfo];
    for (const k of this.kaynaklar) k.start();
  }

  guncelle(d: SesDurum) {
    const t = this.ctx.currentTime;
    const k = d.kulak;
    // bant: dinleyiciye hattın en yakın noktası
    const bx = Math.max(BANT_X[0], Math.min(BANT_X[1], k.x));
    const db = Math.hypot(k.x - bx, k.y - BANT_Y, k.z);
    this.bantG.gain.setTargetAtTime(0.5 * (0.35 + 0.65 * d.hiz) * uzaklikKazanc(db, 9), t, 0.25);
    const r = MAKINELER[1].konum;
    const dk = Math.hypot(k.x - r[0], k.y - 1.2, k.z - r[1]);
    this.kaynakG.gain.setTargetAtTime(d.kaynak ? 0.9 * uzaklikKazanc(dk, 7) : 0, t, 0.08);
    if (d.ariza >= 0) {
      const a = MAKINELER[d.ariza].konum;
      const da = Math.hypot(k.x - a[0], k.y - 1.5, k.z - a[1]);
      this.alarmG.gain.setTargetAtTime(0.8 * uzaklikKazanc(da, 14), t, 0.1);
    } else this.alarmG.gain.setTargetAtTime(0, t, 0.1);
  }

  kapat() {
    for (const k of this.kaynaklar) k.stop();
    void this.ctx.close();
  }
}
