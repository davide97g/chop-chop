// Effetti e musica generati con Web Audio: nessun file audio esterno.
// Musica: una tarantella in La minore (6/8), mandolino + fisarmonica + tamburello.

let ctx: AudioContext | null = null;
let master: GainNode;
let musicBus: GainNode;
let sfxBus: GainNode;
let noiseBuf: AudioBuffer;
let muted = false;
const KEY = "cc-muted";
try {
  muted = localStorage.getItem(KEY) === "1";
} catch {
  /* niente */
}

export function initAudio() {
  if (ctx) {
    if (ctx.state === "suspended") void ctx.resume();
    return;
  }
  ctx = new AudioContext();
  master = ctx.createGain();
  master.gain.value = muted ? 0 : 0.6;
  master.connect(ctx.destination);
  musicBus = ctx.createGain();
  musicBus.gain.value = 0.2;
  musicBus.connect(master);
  sfxBus = ctx.createGain();
  sfxBus.gain.value = 0.75;
  sfxBus.connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  startMusic();
}

export function toggleMute() {
  muted = !muted;
  try {
    localStorage.setItem(KEY, muted ? "1" : "0");
  } catch {
    /* niente */
  }
  if (ctx) master.gain.setTargetAtTime(muted ? 0 : 0.6, ctx.currentTime, 0.02);
  return muted;
}
export const isMuted = () => muted;

const hz = (midi: number) => 440 * Math.pow(2, (midi - 69) / 12);
const now = () => (ctx ? ctx.currentTime : 0);

function tone(bus: GainNode, type: OscillatorType, f0: number, f1: number, t: number, dur: number, vol: number, pan = 0, attack = 0.005) {
  if (!ctx) return;
  const o = ctx.createOscillator();
  const g = ctx.createGain();
  o.type = type;
  o.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let out: AudioNode = g;
  if (pan) {
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    g.connect(p);
    out = p;
  }
  o.connect(g);
  out.connect(bus);
  o.start(t);
  o.stop(t + dur + 0.03);
}

function noise(
  bus: GainNode,
  t: number,
  dur: number,
  vol: number,
  type: BiquadFilterType,
  f0: number,
  f1 = f0,
  q = 0.7,
  pan = 0,
) {
  if (!ctx) return;
  const s = ctx.createBufferSource();
  s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.setValueAtTime(f0, t);
  if (f1 !== f0) f.frequency.exponentialRampToValueAtTime(f1, t + dur);
  f.Q.value = q;
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t);
  g.gain.linearRampToValueAtTime(vol, t + Math.min(0.02, dur * 0.3));
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  let out: AudioNode = s.connect(f).connect(g);
  if (pan) {
    const p = ctx.createStereoPanner();
    p.pan.value = Math.max(-1, Math.min(1, pan));
    out = out.connect(p);
  }
  out.connect(bus);
  s.start(t, Math.random() * 1.5);
  s.stop(t + dur + 0.05);
}

