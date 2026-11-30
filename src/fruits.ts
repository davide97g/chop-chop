// Frutta fatta nel codice: forme da primitive deformate, bucce e polpe disegnate su canvas.
// Convenzione: ogni modello è un Group centrato nell'origine; le mesh con userData.body = true
// sono la "carne" del frutto (al taglio mostrano la polpa dall'interno).
import * as THREE from "three";

export type Fruit = {
  id: string;
  name: string;
  /** raggio di colpo e di ingombro, in unità mondo */
  r: number;
  /** semiasse minore: il disco di polpa sta dentro a ogni sezione per il centro */
  minR: number;
  /** colore dell'interno (si vede ovunque sul taglio) */
  inside: number;
  /** colore del succo */
  juice: number;
  /** disco di polpa disegnato (opzionale), frazione di minR */
  decal?: THREE.Texture;
  decalR: number;
  /** quanto spesso esce (peso relativo) */
  weight: number;
  build: () => THREE.Group;
};

const TAU = Math.PI * 2;

function tex(w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, repeat = false) {
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  const g = c.getContext("2d")!;
  draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// rumore deterministico per le texture (stesso aspetto a ogni partita)
let seed = 7;
const rnd = () => {
  seed = (seed * 16807) % 2147483647;
  return (seed - 1) / 2147483646;
};

function speckle(g: CanvasRenderingContext2D, w: number, h: number, n: number, color: string, size: number, alpha = 1) {
  g.fillStyle = color;
  g.globalAlpha = alpha;
  for (let i = 0; i < n; i++) {
    const s = size * (0.5 + rnd());
    g.beginPath();
    g.ellipse(rnd() * w, rnd() * h, s, s * (0.6 + rnd() * 0.6), rnd() * TAU, 0, TAU);
    g.fill();
  }
  g.globalAlpha = 1;
}

function vgrad(g: CanvasRenderingContext2D, w: number, h: number, stops: [number, string][]) {
  const gr = g.createLinearGradient(0, 0, 0, h);
  for (const [o, c] of stops) gr.addColorStop(o, c);
  g.fillStyle = gr;
  g.fillRect(0, 0, w, h);
}

// disco di polpa: bordo sfumato nel colore dell'interno, così si fonde col taglio
function fleshDisc(edge: string, draw: (g: CanvasRenderingContext2D, R: number) => void) {
  return tex(256, 256, (g) => {
    g.translate(128, 128);
    g.save();
    g.beginPath();
    g.arc(0, 0, 127, 0, TAU);
    g.clip();
    g.fillStyle = edge;
    g.fillRect(-128, -128, 256, 256);
    draw(g, 127);
    g.restore();
    // sfuma il bordo verso trasparente
    g.globalCompositeOperation = "destination-in";
    const gr = g.createRadialGradient(0, 0, 100, 0, 0, 128);
    gr.addColorStop(0, "rgba(0,0,0,1)");
    gr.addColorStop(1, "rgba(0,0,0,0)");
    g.fillStyle = gr;
    g.fillRect(-128, -128, 256, 256);
  });
}

function deform(geo: THREE.BufferGeometry, f: (v: THREE.Vector3) => void) {
  const p = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    f(v);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

// buccia: materiale fisico, la stessa texture fa da rilievo (pori, venature)
function skin(map: THREE.Texture, rough = 0.55, extra: THREE.MeshPhysicalMaterialParameters = {}) {
  return new THREE.MeshPhysicalMaterial({ map, bumpMap: map, bumpScale: 0.6, roughness: rough, metalness: 0, ...extra });
}
const waxy = { clearcoat: 0.7, clearcoatRoughness: 0.25 };
const velvet = (c: number) => ({ sheen: 1, sheenRoughness: 0.5, sheenColor: new THREE.Color(c) });

function body(geo: THREE.BufferGeometry, mat: THREE.Material) {
  const m = new THREE.Mesh(geo, mat);
  m.userData.body = true;
  return m;
}

const leafMat = () => new THREE.MeshStandardMaterial({ color: 0x4f9a3a, roughness: 0.6, side: THREE.DoubleSide });
const stemMat = () => new THREE.MeshStandardMaterial({ color: 0x5b3b22, roughness: 0.9 });

function leaf(len: number, wid: number) {
  const s = new THREE.Shape();
  s.moveTo(0, 0);
  s.quadraticCurveTo(wid, len * 0.45, 0, len);
  s.quadraticCurveTo(-wid, len * 0.45, 0, 0);
  const g = new THREE.ShapeGeometry(s, 8);
  // un po' di curvatura
  deform(g, (v) => {
    v.z = -Math.abs(v.x) * 0.6 + (v.y / len) * (v.y / len) * len * 0.25;
  });
  return new THREE.Mesh(g, leafMat());
}

function stem(h: number, r: number) {
  const g = new THREE.CylinderGeometry(r * 0.7, r, h, 6);
  g.translate(0, h / 2, 0);
  return new THREE.Mesh(g, stemMat());
}

// ---------- bucce ----------
const appleSkin = () =>
  tex(256, 128, (g, w, h) => {
    vgrad(g, w, h, [
      [0, "#f2c64a"],
      [0.18, "#e2552f"],
      [0.55, "#c8202a"],
      [1, "#8f1420"],
    ]);
    g.globalAlpha = 0.25;
    for (let i = 0; i < 70; i++) {
      g.strokeStyle = rnd() < 0.5 ? "#f6d35a" : "#7a0e18";
      g.lineWidth = 1 + rnd() * 2;
      const x = rnd() * w;
      g.beginPath();
      g.moveTo(x, h * 0.1 * rnd());
      g.lineTo(x + (rnd() - 0.5) * 8, h * (0.4 + rnd() * 0.5));
      g.stroke();
    }
    g.globalAlpha = 1;
    speckle(g, w, h, 90, "#f5dc8a", 1, 0.5);
  });

const citrusSkin = (base: string, dark: string, light: string) =>
  tex(256, 128, (g, w, h) => {
    g.fillStyle = base;
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, 900, dark, 1.1, 0.35);
    speckle(g, w, h, 500, light, 0.9, 0.45);
  });

const melonSkin = () =>
  tex(512, 256, (g, w, h) => {
    g.fillStyle = "#7fb04a";
    g.fillRect(0, 0, w, h);
    const n = 14;
    g.fillStyle = "#2f6b2a";
    for (let i = 0; i < n; i++) {
      const x0 = (i / n) * w;
      g.beginPath();
      g.moveTo(x0, 0);
      for (let y = 0; y <= h; y += 8) g.lineTo(x0 + Math.sin(y * 0.09 + i) * 6 + (rnd() - 0.5) * 4, y);
      for (let y = h; y >= 0; y -= 8) g.lineTo(x0 + 16 + Math.sin(y * 0.11 + i * 2) * 6 + (rnd() - 0.5) * 4, y);
      g.closePath();
      g.fill();
    }
    speckle(g, w, h, 300, "#a9cf6a", 1.5, 0.3);
  });

const pearSkin = () =>
  tex(256, 128, (g, w, h) => {
    vgrad(g, w, h, [
      [0, "#9bb43a"],
      [0.4, "#c7cf47"],
      [1, "#d8c64a"],
    ]);
    g.globalAlpha = 0.35;
    const gr = g.createRadialGradient(w * 0.3, h * 0.7, 2, w * 0.3, h * 0.7, 60);
    gr.addColorStop(0, "#e2763a");
    gr.addColorStop(1, "rgba(226,118,58,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
    g.globalAlpha = 1;
    speckle(g, w, h, 260, "#7b6a2a", 0.8, 0.5);
  });

const kiwiSkin = () =>
  tex(256, 128, (g, w, h) => {
    g.fillStyle = "#8a6438";
    g.fillRect(0, 0, w, h);
    speckle(g, w, h, 1600, "#6a4826", 1, 0.5);
    speckle(g, w, h, 900, "#b08a56", 0.8, 0.45);
  });

const peachSkin = () =>
  tex(256, 128, (g, w, h) => {
    g.fillStyle = "#f2b04f";
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 3; i++) {
      const gr = g.createRadialGradient(w * (0.15 + i * 0.33), h * 0.45, 4, w * (0.15 + i * 0.33), h * 0.45, 70);
      gr.addColorStop(0, "rgba(214,58,52,0.95)");
      gr.addColorStop(1, "rgba(214,58,52,0)");
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
    }
    speckle(g, w, h, 400, "#ffd99a", 0.8, 0.25);
  });

const pomSkin = () =>
  tex(256, 128, (g, w, h) => {
    vgrad(g, w, h, [
      [0, "#c4532d"],
      [0.3, "#b21d2b"],
      [1, "#7c1022"],
    ]);
    speckle(g, w, h, 200, "#e0864a", 1.4, 0.25);
    speckle(g, w, h, 200, "#5a0a18", 1.2, 0.25);
  });

const pineSkin = () =>
  tex(256, 256, (g, w, h) => {
    g.fillStyle = "#b9822e";
    g.fillRect(0, 0, w, h);
    const s = 48;
    for (let y = -s; y < h + s; y += s / 2) {
      for (let x = -s; x < w + s; x += s) {
        const ox = ((y / (s / 2)) % 2) * (s / 2);
        const cx = x + ox,
          cy = y;
        g.beginPath();
        g.moveTo(cx, cy - s / 2);
        g.lineTo(cx + s / 2, cy);
        g.lineTo(cx, cy + s / 2);
        g.lineTo(cx - s / 2, cy);
        g.closePath();
        const gr = g.createRadialGradient(cx, cy - 4, 1, cx, cy, s / 2);
        gr.addColorStop(0, "#e6b64a");
        gr.addColorStop(0.55, "#c08a30");
        gr.addColorStop(1, "#6d4a1c");
        g.fillStyle = gr;
        g.fill();
        g.fillStyle = "#4e6a2a";
        g.beginPath();
        g.arc(cx, cy + 3, 2.5, 0, TAU);
        g.fill();
      }
    }
  });

const bananaSkin = () =>
  tex(256, 32, (g, w, h) => {
    const gr = g.createLinearGradient(0, 0, w, 0);
    gr.addColorStop(0, "#3a2a14");
    gr.addColorStop(0.06, "#8a8a2a");
    gr.addColorStop(0.18, "#f2d43a");
    gr.addColorStop(0.85, "#f5d840");
    gr.addColorStop(0.95, "#9a9a30");
    gr.addColorStop(1, "#4a3a1a");
    g.fillStyle = gr;
    g.fillRect(0, 0, w, h);
    // costole
    g.globalAlpha = 0.18;
    g.fillStyle = "#a88a1a";
    for (let i = 0; i < 5; i++) g.fillRect(0, (i / 5) * h, w, 1.5);
    g.globalAlpha = 1;
    speckle(g, w, h, 40, "#5a3a14", 1, 0.6);
  });

// ---------- polpe ----------
const appleDisc = () =>
  fleshDisc("#f3ebc0", (g, R) => {
    const gr = g.createRadialGradient(0, 0, 4, 0, 0, R);
    gr.addColorStop(0, "#efe0a2");
    gr.addColorStop(0.35, "#f8f1cf");
    gr.addColorStop(1, "#f3ebc0");
    g.fillStyle = gr;
    g.fillRect(-R, -R, R * 2, R * 2);
    g.strokeStyle = "rgba(190,160,90,0.45)";
    g.lineWidth = 3;
    g.beginPath();
    for (let i = 0; i <= 10; i++) {
      const a = (i / 10) * TAU;
      const r = i % 2 ? R * 0.18 : R * 0.36;
      g.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    g.stroke();
    g.fillStyle = "#4a2a14";
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU + 0.3;
      g.save();
      g.translate(Math.cos(a) * R * 0.22, Math.sin(a) * R * 0.22);
      g.rotate(a);
      g.beginPath();
      g.ellipse(0, 0, 9, 5, 0, 0, TAU);
      g.fill();
      g.restore();
    }
  });

const citrusDisc = (pith: string, flesh: string, vein: string) =>
  fleshDisc(pith, (g, R) => {
    const n = 10;
    for (let i = 0; i < n; i++) {
      const a0 = (i / n) * TAU + 0.04,
        a1 = ((i + 1) / n) * TAU - 0.04;
      g.beginPath();
      g.moveTo(Math.cos((a0 + a1) / 2) * R * 0.08, Math.sin((a0 + a1) / 2) * R * 0.08);
      g.arc(0, 0, R * 0.86, a0, a1);
      g.closePath();
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, R * 0.86);
      gr.addColorStop(0, vein);
      gr.addColorStop(0.3, flesh);
      gr.addColorStop(1, flesh);
      g.fillStyle = gr;
      g.fill();
      // vescicole
      g.strokeStyle = vein;
      g.globalAlpha = 0.35;
      g.lineWidth = 1.5;
      for (let k = 0; k < 7; k++) {
        const a = a0 + (a1 - a0) * rnd();
        const r0 = R * (0.2 + rnd() * 0.4);
        g.beginPath();
        g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0);
        g.lineTo(Math.cos(a) * (r0 + R * 0.18), Math.sin(a) * (r0 + R * 0.18));
        g.stroke();
      }
      g.globalAlpha = 1;
    }
  });

