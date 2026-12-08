/* Sound for the run. Every sound is made in the browser from oscillators and noise, so there
   are no audio files to load and nothing sampled from anywhere else.

   Nothing here makes a sound, or even opens an audio context, until a visitor presses SOUND.
   Browsers forbid it, and a page that starts playing by itself is a page people close.

   The mix is kept low on purpose: short effects, a quiet engine, and a soft music bed that
   fills out as the scroll speeds up and thins when the page is left alone.

   The same code builds each sound on a live context and on an offline one. That is how the
   levels are measured and how a preview is rendered without anyone having to listen. */

export const SOUND_DEFAULTS = { volume: 0.8, effects: 1, engine: 1, music: 1 };

const clamp = (n, lo, hi) => Math.min(hi, Math.max(lo, n));
const smooth = (a, b, x) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

/* Levels from js/content.js made safe to use: each a number from 0 to 1.5. */
export function soundLevels(configured) {
  const c = configured && typeof configured === "object" ? configured : {};
  const out = {};
  for (const key of Object.keys(SOUND_DEFAULTS)) {
    const v = typeof c[key] === "string" ? parseFloat(c[key]) : c[key];
    out[key] = typeof v === "number" && Number.isFinite(v) ? clamp(v, 0, 1.5) : SOUND_DEFAULTS[key];
  }
  return out;
}

// Everything with a pitch is drawn from D major, so the effects never clash with the music.
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
const SCALE = [62, 64, 66, 69, 71];   // D E F# A B, the five notes that never sound wrong together

// the same "random" numbers every time, so a sound measured once is the sound that plays
function dice(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- the desk ---------- */

// how loud each bus sits before the levels from js/content.js are applied
const TRIM = { master: 0.9, effects: 0.8, engine: 0.5, music: 0.5 };

/* Three buses into a master, a room and an echo to send to. Last of all a limiter, and after
   it a soft ceiling that no sample can pass, so nothing clips however many sounds land
   together. ctx is a live or an offline context. */
export function buildDesk(ctx, levels = SOUND_DEFAULTS) {
  const rand = dice(7);
  const rate = ctx.sampleRate;

  const noise = ctx.createBuffer(1, rate * 2, rate);
  const n = noise.getChannelData(0);
  for (let i = 0; i < n.length; i++) n[i] = rand() * 2 - 1;

  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -10;
  limiter.knee.value = 8;
  limiter.ratio.value = 14;
  limiter.attack.value = 0.002;
  limiter.release.value = 0.18;
  // The limiter reacts in a couple of milliseconds, which lets the very front of a hit
  // through. The ceiling bends anything that large back under 0.76 of full scale. At the
  // levels the page plays at it changes nothing that can be heard.
  const ceiling = ctx.createWaveShaper();
  const curve = new Float32Array(2049);
  for (let i = 0; i < curve.length; i++) curve[i] = Math.tanh((i / 1024 - 1));
  ceiling.curve = curve;
  ceiling.oversample = "2x";
  limiter.connect(ceiling).connect(ctx.destination);

  const master = ctx.createGain();
  master.gain.value = TRIM.master * levels.volume;
  master.connect(limiter);
  const bus = (name) => {
    const g = ctx.createGain();
    g.gain.value = TRIM[name] * levels[name];
    g.connect(master);
    return g;
  };

  // the room: noise that dies away, a little duller in the right ear than the left
  const room = ctx.createBuffer(2, Math.floor(rate * 1.7), rate);
  for (let c = 0; c < 2; c++) {
    const d = room.getChannelData(c);
    let last = 0;
    for (let i = 0; i < d.length; i++) {
      const t = i / d.length;
      last += (rand() * 2 - 1 - last) * (0.55 - 0.1 * c);
      d[i] = last * (1 - t) * Math.exp(-4.5 * t);
    }
  }
  const hall = ctx.createConvolver();
  hall.buffer = room;
  const wet = ctx.createGain();
  wet.gain.value = 0.5;
  hall.connect(wet).connect(master);

  const echo = ctx.createDelay(1);
  echo.delayTime.value = 0.27;
  const dull = ctx.createBiquadFilter();
  dull.type = "lowpass";
  dull.frequency.value = 2600;
  const again = ctx.createGain();
  again.gain.value = 0.3;
  const back = ctx.createGain();
  back.gain.value = 0.45;
  echo.connect(dull);
  dull.connect(again).connect(echo);
  dull.connect(back).connect(master);

  return { ctx, rand, noise, master, effects: bus("effects"), engine: bus("engine"), music: bus("music"), hall, echo, live: 0 };
}

export function setLevels(desk, levels) {
  const t = desk.ctx.currentTime;
  desk.master.gain.setTargetAtTime(TRIM.master * levels.volume, t, 0.03);
  for (const name of ["effects", "engine", "music"]) desk[name].gain.setTargetAtTime(TRIM[name] * levels[name], t, 0.03);
}

/* ---------- building blocks ---------- */

function send(from, to, amount, ctx) {
  const g = ctx.createGain();
  g.gain.value = amount;
  from.connect(g).connect(to);
}

/* One short sound: a gain that swells to peak and dies away, into a bus, with a place in the
   stereo field and a share sent to the room and the echo. Feed sources into what it returns. */
function voice(desk, t, { to = desk.effects, peak, attack = 0.004, hold = 0, decay, pan = 0, hall = 0, echo = 0 }) {
  const ctx = desk.ctx;
  const out = ctx.createGain();
  out.gain.setValueAtTime(0.0001, t);
  out.gain.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack);
  if (hold > 0) out.gain.setValueAtTime(Math.max(0.0002, peak), t + attack + hold);
  out.gain.exponentialRampToValueAtTime(0.0001, t + attack + hold + decay);
  let tail = out;
  if (pan !== 0 && ctx.createStereoPanner) {
    tail = ctx.createStereoPanner();
    tail.pan.value = clamp(pan, -1, 1);
    out.connect(tail);
  }
  tail.connect(to);
  if (hall > 0) send(tail, desk.hall, hall, ctx);
  if (echo > 0) send(tail, desk.echo, echo, ctx);
  out.end = t + attack + hold + decay + 0.02;
  return out;
}

