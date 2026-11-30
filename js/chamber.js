// chamber.js — NAVE: 560 saniyelik EEG-türevi kaydın yürünebilir, ışıklı kemerli kabuk karşılığı.
//
// MAPPING (arayüzde ve README'de de yazılıdır; min–max + 5 sn hareketli ortalama sonrası):
//   Yol üzerindeki konum  ← zaman (0.45 m / sn): durduğun yer = kaydın o saniyesi
//   Tonoz yüksekliği      ← attention   (1.9 – 4.6 m)
//   Tonoz genişliği       ← meditation  (1.5 – 2.7 m yarı genişlik); yüzey saydamlığı da (düşük meditation = daha kapalı)
//   Tonoz eğimi + renk    ← arousal     (±0.7 m yana yatar; periwinkle → magenta → amber). calm, arousal'ın aynası → ayrı kodlanmaz
//   valid = 0             → alçak, soluk "hayalet" halka (değer iddia edilmez)
//   Koku molekülleri      → parlaklık ← kendi bulunduğu saniyedeki attention
//   Atmosfer (ziyaretçinin saniyesi): sis mesafesi ← attention, sis tonu ← arousal
//   Işık küresi           → kaydın gerçek zamanlı akışı (1 sn = 1 sn)

import * as THREE from 'three';
import { SIGNALS, sampleAt, formatTime } from './data.js';
import { buildMeander, pointAt } from './spiral.js';
import { buildNebula, tone } from './shell.js';

export const MAPPING = Object.freeze({ ds: 0.45, path: { rowLen: 44, gap: 16 }, fieldPoints: 48000 });


const FOG_COLD = new THREE.Color('#0a1022');
const FOG_WARM = new THREE.Color('#2a0b25');