const melonDisc = () =>
  fleshDisc("#e8f0c8", (g, R) => {
    g.fillStyle = "#2f6b2a";
    g.beginPath();
    g.arc(0, 0, R, 0, TAU);
    g.fill();
    g.fillStyle = "#eef3d0";
    g.beginPath();
    g.arc(0, 0, R * 0.95, 0, TAU);
    g.fill();
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, R * 0.86);
    gr.addColorStop(0, "#ff4a5a");
    gr.addColorStop(0.85, "#ef3346");
    gr.addColorStop(1, "#f7808a");
    g.fillStyle = gr;
    g.beginPath();
    g.arc(0, 0, R * 0.86, 0, TAU);
    g.fill();
    g.fillStyle = "#1c1410";
    for (let i = 0; i < 22; i++) {
      const a = rnd() * TAU,
        r = R * (0.3 + rnd() * 0.42);
      g.save();
      g.translate(Math.cos(a) * r, Math.sin(a) * r);
      g.rotate(a);
      g.beginPath();
      g.ellipse(0, 0, 7, 4, 0, 0, TAU);
      g.fill();
      g.restore();
    }
  });

const kiwiDisc = () =>
  fleshDisc("#7fb53a", (g, R) => {
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, R);
    gr.addColorStop(0, "#f3f0c8");
    gr.addColorStop(0.22, "#e6eaa8");
    gr.addColorStop(0.3, "#9ccc4a");
    gr.addColorStop(1, "#6fa832");
    g.fillStyle = gr;
    g.fillRect(-R, -R, 2 * R, 2 * R);
    g.strokeStyle = "rgba(240,245,200,0.5)";
    g.lineWidth = 1.5;
    for (let i = 0; i < 40; i++) {
      const a = (i / 40) * TAU;
      g.beginPath();
      g.moveTo(Math.cos(a) * R * 0.26, Math.sin(a) * R * 0.26);
      g.lineTo(Math.cos(a) * R * 0.85, Math.sin(a) * R * 0.85);
      g.stroke();
    }
    g.fillStyle = "#1a140e";
    for (let i = 0; i < 46; i++) {
      const a = (i / 46) * TAU + rnd() * 0.08,
        r = R * (0.3 + rnd() * 0.08);
      g.save();
      g.translate(Math.cos(a) * r, Math.sin(a) * r);
      g.rotate(a);
      g.beginPath();
      g.ellipse(0, 0, 5, 2.5, 0, 0, TAU);
      g.fill();
      g.restore();
    }
  });

