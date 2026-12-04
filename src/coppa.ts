// La macedonia di fine partita: una coppa di vetro dove cadono i pezzi di frutta tagliati in partita.
// Più punti, più pezzi: prima si riempie la coppa, poi cresce la montagna sopra il bordo. In cima, più grandi,
// i frutti che hai tagliato di più (il primo sulla punta). Le proporzioni dei pezzi seguono quello che hai tagliato.
import * as THREE from "three";
import { FRUITS, makeFruit, type Fruit } from "./fruits";
import { halfOf } from "./half";

const TAU = Math.PI * 2;
const rand = (a: number, b: number) => a + Math.random() * (b - a);

// coppa in coordinate locali: bordo a y = 0
const R = 1.55; // raggio della bocca
const D = 1.05; // profondità
const STEM = 1.0;
const FOOT_R = 0.85;
/** quanto è alta tutta la coppa piena (dal piede alla punta), per l'impaginazione */
export const COPPA_SPAN = { bottom: -(D + STEM + 0.12), top: 3.0, halfWidth: R + 0.15 };

type Piece = {
  obj: THREE.Group;
  local: THREE.Plane;
  world: THREE.Plane;
  mats: THREE.Material[];
  target: THREE.Vector3;
  rot: THREE.Euler;
  scale: number;
  delay: number;
  fall: number; // altezza da cui cade
  t: number;
  landed: boolean;
  squash: number;
  fruit: Fruit;
};

export type Coppa = {
  group: THREE.Group;
  /** pezzi atterrati / totali */
  landed: number;
  total: number;
  done: boolean;
  /** punta della montagna, in coordinate mondo (per l'etichetta) */
  top(): THREE.Vector3;
  update(dt: number): void;
  /** salta l'animazione: tutto al suo posto */
  finish(): void;
  dispose(): void;
};

/** Quanti pezzi per un punteggio: la montagna è piena a 350 punti. */
export const piecesFor = (score: number) => (score <= 0 ? 0 : Math.max(3, Math.round(SLOTS.length * Math.min(1, (score / 350) ** 0.75))));

// posti dei pezzi, dal fondo alla punta: anelli dentro la coppa, poi un cono sopra il bordo
function slots() {
  const out: THREE.Vector3[] = [];
  const sp = 0.6;
  for (let y = -D + 0.5, k = 0; y < 3; y += 0.34, k++) {
    const r = y <= 0 ? R * Math.sqrt(Math.max(0, 1 - (y / D) ** 2)) * 0.74 : R * 0.84 - y * 0.52;
    if (r < 0.15) {
      out.push(new THREE.Vector3(0, y, 0.1));
      break;
    }
    const n = Math.max(1, Math.floor((TAU * r) / sp));
    const a0 = k * 0.7;
    const ring: THREE.Vector3[] = [];
    for (let j = 0; j < n; j++) {
      const a = a0 + (j / n) * TAU;
      ring.push(new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r));
    }
    // davanti prima: i primi pezzi di ogni anello sono quelli che si vedono
    ring.sort((p, q) => q.z - p.z);
    out.push(...ring);
  }
  return out;
}
const SLOTS = slots();
const coneR = (y: number) => (y <= 0 ? R * 0.7 : Math.max(0.3, R * 0.84 - y * 0.52));