// every source is counted while it sounds, and let go of when it stops
function keep(desk, source, t, end) {
  desk.live++;
  source.onended = () => {
    desk.live--;
    source.disconnect();
  };
  source.start(t);
  source.stop(end);
  return source;
}

function tone(desk, into, t, end, type, from, to = from, glide = end - t) {
  const o = desk.ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  if (to !== from) o.frequency.exponentialRampToValueAtTime(to, t + glide);
  o.connect(into);
  return keep(desk, o, t, end);
}

function hiss(desk, into, t, end) {
  const s = desk.ctx.createBufferSource();
  s.buffer = desk.noise;
  s.loop = true;
  s.connect(into);
  desk.live++;
  s.onended = () => {
    desk.live--;
    s.disconnect();
  };
  s.start(t, desk.rand() * 1.5);
  s.stop(end);
  return s;
}

function sieve(desk, into, type, freq, q = 0.8) {
  const f = desk.ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  f.connect(into);
  return f;
}

// a struck bell: one sine bent by another whose grip loosens as it rings
function bell(desk, t, freq, peak, to = desk.effects) {
  const v = voice(desk, t, { to, peak, decay: 1.0, hall: 0.3, echo: 0.12 });
  const carrier = tone(desk, v, t, v.end, "sine", freq);
  const bend = desk.ctx.createGain();
  bend.gain.setValueAtTime(freq * 2.0, t);
  bend.gain.exponentialRampToValueAtTime(freq * 0.04, t + 0.32);
  bend.connect(carrier.frequency);
  tone(desk, bend, t, v.end, "sine", freq * 3.01);
}

/* ---------- the sounds ---------- */