const peachDisc = () =>
  fleshDisc("#f6c04a", (g, R) => {
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, R);
    gr.addColorStop(0, "#b4362a");
    gr.addColorStop(0.3, "#e57a3a");
    gr.addColorStop(0.5, "#f7b648");
    gr.addColorStop(1, "#f6c04a");
    g.fillStyle = gr;
    g.fillRect(-R, -R, 2 * R, 2 * R);
    g.fillStyle = "#7a3a1e";
    g.beginPath();
    g.ellipse(0, 0, R * 0.3, R * 0.22, 0.3, 0, TAU);
    g.fill();
    g.strokeStyle = "#5a2814";
    g.lineWidth = 2;
    for (let i = 0; i < 8; i++) {
      g.beginPath();
      g.ellipse(0, 0, R * 0.3 * (i / 8), R * 0.22 * (i / 8), 0.3, rnd() * TAU, rnd() * TAU + 1.5);
      g.stroke();
    }
  });

const pomDisc = () =>
  fleshDisc("#f2dcb0", (g, R) => {
    for (let i = 0; i < 150; i++) {
      const a = rnd() * TAU,
        r = R * Math.sqrt(rnd()) * 0.88;
      const x = Math.cos(a) * r,
        y = Math.sin(a) * r;
      // membrane: niente semi lungo 5 raggi
      const seg = ((a / TAU) * 5) % 1;
      if (seg < 0.06 || r < R * 0.1) continue;
      const gr = g.createRadialGradient(x - 2, y - 2, 0.5, x, y, 9);
      gr.addColorStop(0, "#ff8a9a");
      gr.addColorStop(0.5, "#d0123a");
      gr.addColorStop(1, "#8a0a24");
      g.fillStyle = gr;
      g.beginPath();
      g.ellipse(x, y, 8.5, 7, a, 0, TAU);
      g.fill();
    }
  });

