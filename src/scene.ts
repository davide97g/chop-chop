// Il banco del mercato di sera: muro di assi, tendone a strisce, lucine, cassette di frutta.
// Tutto dietro al piano di gioco (z = 0), scuro e caldo perché la frutta risalti.
import * as THREE from "three";
import { FRUITS, makeFruit } from "./fruits";

const TAU = Math.PI * 2;
export const CAM_Z = 16;

function canvasTex(w: number, h: number, draw: (g: CanvasRenderingContext2D) => void) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  draw(c.getContext("2d")!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

function planks() {
  return canvasTex(1024, 512, (g) => {
    const n = 9;
    const h = 512 / n;
    for (let i = 0; i < n; i++) {
      const l = 22 + ((i * 37) % 9);
      g.fillStyle = `hsl(24 38% ${l}%)`;
      g.fillRect(0, i * h, 1024, h);
      // venature
      g.globalAlpha = 0.18;
      for (let k = 0; k < 30; k++) {
        g.strokeStyle = k % 2 ? "#1a0e08" : "#7a4a2a";
        g.lineWidth = 1 + Math.random() * 1.5;
        const y = i * h + Math.random() * h;
        g.beginPath();
        g.moveTo(0, y);
        for (let x = 0; x <= 1024; x += 64) g.lineTo(x, y + Math.sin(x * 0.01 + k) * 3);
        g.stroke();
      }
      g.globalAlpha = 1;
      g.fillStyle = "#140a06";
      g.fillRect(0, i * h, 1024, 3);
      // chiodi e giunte
      const j = 120 + ((i * 211) % 700);
      g.fillRect(j, i * h, 3, h);
      g.fillStyle = "#3a2c24";
      for (const x of [j - 14, j + 14]) {
        g.beginPath();
        g.arc(x, i * h + h * 0.3, 3, 0, TAU);
        g.arc(x, i * h + h * 0.7, 3, 0, TAU);
        g.fill();
      }
    }
  });
}

function awningTex() {
  return canvasTex(1024, 128, (g) => {
    const n = 16;
    const w = 1024 / n;
    for (let i = 0; i < n; i++) {
      g.fillStyle = i % 2 ? "#f1e6cc" : "#2f7a55";
      g.beginPath();
      g.moveTo(i * w, 0);
      g.lineTo((i + 1) * w, 0);
      g.lineTo((i + 1) * w, 92);
      g.quadraticCurveTo(i * w + w / 2, 128 + 10, i * w, 92);
      g.closePath();
      g.fill();
    }
    g.fillStyle = "rgba(0,0,0,0.25)";
    g.fillRect(0, 0, 1024, 10);
  });
}

function signTex() {
  return canvasTex(512, 256, (g) => {
    g.fillStyle = "#1f2a24";
    g.fillRect(0, 0, 512, 256);
    g.strokeStyle = "#8a5a32";
    g.lineWidth = 18;
    g.strokeRect(9, 9, 494, 238);
    g.fillStyle = "rgba(255,255,255,0.05)";
    for (let i = 0; i < 40; i++) g.fillRect(Math.random() * 512, Math.random() * 256, 60, 2);
    g.fillStyle = "#f4efe2";
    g.textAlign = "center";
    g.font = "64px 'Lilita One', sans-serif";
    g.fillText("FRUTTA", 256, 110);
    g.font = "48px 'Lilita One', sans-serif";
    g.fillStyle = "#f6c04a";
    g.fillText("appena tagliata", 256, 180);
    g.strokeStyle = "#f4efe2";
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(120, 205);
    g.lineTo(392, 205);
    g.stroke();
  });
}

export type Backdrop = {
  group: THREE.Group;
  bulbs: THREE.Mesh[];
  /** z del muro, per le macchie di succo */
  wallZ: number;
  layout: (halfW: number, halfH: number) => void;
  tick: (t: number) => void;
};

export function buildBackdrop(scene: THREE.Scene): Backdrop {
  const group = new THREE.Group();
  scene.add(group);

  const wallZ = -6;
  const wallTex = planks();
  wallTex.wrapS = wallTex.wrapT = THREE.RepeatWrapping;
  wallTex.repeat.set(3, 3);
  const wall = new THREE.Mesh(
    new THREE.PlaneGeometry(80, 40),
    new THREE.MeshStandardMaterial({ map: wallTex, color: 0x806454, roughness: 0.95 }),
  );
  wall.position.z = wallZ;
  group.add(wall);

  // lavagna (Lilita One può arrivare dopo: ridisegno quando i font sono pronti)
  const signMat = new THREE.MeshStandardMaterial({ map: signTex(), roughness: 0.9 });
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(4, 2), signMat);
  sign.position.set(0, 0, wallZ + 0.05);
  group.add(sign);
  document.fonts?.ready.then(() => {
    signMat.map?.dispose();
    signMat.map = signTex();
    signMat.needsUpdate = true;
  });

  // tendone
  const awn = awningTex();
  awn.wrapS = THREE.RepeatWrapping;
  const awning = new THREE.Mesh(
    new THREE.PlaneGeometry(60, 2.2, 1, 1),
    new THREE.MeshStandardMaterial({ map: awn, color: 0xa89888, transparent: true, roughness: 0.8, side: THREE.DoubleSide }),
  );
  awn.repeat.set(4, 1);
  awning.position.z = -2.5;
  awning.rotation.x = -0.25;
  group.add(awning);

  // lucine: due festoni
  const bulbs: THREE.Mesh[] = [];
  const bulbGeo = new THREE.SphereGeometry(0.09, 10, 8);
  const wireMat = new THREE.LineBasicMaterial({ color: 0x0c0806 });
  const festoni: THREE.Group[] = [];
  for (let k = 0; k < 2; k++) {
    const f = new THREE.Group();
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 60; i++) {
      const x = -20 + (i / 60) * 40;
      const ph = (x / 5 + k * 0.5) % 1;
      pts.push(new THREE.Vector3(x, -Math.sin(Math.PI * ((ph + 1) % 1)) * 0.6, 0));
    }
    f.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints(pts), wireMat));
    for (let i = 0; i < 60; i += 2) {
      const b = new THREE.Mesh(
        bulbGeo,
        new THREE.MeshBasicMaterial({ color: k ? 0xffd27a : 0xffb85a }),
      );
      b.position.copy(pts[i]).y -= 0.12;
      f.add(b);
      bulbs.push(b);
      const halo = new THREE.Sprite(
        new THREE.SpriteMaterial({
          map: haloTex(),
          color: 0xffb060,
          transparent: true,
          opacity: 0.35,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        }),
      );
      halo.scale.setScalar(0.9);
      halo.position.copy(b.position);
      f.add(halo);
    }
    f.position.z = -3.5 - k * 1.2;
    group.add(f);
    festoni.push(f);
  }

  // bancone con le cassette
  const counter = new THREE.Group();
  const woodTex = planks();
  woodTex.wrapS = woodTex.wrapT = THREE.RepeatWrapping;
  woodTex.repeat.set(6, 1);
  const front = new THREE.Mesh(
    new THREE.BoxGeometry(60, 2.4, 2),
    new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.9 }),
  );
  counter.add(front);
  const crateTex = planks();
  const crates: THREE.Group[] = [];
  for (let i = -6; i <= 6; i++) {
    const c = new THREE.Group();
    const box = new THREE.Mesh(
      new THREE.BoxGeometry(2.2, 0.7, 1.4),
      new THREE.MeshStandardMaterial({ map: crateTex, color: 0xd8b48a, roughness: 0.9 }),
    );
    c.add(box);
    const kind = FRUITS[(i + 60) % FRUITS.length];
    const n = kind.id === "anguria" ? 2 : 5;
    for (let k = 0; k < n; k++) {
      const fm = makeFruit(kind);
      const s = kind.id === "anguria" ? 0.55 : 0.5;
      fm.scale.setScalar(s);
      fm.position.set(-0.75 + (k / Math.max(1, n - 1)) * 1.5, 0.45 + (k % 2) * 0.06, (k % 2) * 0.25 - 0.1);
      fm.rotation.set(Math.random(), Math.random() * TAU, Math.random() * 0.6);
      c.add(fm);
    }
    c.position.set(i * 2.4, 1.45, -0.2);
    counter.add(c);
    crates.push(c);
  }
  counter.position.z = -3.2;
  group.add(counter);

  // luci
  scene.add(new THREE.HemisphereLight(0xffe2b8, 0x2a1810, 0.55));
  const key = new THREE.DirectionalLight(0xfff0dc, 2.6);
  key.position.set(-4, 6, 10);
  scene.add(key);
  const rim = new THREE.DirectionalLight(0x9ac8ff, 1.4);
  rim.position.set(6, 3, -6);
  scene.add(rim);
  const warm = new THREE.PointLight(0xffa850, 30, 18, 1.6);
  warm.position.set(0, 3, -2.5);
  scene.add(warm);
  // pozza di luce calda sul muro, dietro al centro del gioco
  const spot = new THREE.SpotLight(0xffc890, 170, 40, 0.6, 0.85, 1.4);
  spot.position.set(0, 9, 4);
  spot.target.position.set(0, -1, -6);
  scene.add(spot, spot.target);

  scene.background = new THREE.Color(0x1d120c);
  scene.fog = new THREE.Fog(0x1d120c, 18, 34);

  return {
    group,
    bulbs,
    wallZ,
    layout(halfW, halfH) {
      // posizione in frazione di schermo (-1..1) a profondità z: la camera sta a z = CAM_Z
      const at = (f: number, z: number) => f * halfH * ((CAM_Z - z) / CAM_Z);
      awning.position.y = at(0.97, awning.position.z);
      festoni[0].position.y = at(0.8, festoni[0].position.z);
      festoni[1].position.y = at(0.7, festoni[1].position.z);
      sign.position.y = at(0.32, wallZ);
      sign.position.x = halfW > 6 ? -halfW * ((CAM_Z - wallZ) / CAM_Z) * 0.55 : 0;
      sign.visible = halfW > 3.5;
      counter.position.y = at(-0.84, counter.position.z) - 1.2;
      warm.position.y = halfH * 0.6;
    },
    tick(t) {
      for (let i = 0; i < bulbs.length; i++) {
        const m = bulbs[i].material as THREE.MeshBasicMaterial;
        const f = 0.85 + 0.15 * Math.sin(t * 2 + i * 1.7) * Math.sin(t * 3.1 + i);
        m.color.setRGB(1 * f, 0.78 * f, 0.45 * f);
      }
      festoni[0].rotation.z = Math.sin(t * 0.6) * 0.004;
    },
  };
}

let halo: THREE.Texture | null = null;
function haloTex() {
  if (halo) return halo;
  halo = canvasTex(64, 64, (g) => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,255,255,0.9)");
    gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
  });
  return halo;
}