/* Each takes the desk, the time to start at, and whatever it needs to know. */
export const SOUNDS = {
  /* a start light comes on */
  light(desk, t) {
    const v = voice(desk, t, { peak: 0.13, decay: 0.15, hall: 0.12 });
    tone(desk, v, t, v.end, "triangle", hz(81) * 1.05, hz(81), 0.03);
    const edge = voice(desk, t, { peak: 0.022, decay: 0.07 });
    tone(desk, edge, t, edge.end, "square", hz(81));
  },

  /* lights out: a higher note, a hit, a rush of air going by and a few glints */
  launch(desk, t) {
    const call = voice(desk, t, { peak: 0.12, decay: 0.4, hall: 0.2 });
    tone(desk, call, t, call.end, "triangle", hz(86));
    const hit = voice(desk, t, { peak: 0.55, attack: 0.003, decay: 0.45 });
    tone(desk, hit, t, hit.end, "sine", 150, 38, 0.28);
    const thump = voice(desk, t, { peak: 0.2, attack: 0.002, decay: 0.07 });
    hiss(desk, sieve(desk, thump, "lowpass", 700), t, thump.end);
    const rush = voice(desk, t, { peak: 0.16, attack: 0.2, decay: 0.8, hall: 0.25 });
    const band = sieve(desk, rush, "bandpass", 300, 1.1);
    band.frequency.setValueAtTime(300, t);
    band.frequency.exponentialRampToValueAtTime(2400, t + 0.3);
    band.frequency.exponentialRampToValueAtTime(600, t + 1.0);
    hiss(desk, band, t, rush.end);
    for (let i = 0; i < 5; i++) {
      const at = t + 0.1 + i * 0.075;
      const glint = voice(desk, at, { peak: 0.028, decay: 0.2, pan: desk.rand() * 1.4 - 0.7, hall: 0.35, echo: 0.4 });
      tone(desk, glint, at, glint.end, "sine", hz(SCALE[Math.floor(desk.rand() * 5)] + 24 + 12 * (i % 2)));
    }
  },

  /* a foot lands. side is "L" or "R", power runs 0 to 1 with speed */
  step(desk, t, { side = "L", power = 0 } = {}) {
    const pan = side === "L" ? -0.2 : 0.2;
    const p = clamp(power, 0, 1);
    const thud = voice(desk, t, { peak: 0.11 + 0.09 * p, attack: 0.002, decay: 0.11, pan, hall: 0.05 });
    tone(desk, thud, t, thud.end, "sine", 105, 46, 0.07);
    const clank = voice(desk, t, { peak: 0.011 + 0.009 * p, attack: 0.002, decay: 0.05, pan });
    tone(desk, clank, t, clank.end, "triangle", 392);
    tone(desk, clank, t, clank.end, "triangle", 1475);
    const grit = voice(desk, t, { peak: 0.02, attack: 0.002, decay: 0.03, pan });
    hiss(desk, sieve(desk, grit, "highpass", 2600), t, grit.end);
  },

  /* a sector line is crossed: two bell notes, a step higher for each sector */
  gate(desk, t, index = 0) {
    const i = clamp(Math.round(index), 0, 9);
    const note = SCALE[i % 5] + 12 * (1 + Math.floor(i / 5));
    bell(desk, t, hz(note), 0.085);
    bell(desk, t + 0.09, hz(note + 7), 0.06);
  },

  /* the blades swing out, or fold away */
  blades(desk, t, open = true) {
    const v = voice(desk, t, { peak: open ? 0.17 : 0.1, attack: 0.01, decay: open ? 0.28 : 0.18, hall: 0.3 });
    const band = sieve(desk, v, "bandpass", 2400, 7);
    band.frequency.setValueAtTime(open ? 2400 : 6500, t);
    band.frequency.exponentialRampToValueAtTime(open ? 8200 : 2200, t + 0.2);
    hiss(desk, band, t, v.end);
    const ring = voice(desk, t, { peak: 0.04, attack: 0.01, decay: 0.22, hall: 0.3 });
    tone(desk, ring, t, ring.end, "sine", open ? 1500 : 4200, open ? 4800 : 1700, 0.2);
  },

  /* the run is over: a chord that opens up, bells climbing over it, a low boom under it */
  finish(desk, t) {
    const chord = voice(desk, t, { peak: 0.11, attack: 0.04, hold: 0.8, decay: 2.0, hall: 0.5 });
    const lid = sieve(desk, chord, "lowpass", 500, 0.7);
    lid.frequency.setValueAtTime(500, t);
    lid.frequency.exponentialRampToValueAtTime(5200, t + 0.35);
    lid.frequency.exponentialRampToValueAtTime(1100, t + 2.6);
    for (const note of [50, 57, 62, 66, 69, 76]) {
      for (const cents of [-7, 0, 7]) {
        const part = desk.ctx.createGain();
        part.gain.value = 0.16;
        part.connect(lid);
        tone(desk, part, t, chord.end, "sawtooth", hz(note)).detune.value = cents;
      }
    }
    [74, 78, 81, 86, 88].forEach((note, i) => bell(desk, t + 0.12 + i * 0.085, hz(note), 0.055));
    const boom = voice(desk, t, { peak: 0.4, attack: 0.004, decay: 0.85 });
    tone(desk, boom, t, boom.end, "sine", 90, 36, 0.5);
  },

  /* small sounds for the interface. kind is one of the names below */
  ui(desk, t, kind = "click") {
    const blip = (at, note, peak, decay, type = "triangle", hall = 0) => {
      const v = voice(desk, at, { peak, decay, hall });
      tone(desk, v, at, v.end, type, hz(note));
    };
    const sweep = (from, to, peak, length) => {
      const v = voice(desk, t, { peak, attack: 0.02, decay: length, hall: 0.15 });
      const band = sieve(desk, v, "bandpass", from, 2.5);
      band.frequency.setValueAtTime(from, t);
      band.frequency.exponentialRampToValueAtTime(to, t + length);
      hiss(desk, band, t, v.end);
    };
    if (kind === "click") {
      blip(t, 86, 0.09, 0.05);
      blip(t + 0.045, 90, 0.07, 0.05);
    } else if (kind === "open") {
      sweep(600, 2600, 0.11, 0.16);
      blip(t + 0.02, 86, 0.06, 0.12, "sine", 0.2);
    } else if (kind === "close") {
      sweep(2600, 600, 0.1, 0.14);
      blip(t + 0.02, 81, 0.05, 0.1, "sine", 0.2);
    } else if (kind === "tick") {
      blip(t, 93, 0.07, 0.025, "sine");
    } else if (kind === "ok") {
      blip(t, 81, 0.09, 0.12, "triangle", 0.2);
      blip(t + 0.08, 88, 0.09, 0.16, "triangle", 0.2);
    } else if (kind === "error") {
      blip(t, 69, 0.09, 0.14);
      blip(t + 0.11, 64, 0.09, 0.2);
    } else if (kind === "restart") {
      // wound back to the start
      const v = voice(desk, t, { peak: 0.12, attack: 0.01, decay: 0.42, hall: 0.2 });
      tone(desk, sieve(desk, v, "bandpass", 900, 1.5), t, v.end, "sawtooth", 1300, 140, 0.42);
      sweep(3000, 400, 0.09, 0.4);
    } else if (kind === "on") {
      // sound has just been switched on: three notes up, so it is plain that it works
      [74, 78, 81].forEach((note, i) => blip(t + i * 0.07, note, 0.09, 0.2, "triangle", 0.25));
    } else if (kind === "swap") {
      sweep(500, 3200, 0.1, 0.3);
      [86, 90, 93].forEach((note, i) => blip(t + 0.1 + i * 0.06, note, 0.05, 0.18, "sine", 0.3));
    }
  }
};