const pineDisc = () =>
  fleshDisc("#f6dc6a", (g, R) => {
    const gr = g.createRadialGradient(0, 0, 0, 0, 0, R);
    gr.addColorStop(0, "#f0d27a");
    gr.addColorStop(0.24, "#f7e9a8");
    gr.addColorStop(0.3, "#fbe25a");
    gr.addColorStop(1, "#f2cf3a");
    g.fillStyle = gr;
    g.fillRect(-R, -R, 2 * R, 2 * R);
    g.strokeStyle = "rgba(255,250,210,0.55)";
    g.lineWidth = 2;
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * TAU;
      g.beginPath();
      g.moveTo(Math.cos(a) * R * 0.27, Math.sin(a) * R * 0.27);
      g.lineTo(Math.cos(a) * R * 0.9, Math.sin(a) * R * 0.9);
      g.stroke();
    }
  });

// ---------- modelli ----------
function sphereFruit(r: number, sx: number, sy: number, sz: number, mat: THREE.Material, f?: (v: THREE.Vector3) => void) {
  const g = new THREE.SphereGeometry(r, 40, 28);
  g.scale(sx, sy, sz);
  if (f) deform(g, f);
  return body(g, mat);
}

export const FRUITS: Fruit[] = [];

function add(f: Omit<Fruit, "decal"> & { disc?: () => THREE.Texture }) {
  const { disc, ...rest } = f;
  FRUITS.push({ ...rest, decal: disc ? disc() : undefined });
}

