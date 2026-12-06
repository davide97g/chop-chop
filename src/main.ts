// Chop Chop: frutta lanciata dal banco del mercato, un coltello, niente pietà.
// Il taglio è vero: ogni metà è il modello intero tagliato da un piano di clipping,
// l'interno si vede dalle facce posteriori in colore polpa, più un disco di polpa disegnato.
import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { FRUITS, pickFruit, makeFruit, makeBomb, glowTex, splatTex, badgeTex, POWER_COLOR, type Fruit, type Power } from "./fruits";
import { buildBackdrop, CAM_Z } from "./scene";
import { halfOf } from "./half";
import { buildCoppa, COPPA_SPAN, type Coppa } from "./coppa";
import { initAudio, sfx, setFuse, setIntensity, toggleMute, isMuted } from "./audio";
import { board, esc, player, setNick, shownName, submit, type Board } from "./scores";

const $ = (id: string) => document.getElementById(id)!;
const params = new URLSearchParams(location.search);
const BOT = params.has("bot");
// ?prova: allenamento senza tempo e senza bombe, file di frutti da 3 a 10 e tutti i power-up a turno
const PROVA = params.has("prova");
// ?durata=N: partita da N secondi (riprese della macedonia)
const TIME = Math.max(3, Number(params.get("durata")) || 90);
const COVER = params.has("cover");
// Debug per le riprese (nessun effetto senza parametri):
// ?bot=combo: ogni onda è una fila lunga (?fila=N frutti, 10 di default, 3-12) che sale insieme; il bot aspetta l'apice
// e la taglia tutta con un fendente solo. ?bomba=3,8: una bomba lanciata al secondo 3 e al secondo 8 di partita
// (secondi di gioco dal via, il gelo non li rallenta). Col bot normale la bomba viene schivata, con &boom tagliata.
const BOT_COMBO = params.get("bot") === "combo";
// ?bot&nokiwi: il bot non tocca i kiwi; ?bot&banane: il bot taglia solo banane (le due sfide segrete)
const BOT_NOKIWI = params.has("nokiwi");
const BOT_BANANE = params.has("banane");
// ?coppa=N: niente partita, subito la macedonia di una partita finita a N punti (riprese e screenshot)
const COPPA_DEMO = Number(params.get("coppa")) || 0;
const FILA = Math.max(3, Math.min(12, Math.round(Number(params.get("fila"))) || 10));
const BOMBA_AT = (params.get("bomba") || "")
  .split(",")
  .map(Number)
  .filter((x) => x > 0)
  .sort((a, b) => a - b);
let frozen = false;
const TAU = Math.PI * 2;
const rand = (a: number, b: number) => a + Math.random() * (b - a);

// ---------- renderer ----------
const canvas = $("game") as HTMLCanvasElement;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.localClippingEnabled = true;

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.35;

const camera = new THREE.PerspectiveCamera(38, 1, 0.1, 100);
camera.position.set(0, 0, CAM_Z);

const backdrop = buildBackdrop(scene);

const rt = new THREE.WebGLRenderTarget(1, 1, { samples: 4, type: THREE.HalfFloatType });
const composer = new EffectComposer(renderer, rt);
composer.addPass(new RenderPass(scene, camera));
const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.42, 0.6, 1.0);
composer.addPass(bloom);
composer.addPass(new OutputPass());
const finish = new ShaderPass({
  uniforms: { tDiffuse: { value: null }, uTime: { value: 0 }, uHit: { value: 0 }, uFrost: { value: 0 }, uGold: { value: 0 } },
  vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
  fragmentShader: `
    uniform sampler2D tDiffuse; uniform float uTime; uniform float uHit; uniform float uFrost; uniform float uGold; varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233))) * 43758.5453); }
    void main(){
      vec2 uv = vUv;
      // aberrazione leggera solo durante l'esplosione
      vec2 off = (uv - 0.5) * 0.012 * uHit;
      vec3 c = vec3(texture2D(tDiffuse, uv + off).r, texture2D(tDiffuse, uv).g, texture2D(tDiffuse, uv - off).b);
      float d = length((uv - 0.5) * vec2(1.1, 1.0));
      c *= mix(1.0, smoothstep(0.98, 0.2, d), 0.68);
      // gelo: colori freddi e bordi ghiacciati; abbondanza: bordi dorati
      float lum = dot(c, vec3(0.299, 0.587, 0.114));
      vec3 cold = mix(vec3(lum), c, 0.55) * vec3(0.82, 0.97, 1.18) + vec3(0.02, 0.05, 0.09);
      c = mix(c, cold, uFrost * (0.55 + 0.45 * smoothstep(0.25, 0.75, d)));
      c += vec3(1.0, 0.72, 0.25) * uGold * smoothstep(0.45, 0.85, d) * 0.35;
      c += (h(uv * 900.0 + uTime) - 0.5) * 0.025;
      gl_FragColor = vec4(c, 1.0);
    }`,
});
composer.addPass(finish);

// overlay per la scia del coltello
const trail = $("trail") as HTMLCanvasElement;
const tg = trail.getContext("2d")!;

let W = 1,
  H = 1; // pixel CSS
let halfW = 1,
  halfH = 1; // mondo a z = 0
function resize() {
  W = innerWidth;
  H = innerHeight;
  const aspect = W / H;
  camera.aspect = aspect;
  // in verticale allargo il campo: almeno 3.3 unità di mezza larghezza
  const baseHalfH = Math.tan(THREE.MathUtils.degToRad(19)) * CAM_Z;
  halfH = Math.max(baseHalfH, 3.3 / aspect);
  camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(halfH / CAM_Z));
  halfW = halfH * aspect;
  camera.updateProjectionMatrix();
  renderer.setSize(W, H, false);
  composer.setSize(W, H);
  bloom.resolution.set(W / 2, H / 2);
  const dpr = Math.min(devicePixelRatio, 2);
  trail.width = W * dpr;
  trail.height = H * dpr;
  tg.setTransform(dpr, 0, 0, dpr, 0, 0);
  backdrop.layout(halfW, halfH);
}
addEventListener("resize", resize);
resize();

const toScreen = (p: THREE.Vector3) => {
  const k = CAM_Z / (CAM_Z - p.z);
  return { x: ((p.x * k) / halfW * 0.5 + 0.5) * W, y: (0.5 - (p.y * k) / halfH * 0.5) * H };
};
const toWorld = (x: number, y: number) => new THREE.Vector2((x / W * 2 - 1) * halfW, (1 - y / H * 2) * halfH);

// ---------- oggetti in volo ----------
type Thrown = {
  fruit: Fruit | null; // null = bomba
  obj: THREE.Group;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  r: number;
  float?: { x: number; y: number; ph: number }; // frutti fermi nel titolo
  power?: Power[]; // uno, due o tre power-up insieme (combo)
  fx?: THREE.Group; // alone e distintivo del power-up (fuori dal modello, non ruotano)
  free?: boolean; // se cade non costa una vita (abbondanza, power-up)
  done?: boolean;
};
type Half = {
  obj: THREE.Group;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  local: THREE.Plane;
  world: THREE.Plane;
  mats: THREE.Material[];
};
const thrown: Thrown[] = [];
const halves: Half[] = [];
const G = 15;

type Shot = { t: number; bomb: boolean; power?: Power[]; x0: number; apex: number; xa: number };

// lancio dal basso: parte da x0, culmina all'altezza apex sopra xa (frazioni di schermo)
function launchShot(w: Shot, speedMul: number) {
  const r = w.bomb ? 0.56 : 0.7;
  const x0 = w.x0 * halfW;
  const y0 = -halfH - r - 0.4;
  const apex = w.apex * halfH;
  const g = G * speedMul * speedMul;
  const vy = Math.sqrt(2 * g * (apex - y0));
  const vx = (w.xa * halfW - x0) / (vy / g);
  throwObj(w.bomb, new THREE.Vector3(x0, y0, rand(-0.4, 0.4)), new THREE.Vector3(vx, vy, 0), w.power, !!w.power);
}

function throwObj(isBomb: boolean, pos: THREE.Vector3, vel: THREE.Vector3, power?: Power[], free = false) {
  const fruit = isBomb ? null : pickFruit();
  const obj = fruit ? makeFruit(fruit) : makeBomb();
  const r = fruit ? fruit.r : 0.56;
  obj.position.copy(pos);
  obj.rotation.set(rand(0, TAU), rand(0, TAU), rand(0, TAU));
  const spin = new THREE.Vector3(rand(-3, 3), rand(-3, 3), rand(-4, 4)).multiplyScalar(isBomb ? 0.4 : 1);
  scene.add(obj);
  const t: Thrown = { fruit, obj, vel, spin, r, power, free };
  if (power?.length) {
    const fx = new THREE.Group();
    const aura = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: glowTex(), color: POWER_COLOR[power[0]], blending: THREE.AdditiveBlending, depthWrite: false }),
    );
    aura.scale.setScalar(r * 3.4);
    aura.name = "aura";
    fx.add(aura);
    // un distintivo per power-up: uno in alto a destra, in combo ad arco sopra il frutto
    power.forEach((p, i) => {
      const badge = new THREE.Sprite(new THREE.SpriteMaterial({ map: badgeTex(p), depthWrite: false, depthTest: false }));
      const a = power.length === 1 ? Math.PI / 4 : Math.PI / 2 - ((i - (power.length - 1) / 2) * Math.PI) / 3.2;
      badge.scale.setScalar(power.length === 1 ? 0.62 : 0.54);
      badge.position.set(Math.cos(a) * r * 1.06, Math.sin(a) * r * 1.06, 1);
      badge.renderOrder = 5;
      fx.add(badge);
    });
    fx.position.copy(pos);
    scene.add(fx);
    t.fx = fx;
  }
  thrown.push(t);
  if (state === "play") {
    sfx.launch(pos.x / halfW);
    if (fruit) kindSeen[fruit.id] = (kindSeen[fruit.id] || 0) + 1;
  }
}