// quanti pezzi per frutto, in proporzione ai tagli (resti più grandi per arrotondare)
function share(counts: Record<string, number>, n: number) {
  const tot = Object.values(counts).reduce((a, b) => a + b, 0);
  const list: Fruit[] = [];
  if (!tot) return list;
  const parts = FRUITS.filter((f) => counts[f.id]).map((f) => {
    const x = (counts[f.id] / tot) * n;
    return { f, k: Math.floor(x), rem: x - Math.floor(x) };
  });
  let left = n - parts.reduce((a, p) => a + p.k, 0);
  parts.sort((a, b) => b.rem - a.rem);
  for (const p of parts) {
    if (left <= 0) break;
    p.k++;
    left--;
  }
  for (const p of parts) for (let i = 0; i < p.k; i++) list.push(p.f);
  for (let i = list.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

function glass() {
  const g = new THREE.Group();
  const prof: THREE.Vector2[] = [];
  // piede, gambo, coppa (profilo esterno, dal centro del piede al bordo)
  const yFoot = -(D + STEM);
  prof.push(new THREE.Vector2(0.001, yFoot - 0.1));
  prof.push(new THREE.Vector2(FOOT_R, yFoot - 0.1));
  prof.push(new THREE.Vector2(FOOT_R, yFoot - 0.04));
  prof.push(new THREE.Vector2(0.3, yFoot + 0.05));
  prof.push(new THREE.Vector2(0.11, yFoot + 0.25));
  prof.push(new THREE.Vector2(0.09, yFoot + STEM * 0.55));
  prof.push(new THREE.Vector2(0.16, -D - 0.08));
  for (let i = 0; i <= 18; i++) {
    const t = (i / 18) * (Math.PI / 2);
    prof.push(new THREE.Vector2(Math.max(0.17, R * Math.sin(t)), -D * Math.cos(t)));
  }
  prof.push(new THREE.Vector2(R * 1.03, 0.06));
  const geo = new THREE.LatheGeometry(prof, 72);
  const mat = new THREE.MeshPhysicalMaterial({
    color: 0xcfe4f0,
    roughness: 0.15,
    metalness: 0,
    clearcoat: 0.4,
    clearcoatRoughness: 0.2,
    transparent: true,
    opacity: 0.08,
    side: THREE.DoubleSide,
    depthWrite: false,
    envMapIntensity: 0.8,
  });
  const cup = new THREE.Mesh(geo, mat);
  cup.renderOrder = 3;
  g.add(cup);
  // bordo e piede più luminosi: disegnano la sagoma sul fondo scuro
  const lip = new THREE.MeshBasicMaterial({ color: 0xd8e8f0, transparent: true, opacity: 0.4, depthWrite: false });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(R * 1.03, 0.035, 10, 96), lip);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.06;
  rim.renderOrder = 4;
  g.add(rim);
  const foot = new THREE.Mesh(new THREE.TorusGeometry(FOOT_R, 0.03, 8, 64), lip);
  foot.rotation.x = Math.PI / 2;
  foot.position.y = yFoot - 0.07;
  foot.renderOrder = 4;
  g.add(foot);
  // riflesso verticale sul vetro
  const shine = new THREE.Mesh(
    new THREE.PlaneGeometry(0.12, D * 0.8),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.12, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  shine.position.set(-R * 0.62, -D * 0.42, R * 0.78);
  shine.rotation.z = -0.35;
  shine.renderOrder = 4;
  g.add(shine);
  return { g, mats: [mat, lip, shine.material as THREE.Material], geos: [geo] };
}

/**
 * counts: tagli per frutto (id). `top`: frutti in cima, i più tagliati prima.
 * `lonely`: un frutto intero lasciato fuori, accanto al piede (la sfida del kiwi).
 */
export function buildCoppa(scene: THREE.Scene, o: { counts: Record<string, number>; score: number; at: THREE.Vector3; scale: number; lonely?: string; onLand?: (p: THREE.Vector3, f: Fruit, big: boolean) => void }): Coppa {
  const group = new THREE.Group();
  group.position.copy(o.at);
  group.scale.setScalar(o.scale);
  const gl = glass();
  group.add(gl.g);
  scene.add(group);

  const n = Math.min(SLOTS.length, piecesFor(o.score));
  const kinds = share(o.counts, n);
  const ranked = FRUITS.filter((f) => o.counts[f.id]).sort((a, b) => o.counts[b.id] - o.counts[a.id]);
  const pieces: Piece[] = [];
  const all: { pos: THREE.Vector3; f: Fruit; big: boolean }[] = kinds.map((f, i) => ({ pos: SLOTS[i].clone(), f, big: false }));
  // la punta: i più tagliati, grandi, appoggiati sull'ultimo anello
  if (n > 0) {
    const yTop = Math.max(...SLOTS.slice(0, n).map((p) => p.y));
    const rTop = coneR(yTop);
    const crown = ranked.slice(0, Math.min(3, ranked.length));
    const spots = [new THREE.Vector3(0, yTop + 0.5, 0.25), new THREE.Vector3(-rTop * 0.75, yTop + 0.22, 0.5), new THREE.Vector3(rTop * 0.75, yTop + 0.22, 0.5)];
    crown.forEach((f, i) => all.push({ pos: spots[i], f, big: true }));
    // la punta cade per ultima, la prima in classifica proprio alla fine
    const head = all.splice(n, all.length - n);
    all.push(...head.slice(1).reverse(), head[0]);
  }
  const step = all.length ? Math.min(0.055, 2.4 / all.length) : 0;
  let bigN = 0;
  all.forEach(({ pos, f, big }, i) => {
    // il taglio guarda la camera (+z) e un po' in su; i pezzi dietro si girano verso l'esterno
    const h = halfOf(makeFruit(f), f, new THREE.Vector3(0, 0, -1), 1, Math.random() * TAU, 0.6);
    const out = Math.atan2(pos.x, Math.max(0.2, pos.z));
    const rot = new THREE.Euler(-rand(0.25, 0.75), out * 0.5 + rand(-0.3, 0.3), rand(-0.6, 0.6));
    // stessa taglia per tutti (l'anguria non deve coprire mezza coppa)
    const scale = (big ? 0.92 : rand(0.56, 0.64)) * (0.62 / f.r) ** 0.85;
    h.obj.rotation.copy(rot);
    h.obj.scale.setScalar(scale);
    h.obj.visible = false;
    group.add(h.obj);
    const delay = big ? n * step + 0.3 + bigN++ * 0.28 : i * step + rand(0, step);
    pieces.push({ ...h, target: pos, rot, scale, delay, fall: rand(5, 7), t: 0, landed: false, squash: 0, fruit: f });
  });
  if (o.lonely) {
    const f = FRUITS.find((x) => x.id === o.lonely);
    if (f) {
      const k = makeFruit(f);
      k.scale.setScalar(0.62);
      k.position.set(FOOT_R + 0.75, -(D + STEM) + 0.32, 0.4);
      k.rotation.set(0.2, 0.6, 0.3);
      group.add(k);
    }
  }

  const c: Coppa = {
    group,
    landed: 0,
    total: pieces.length,
    done: pieces.length === 0,
    top() {
      const y = pieces.length ? Math.max(...pieces.map((p) => p.target.y)) + 0.55 : 0.3;
      return group.localToWorld(new THREE.Vector3(0, Math.max(0.3, y), 0));
    },
    update(dt) {
      group.updateMatrixWorld(true);
      let landed = 0;
      for (const p of pieces) {
        p.t += dt;
        const t = p.t - p.delay;
        if (t < 0) continue;
        p.obj.visible = true;
        if (!p.landed) {
          // caduta con gravità fino al posto
          const g = 26;
          const y = p.target.y + p.fall - 0.5 * g * t * t;
          if (y <= p.target.y) {
            p.landed = true;
            p.squash = 1;
            p.obj.position.copy(p.target);
            o.onLand?.(group.localToWorld(p.target.clone()), p.fruit, p.scale > 0.7);
          } else {
            p.obj.position.set(p.target.x, y, p.target.z);
            p.obj.rotation.set(p.rot.x + (y - p.target.y) * 0.5, p.rot.y, p.rot.z + (y - p.target.y) * 0.3);
          }
        }
        if (p.landed) {
          landed++;
          p.obj.rotation.copy(p.rot);
          p.squash = Math.max(0, p.squash - dt * 6);
          const s = p.squash;
          p.obj.scale.set(p.scale * (1 + s * 0.25), p.scale * (1 - s * 0.3), p.scale * (1 + s * 0.25));
        }
        p.obj.updateMatrixWorld(true);
        p.world.copy(p.local).applyMatrix4(p.obj.matrixWorld);
      }
      c.landed = landed;
      c.done = landed === pieces.length;
    },
    finish() {
      for (const p of pieces) {
        p.t = Math.max(p.t, p.delay + 10);
        if (!p.landed) {
          p.landed = true;
          p.obj.position.copy(p.target);
        }
      }
      c.update(0);
    },
    dispose() {
      scene.remove(group);
      for (const p of pieces) p.mats.forEach((m) => m.dispose());
      gl.mats.forEach((m) => m.dispose());
      gl.geos.forEach((g) => g.dispose());
    },
  };
  return c;
}