add({
  id: "mela",
  name: "Mela",
  r: 0.62,
  minR: 0.52,
  inside: 0xf3ebc0,
  juice: 0xf7efc2,
  disc: appleDisc,
  decalR: 0.92,
  weight: 1.2,
  build() {
    const r = 0.6;
    const m = new THREE.Group();
    m.add(
      sphereFruit(r, 1, 0.92, 1, skin(appleSkin(), 0.38, waxy), (v) => {
        const d2 = (v.x * v.x + v.z * v.z) / (r * r);
        if (v.y > 0) v.y -= 0.2 * r * Math.exp(-d2 * 10);
        else v.y += 0.1 * r * Math.exp(-d2 * 14);
        const k = 1 + 0.07 * (v.y / r);
        v.x *= k;
        v.z *= k;
      }),
    );
    const s = stem(0.28, 0.035);
    s.position.y = r * 0.62;
    s.rotation.z = 0.25;
    m.add(s);
    const l = leaf(0.32, 0.12);
    l.position.set(0.04, r * 0.78, 0);
    l.rotation.set(0.2, 0.4, -1.1);
    m.add(l);
    return m;
  },
});

add({
  id: "arancia",
  name: "Arancia",
  r: 0.62,
  minR: 0.58,
  inside: 0xfbf0d8,
  juice: 0xff9a1a,
  disc: () => citrusDisc("#fbf0d8", "#f7931e", "#ffd08a"),
  decalR: 0.97,
  weight: 1.2,
  build() {
    const m = new THREE.Group();
    m.add(sphereFruit(0.6, 1, 0.96, 1, skin(citrusSkin("#f28a1c", "#c8650e", "#ffb24a"), 0.5, { clearcoat: 0.35, clearcoatRoughness: 0.4, bumpScale: 2.5 })));
    const s = stem(0.05, 0.05);
    s.material = new THREE.MeshStandardMaterial({ color: 0x5f7a2a });
    s.position.y = 0.57;
    m.add(s);
    return m;
  },
});

add({
  id: "limone",
  name: "Limone",
  r: 0.55,
  minR: 0.42,
  inside: 0xfbf6dc,
  juice: 0xfff06a,
  disc: () => citrusDisc("#fbf6dc", "#f8ea6a", "#fffbd0"),
  decalR: 0.92,
  weight: 0.8,
  build() {
    const m = new THREE.Group();
    const r = 0.45;
    m.add(
      sphereFruit(r, 1.15, 1, 1, skin(citrusSkin("#f5d92a", "#d6b40e", "#fff07a"), 0.45, { clearcoat: 0.4, clearcoatRoughness: 0.35, bumpScale: 2.5 }), (v) => {
        const d2 = (v.y * v.y + v.z * v.z) / (r * r);
        v.x *= 1 + 0.22 * Math.exp(-d2 * 9);
      }),
    );
    return m;
  },
});

add({
  id: "anguria",
  name: "Anguria",
  r: 0.95,
  minR: 0.88,
  inside: 0xeef3d0,
  juice: 0xff3a4a,
  disc: melonDisc,
  decalR: 0.98,
  weight: 0.7,
  build() {
    const m = new THREE.Group();
    m.add(sphereFruit(0.88, 1.18, 1, 1, skin(melonSkin(), 0.3, waxy)));
    return m;
  },
});