// ---------- effetti ----------
let lastSwish = 0;
export const sfx = {
  /** fendente a vuoto (limitato: non più di uno ogni 110 ms) */
  swish(pan = 0) {
    const t = now();
    if (t - lastSwish < 0.11) return;
    lastSwish = t;
    const p = 0.85 + Math.random() * 0.3;
    noise(sfxBus, t, 0.16, 0.22, "bandpass", 700 * p, 3200 * p, 1.4, pan);
  },
  slice(pan = 0, juicy = 1) {
    const t = now();
    const p = 0.9 + Math.random() * 0.2;
    // lama
    noise(sfxBus, t, 0.07, 0.25, "highpass", 4000 * p, 6000, 0.8, pan);
    // spruzzo
    noise(sfxBus, t + 0.01, 0.22, 0.3 * juicy, "bandpass", 1400 * p, 500, 2.5, pan);
    noise(sfxBus, t + 0.02, 0.12, 0.25, "lowpass", 900, 300, 0.7, pan);
    // tonfo morbido
    tone(sfxBus, "sine", 210 * p, 80, t, 0.14, 0.22, pan);
  },
  /** un pezzo di frutta che cade nella coppa */
  plop(pan = 0) {
    const t = now();
    const p = 0.8 + Math.random() * 0.4;
    tone(sfxBus, "sine", 520 * p, 160 * p, t, 0.09, 0.12, pan);
    noise(sfxBus, t, 0.08, 0.08, "lowpass", 1200, 400, 0.7, pan);
  },
  launch(pan = 0) {
    const t = now();
    noise(sfxBus, t, 0.22, 0.07, "bandpass", 260, 900, 1.2, pan);
    tone(sfxBus, "sine", 110, 220, t, 0.18, 0.05, pan, 0.03);
  },
  combo(n: number) {
    const t = now();
    const notes = [72, 76, 79, 84, 88, 91];
    for (let i = 0; i < Math.min(n, 6); i++) {
      tone(sfxBus, "triangle", hz(notes[i]), hz(notes[i]), t + i * 0.06, 0.22, 0.12);
      tone(sfxBus, "sine", hz(notes[i] + 12), hz(notes[i] + 12), t + i * 0.06, 0.18, 0.05);
    }
  },
  miss() {
    const t = now();
    tone(sfxBus, "square", 220, 110, t, 0.25, 0.08);
    tone(sfxBus, "sine", 160, 60, t, 0.3, 0.2);
  },
  boom() {
    const t = now();
    noise(sfxBus, t, 1.6, 0.9, "lowpass", 3000, 80, 0.8);
    noise(sfxBus, t, 0.3, 0.5, "highpass", 2000, 600, 0.7);
    tone(sfxBus, "sine", 90, 28, t, 1.2, 0.7);
    tone(sfxBus, "triangle", 60, 25, t, 0.9, 0.3);
  },
  start() {
    const t = now();
    // affilata del coltello
    noise(sfxBus, t, 0.35, 0.25, "bandpass", 2500, 6000, 6);
    noise(sfxBus, t + 0.25, 0.4, 0.25, "bandpass", 3000, 7000, 6);
  },
  over() {
    const t = now();
    [69, 65, 62, 57].forEach((m, i) => tone(sfxBus, "triangle", hz(m), hz(m), t + i * 0.16, 0.35, 0.12));
  },
  record() {
    const t = now();
    [72, 76, 79, 84].forEach((m, i) => tone(sfxBus, "square", hz(m), hz(m), t + i * 0.09, 0.2, 0.06));
  },
  power(p: "gelo" | "abbondanza" | "doppio") {
    const t = now();
    if (p === "gelo") {
      // cristalli: note alte e vetrose, poi un fruscio freddo
      [88, 91, 95, 100, 103].forEach((m, i) => {
        tone(sfxBus, "sine", hz(m), hz(m), t + i * 0.05, 0.5, 0.09);
        tone(sfxBus, "triangle", hz(m + 0.1), hz(m + 0.1), t + i * 0.05, 0.3, 0.03);
      });
      noise(sfxBus, t, 0.9, 0.12, "highpass", 7000, 3000, 0.7);
      tone(sfxBus, "sine", 300, 90, t, 0.5, 0.12);
    } else if (p === "abbondanza") {
      // fanfara di fisarmonica
      [[69, 73, 76], [71, 74, 78], [73, 76, 81]].forEach((ch, i) =>
        ch.forEach((m) => tone(sfxBus, "sawtooth", hz(m), hz(m), t + i * 0.12, i === 2 ? 0.55 : 0.12, 0.045, 0, 0.01)),
      );
      noise(sfxBus, t + 0.24, 0.2, 0.2, "highpass", 6000, 6000, 0.7);
    } else {
      [79, 84, 91, 96].forEach((m, i) => tone(sfxBus, "square", hz(m), hz(m), t + i * 0.06, 0.25, 0.05));
      tone(sfxBus, "sine", hz(96), hz(96), t + 0.24, 0.6, 0.08);
    }
  },
  tick() {
    tone(sfxBus, "sine", 1200, 1200, now(), 0.04, 0.05);
  },
};

// miccia: un fruscio continuo finché c'è una bomba in aria
let fuse: { src: AudioBufferSourceNode; g: GainNode } | null = null;
export function setFuse(on: boolean) {
  if (!ctx) return;
  if (!fuse) {
    const src = ctx.createBufferSource();
    src.buffer = noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = "bandpass";
    f.frequency.value = 5200;
    f.Q.value = 1.2;
    const g = ctx.createGain();
    g.gain.value = 0;
    src.connect(f).connect(g).connect(sfxBus);
    src.start();
    fuse = { src, g };
  }
  fuse.g.gain.setTargetAtTime(on ? 0.09 : 0, ctx.currentTime, 0.05);
}