function softSprite(size = 64) {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.25, 'rgba(255,255,255,0.55)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, size, size);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}


export class DataChamber {
  constructor() {
    this.root = new THREE.Group();
    this.root.name = 'nave';
    this.series = null;
    this.spiral = null;
    this._disposables = [];
    this._textures = [];
    this.beacon = null;
    this.particles = null;
    this._time = 0;
  }

  /** Seriyi mekâna dönüştürür (varsa öncekini temizler). Koordinatlar gerçek metredir. */
  setSeries(series) {
    this.clear();
    this.series = series;
    const n = series.n;
    const sp = (this.spiral = buildMeander(n, { rowLen: MAPPING.path.rowLen, gap: MAPPING.path.gap, ds: MAPPING.ds }));
    const root = this.root;
    const track = (o) => { this._disposables.push(o); return o; };

    /* ---- open data field: no arches, walls or thresholds ---- */
    const field = buildNebula(series, sp, MAPPING.fieldPoints);
    const sprite = softSprite(64);
    this._textures.push(sprite);
    const clouds = [];
    for (const layer of field) {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(layer.pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(layer.col, 3));
      const material = new THREE.PointsMaterial({
        size: layer.size, sizeAttenuation: true, map: sprite, vertexColors: true,
        transparent: true, opacity: 0.76, depthWrite: false, fog: false,
        blending: THREE.AdditiveBlending,
      });
      const cloud = track(new THREE.Points(geo, material));
      cloud.frustumCulled = false;
      cloud.name = `nebula-${clouds.length}`;
      cloud.userData.basePointSize = layer.size;
      cloud.userData.layer = clouds.length;
      root.add(cloud);
      clouds.push(cloud);
    }
    this.particles = { clouds };

    /* ---- Işık küresi: kaydın gerçek zamanlı akışı ---- */
    const orbTex = softSprite(128);
    this._textures.push(orbTex);
    const orb = track(new THREE.Sprite(new THREE.SpriteMaterial({
      map: orbTex, color: 0xffd6ee, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    })));
    orb.scale.set(1.1, 1.1, 1);
    this.beacon = new THREE.Group();
    orb.position.y = 1.5;
    this.beacon.add(orb);
    root.add(this.beacon);
    this.setBeacon(0);
    return this;
  }

  setBeacon(idx) {
    if (!this.beacon || !this.spiral) return;
    const p = pointAt(this.spiral, idx);
    this.beacon.position.set(p.x, 0, p.z);
  }

  /** Slow layered drift gives the volumetric point field a sense of motion. */
  update(dt, idx = 0) {
    if (!this.particles || !this.series) return;
    this._time += Math.min(dt, 0.1);
    const i = Math.max(0, Math.min(this.series.n - 1, Math.round(idx)));
    const attention = this.series.smooth.attention[i];
    const meditation = this.series.smooth.meditation[i];
    const arousal = this.series.smooth.arousal[i];
    for (const cloud of this.particles.clouds) {
      const layer = cloud.userData.layer;
      cloud.material.opacity = 0.38 + attention * 0.5;
      cloud.material.size = cloud.userData.basePointSize * (0.78 + meditation * 0.72);
      cloud.position.y = Math.sin(this._time * (0.18 + arousal * 0.12) + layer * 1.7) * (0.18 + meditation * 0.42);
      cloud.rotation.y = Math.sin(this._time * (0.05 + arousal * 0.03) + layer) * (0.002 + arousal * 0.007);
    }
  }

  /** Başlangıç duruşu: yolun başı, yürüme yönüne bakar. { x, z, yawDeg } (gerçek metre). */
  startPose() {
    const p = pointAt(this.spiral, 0);
    return { x: p.x, z: p.z, yawDeg: (p.yaw * 180) / Math.PI };
  }

  pointAt(idx) {
    return pointAt(this.spiral, idx);
  }

  clear() {
    for (const o of this._disposables) {
      if (o.parent) o.parent.remove(o);
      if (o.geometry) o.geometry.dispose();
      if (o.material) o.material.dispose();
      if (o.isInstancedMesh) o.dispose();
    }
    this._disposables = [];
    for (const t of this._textures) t.dispose();
    this._textures = [];
    if (this.beacon && this.beacon.parent) this.beacon.parent.remove(this.beacon);
    this.beacon = null;
    this.particles = null;
  }

  dispose() {
    this.clear();
    if (this.root.parent) this.root.parent.remove(this.root);
  }
}

/* ------------------------------------------------------------------ */
/* Atmosfer: ziyaretçinin (veya replay'in) saniyesindeki veriyle sis    */
/* ------------------------------------------------------------------ */

export class Atmosphere {
  constructor(scene, hemi, sun) {
    this.scene = scene;
    this.cur = { att: 0.5, med: 0.5, aro: 0.5 };
    this.color = new THREE.Color().copy(FOG_COLD);
    scene.background = new THREE.Color().copy(FOG_COLD);
    scene.fog = new THREE.Fog(this.color.getHex(), 1.5, 60);
    // Eller (MeshStandard) karanlık ortamda görünsün diye sabit, yumuşak aydınlatma.
    hemi.intensity = 1.2;
    hemi.color.set(0xcdbdff);
    hemi.groundColor.set(0x2a1840);
    sun.intensity = 0.6;
    sun.color.set(0xffd8ee);
  }

  /** @param {object} series  @param {number} idx fraksiyonel indeks  @param {number} dt saniye  @param {boolean} snap anında geç */
  update(series, idx, dt, snap = false) {
    const k = snap ? 1 : 1 - Math.exp(-Math.max(0, dt) / 0.7);
    const t = {
      att: sampleAt(series, 'attention', idx),
      med: sampleAt(series, 'meditation', idx),
      aro: sampleAt(series, 'arousal', idx),
    };
    for (const key of ['att', 'med', 'aro']) this.cur[key] += (t[key] - this.cur[key]) * k;

    this.color.copy(FOG_COLD).lerp(FOG_WARM, tone(this.cur.aro));
    this.scene.background.copy(this.color);
    this.scene.fog.color.copy(this.color);
    this.scene.fog.near = 1.5;
    this.scene.fog.far = 14 + 56 * this.cur.att; // dikkat yüksek → uzağı net görürsün
    return this.cur;
  }
}

export { SIGNALS, formatTime };