add({
  id: "pera",
  name: "Pera",
  r: 0.62,
  minR: 0.4,
  inside: 0xf6f0cf,
  juice: 0xf3efc0,
  decalR: 0,
  weight: 0.9,
  build() {
    const pts = new THREE.SplineCurve([
      new THREE.Vector2(0.001, -0.62),
      new THREE.Vector2(0.38, -0.56),
      new THREE.Vector2(0.54, -0.3),
      new THREE.Vector2(0.48, 0.0),
      new THREE.Vector2(0.32, 0.25),
      new THREE.Vector2(0.24, 0.48),
      new THREE.Vector2(0.12, 0.62),
      new THREE.Vector2(0.001, 0.64),
    ]).getPoints(40);
    const m = new THREE.Group();
    m.add(body(new THREE.LatheGeometry(pts, 40), skin(pearSkin(), 0.5, { clearcoat: 0.3, clearcoatRoughness: 0.5 })));
    const s = stem(0.24, 0.03);
    s.position.y = 0.6;
    s.rotation.z = -0.35;
    m.add(s);
    return m;
  },
});

add({
  id: "kiwi",
  name: "Kiwi",
  r: 0.52,
  minR: 0.42,
  inside: 0x7fb53a,
  juice: 0x9ad04a,
  disc: kiwiDisc,
  decalR: 0.95,
  weight: 0.8,
  build() {
    const m = new THREE.Group();
    m.add(sphereFruit(0.44, 1.2, 1, 0.98, skin(kiwiSkin(), 0.95, { ...velvet(0xc8a070), bumpScale: 3 })));
    return m;
  },
});

add({
  id: "pesca",
  name: "Pesca",
  r: 0.6,
  minR: 0.52,
  inside: 0xf6c04a,
  juice: 0xffb44a,
  disc: peachDisc,
  decalR: 0.95,
  weight: 1,
  build() {
    const r = 0.56;
    const m = new THREE.Group();
    m.add(
      sphereFruit(r, 1, 0.98, 1, skin(peachSkin(), 0.75, velvet(0xffd0b0)), (v) => {
        const a = Math.atan2(v.x, v.z);
        v.multiplyScalar(1 - 0.06 * Math.exp(-a * a * 30));
        if (v.y > 0) v.y -= 0.08 * r * Math.exp(-((v.x * v.x + v.z * v.z) / (r * r)) * 12);
      }),
    );
    const l = leaf(0.3, 0.1);
    l.position.set(0, r * 0.9, 0);
    l.rotation.set(0.1, 1.2, -1.2);
    m.add(l);
    return m;
  },
});

add({
  id: "melograno",
  name: "Melograno",
  r: 0.64,
  minR: 0.55,
  inside: 0xf2dcb0,
  juice: 0xd0123a,
  disc: pomDisc,
  decalR: 0.96,
  weight: 0.8,
  build() {
    const m = new THREE.Group();
    const mat = skin(pomSkin(), 0.42, waxy);
    m.add(sphereFruit(0.6, 1, 0.92, 1, mat));
    const c = new THREE.CylinderGeometry(0.1, 0.13, 0.14, 12);
    const crown = new THREE.Mesh(c, mat);
    crown.position.y = 0.6;
    m.add(crown);
    for (let i = 0; i < 6; i++) {
      const t = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.12, 5), mat);
      const a = (i / 6) * TAU;
      t.position.set(Math.cos(a) * 0.09, 0.7, Math.sin(a) * 0.09);
      t.rotation.set(Math.sin(a) * 0.5, 0, -Math.cos(a) * 0.5);
      m.add(t);
    }
    return m;
  },
});

add({
  id: "banana",
  name: "Banana",
  r: 0.72,
  minR: 0.17,
  inside: 0xfaf2cf,
  juice: 0xfff2b0,
  decalR: 0,
  weight: 0.9,
  build() {
    const curve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.78, 0.3, 0),
      new THREE.Vector3(-0.42, -0.08, 0),
      new THREE.Vector3(0, -0.2, 0),
      new THREE.Vector3(0.42, -0.08, 0),
      new THREE.Vector3(0.74, 0.26, 0),
    ]);
    const g = new THREE.TubeGeometry(curve, 48, 0.19, 12, false);
    const uv = g.attributes.uv;
    const c = new THREE.Vector3();
    deform(g, (v) => v); // per avere le normali prima del tapering
    const p = g.attributes.position;
    const v = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      const u = uv.getX(i);
      curve.getPointAt(u, c);
      v.fromBufferAttribute(p, i);
      const f = Math.max(0.12, Math.pow(Math.sin(Math.PI * u), 0.45));
      v.sub(c).multiplyScalar(f).add(c);
      p.setXYZ(i, v.x, v.y, v.z);
    }
    g.computeVertexNormals();
    g.translate(0, 0.02, 0);
    const m = new THREE.Group();
    m.add(body(g, skin(bananaSkin(), 0.48, { clearcoat: 0.25, clearcoatRoughness: 0.5 })));
    const s = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.05, 0.18, 6), stemMat());
    s.position.set(0.8, 0.38, 0);
    s.rotation.z = -0.7;
    m.add(s);
    return m;
  },
});