// ---------- musica ----------
// 6/8, croma = 60 / (BPM * 3). Accordi per battuta e melodia in crome (0 = pausa).
const BPM = 118;
const CHORDS: number[][] = [
  [57, 60, 64], // Am
  [57, 60, 64],
  [56, 59, 64], // E
  [56, 59, 64],
  [57, 62, 65], // Dm
  [57, 60, 64],
  [56, 59, 64],
  [57, 60, 64],
];
const ROOTS = [45, 45, 40, 40, 38, 45, 40, 45];
const MELODY_A = [
  [76, 74, 72, 71, 72, 74],
  [76, 77, 76, 72, 69, 72],
  [71, 72, 74, 76, 74, 72],
  [71, 68, 71, 64, 0, 0],
  [74, 77, 81, 77, 74, 77],
  [76, 72, 69, 72, 76, 81],
  [80, 81, 83, 80, 76, 74],
  [72, 71, 69, 69, 0, 0],
];
const MELODY_B = [
  [69, 72, 76, 81, 76, 72],
  [69, 72, 76, 81, 79, 77],
  [76, 74, 72, 71, 72, 74],
  [76, 71, 68, 64, 68, 71],
  [74, 72, 74, 77, 74, 72],
  [76, 74, 76, 81, 76, 72],
  [71, 72, 74, 76, 80, 83],
  [81, 76, 72, 69, 0, 0],
];
let musicTimer = 0;
let step = 0;
let nextT = 0;
let intensity = 0;
/** 0..1: con il punteggio entra il tamburello pieno e la melodia raddoppiata */
export function setIntensity(x: number) {
  intensity = Math.max(0, Math.min(1, x));
}

function startMusic() {
  if (!ctx) return;
  nextT = ctx.currentTime + 0.1;
  const e = 60 / (BPM * 3);
  const sched = () => {
    if (!ctx) return;
    while (nextT < ctx.currentTime + 0.25) {
      playStep(step, nextT, e);
      step++;
      nextT += e;
    }
  };
  musicTimer = window.setInterval(sched, 60);
  sched();
}
export function stopMusic() {
  clearInterval(musicTimer);
}

function playStep(s: number, t: number, e: number) {
  const loop = Math.floor(s / 48);
  const bar = Math.floor(s / 6) % 8;
  const i = s % 6;
  const mel = (loop % 2 ? MELODY_B : MELODY_A)[bar][i];
  const swing = i % 3 === 0 ? 0 : e * 0.04;
  const tt = t + swing;
  // mandolino: due plettrate veloci (tremolo)
  if (mel) {
    tone(musicBus, "triangle", hz(mel), hz(mel), tt, e * 0.9, 0.16, 0.15);
    tone(musicBus, "square", hz(mel), hz(mel), tt, e * 0.35, 0.03, 0.15);
    tone(musicBus, "triangle", hz(mel), hz(mel), tt + e * 0.5, e * 0.45, 0.08, 0.15);
    if (intensity > 0.5) tone(musicBus, "triangle", hz(mel - 12), hz(mel - 12), tt, e * 0.8, 0.07, -0.1);
  }
  // basso: tonica sull'1, quinta sul 4
  if (i === 0 || i === 3) {
    const r = ROOTS[bar] + (i === 3 ? 7 : 0);
    tone(musicBus, "sine", hz(r), hz(r), t, e * 1.6, 0.35, -0.2);
    tone(musicBus, "triangle", hz(r), hz(r), t, e * 0.6, 0.1, -0.2);
  }
  // fisarmonica: accordo sui tempi deboli
  if (i === 1 || i === 2 || i === 4 || i === 5) {
    for (const n of CHORDS[bar]) tone(musicBus, "sawtooth", hz(n), hz(n), t, e * 0.6, 0.022, -0.35, 0.012);
  }
  // tamburello
  const acc = i === 0 || i === 3;
  noise(musicBus, t, acc ? 0.09 : 0.05, acc ? 0.18 : 0.07 + intensity * 0.06, "highpass", 6500, 6500, 0.7, 0.3);
  if (intensity > 0.25 && acc) noise(musicBus, t, 0.12, 0.2, "lowpass", 160, 90, 0.8);
}