// i materiali del modello sono condivisi con la cache: non si liberano qui
function removeThrown(t: Thrown) {
  t.done = true;
  scene.remove(t.obj);
  if (t.fx) {
    scene.remove(t.fx);
    t.fx.traverse((o) => (o as THREE.Sprite).isSprite && (o as THREE.Sprite).material.dispose());
  }
}

// ---------- taglio ----------
const _q = new THREE.Quaternion();
function cutFruit(t: Thrown, dir: THREE.Vector2) {
  const f = t.fruit!;
  removeThrown(t);
  const n = new THREE.Vector3(-dir.y, dir.x, rand(-0.25, 0.25)).normalize();
  t.obj.updateMatrixWorld(true);
  _q.copy(t.obj.quaternion).invert();
  const nLocal = n.clone().applyQuaternion(_q);
  for (const side of [1, -1]) {
    const { obj, local, world, mats } = halfOf(t.obj, f, nLocal, side);
    scene.add(obj);
    const push = n.clone().multiplyScalar(side * rand(1.6, 2.6));
    const vel = t.vel.clone().multiplyScalar(0.55).add(push).add(new THREE.Vector3(0, 1.2, 0));
    const spin = t.spin.clone().multiplyScalar(0.5).add(new THREE.Vector3(rand(-2, 2), rand(-2, 2), side * rand(2, 5)));
    halves.push({ obj, vel, spin, local, world, mats });
  }
  juice(t.obj.position, f, dir);
}

// ---------- particelle: gocce di succo ----------
const MAX_DROPS = 1400;
const dropGeo = new THREE.SphereGeometry(1, 10, 8);
const dropMat = new THREE.MeshPhysicalMaterial({ roughness: 0.15, clearcoat: 1, transmission: 0, metalness: 0 });
const drops = new THREE.InstancedMesh(dropGeo, dropMat, MAX_DROPS);
drops.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
drops.frustumCulled = false;
drops.count = 0;
scene.add(drops);
type Drop = { p: THREE.Vector3; v: THREE.Vector3; life: number; max: number; s: number; c: THREE.Color };
const dropList: Drop[] = [];
const _m = new THREE.Matrix4();
const _s = new THREE.Vector3();
const _up = new THREE.Vector3(0, 1, 0);

function juice(at: THREE.Vector3, f: Fruit, dir: THREE.Vector2) {
  const c = new THREE.Color(f.juice);
  const n = 46;
  for (let i = 0; i < n && dropList.length < MAX_DROPS; i++) {
    const along = rand(-1, 1) * rand(2, 8);
    const v = new THREE.Vector3(dir.x * along + rand(-3, 3), dir.y * along + rand(-1, 5), rand(-1.5, 3));
    const cc = c.clone().offsetHSL(rand(-0.02, 0.02), 0, rand(-0.08, 0.06));
    dropList.push({
      p: at.clone().add(new THREE.Vector3(rand(-0.2, 0.2), rand(-0.2, 0.2), 0.2)),
      v,
      life: 0,
      max: rand(0.5, 1.1),
      s: rand(0.02, 0.07) * (f.r / 0.6),
      c: cc,
    });
  }
  // lampo del taglio
  const sl = slashes.find((s) => !s.visible) ?? slashes[0];
  sl.visible = true;
  sl.position.copy(at).setZ(at.z + 0.8);
  sl.rotation.z = Math.atan2(dir.y, dir.x);
  sl.scale.set(f.r * 4, 0.12, 1);
  sl.userData.t = 0;
  // nebbia di succo
  const mist = mists.find((s) => !s.visible) ?? mists[0];
  mist.visible = true;
  mist.position.copy(at).setZ(at.z + 0.5);
  (mist.material as THREE.SpriteMaterial).color.set(f.juice).multiplyScalar(0.7);
  mist.userData.t = 0;
  mist.userData.r = f.r;
  stain(at, f);
}

const slashMat = new THREE.MeshBasicMaterial({
  map: glowTex(),
  color: 0xfff4dc,
  transparent: true,
  blending: THREE.AdditiveBlending,
  depthWrite: false,
});
const slashes = Array.from({ length: 6 }, () => {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), slashMat.clone());
  m.visible = false;
  m.renderOrder = 10;
  scene.add(m);
  return m;
});
const mists = Array.from({ length: 6 }, () => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTex(), transparent: true, depthWrite: false, opacity: 0.6 }));
  s.visible = false;
  scene.add(s);
  return s;
});

// macchie sul muro
const stains: { m: THREE.Mesh; t: number }[] = [];
function stain(at: THREE.Vector3, f: Fruit) {
  const z = backdrop.wallZ + 0.02 + stains.length * 0.0005;
  const k = (CAM_Z - z) / (CAM_Z - at.z);
  let s = stains.length >= 26 ? stains.shift()! : null;
  if (!s) {
    const m = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1),
      new THREE.MeshPhysicalMaterial({ map: splatTex(), transparent: true, depthWrite: false, roughness: 0.4, clearcoat: 0.3 }),
    );
    scene.add(m);
    s = { m, t: 0 };
  }
  s.t = 0;
  const mat = s.m.material as THREE.MeshPhysicalMaterial;
  mat.color.set(f.juice).multiplyScalar(0.55);
  mat.opacity = 0.7;
  s.m.position.set(at.x * k, at.y * k, z);
  s.m.rotation.z = rand(0, TAU);
  s.m.scale.setScalar(f.r * rand(2.6, 3.4));
  stains.push(s);
}

// scintille ed esplosione (punti additivi)
const MAX_SPARKS = 900;
const sparkGeo = new THREE.BufferGeometry();
const sparkPos = new Float32Array(MAX_SPARKS * 3);
const sparkCol = new Float32Array(MAX_SPARKS * 3);
sparkGeo.setAttribute("position", new THREE.BufferAttribute(sparkPos, 3).setUsage(THREE.DynamicDrawUsage));
sparkGeo.setAttribute("color", new THREE.BufferAttribute(sparkCol, 3).setUsage(THREE.DynamicDrawUsage));
const sparks = new THREE.Points(
  sparkGeo,
  new THREE.PointsMaterial({
    size: 0.22,
    map: glowTex(),
    vertexColors: true,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  }),
);
sparks.frustumCulled = false;
scene.add(sparks);
type Spark = { p: THREE.Vector3; v: THREE.Vector3; life: number; max: number; c: THREE.Color; drag: number };
const sparkList: Spark[] = [];
function spark(p: THREE.Vector3, v: THREE.Vector3, c: number, max: number, drag = 0.5) {
  if (sparkList.length >= MAX_SPARKS) sparkList.shift();
  sparkList.push({ p: p.clone(), v, life: 0, max, c: new THREE.Color(c), drag });
}
const boomLight = new THREE.PointLight(0xffa040, 0, 30, 1.5);
scene.add(boomLight);

// ---------- stato ----------
type State = "title" | "play" | "dying" | "over" | "pause";
let state: State = "title";
let score = 0;
let best = Number(load("best") || 0);
let bombsHit = 0;
let hitstop = 0;
let timeLeft = TIME;
let lastSec = 0;
let provaStep = 0;
let cutCount = 0;
let maxCombo = 0;
let timeScale = 1;
let slowmo = 0;
let shake = 0;
let hit = 0;
let overAt = 0;
let dyingT = 0;
let deathReason = "";
let waveQueue: Shot[] = [];
const powers: Record<Power, number> = { gelo: 0, abbondanza: 0, doppio: 0 };
// durata piena di ogni power-up attivo (cresce quando un combo lo allunga): serve alla barra
const powerFull: Record<Power, number> = { gelo: 1, abbondanza: 1, doppio: 1 };
const POWER_TIME: Record<Power, number> = { gelo: 6, abbondanza: 5, doppio: 9 };
const POWER_LIST: Power[] = ["gelo", "abbondanza", "doppio"];
// Combo: un frutto con due power-up (una volta su quattro) o con tutti e tre (circa una partita su cento).
const DOUBLE_P = 0.25;
const TRIPLE_P = 0.01;
let powerN = 0; // power-up lanciati in questa partita
let tripleAt = -1; // quale di loro è il tris (-1: niente tris in questa partita)
// ?tripla: il primo power-up della partita è il tris (riprese)
const FORCE_TRIPLE = params.has("tripla");
function pickPowers(): Power[] {
  const n = powerN++;
  if (n === tripleAt) return [...POWER_LIST];
  const ps = [...POWER_LIST].sort(() => Math.random() - 0.5);
  return ps.slice(0, Math.random() < DOUBLE_P ? 2 : 1);
}
const POWER_NAME: Record<Power, string> = { gelo: "GELO!", abbondanza: "ABBONDANZA!", doppio: "PUNTI DOPPI!" };
let powerCool = 6;
let rainT = 0;
let rainSide = 1;
let waveWait = 1;
let sinceWave = 0;
let filaStep = 0;
let playT = 0;
let bombaNext = 0;
let lastBoard: Board | null = null;
// tagli e lanci per frutto, per la macedonia e le sfide segrete
let kindCut: Record<string, number> = {};
let kindSeen: Record<string, number> = {};
let coppa: Coppa | null = null;
let building = false;