add({
  id: "ananas",
  name: "Ananas",
  r: 0.78,
  minR: 0.5,
  inside: 0xf6dc6a,
  juice: 0xffe24a,
  disc: pineDisc,
  decalR: 0.96,
  weight: 0.6,
  build() {
    const t = pineSkin();
    t.repeat.set(2, 1.5);
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    const m = new THREE.Group();
    m.add(sphereFruit(0.52, 1, 1.32, 1, skin(t, 0.7, { bumpScale: 4 })));
    const crown = new THREE.Group();
    for (let i = 0; i < 11; i++) {
      const l = leaf(0.42 + (i % 3) * 0.08, 0.07);
      (l.material as THREE.MeshStandardMaterial).color.set(i % 2 ? 0x3d7a34 : 0x58944a);
      const a = (i / 11) * TAU;
      l.rotation.set(0, a, 0);
      l.rotateX(-0.35 - (i % 3) * 0.18);
      crown.add(l);
    }
    crown.position.y = 0.62;
    m.add(crown);
    return m;
  },
});

export function pickFruit(): Fruit {
  let t = 0;
  for (const f of FRUITS) t += f.weight;
  let x = Math.random() * t;
  for (const f of FRUITS) {
    x -= f.weight;
    if (x <= 0) return f;
  }
  return FRUITS[0];
}

// ---------- bomba ----------
export function buildBomb() {
  const m = new THREE.Group();
  const shell = new THREE.Mesh(
    new THREE.SphereGeometry(0.56, 32, 24),
    new THREE.MeshStandardMaterial({ color: 0x1c1d24, roughness: 0.32, metalness: 0.45 }),
  );
  m.add(shell);
  const cap = new THREE.Mesh(
    new THREE.CylinderGeometry(0.16, 0.2, 0.16, 16),
    new THREE.MeshStandardMaterial({ color: 0x6a6f7a, roughness: 0.35, metalness: 0.8 }),
  );
  cap.position.y = 0.54;
  m.add(cap);
  const fuse = new THREE.Mesh(
    new THREE.TubeGeometry(
      new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0.6, 0), new THREE.Vector3(0.06, 0.78, 0), new THREE.Vector3(0.2, 0.86, 0)]),
      10,
      0.03,
      6,
    ),
    new THREE.MeshStandardMaterial({ color: 0xc9b48a, roughness: 0.9 }),
  );
  m.add(fuse);
  // un teschio stilizzato no: una X rossa d'avvertimento, dipinta
  const warn = new THREE.Mesh(
    new THREE.CircleGeometry(0.2, 24),
    new THREE.MeshBasicMaterial({
      map: tex(64, 64, (g) => {
        g.fillStyle = "#e23b3b";
        g.beginPath();
        g.arc(32, 32, 30, 0, TAU);
        g.fill();
        g.strokeStyle = "#fff";
        g.lineWidth = 9;
        g.lineCap = "round";
        g.beginPath();
        g.moveTo(19, 19);
        g.lineTo(45, 45);
        g.moveTo(45, 19);
        g.lineTo(19, 45);
        g.stroke();
      }),
      transparent: true,
    }),
  );
  warn.position.z = 0.555;
  warn.lookAt(0, 0, 2);
  m.add(warn);
  // scintilla
  const spark = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: glowTex(),
      color: 0xffc04a,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    }),
  );
  spark.position.set(0.2, 0.87, 0);
  spark.scale.setScalar(0.5);
  spark.name = "spark";
  m.add(spark);
  return m;
}

let glow: THREE.Texture | null = null;
export function glowTex() {
  if (glow) return glow;
  glow = tex(64, 64, (g) => {
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, "rgba(255,255,255,1)");
    gr.addColorStop(0.25, "rgba(255,255,255,0.7)");
    gr.addColorStop(1, "rgba(255,255,255,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
  });
  return glow;
}