/* The build-up under the start lights: a note that climbs and flutters faster as it goes.
   It holds until it is let go. Returns the function that lets it go at a given time. */
export function charge(desk, t) {
  const ctx = desk.ctx;
  const out = ctx.createGain();
  out.gain.setValueAtTime(0.0001, t);
  out.gain.exponentialRampToValueAtTime(0.2, t + 2.4);
  out.connect(desk.effects);
  send(out, desk.hall, 0.2, ctx);
  const flutter = ctx.createGain();
  flutter.gain.value = 0.6;
  flutter.connect(out);
  const band = sieve(desk, flutter, "bandpass", 180, 6);
  band.frequency.setValueAtTime(180, t);
  band.frequency.exponentialRampToValueAtTime(1400, t + 2.6);
  const depth = ctx.createGain();
  depth.gain.value = 0.4;
  depth.connect(flutter.gain);
  const o = ctx.createOscillator();
  o.type = "sawtooth";
  o.frequency.setValueAtTime(hz(38), t);
  o.frequency.exponentialRampToValueAtTime(hz(62), t + 2.6);
  o.connect(band);
  const lfo = ctx.createOscillator();
  lfo.frequency.setValueAtTime(5, t);
  lfo.frequency.linearRampToValueAtTime(19, t + 2.6);
  lfo.connect(depth);
  // it never runs on for ever, even if nobody lets it go
  keep(desk, o, t, t + 6);
  keep(desk, lfo, t, t + 6);
  return (when, fade = 0.08) => {
    if (out.gain.cancelAndHoldAtTime) out.gain.cancelAndHoldAtTime(when);
    else out.gain.cancelScheduledValues(when);
    out.gain.setTargetAtTime(0.0001, when, fade / 3);
    o.stop(when + fade + 0.05);
    lfo.stop(when + fade + 0.05);
  };
}