function load(k: string) {
  try {
    return localStorage.getItem(`cc-${k}`);
  } catch {
    return null;
  }
}
function store(k: string, v: string | number) {
  try {
    localStorage.setItem(`cc-${k}`, String(v));
  } catch {
    /* niente */
  }
}

const ui = {
  hud: $("hud"),
  score: $("score"),
  best: $("best"),
  timer: $("timer"),
  bombs: $("bombs"),
  mute: $("mute"),
  pops: $("pops"),
  flash: $("flash"),
  frost: $("frost"),
  gold: $("gold"),
  powers: $("powers"),
  title: $("title"),
  over: $("over"),
  pause: $("pause"),
  reason: $("reason"),
  final: $("final"),
  finalSub: $("final-sub"),
  finalBest: $("final-best"),
  rank: $("rank"),
  boardOver: $("board-over"),
  coppaLabel: $("coppa-label"),
  secret: $("secret"),
  nick: $("nick") as HTMLFormElement,
  nickInput: $("nick-input") as HTMLInputElement,
};

function hud() {
  ui.score.textContent = String(score);
  ui.best.textContent = `RECORD ${Math.max(best, score)}`;
  if (PROVA) ui.timer.textContent = "PROVA";
  else {
    const t = Math.ceil(timeLeft);
    ui.timer.textContent = `${Math.floor(t / 60)}:${String(t % 60).padStart(2, "0")}`;
    ui.timer.classList.toggle("low", t <= 10 && state === "play");
  }
}

let frostK = 0;
let goldK = 0;
const pills: Partial<Record<Power, HTMLElement>> = {};
function powerHud() {
  for (const p of Object.keys(powers) as Power[]) {
    const on = powers[p] > 0 && state !== "title";
    let el = pills[p];
    if (on && !el) {
      el = document.createElement("div");
      el.className = `pill ${p}`;
      el.innerHTML = `<b>${POWER_NAME[p].replace("!", "")}</b><i><span></span></i>`;
      ui.powers.append(el);
      pills[p] = el;
    }
    if (!el) continue;
    if (!on) {
      el.remove();
      delete pills[p];
      continue;
    }
    (el.querySelector("span") as HTMLElement).style.width = `${(powers[p] / powerFull[p]) * 100}%`;
  }
}

function pop(html: string, cls: string, x: number, y: number) {
  const d = document.createElement("div");
  d.className = `pop outline ${cls}`;
  d.innerHTML = html;
  d.style.left = `${THREE.MathUtils.clamp(x, 70, W - 70)}px`;
  d.style.top = `${THREE.MathUtils.clamp(y, 60, H - 40)}px`;
  ui.pops.append(d);
  d.addEventListener("animationend", () => d.remove());
  setTimeout(() => d.remove(), 2500);
}

function clearField() {
  for (const t of thrown) if (!t.done) removeThrown(t);
  thrown.length = 0;
  for (const h of halves) {
    scene.remove(h.obj);
    h.mats.forEach((m) => m.dispose());
  }
  halves.length = 0;
  dropList.length = 0;
  sparkList.length = 0;
  setFuse(false);
}

function reset() {
  clearField();
  clearCoppa();
  kindCut = {};
  kindSeen = {};
  score = 0;
  timeLeft = TIME;
  lastSec = TIME;
  bombsHit = 0;
  hitstop = 0;
  ui.bombs.hidden = true;
  provaStep = 0;
  cutCount = 0;
  maxCombo = 0;
  timeScale = 1;
  slowmo = 0;
  waveQueue = [];
  waveWait = 0.8;
  powers.gelo = powers.abbondanza = powers.doppio = 0;
  powerCool = FORCE_TRIPLE ? 3 : 6;
  powerN = 0;
  // il tris, se tocca a questa partita, è uno dei primi tre power-up (così arriva sempre prima della fine)
  tripleAt = FORCE_TRIPLE ? 0 : Math.random() < TRIPLE_P ? Math.floor(Math.random() * 3) : -1;
  sinceWave = 0;
  filaStep = 0;
  playT = 0;
  bombaNext = 0;
  combo.n = 0;
  hud();
}

// frutti fermi nel titolo, da tagliare per gioco
function titleFruits() {
  const spots = [
    [-0.42, 0.02],
    [0, -0.12],
    [0.42, 0.02],
  ];
  const kinds = ["anguria", "arancia", "kiwi", "mela", "melograno", "pesca", "ananas", "limone", "banana", "pera"];
  for (const t of thrown) if (t.float && !t.done) removeThrown(t);
  if (COVER) {
    // copertina: anguria e arancia tagliate a mezz'aria, poi tutto fermo
    spawnFloat(-0.45, 0.0, "arancia");
    spawnFloat(0.02, -0.18, "anguria");
    spawnFloat(0.45, 0.04, "kiwi");
    setTimeout(() => {
      const f = thrown.filter((t) => t.float && !t.done);
      cutFruit(f[1], new THREE.Vector2(1, -0.35).normalize());
      cutFruit(f[0], new THREE.Vector2(0.4, 1).normalize());
      cutFruit(f[2], new THREE.Vector2(-0.3, 1).normalize());
      setTimeout(() => (frozen = true), 230);
    }, 1200);
    return;
  }
  spots.forEach(([fx, fy], i) => spawnFloat(fx, fy, kinds[(Math.floor(Math.random() * kinds.length) + i * 3) % kinds.length]));
}
function spawnFloat(fx: number, fy: number, id?: string) {
  const fruit = id ? FRUITS.find((f) => f.id === id)! : pickFruit();
  const obj = makeFruit(fruit);
  const sc = Math.min(1.25, halfW / 4.4);
  obj.scale.setScalar(sc);
  obj.rotation.set(rand(-0.4, 0.4), rand(0, TAU), rand(-0.3, 0.3));
  scene.add(obj);
  thrown.push({
    fruit,
    obj,
    vel: new THREE.Vector3(),
    spin: new THREE.Vector3(0, rand(0.4, 0.8), 0),
    r: fruit.r * sc,
    float: { x: fx, y: fy, ph: rand(0, TAU) },
  });
}

// ---------- onde ----------
// onde quasi sempre multiple, in formazioni che invitano alla combo
type Pattern = "spruzzo" | "ventaglio" | "fila" | "raffica" | "doppia";
function spawnWave() {
  if (PROVA) return spawnProva();
  if (BOT_COMBO) return spawnFila();
  const s = score;
  const lo = s < 8 ? 2 : 3;
  const hi = Math.min(10, 4 + Math.floor(s / 14));
  let n = lo + Math.floor(Math.random() * (hi - lo + 1));
  if (Math.random() < 0.07) n = 1; // un frutto da solo, ogni tanto
  const pats: Pattern[] = ["spruzzo", "ventaglio", "fila", "raffica", "doppia"];
  const pat: Pattern = n === 1 ? "spruzzo" : pats[Math.floor(Math.random() * pats.length)];
  const shots: Shot[] = [];
  const c = rand(-0.45, 0.45);
  for (let i = 0; i < n; i++) {
    const u = n === 1 ? 0.5 : i / (n - 1);
    let w: Shot;
    switch (pat) {
      case "ventaglio": // tutti dallo stesso punto, si aprono a ventaglio
        w = { t: rand(0, 0.06), bomb: false, x0: c + rand(-0.06, 0.06), apex: rand(0.35, 0.55), xa: THREE.MathUtils.lerp(-0.6, 0.6, u) };
        break;
      case "fila": // una fila orizzontale che sale insieme
        w = { t: rand(0, 0.05), bomb: false, x0: THREE.MathUtils.lerp(-0.7, 0.7, u), apex: 0.3 + rand(-0.04, 0.04), xa: THREE.MathUtils.lerp(-0.62, 0.62, u) };
        break;
      case "raffica": // uno dopo l'altro da sinistra a destra
        w = { t: i * rand(0.1, 0.16), bomb: false, x0: THREE.MathUtils.lerp(-0.75, 0.75, u), apex: rand(0.2, 0.6), xa: THREE.MathUtils.lerp(-0.5, 0.5, u) + rand(-0.1, 0.1) };
        break;
      case "doppia": { // due grappoli stretti
        const side = i % 2 ? 1 : -1;
        w = { t: rand(0, 0.1) + (i % 2) * 0.25, bomb: false, x0: side * 0.45 + rand(-0.08, 0.08), apex: rand(0.3, 0.5), xa: side * 0.35 + rand(-0.12, 0.12) };
        break;
      }
      default:
        w = { t: rand(0, 0.35), bomb: false, x0: rand(-0.8, 0.8), apex: rand(-0.05, 0.7), xa: rand(-0.7, 0.7) };
    }
    shots.push(w);
  }
  // bombe: più rare in formazione, mai l'onda intera
  const bombP = PROVA || s < 15 ? 0 : Math.min(0.1, 0.03 + s / 1500);
  const maxB = Math.min(n - 1, s > 150 ? 2 : 1);
  let bombs = 0;
  for (const w of shots) {
    if (bombs >= maxB) break;
    if (Math.random() < bombP) {
      w.bomb = true;
      bombs++;
    }
  }
  // un power-up ogni tanto, anche mentre un altro è attivo (si sommano)
  if (s >= (FORCE_TRIPLE ? 3 : 6) && powerCool <= 0 && (FORCE_TRIPLE || Math.random() < 0.35)) {
    const w = shots.find((x) => !x.bomb);
    if (w) {
      w.power = pickPowers();
      powerCool = rand(9, 15);
    }
  }
  waveQueue.push(...shots);
  sinceWave = 0;
}