// macchia di succo sul muro (bianca, tinta dal materiale)
let splat: THREE.Texture | null = null;
export function splatTex() {
  if (splat) return splat;
  splat = tex(256, 256, (g) => {
    g.translate(128, 128);
    g.fillStyle = "#fff";
    g.strokeStyle = "#fff";
    g.lineCap = "round";
    // macchia centrale irregolare (curve morbide)
    const pts: [number, number][] = [];
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU;
      const r = 40 + rnd() * 26;
      pts.push([Math.cos(a) * r, Math.sin(a) * r]);
    }
    g.beginPath();
    for (let i = 0; i <= 16; i++) {
      const p = pts[i % 16],
        q = pts[(i + 1) % 16];
      const mx = (p[0] + q[0]) / 2,
        my = (p[1] + q[1]) / 2;
      if (i === 0) g.moveTo(mx, my);
      else g.quadraticCurveTo(p[0], p[1], mx, my);
    }
    g.fill();
    // schizzi: gocce allungate verso l'esterno
    for (let i = 0; i < 12; i++) {
      const a = rnd() * TAU;
      const d0 = 50 + rnd() * 20;
      const d1 = d0 + 6 + rnd() * 22;
      g.lineWidth = 5 + rnd() * 8;
      g.beginPath();
      g.moveTo(Math.cos(a) * d0, Math.sin(a) * d0);
      g.lineTo(Math.cos(a) * d1, Math.sin(a) * d1);
      g.stroke();
      g.beginPath();
      g.arc(Math.cos(a) * (d1 + 6), Math.sin(a) * (d1 + 6), 2 + rnd() * 6, 0, TAU);
      g.fill();
    }
    // colature verso il basso, assottigliate
    for (let i = 0; i < 5; i++) {
      const x = -45 + rnd() * 90;
      const len = 30 + rnd() * 60;
      let w = 6 + rnd() * 6;
      for (let y = 30; y < 30 + len; y += 2) {
        g.beginPath();
        g.arc(x, y, w / 2, 0, TAU);
        g.fill();
        w *= 0.985;
      }
      g.beginPath();
      g.arc(x, 30 + len, w * 0.8, 0, TAU);
      g.fill();
    }
  });
  return splat;
}

// modelli in cache: ogni lancio clona (geometrie, materiali e texture condivisi)
const cache = new Map<string, THREE.Group>();
export function makeFruit(f: Fruit) {
  let t = cache.get(f.id);
  if (!t) {
    t = f.build();
    cache.set(f.id, t);
  }
  return t.clone(true);
}
let bombTpl: THREE.Group | null = null;
export function makeBomb() {
  if (!bombTpl) bombTpl = buildBomb();
  return bombTpl.clone(true);
}

// ---------- power-up ----------
export type Power = "gelo" | "abbondanza" | "doppio";
export const POWER_COLOR: Record<Power, number> = { gelo: 0x7fd6ff, abbondanza: 0xffc23a, doppio: 0xff5a8a };

const badges = new Map<Power, THREE.Texture>();
export function badgeTex(p: Power) {
  let t = badges.get(p);
  if (t) return t;
  const col = "#" + POWER_COLOR[p].toString(16).padStart(6, "0");
  t = tex(128, 128, (g) => {
    g.translate(64, 64);
    g.fillStyle = "#1f140e";
    g.beginPath();
    g.arc(0, 0, 58, 0, TAU);
    g.fill();
    g.fillStyle = col;
    g.beginPath();
    g.arc(0, 0, 50, 0, TAU);
    g.fill();
    g.strokeStyle = "#fff";
    g.fillStyle = "#fff";
    g.lineCap = "round";
    if (p === "gelo") {
      g.lineWidth = 7;
      for (let i = 0; i < 6; i++) {
        g.save();
        g.rotate((i / 6) * TAU);
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(0, -36);
        g.moveTo(0, -22);
        g.lineTo(-10, -31);
        g.moveTo(0, -22);
        g.lineTo(10, -31);
        g.stroke();
        g.restore();
      }
    } else if (p === "abbondanza") {
      const c = ["#e2403b", "#f7931e", "#7fb53a"];
      [
        [-15, 10],
        [15, 10],
        [0, -14],
      ].forEach(([x, y], i) => {
        g.fillStyle = "#1f140e";
        g.beginPath();
        g.arc(x, y, 19, 0, TAU);
        g.fill();
        g.fillStyle = c[i];
        g.beginPath();
        g.arc(x, y, 15, 0, TAU);
        g.fill();
        g.fillStyle = "rgba(255,255,255,0.6)";
        g.beginPath();
        g.arc(x - 5, y - 5, 4, 0, TAU);
        g.fill();
      });
    } else {
      g.font = "60px 'Lilita One', sans-serif";
      g.textAlign = "center";
      g.textBaseline = "middle";
      g.lineWidth = 8;
      g.strokeStyle = "#1f140e";
      g.strokeText("×2", 0, 4);
      g.fillText("×2", 0, 4);
    }
  });
  badges.set(p, t);
  return t;
}