/* ---------- the engine ---------- */

/* Three sounds that run for as long as sound is on and follow the runner: a low hum, air
   going past, and a whine. set() is called every frame. electric trades the hum for the
   whine of a motor. */
export function startEngine(desk, t = desk.ctx.currentTime) {
  const ctx = desk.ctx;
  const end = t + 86400;
  const level = (into) => {
    const g = ctx.createGain();
    g.gain.value = 0.0001;
    g.connect(into);
    return g;
  };
  const hum = level(desk.engine);
  const lid = sieve(desk, hum, "lowpass", 220, 0.9);
  // pitched where a laptop's speakers can still carry it, not down where only headphones can
  const saw = tone(desk, lid, t, end, "sawtooth", hz(50));
  const subLevel = ctx.createGain();
  subLevel.gain.value = 0.8;
  subLevel.connect(lid);
  const sub = tone(desk, subLevel, t, end, "sine", hz(38));
  const air = level(desk.engine);
  const band = sieve(desk, air, "bandpass", 500, 0.8);
  const wind = hiss(desk, band, t, end);
  const whine = level(desk.engine);
  const motor = tone(desk, whine, t, end, "sine", 420);

  return {
    set({ speed = 0, launch = 0, boost = 0, electric = false }, at = ctx.currentTime) {
      const s = clamp(speed, 0, 1.4);
      const tc = 0.09;
      // barely there while the page is being read, present only while it is being scrolled
      hum.gain.setTargetAtTime(launch * (electric ? 0.006 : 0.012 + 0.065 * s), at, tc);
      saw.frequency.setTargetAtTime(hz(50) * (1 + 0.45 * s), at, tc);
      sub.frequency.setTargetAtTime(hz(38) * (1 + 0.45 * s), at, tc);
      lid.frequency.setTargetAtTime(260 + 700 * s, at, tc);
      air.gain.setTargetAtTime(launch * (0.01 + 0.09 * s * s), at, tc);
      band.frequency.setTargetAtTime(500 + 1500 * s, at, tc);
      whine.gain.setTargetAtTime(launch * (electric ? 0.012 + 0.022 * s : 0.012 * boost), at, tc);
      motor.frequency.setTargetAtTime(electric ? 420 * 2 ** (s * 1.5) : 900 * (1 + boost), at, tc);
    },
    stop(at = ctx.currentTime) {
      for (const g of [hum, air, whine]) g.gain.setTargetAtTime(0.0001, at, 0.03);
      for (const source of [saw, sub, wind, motor]) source.stop(at + 0.25);
    }
  };
}

/* ---------- the music ---------- */

// 140 beats a minute, counted in sixteenths. Eight bars and round again.
export const STEP = 60 / 140 / 4;
export const LOOP = 128;
// the chords: where the pad sits, and the note the bass plays
const CHORDS = {
  G: { pad: [55, 59, 62, 69], root: 43 },
  A: { pad: [57, 61, 64, 69], root: 45 },
  Fm: { pad: [54, 57, 61, 69], root: 42 },
  Bm: { pad: [59, 62, 66, 69], root: 47 },
  D: { pad: [50, 57, 62, 66], root: 38 }
};
const BARS = ["G", "A", "Fm", "Bm", "G", "A", "D", "D"];
const ARP = [0, 2, 1, 3, 2, 1, 3, 2, 0, 2, 1, 3, 2, 3, 1, 2];