// allenamento: file sempre più lunghe (3 → 10), un power-up ogni tre onde (singoli, poi le coppie, poi il tris)
const PROVA_POWERS: Power[][] = [
  ["gelo"],
  ["abbondanza"],
  ["doppio"],
  ["gelo", "abbondanza"],
  ["abbondanza", "doppio"],
  ["gelo", "doppio"],
  ["gelo", "abbondanza", "doppio"],
];
function spawnProva() {
  const n = 3 + (provaStep % 8);
  const shots: Shot[] = [];
  const pat = provaStep % 2 ? "ventaglio" : "fila";
  const c = rand(-0.3, 0.3);
  for (let i = 0; i < n; i++) {
    const u = i / (n - 1);
    shots.push(
      pat === "fila"
        ? { t: 0, bomb: false, x0: THREE.MathUtils.lerp(-0.8, 0.8, u), apex: 0.3, xa: THREE.MathUtils.lerp(-0.72, 0.72, u) }
        : { t: rand(0, 0.04), bomb: false, x0: c, apex: 0.45, xa: THREE.MathUtils.lerp(-0.7, 0.7, u) },
    );
  }
  if (provaStep % 3 === 2) shots[Math.floor(n / 2)].power = PROVA_POWERS[Math.floor(provaStep / 3) % PROVA_POWERS.length];
  provaStep++;
  waveQueue.push(...shots);
  sinceWave = 0;
}

// ?bot=combo: una fila lunga, tutti lanciati insieme con lo stesso apice (alternando fila dritta e ventaglio dal centro)
function spawnFila() {
  const shots: Shot[] = [];
  for (let i = 0; i < FILA; i++) {
    const u = i / (FILA - 1);
    const xa = THREE.MathUtils.lerp(-0.72, 0.72, u);
    shots.push(filaStep % 2 ? { t: 0, bomb: false, x0: 0, apex: 0.4, xa } : { t: 0, bomb: false, x0: THREE.MathUtils.lerp(-0.8, 0.8, u), apex: 0.3, xa });
  }
  filaStep++;
  waveQueue.push(...shots);
  sinceWave = 0;
}

// abbondanza: frutta a pioggia dai lati
function rainFruit() {
  rainSide = -rainSide;
  const x = rainSide * (halfW + 0.8);
  const y = rand(-halfH * 0.7, -halfH * 0.1);
  const vel = new THREE.Vector3(-rainSide * rand(4, 9), rand(8, 13), 0);
  throwObj(false, new THREE.Vector3(x, y, rand(-0.3, 0.3)), vel, undefined, true);
}

// Prendi uno o più power-up insieme. Non si escludono: quelli già attivi che finirebbero prima vengono allungati
// fino alla fine del nuovo (e così via a ogni power-up preso). Quelli di un combo finiscono insieme.
function activate(ps: Power[], at: THREE.Vector3) {
  const end = Math.max(...ps.map((p) => Math.max(POWER_TIME[p], powers[p])));
  for (const p of ps) {
    if (p === "abbondanza" && powers.abbondanza <= 0) rainT = 0;
    powers[p] = end;
    powerFull[p] = end;
  }
  for (const q of POWER_LIST) {
    if (powers[q] > 0 && powers[q] < end) {
      powerFull[q] += end - powers[q];
      powers[q] = end;
    }
  }
  ps.forEach((p, i) => setTimeout(() => sfx.power(p), i * 170));
  if (ps.length === 3) setTimeout(() => sfx.record(), 520);
  const on = POWER_LIST.filter((q) => powers[q] > 0).length;
  const SHORT: Record<Power, string> = { gelo: "GELO", abbondanza: "ABBONDANZA", doppio: "×2" };
  const names = ps.map((p) => `<b class="${p}">${SHORT[p]}</b>`);
  if (ps.length === 1) pop(on > 1 ? `${POWER_NAME[ps[0]]}<small>COMBO ×${on}</small>` : POWER_NAME[ps[0]], `power ${ps[0]}`, W / 2, H * 0.32);
  else pop(`${ps.length === 3 ? "TRIS DI POTERI!" : "COMBO!"}<small>${names.join(" + ")}</small>`, `power multi${ps.length === 3 ? " tris" : ""}`, W / 2, H * 0.32);
  for (const p of ps) {
    for (let i = 0; i < 70; i++) {
      const a = rand(0, TAU);
      const sp = rand(3, 11);
      spark(at, new THREE.Vector3(Math.cos(a) * sp, Math.sin(a) * sp, rand(-1, 2)), POWER_COLOR[p], rand(0.4, 0.9), 2);
    }
  }
  shake = Math.max(shake, 0.25 * (1 + (ps.length - 1) * 0.5));
  if (ps.length === 3) slowmo = Math.max(slowmo, 0.5);
}

const speedMul = () => 1 + Math.min(0.22, score / 450);

// ---------- input ----------
type Pt = { x: number; y: number; t: number };
const pts: Pt[] = [];
let down = false;
let lastPt: Pt | null = null;
const combo = { n: 0, t: 0, x: 0, y: 0 };

function canSlice() {
  return state === "play" || state === "title";
}

canvas.addEventListener("pointerdown", (e) => {
  if (BOT) return;
  if (building && coppa) coppa.finish();
  if (!canSlice()) return;
  initAudio();
  down = true;
  canvas.setPointerCapture(e.pointerId);
  lastPt = { x: e.clientX, y: e.clientY, t: performance.now() };
  pts.push(lastPt);
});
canvas.addEventListener("pointermove", (e) => {
  if (BOT || !down || !canSlice()) return;
  const evs = e.getCoalescedEvents ? e.getCoalescedEvents() : [e];
  for (const ev of evs.length ? evs : [e]) {
    const p = { x: ev.clientX, y: ev.clientY, t: performance.now() };
    if (lastPt) sliceSegment(lastPt, p);
    pts.push(p);
    lastPt = p;
  }
});
const endStroke = () => {
  down = false;
  lastPt = null;
  resolveCombo();
};
canvas.addEventListener("pointerup", endStroke);
canvas.addEventListener("pointercancel", endStroke);
canvas.addEventListener("contextmenu", (e) => e.preventDefault());

// iPhone: in Safari lo swipe dal bordo sinistro (o destro) torna alla pagina prima e la partita si perde.
// 1) Un tocco che parte vicino al bordo viene annullato (touchstart non passivo): il gesto di sistema non parte.
//    I pointer event del taglio arrivano lo stesso. Bottoni e campi restano toccabili.
// 2) Paracadute sui touch: in partita c'è una voce di cronologia in più su questa stessa pagina; se il gesto passa
//    comunque, si torna lì (stessa pagina, niente ricarica) e la voce viene rimessa finché si gioca.
const EDGE = 34;
document.addEventListener(
  "touchstart",
  (e) => {
    const x = e.touches[0]?.clientX ?? EDGE;
    if (x > EDGE && x < innerWidth - EDGE) return;
    if ((e.target as Element | null)?.closest?.("button, a, input, textarea, select, label")) return;
    e.preventDefault();
  },
  { passive: false },
);
const TOUCH = matchMedia("(pointer: coarse)").matches;
let backGuard = false;
function guardBack() {
  if (!TOUCH || backGuard) return;
  history.pushState({ chop: 1 }, "");
  backGuard = true;
}
addEventListener("popstate", () => {
  backGuard = false;
  if (state === "play" || state === "pause" || state === "dying") guardBack();
});

const _a = new THREE.Vector2();
const _b = new THREE.Vector2();
const _c = new THREE.Vector2();
function segDist(p: THREE.Vector2, a: THREE.Vector2, b: THREE.Vector2) {
  _c.subVectors(b, a);
  const l2 = _c.lengthSq();
  const t = l2 ? THREE.MathUtils.clamp(_a.subVectors(p, a).dot(_c) / l2, 0, 1) : 0;
  return p.distanceTo(_b.copy(a).addScaledVector(_c, t));
}

function sliceSegment(a: Pt, b: Pt) {
  const wa = toWorld(a.x, a.y);
  const wb = toWorld(b.x, b.y);
  const len = wa.distanceTo(wb);
  const dt = Math.max(1, b.t - a.t) / 1000;
  if (len < 0.05 || len / dt < 5) return;
  const dir = wb.clone().sub(wa).normalize();
  if (len / dt > 14) sfx.swish(((wa.x + wb.x) / 2 / halfW) * 0.6);
  for (const t of thrown) {
    if (t.done) continue;
    const k = CAM_Z / (CAM_Z - t.obj.position.z);
    const c = new THREE.Vector2(t.obj.position.x * k, t.obj.position.y * k);
    if (segDist(c, wa, wb) > t.r * 1.05) continue;
    if (!t.fruit) {
      if (state === "play") explode(t);
      continue;
    }
    const pan = t.obj.position.x / halfW;
    if (t.power?.length && state === "play") activate(t.power, t.obj.position);
    cutFruit(t, dir);
    sfx.slice(pan * 0.7);
    if (t.float) {
      const f = t.float;
      setTimeout(() => state === "title" && spawnFloat(f.x, f.y), 1400);
      continue;
    }
    if (state !== "play") continue;
    score += powers.doppio > 0 ? 2 : 1;
    cutCount++;
    kindCut[t.fruit.id] = (kindCut[t.fruit.id] || 0) + 1;
    const s = toScreen(t.obj.position);
    combo.n++;
    combo.t = 0.2;
    combo.x += s.x;
    combo.y += s.y;
    hud();
  }
}

const COMBO_TITLE = ["", "", "", "BEL COLPO", "CHE LAMA!", "MACEDONIA!", "MACEDONIA!", "FRULLATO!", "FRULLATO!"];
function resolveCombo() {
  if (combo.n >= 3 && state === "play") {
    const n = combo.n;
    // bonus che cresce: 3 → 3, 4 → 5, 5 → 8, 6 → 12, 7 → 17…
    let bonus = n + ((n - 3) * (n - 2)) / 2;
    if (powers.doppio > 0) bonus *= 2;
    score += bonus;
    maxCombo = Math.max(maxCombo, n);
    const title = COMBO_TITLE[Math.min(n, COMBO_TITLE.length - 1)] || "MACEDONIA TOTALE!";
    const big = n >= 5 ? " big" : "";
    pop(`<em>${title}</em>${n} FRUTTI<small>+${bonus}</small>`, `combo${big}`, combo.x / n, combo.y / n - 40);
    sfx.combo(n);
    comboBurst(toWorld(combo.x / n, combo.y / n), n);
    if (n >= 4) slowmo = 0.35 + Math.min(0.4, (n - 4) * 0.08);
    shake = Math.max(shake, 0.08 * n);
    ui.score.animate([{ transform: "scale(1.35)" }, { transform: "scale(1)" }], { duration: 350, easing: "ease-out" });
    hud();
  } else if (combo.n > 0) maxCombo = Math.max(maxCombo, combo.n);
  combo.n = 0;
  combo.x = combo.y = 0;
}