/* Schedule whatever falls on sixteenth n of the loop, to sound at time t. k runs from 0 to
   1: how much is going on. A pad is always there. A plucked pattern joins as the run gets
   going, then a bass, then a soft pulse. Nothing louder than that. */
export function musicStep(desk, t, n, k) {
  const s = n % 16;
  const chord = CHORDS[BARS[Math.floor(n / 16) % BARS.length]];
  const to = desk.music;

  if (s === 0) {
    const bar = STEP * 16;
    const pad = voice(desk, t, { to, peak: 0.1 + 0.05 * k, attack: 0.25, hold: bar - 0.35, decay: 0.5, hall: 0.35 });
    // the pad leans back on every beat, which gives the bed its pulse without drums
    const breathe = desk.ctx.createGain();
    breathe.connect(pad);
    for (let b = 0; b < 4; b++) {
      const at = t + b * STEP * 4;
      breathe.gain.setValueAtTime(1 - 0.4 * k, at);
      breathe.gain.linearRampToValueAtTime(1, at + STEP * 3);
    }
    const lid = sieve(desk, breathe, "lowpass", 600 + 2000 * k, 0.6);
    for (const note of chord.pad) {
      for (const cents of [-6, 6]) {
        const part = desk.ctx.createGain();
        part.gain.value = 0.2;
        part.connect(lid);
        tone(desk, part, t, pad.end, "sawtooth", hz(note)).detune.value = cents;
      }
    }
  }

  const pluck = smooth(0.3, 0.5, k);
  if (pluck > 0.02 && (k > 0.6 || s % 2 === 0)) {
    const v = voice(desk, t, { to, peak: 0.05 * pluck, attack: 0.003, decay: 0.15, pan: s % 2 ? 0.3 : -0.3, echo: 0.28, hall: 0.1 });
    const lid = sieve(desk, v, "lowpass", 2600, 2);
    lid.frequency.setValueAtTime(2600, t);
    lid.frequency.exponentialRampToValueAtTime(500, t + 0.14);
    tone(desk, lid, t, v.end, "sawtooth", hz(chord.pad[ARP[s]] + 12));
  }

  const low = smooth(0.5, 0.68, k);
  if (low > 0.02 && s % 2 === 0) {
    const v = voice(desk, t, { to, peak: 0.13 * low, attack: 0.004, decay: 0.17 });
    const lid = sieve(desk, v, "lowpass", 420, 1);
    tone(desk, lid, t, v.end, "sawtooth", hz(chord.root));
    tone(desk, v, t, v.end, "sine", hz(chord.root));
  }

  const beat = smooth(0.66, 0.84, k);
  if (beat > 0.02 && s % 4 === 0) {
    const v = voice(desk, t, { to, peak: 0.26 * beat, attack: 0.003, decay: 0.15 });
    tone(desk, v, t, v.end, "sine", 110, 42, 0.09);
  }
  if (beat > 0.02 && s % 4 === 2) {
    const v = voice(desk, t, { to, peak: 0.02 * beat, attack: 0.002, decay: 0.035 });
    hiss(desk, sieve(desk, v, "highpass", 7000), t, v.end);
  }
}

/* ---------- the switch ---------- */

/* levels is the sound block from js/content.js. onChange hears whether sound is on.
   Every method is safe to call at any time: with sound off they do nothing at all. */