function comboBurst(c: THREE.Vector2, n: number) {
  const p = new THREE.Vector3(c.x, c.y, 1);
  const k = 30 + n * 12;
  for (let i = 0; i < k; i++) {
    const a = (i / k) * TAU;
    const sp = rand(5, 7 + n);
    spark(p, new THREE.Vector3(Math.cos(a) * sp, Math.sin(a) * sp, 0), i % 2 ? 0xffd060 : 0xfff2c0, rand(0.35, 0.6), 4);
  }
  comboRing.visible = true;
  comboRing.position.copy(p);
  comboRing.userData.t = 0;
  comboRing.userData.n = n;
}
const comboRing = new THREE.Mesh(
  new THREE.RingGeometry(0.9, 1, 64),
  new THREE.MeshBasicMaterial({ color: 0xffd060, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
);
comboRing.visible = false;
scene.add(comboRing);

// prima bomba: spazza via la frutta, combo persa, -10. Seconda bomba: fine partita.
function explode(t: Thrown) {
  const p = t.obj.position.clone();
  removeThrown(t);
  bombsHit++;
  sfx.boom();
  setFuse(false);
  if (bombsHit >= 2) {
    state = "dying";
    dyingT = 0;
    deathReason = "BOOM!";
    shake = 0.9;
    hit = 1;
  } else {
    hitstop = 0.28;
    shake = 0.7;
    hit = 0.8;
    const lost = combo.n;
    combo.n = 0;
    combo.x = combo.y = 0;
    const loss = Math.min(10, score);
    score -= loss;
    const sp = toScreen(p);
    pop(`−${loss}${lost ? "<small>COMBO PERSA</small>" : ""}`, "penalty", sp.x, sp.y);
    // onda d'urto: tutto quello che vola sparisce in uno sbuffo
    for (const o of thrown) {
      if (o.done || o.float) continue;
      const q = o.obj.position.clone();
      const col = o.fruit ? o.fruit.juice : 0x5a4a40;
      removeThrown(o);
      for (let i = 0; i < 24; i++) {
        const away = q.clone().sub(p).setZ(0).normalize().multiplyScalar(rand(3, 9));
        spark(q, away.add(new THREE.Vector3(rand(-2, 2), rand(-2, 2), rand(-1, 1))), i % 3 ? col : 0xfff0c0, rand(0.3, 0.8), 2);
      }
    }
    waveQueue = [];
    waveWait = 1.4;
    ui.bombs.hidden = false;
    hud();
  }
  ui.flash.animate([{ opacity: 0.95 }, { opacity: 0 }], { duration: 700, easing: "ease-out" });
  boomLight.position.copy(p).setZ(2);
  boomLight.intensity = 400;
  for (let i = 0; i < 160; i++) {
    const a = rand(0, TAU);
    const sp = rand(2, 16);
    spark(p, new THREE.Vector3(Math.cos(a) * sp, Math.sin(a) * sp, rand(-2, 4)), i % 3 ? 0xffa030 : 0xfff0c0, rand(0.4, 1.3), 2.5);
  }
  for (let i = 0; i < 40; i++) {
    const a = rand(0, TAU);
    spark(p, new THREE.Vector3(Math.cos(a) * rand(0.5, 3), Math.sin(a) * rand(0.5, 3), 0), 0x5a4a40, rand(1, 1.8), 1);
  }
}

// ---------- schermate ----------
function renderBoard(el: HTMLElement, b: Board | null) {
  if (!b || !b.rows.length) {
    el.innerHTML = b ? "<li class='empty'>Nessuno ancora: il primo sei tu</li>" : "<li class='empty'>Classifica offline</li>";
    return;
  }
  el.innerHTML = b.rows
    .map((r) => `<li class="${r.me ? "me" : ""}"><span>${r.rank}</span><b>${r.me ? "TU" : esc(shownName(r))}</b><em>${r.score}</em></li>`)
    .join("");
  if (b.me && b.me.rank && !b.rows.some((r) => r.me))
    el.innerHTML += `<li class="me"><span>${b.me.rank}</span><b>TU</b><em>${b.me.score}</em></li>`;
}

function showTitle() {
  state = "title";
  reset();
  ui.title.hidden = false;
  ui.over.hidden = true;
  ui.pause.hidden = true;
  ui.hud.hidden = true;
  ui.nickInput.value = player().nick || "";
  showSecrets();
  titleFruits();
  setIntensity(0);
  void board(5).then((b) => renderBoard($("board-title-list"), b));
}

function startGame() {
  initAudio();
  if (document.activeElement instanceof HTMLElement) document.activeElement.blur();
  reset();
  ui.title.hidden = true;
  ui.over.hidden = true;
  ui.hud.hidden = false;
  state = "play";
  guardBack();
  sfx.start();
  // debug: ?power=gelo|abbondanza|doppio parte con un power-up dopo 2 s (anche più di uno: ?power=gelo,doppio)
  const dbg = (params.get("power") || "").split(",").filter((p): p is Power => p in powers);
  if (dbg.length) setTimeout(() => state === "play" && activate(dbg, new THREE.Vector3(0, 0, 0)), 2000);
}

// ---------- sfide segrete ----------
type Secret = "kiwi" | "banane";
const SECRETS: Record<Secret, string> = { kiwi: "MA LI VUOI QUEI KIWI?", banane: "I'M THE ONLY FLAVOR NOW" };
function secretsFound(): Secret[] {
  try {
    const v = JSON.parse(load("sfide") || "[]");
    return Array.isArray(v) ? v.filter((x): x is Secret => x in SECRETS) : [];
  } catch {
    return [];
  }
}
// kiwi: arrivi alla fine del tempo senza tagliarne nemmeno uno (e ne sono passati almeno 4), con almeno 30 tagli;
// banane: almeno 12 banane e nient'altro
function checkSecrets(): Secret[] {
  const got: Secret[] = [];
  if (deathReason === "TEMPO!" && (kindSeen.kiwi || 0) >= 4 && !kindCut.kiwi && cutCount >= 30) got.push("kiwi");
  if ((kindCut.banana || 0) >= 12 && cutCount === kindCut.banana) got.push("banane");
  return got;
}
function showSecrets() {
  const found = secretsFound();
  const list = (Object.keys(SECRETS) as Secret[]).map((k) => (found.includes(k) ? SECRETS[k] : "???")).join(" · ");
  $("secrets").textContent = `Sfide segrete ${found.length}/2: ${list}`;
}

// ---------- macedonia ----------
const COPPA_Z = 1.5;
const dim = new THREE.Mesh(
  new THREE.PlaneGeometry(400, 400),
  new THREE.MeshBasicMaterial({ color: 0x0c0604, transparent: true, opacity: 0, depthWrite: false }),
);
dim.position.z = -1.9;
dim.visible = false;
scene.add(dim);

// mentre si riempie la coppa è grande al centro; finita, sale in alto (in verticale) o va a sinistra (in orizzontale)
// e lascia posto al pannello
function coppaPlace(side: boolean) {
  const f = (CAM_Z - COPPA_Z) / CAM_Z;
  const hh = halfH * f;
  const hw = halfW * f;
  const span = COPPA_SPAN.top - COPPA_SPAN.bottom;
  const portrait = W / H < 1;
  const top = side ? hh * (portrait ? 0.82 : 0.72) : hh * 0.7;
  const bot = side ? (portrait ? hh * 0.2 : -hh * 0.86) : -hh * 0.8;
  const wide = side && !portrait ? 0.4 : 0.85;
  const sc = Math.min((top - bot) / span, (hw * wide) / COPPA_SPAN.halfWidth, 1.8);
  const x = side && !portrait ? -hw * 0.42 : 0;
  return { at: new THREE.Vector3(x, bot - COPPA_SPAN.bottom * sc, COPPA_Z), sc, labelAt: new THREE.Vector3(x, top + hh * 0.07, COPPA_Z) };
}
let coppaSide = 0; // 0 = al centro, 1 = di lato; in mezzo durante il passaggio
function placeCoppa() {
  if (!coppa) return;
  const a = coppaPlace(false);
  const b = coppaPlace(true);
  const k = THREE.MathUtils.smoothstep(coppaSide, 0, 1);
  coppa.group.position.lerpVectors(a.at, b.at, k);
  coppa.group.scale.setScalar(THREE.MathUtils.lerp(a.sc, b.sc, k));
  const l = toScreen(a.labelAt.clone().lerp(b.labelAt, k));
  ui.coppaLabel.style.left = `${l.x}px`;
  ui.coppaLabel.style.top = `${Math.max(l.y, 60)}px`;
}

let plopAt = 0;
function startCoppa(won: Secret[]) {
  clearCoppa();
  const place = coppaPlace(false);
  coppaSide = 0;
  coppa = buildCoppa(scene, {
    counts: kindCut,
    score,
    at: place.at,
    scale: place.sc,
    lonely: won.includes("kiwi") ? "kiwi" : undefined,
    onLand: (p, f, big) => {
      const sp = toScreen(p);
      const pan = (sp.x / W) * 2 - 1;
      if (big) {
        sfx.combo(4);
        for (let i = 0; i < 40; i++) {
          const a = rand(0, TAU);
          spark(p, new THREE.Vector3(Math.cos(a) * rand(2, 6), Math.sin(a) * rand(2, 6), rand(0, 2)), i % 2 ? 0xffd060 : f.juice, rand(0.3, 0.6), 3);
        }
        shake = Math.max(shake, 0.15);
      } else {
        if (clock - plopAt > 0.05) {
          plopAt = clock;
          sfx.plop(pan);
        }
        for (let i = 0; i < 5; i++) spark(p, new THREE.Vector3(rand(-2, 2), rand(1, 3), rand(0, 1)), f.juice, rand(0.2, 0.4), 2);
      }
      ui.coppaLabel.innerHTML = coppaText();
    },
  });
  dim.visible = true;
  building = true;
  ui.over.classList.add("build");
  placeCoppa();
  ui.coppaLabel.innerHTML = coppaText();
  ui.coppaLabel.hidden = false;
}
function coppaText() {
  if (!coppa || !coppa.total) return "COPPA VUOTA…";
  const top = FRUITS.filter((f) => kindCut[f.id])
    .sort((a, b) => kindCut[b.id] - kindCut[a.id])
    .slice(0, 3)
    .map((f) => f.name.toUpperCase());
  return `LA TUA MACEDONIA<small>${coppa.landed} PEZZI${coppa.done ? ` · IN CIMA: ${top.join(", ")}` : ""}</small>`;
}
function coppaBuilt() {
  building = false;
  // un attimo per guardarla, poi sale e arriva il pannello
  setTimeout(() => {
    if (state === "over" && coppa) ui.over.classList.remove("build");
  }, 700);
  if (BOT && !COPPA_DEMO && state === "over") setTimeout(() => state === "over" && retry(true), 2500);
}
function clearCoppa() {
  if (coppa) coppa.dispose();
  coppa = null;
  building = false;
  dim.visible = false;
  (dim.material as THREE.MeshBasicMaterial).opacity = 0;
  ui.coppaLabel.hidden = true;
  ui.over.classList.remove("build");
}

async function gameOver() {
  state = "over";
  overAt = performance.now();
  resolveCombo();
  const demo = COPPA_DEMO > 0;
  const isRecord = !demo && score > best;
  if (isRecord) {
    best = score;
    store("best", best);
  }
  ui.reason.textContent = deathReason;
  ui.final.textContent = String(score);
  ui.finalSub.textContent = `${cutCount} frutti tagliati · combo migliore ${maxCombo >= 3 ? maxCombo : "—"}`;
  ui.finalBest.textContent = isRecord && score > 0 ? "NUOVO RECORD!" : `Record ${best}`;
  ui.finalBest.classList.toggle("record", isRecord && score > 0);
  if (isRecord && score > 0) setTimeout(() => sfx.record(), 400);
  else sfx.over();
  // sfide segrete: nuove o già trovate, si festeggiano sempre
  const won = demo ? ((params.get("sfida") || "").split(",").filter((x) => x in SECRETS) as Secret[]) : checkSecrets();
  if (!demo && won.length) store("sfide", JSON.stringify([...new Set([...secretsFound(), ...won])]));
  if (BOT) document.body.dataset.esito = JSON.stringify({ won, kindCut, kindSeen, deathReason });
  ui.secret.hidden = !won.length;
  ui.secret.innerHTML = won.map((k) => `<small>SFIDA SEGRETA</small>${SECRETS[k]}`).join("<hr>");
  ui.rank.textContent = " ";
  ui.over.hidden = false;
  startCoppa(won);
  hud();
  renderBoard(ui.boardOver, lastBoard);
  if (demo) {
    // la demo non salva niente ma mostra la classifica vera
    lastBoard = await board(5);
    if (state === "over") renderBoard(ui.boardOver, lastBoard);
    return;
  }
  if (BOT) return;
  if (score > 0) {
    const rank = await submit(score, maxCombo, cutCount);
    if (rank && state === "over") ui.rank.textContent = `Sei ${rank}° in classifica`;
  }
  lastBoard = await board(5);
  if (state === "over") renderBoard(ui.boardOver, lastBoard);
}

function retry(force = false) {
  if (!force && performance.now() - overAt < 450) return;
  startGame();
}

function togglePause() {
  if (state === "play") {
    state = "pause";
    ui.pause.hidden = false;
    setFuse(false);
    endStroke();
  } else if (state === "pause") {
    state = "play";
    ui.pause.hidden = true;
  }
}

function setMuteIcon() {
  ui.mute.textContent = isMuted() ? "AUDIO OFF" : "AUDIO ON";
  ui.mute.setAttribute("aria-pressed", String(isMuted()));
}
ui.mute.addEventListener("click", (e) => {
  e.stopPropagation();
  initAudio();
  toggleMute();
  setMuteIcon();
});
setMuteIcon();

$("retry").addEventListener("click", () => retry());

$("menu").addEventListener("click", () => {
  if (performance.now() - overAt > 300) showTitle();
});
$("resume").addEventListener("click", togglePause);
ui.nick.addEventListener("submit", (e) => {
  e.preventDefault();
  setNick(ui.nickInput.value);
  ui.nickInput.blur();
  startGame();
});
ui.nickInput.addEventListener("blur", () => setNick(ui.nickInput.value));

addEventListener("keydown", (e) => {
  if (e.target instanceof HTMLInputElement) return;
  if (e.code === "KeyM") {
    initAudio();
    toggleMute();
    setMuteIcon();
  } else if (e.code === "KeyP" || e.code === "Escape") togglePause();
  else if ((e.code === "Space" || e.code === "Enter") && state === "over") retry();
});
document.addEventListener("visibilitychange", () => {
  if (document.hidden && state === "play") togglePause();
});

// ---------- bot (?bot): taglia da solo, per screenshot e riprese ----------
const bot = { cool: 0.6, stroke: null as null | { a: THREE.Vector2; b: THREE.Vector2; t: number; dur: number } };
function botThink(dt: number) {
  if (state !== "play") return;
  if (bot.stroke) {
    const s = bot.stroke;
    const t0 = s.t / s.dur;
    s.t = Math.min(s.dur, s.t + dt);
    const t1 = s.t / s.dur;
    const p0 = s.a.clone().lerp(s.b, t0);
    const p1 = s.a.clone().lerp(s.b, t1);
    const now = performance.now();
    const sp0 = toScreen(new THREE.Vector3(p0.x, p0.y, 0));
    const sp1 = toScreen(new THREE.Vector3(p1.x, p1.y, 0));
    const a = { x: sp0.x, y: sp0.y, t: now - dt * 1000 };
    const b = { x: sp1.x, y: sp1.y, t: now };
    if (!pts.length || pts[pts.length - 1].t < now - 200) pts.push(a);
    sliceSegment(a, b);
    pts.push(b);
    if (s.t >= s.dur) {
      bot.stroke = null;
      bot.cool = rand(0.08, 0.3);
      resolveCombo();
    }
    return;
  }
  if (BOT_COMBO) return botCombo();
  bot.cool -= dt;
  if (bot.cool > 0) return;
  const live = thrown.filter((t) => !t.done && (t.fruit || params.has("boom")) && !botAvoid(t) && t.obj.position.y > -halfH * 0.55 && t.obj.position.y < halfH - 0.3 && (t.vel.y < 5 || t.obj.position.y > halfH * 0.2));
  const bombs = thrown.filter((t) => !t.done && (!t.fruit || botAvoid(t)));
  if (!live.length) return;
  live.sort((p, q) => p.obj.position.y - q.obj.position.y);
  const t = live[0];
  const p = new THREE.Vector2(t.obj.position.x, t.obj.position.y);
  // prova a infilare anche il frutto più vicino
  let other: THREE.Vector2 | null = null;
  for (const o of live) {
    if (o === t) continue;
    const q = new THREE.Vector2(o.obj.position.x, o.obj.position.y);
    if (q.distanceTo(p) < 3.2) other = q;
  }
  const tries: [THREE.Vector2, THREE.Vector2][] = [];
  if (other) {
    const d = other.clone().sub(p).normalize();
    tries.push([p.clone().addScaledVector(d, -1.3), other.clone().addScaledVector(d, 1.3)]);
  }
  for (let i = 0; i < 6; i++) {
    const ang = rand(0, TAU);
    const d = new THREE.Vector2(Math.cos(ang), Math.sin(ang));
    tries.push([p.clone().addScaledVector(d, -1.5), p.clone().addScaledVector(d, 1.5)]);
  }
  for (const [a, b] of tries) {
    if (!params.has("boom") && bombs.some((bm) => segDist(new THREE.Vector2(bm.obj.position.x, bm.obj.position.y), a, b) < bm.r + 0.5)) continue;
    bot.stroke = { a, b, t: 0, dur: a.distanceTo(b) / 30 };
    return;
  }
}

// le sfide: con &nokiwi il bot schiva i kiwi, con &banane tutto tranne le banane (come fossero bombe)
function botAvoid(t: Thrown) {
  if (!t.fruit) return false;
  return (BOT_NOKIWI && t.fruit.id === "kiwi") || (BOT_BANANE && t.fruit.id !== "banana");
}

// ?bot=combo: appena tutta la fila ha passato l'apice (ferma in alto), un fendente orizzontale da un capo all'altro
function botCombo() {
  const live = thrown.filter((t) => !t.done && t.fruit && !t.float);
  if (live.length < 3) return;
  if (live.some((t) => t.vel.y > 0 || t.obj.position.y < -halfH * 0.3)) return;
  const k = (t: Thrown) => CAM_Z / (CAM_Z - t.obj.position.z);
  const xs = live.map((t) => t.obj.position.x * k(t));
  const y = live.reduce((a, t) => a + t.obj.position.y * k(t), 0) / live.length;
  const a = new THREE.Vector2(Math.min(...xs) - 1.2, y);
  const b = new THREE.Vector2(Math.max(...xs) + 1.2, y);
  if (thrown.some((t) => !t.done && !t.fruit && segDist(new THREE.Vector2(t.obj.position.x, t.obj.position.y), a, b) < t.r + 0.5)) return;
  bot.stroke = { a, b, t: 0, dur: a.distanceTo(b) / 80 };
}

// ---------- loop ----------
let last = performance.now();
let clock = 0;
function frame(nowMs: number) {
  requestAnimationFrame(frame);
  // il primo timestamp di rAF può essere prima di performance.now() al caricamento: mai un passo negativo
  const rawDt = Math.max(0, Math.min(0.05, (nowMs - last) / 1000));
  last = nowMs;
  clock += rawDt;
  if (state === "pause") {
    render(rawDt);
    return;
  }

  // rallentatore (combo grossa) e fermo immagine (esplosione)
  if (slowmo > 0) {
    slowmo -= rawDt;
    timeScale = THREE.MathUtils.lerp(timeScale, 0.3, 0.2);
  } else timeScale = THREE.MathUtils.lerp(timeScale, 1, 0.08);
  let dt = frozen ? 0 : rawDt * timeScale;
  if (state === "dying" && deathReason === "BOOM!") dt = rawDt * (dyingT < 0.5 ? 0.04 : 0.35);
  if (hitstop > 0) {
    hitstop -= rawDt;
    dt = rawDt * 0.05;
  }

  if (BOT) botThink(rawDt);

  // power-up: il tempo dei power scorre normale, il gelo rallenta il mondo
  for (const p of Object.keys(powers) as Power[]) powers[p] = Math.max(0, powers[p] - (state === "play" ? rawDt : 0));
  if (state === "play" && powerCool > 0) powerCool -= rawDt;
  frostK = THREE.MathUtils.lerp(frostK, powers.gelo > 0 ? 1 : 0, 0.08);
  goldK = THREE.MathUtils.lerp(goldK, powers.abbondanza > 0 ? 1 : 0, 0.08);
  if (powers.gelo > 0) dt *= 0.4;
  powerHud();
  // ?bomba=N: bombe a comando
  if (state === "play") {
    playT += rawDt;
    while (bombaNext < BOMBA_AT.length && playT >= BOMBA_AT[bombaNext]) {
      bombaNext++;
      launchShot({ t: 0, bomb: true, x0: 0.1, apex: 0.35, xa: 0 }, speedMul());
    }
  }
  if (state === "play" && !PROVA) {
    timeLeft -= rawDt * (powers.gelo > 0 ? 0.4 : 1); // il gelo rallenta anche l'orologio
    const sec = Math.ceil(timeLeft);
    if (sec !== lastSec) {
      lastSec = sec;
      if (sec <= 10 && sec > 0) sfx.tick();
      hud();
    }
    if (timeLeft <= 0) {
      timeLeft = 0;
      state = "dying";
      dyingT = 0.8;
      deathReason = "TEMPO!";
      sfx.over();
      hud();
    }
  }

  if (combo.n > 0 && !down && !bot.stroke) {
    combo.t -= rawDt;
    if (combo.t <= 0) resolveCombo();
  } else if (combo.n > 0) {
    combo.t -= rawDt;
    if (combo.t <= -0.25) resolveCombo();
  }

  // onde
  if (state === "play" && powers.abbondanza > 0) {
    rainT -= rawDt;
    while (rainT <= 0) {
      rainFruit();
      rainT += 0.09;
    }
  } else if (state === "play") {
    sinceWave += dt;
    const sm = speedMul();
    for (const w of waveQueue) w.t -= dt;
    waveQueue.sort((a, b) => a.t - b.t);
    while (waveQueue.length && waveQueue[0].t <= 0) {
      const w = waveQueue.shift()!;
      launchShot(w, sm);
    }
    const flying = thrown.filter((t) => !t.done && !t.float).length;
    if (!waveQueue.length) {
      if (flying === 0) {
        waveWait -= dt;
        if (waveWait <= 0) {
          spawnWave();
          waveWait = Math.max(0.25, 0.7 - score / 300);
        }
      } else if (!PROVA && flying <= (score > 40 ? 2 : 1) && sinceWave > 1.3) spawnWave();
    }
    setIntensity(score / 60);
  }

  // oggetti in volo
  const g = G * speedMul() * speedMul();
  let bombAlive = false;
  for (const t of thrown) {
    if (t.done) continue;
    const o = t.obj;
    if (t.float) {
      const f = t.float;
      f.ph += rawDt;
      o.position.set(f.x * halfW, f.y * halfH + Math.sin(f.ph * 1.6) * 0.18, 1.5);
      o.rotation.y += t.spin.y * rawDt;
      o.rotation.x = Math.sin(f.ph * 0.9) * 0.25;
      continue;
    }
    t.vel.y -= g * dt;
    o.position.addScaledVector(t.vel, dt);
    o.rotation.x += t.spin.x * dt;
    o.rotation.y += t.spin.y * dt;
    o.rotation.z += t.spin.z * dt;
    if (t.fx) {
      t.fx.position.copy(o.position);
      const aura = t.fx.getObjectByName("aura") as THREE.Sprite;
      aura.scale.setScalar(t.r * (3.2 + Math.sin(clock * 9) * 0.35) * (t.power!.length > 1 ? 1.15 : 1));
      // combo: l'alone passa da un colore all'altro
      if (t.power!.length > 1) (aura.material as THREE.SpriteMaterial).color.setHex(POWER_COLOR[t.power![Math.floor(clock * 4) % t.power!.length]]);
      if (Math.random() < 0.7 * t.power!.length) {
        const a = rand(0, TAU);
        const q = o.position.clone().add(new THREE.Vector3(Math.cos(a) * t.r, Math.sin(a) * t.r, 0.5));
        const col = POWER_COLOR[t.power![Math.floor(Math.random() * t.power!.length)]];
        spark(q, new THREE.Vector3(Math.cos(a) * 1.2, Math.sin(a) * 1.2 + 0.5, 0), col, rand(0.3, 0.6), 1);
      }
    }
    if (!t.fruit) {
      bombAlive = true;
      const sp = o.getObjectByName("spark") as THREE.Sprite;
      sp.scale.setScalar(0.4 + Math.random() * 0.35);
      if (Math.random() < 0.6) {
        const wp = sp.getWorldPosition(new THREE.Vector3());
        spark(wp, new THREE.Vector3(rand(-1.5, 1.5), rand(0, 2.5), rand(-1, 1)), Math.random() < 0.5 ? 0xffd070 : 0xff8030, rand(0.15, 0.4), 1.5);
      }
    }
    if (o.position.y < -halfH - t.r - 1 && t.vel.y < 0) {
      removeThrown(t);
    }
  }
  for (let i = thrown.length - 1; i >= 0; i--) if (thrown[i].done) thrown.splice(i, 1);
  setFuse(bombAlive && state === "play");

  // metà tagliate
  for (let i = halves.length - 1; i >= 0; i--) {
    const h = halves[i];
    h.vel.y -= g * dt;
    h.obj.position.addScaledVector(h.vel, dt);
    h.obj.rotation.x += h.spin.x * dt;
    h.obj.rotation.y += h.spin.y * dt;
    h.obj.rotation.z += h.spin.z * dt;
    h.obj.updateMatrixWorld(true);
    h.world.copy(h.local).applyMatrix4(h.obj.matrixWorld);
    if (h.obj.position.y < -halfH - 3) {
      scene.remove(h.obj);
      h.mats.forEach((m) => m.dispose());
      halves.splice(i, 1);
    }
  }

  // gocce
  let n = 0;
  for (let i = dropList.length - 1; i >= 0; i--) {
    const d = dropList[i];
    d.life += dt;
    if (d.life > d.max) {
      dropList.splice(i, 1);
      continue;
    }
    d.v.y -= g * 0.7 * dt;
    d.v.multiplyScalar(1 - 0.8 * dt);
    d.p.addScaledVector(d.v, dt);
  }
  for (const d of dropList) {
    const k = 1 - d.life / d.max;
    const sp = d.v.length();
    const s = d.s * Math.min(1, k * 2.5);
    _q.setFromUnitVectors(_up, _s.copy(d.v).normalize());
    _m.compose(d.p, _q, _s.set(s, s * (1 + Math.min(3, sp * 0.12)), s));
    drops.setMatrixAt(n, _m);
    drops.setColorAt(n, d.c);
    n++;
  }
  drops.count = n;
  drops.instanceMatrix.needsUpdate = true;
  if (drops.instanceColor) drops.instanceColor.needsUpdate = true;

  // scintille
  for (let i = sparkList.length - 1; i >= 0; i--) {
    const s = sparkList[i];
    s.life += dt;
    if (s.life > s.max) sparkList.splice(i, 1);
  }
  for (let i = 0; i < MAX_SPARKS; i++) {
    const s = sparkList[i];
    if (!s) {
      sparkPos[i * 3 + 2] = 999;
      continue;
    }
    s.v.multiplyScalar(1 - s.drag * dt);
    s.v.y -= 3 * dt;
    s.p.addScaledVector(s.v, dt);
    const k = 1 - s.life / s.max;
    sparkPos.set([s.p.x, s.p.y, s.p.z], i * 3);
    sparkCol.set([s.c.r * k * 2, s.c.g * k * 2, s.c.b * k * 2], i * 3);
  }
  sparkGeo.attributes.position.needsUpdate = true;
  sparkGeo.attributes.color.needsUpdate = true;
  boomLight.intensity *= Math.pow(0.02, rawDt);

  // lampi e nebbie
  for (const s of slashes) {
    if (!s.visible) continue;
    s.userData.t += rawDt;
    const k = s.userData.t / 0.16;
    (s.material as THREE.MeshBasicMaterial).opacity = 1 - k;
    s.scale.y = 0.12 * (1 - k) + 0.02;
    if (k >= 1) s.visible = false;
  }
  for (const s of mists) {
    if (!s.visible) continue;
    s.userData.t += rawDt;
    const k = s.userData.t / 0.35;
    s.scale.setScalar(s.userData.r * (1.5 + k * 2.5));
    (s.material as THREE.SpriteMaterial).opacity = 0.32 * (1 - k);
    if (k >= 1) s.visible = false;
  }
  for (const s of stains) {
    s.t += rawDt;
    const mat = s.m.material as THREE.MeshPhysicalMaterial;
    mat.opacity = s.t < 4 ? 0.7 : Math.max(0, 0.7 - (s.t - 4) * 0.35);
    if (s.t < 0.15) s.m.scale.multiplyScalar(1 + rawDt * 1.5);
  }

  if (comboRing.visible) {
    comboRing.userData.t += rawDt;
    const k = comboRing.userData.t / 0.45;
    comboRing.scale.setScalar(0.5 + k * (2 + comboRing.userData.n * 0.4));
    (comboRing.material as THREE.MeshBasicMaterial).opacity = 1 - k;
    if (k >= 1) comboRing.visible = false;
  }

  // macedonia
  if (coppa) {
    coppa.update(rawDt);
    const m = dim.material as THREE.MeshBasicMaterial;
    m.opacity = THREE.MathUtils.lerp(m.opacity, 0.62, 0.06);
    if (building && coppa.done) {
      coppaBuilt();
      ui.coppaLabel.innerHTML = coppaText();
    }
    if (!building && !ui.over.classList.contains("build")) coppaSide = Math.min(1, coppaSide + rawDt * 2.2);
    placeCoppa();
  }

  // morte
  if (state === "dying") {
    dyingT += rawDt;
    if (dyingT > 1.6) void gameOver();
  }

  render(rawDt);
}

function render(rawDt: number) {
  backdrop.tick(clock);
  shake *= Math.pow(0.02, rawDt);
  hit *= Math.pow(0.05, rawDt);
  camera.position.set(rand(-1, 1) * shake * 0.5, rand(-1, 1) * shake * 0.5, CAM_Z);
  finish.uniforms.uTime.value = clock;
  finish.uniforms.uHit.value = hit;
  finish.uniforms.uFrost.value = frostK;
  finish.uniforms.uGold.value = goldK;
  ui.frost.style.opacity = String(frostK);
  ui.gold.style.opacity = String(goldK * 0.9);
  composer.render();
  drawTrail();
}

function drawTrail() {
  tg.clearRect(0, 0, W, H);
  const now = performance.now();
  while (pts.length && now - pts[0].t > 140) pts.shift();
  if (pts.length < 2) return;
  // larghezza: sottile in coda, piena in testa
  const L: { x: number; y: number }[] = [];
  const R: { x: number; y: number }[] = [];
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    const q = pts[Math.min(pts.length - 1, i + 1)];
    const o = pts[Math.max(0, i - 1)];
    let dx = q.x - o.x,
      dy = q.y - o.y;
    const l = Math.hypot(dx, dy) || 1;
    dx /= l;
    dy /= l;
    const age = (now - p.t) / 140;
    const w = Math.max(0.3, (1 - age) * 9) * (i / (pts.length - 1)) ** 0.6;
    L.push({ x: p.x - dy * w, y: p.y + dx * w });
    R.push({ x: p.x + dy * w, y: p.y - dx * w });
  }
  const path = () => {
    tg.beginPath();
    tg.moveTo(L[0].x, L[0].y);
    for (const p of L) tg.lineTo(p.x, p.y);
    for (let i = R.length - 1; i >= 0; i--) tg.lineTo(R[i].x, R[i].y);
    tg.closePath();
  };
  tg.save();
  tg.shadowColor = "rgba(255, 210, 140, 0.9)";
  tg.shadowBlur = 22;
  tg.fillStyle = "rgba(255, 236, 200, 0.55)";
  path();
  tg.fill();
  tg.shadowBlur = 6;
  tg.shadowColor = "#fff";
  tg.fillStyle = "#fff";
  path();
  tg.fill();
  tg.restore();
}

// ---------- avvio ----------
hud();
if (COPPA_DEMO) {
  // ?coppa=N (&sfida=kiwi,banane): la macedonia di una partita finta a N punti, tagli in proporzione ai lanci
  ui.title.hidden = true;
  reset();
  score = COPPA_DEMO;
  const sf = params.get("sfida") || "";
  const pool = FRUITS.filter((f) => (sf.includes("banane") ? f.id === "banana" : !(sf.includes("kiwi") && f.id === "kiwi")));
  const tot = pool.reduce((a, f) => a + f.weight, 0);
  cutCount = Math.round(score * 0.6);
  for (const f of pool) kindCut[f.id] = Math.max(1, Math.round((cutCount * f.weight * rand(0.6, 1.4)) / tot));
  cutCount = Object.values(kindCut).reduce((a, b) => a + b, 0);
  maxCombo = 8;
  deathReason = "TEMPO!";
  void gameOver();
} else if (BOT) {
  ui.title.hidden = true;
  startGame();
} else showTitle();
requestAnimationFrame(frame);