export function createAudio({ levels, onChange = () => {} } = {}) {
  const Ctx = window.AudioContext || window.webkitAudioContext;
  const lv = soundLevels(levels);
  let ctx = null;
  let desk = null;
  let engine = null;
  let on = false;
  let electric = false;
  let letGo = null;        // ends the build-up under the start lights
  let k = 0.18;            // how much the music is doing
  let step = 0;            // where the music is in its loop
  let next = 0;            // when the next sixteenth is due
  let clock = 0;
  let lastFoot = 0;
  let lastTick = 0;
  const played = {};

  const play = (name, arg) => {
    if (!on) return;
    // a pile-up of sounds is thinned, never queued
    if (desk.live > 120) return;
    played[name] = (played[name] || 0) + 1;
    SOUNDS[name](desk, ctx.currentTime + 0.006, arg);
  };

  const conduct = () => {
    if (!on || lv.music <= 0) return;
    const now = ctx.currentTime;
    // after a pause the music picks up from now. It does not race to catch up
    if (next < now) next = now + 0.05;
    while (next < now + 0.16) {
      musicStep(desk, next, step, k);
      next += STEP;
      step = (step + 1) % LOOP;
    }
  };

  async function setOn(want) {
    if (!Ctx) return false;
    if (want === on) return on;
    if (want) {
      try {
        if (!ctx) {
          ctx = new Ctx({ latencyHint: "interactive" });
          desk = buildDesk(ctx, lv);
        }
        await ctx.resume();
      } catch (err) {
        console.warn("Sound could not be started.", err);
        return false;
      }
      // a browser that will not start sound here leaves the page as it was: silent
      if (ctx.state !== "running") return false;
      on = true;
      desk.master.gain.cancelScheduledValues(ctx.currentTime);
      desk.master.gain.setValueAtTime(0.0001, ctx.currentTime);
      desk.master.gain.setTargetAtTime(TRIM.master * lv.volume, ctx.currentTime, 0.05);
      engine = startEngine(desk);
      next = ctx.currentTime + 0.4;
      step = 0;
      clock = setInterval(conduct, 30);
      play("ui", "on");
    } else {
      on = false;
      clearInterval(clock);
      if (letGo) letGo(ctx.currentTime, 0.05);
      letGo = null;
      if (engine) engine.stop();
      engine = null;
      desk.master.gain.setTargetAtTime(0.0001, ctx.currentTime, 0.04);
      const quiet = ctx;
      setTimeout(() => { if (!on && quiet.state === "running") quiet.suspend(); }, 400);
    }
    onChange(on);
    return on;
  }

  // a tab nobody is looking at makes no sound
  document.addEventListener("visibilitychange", () => {
    if (!ctx || !on) return;
    if (document.hidden) ctx.suspend();
    else ctx.resume();
  });

  return {
    supported: Boolean(Ctx),
    get on() { return on; },
    get levels() { return { ...lv }; },
    setOn,

    /* Called every frame with how the run is going. */
    frame({ speed = 0, launch = 0, boost = 0, p = 0, dt = 0.016 }) {
      if (!on) return;
      // at the line the runner has stopped, and so has its engine
      engine.set({ speed, launch: p >= 0.985 ? 0 : launch, boost, electric });
      // calm on the blocks and at the line, fuller the faster the page is scrolled
      const want = launch === 0 ? 0.18 : p >= 0.985 ? 0.3 : clamp(0.42 + 0.58 * speed, 0, 1);
      k += (want - k) * (1 - Math.exp(-dt * (want > k ? 2.2 : 0.7)));
    },

    light(n) {
      if (!on) return;
      if (n === 1 && !letGo) letGo = charge(desk, ctx.currentTime + 0.006);
      play("light");
    },
    /* The run starts. Ends the build-up, whether or not the lights finished. */
    launch() {
      if (!on) return;
      if (letGo) letGo(ctx.currentTime);
      letGo = null;
      play("launch");
    },
    step(side, power) {
      if (!on || ctx.currentTime - lastFoot < 0.08) return;
      lastFoot = ctx.currentTime;
      play("step", { side, power });
    },
    gate(index) { play("gate", index); },
    blades(open) { play("blades", open); },
    finish() { play("finish"); },
    ui(kind) {
      if (!on) return;
      if (kind === "tick") {
        if (ctx.currentTime - lastTick < 0.07) return;
        lastTick = ctx.currentTime;
      }
      play("ui", kind);
    },

    setElectric(want) { electric = Boolean(want); },
    setLevels(patch) {
      Object.assign(lv, soundLevels({ ...lv, ...patch }));
      if (desk) setLevels(desk, lv);
    },

    // for tests and the mixer
    get stats() { return { state: ctx ? ctx.state : "none", voices: desk ? desk.live : 0, played: { ...played }, music: k, electric }; }
  };
}
