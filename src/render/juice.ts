/**
 * Original synthesized music and effects. Nothing here is a recording from
 * Drive or OpenBot. The motifs are written for Alien Talk.
 */
export interface Juice {
  unlock(): void;
  duck(on: boolean): void;
  tap(): void;
  correct(streak: number): void;
  wrong(): void;
  whoosh(): void;
  land(): void;
  step(): void;
  cheer(): void;
}

export function createJuice(): Juice {
  let ctx: AudioContext | null = null;
  let master: GainNode | null = null;
  let musicGain: GainNode | null = null;
  let sfxGain: GainNode | null = null;
  let music: AudioBufferSourceNode | null = null;
  let noise: AudioBuffer | null = null;

  function ensure(): AudioContext | null {
    if (ctx) return ctx;
    const AC = window.AudioContext || (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.9;
    master.connect(ctx.destination);
    sfxGain = ctx.createGain();
    sfxGain.gain.value = 0.8;
    sfxGain.connect(master);
    musicGain = ctx.createGain();
    musicGain.gain.value = 0;
    musicGain.connect(master);
    return ctx;
  }

  function tone(freq: number, dur: number, opts: { type?: OscillatorType; vol?: number; at?: number; slide?: number } = {}): void {
    if (!ctx || !sfxGain) return;
    const t = ctx.currentTime + (opts.at || 0);
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = opts.type || "triangle";
    osc.frequency.setValueAtTime(freq, t);
    if (opts.slide) osc.frequency.exponentialRampToValueAtTime(Math.max(48, freq + opts.slide), t + dur);
    const vol = opts.vol ?? 0.2;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.linearRampToValueAtTime(vol, t + 0.012);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(gain);
    gain.connect(sfxGain);
    osc.start(t);
    osc.stop(t + dur + 0.04);
  }

  function burst(vol: number, dur = 0.18, rate = 1): void {
    if (!ctx || !sfxGain || !noise) return;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    src.playbackRate.value = rate;
    const filter = ctx.createBiquadFilter();
    filter.type = "bandpass";
    filter.frequency.value = 420 * rate;
    filter.Q.value = 0.7;
    const gain = ctx.createGain();
    const t = ctx.currentTime;
    gain.gain.setValueAtTime(vol, t);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(filter);
    filter.connect(gain);
    gain.connect(sfxGain);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  function startMusic(): void {
    if (!ctx || !musicGain || music) return;
    const sr = ctx.sampleRate;
    const bpm = 112;
    const bars = 4;
    const dur = ((bars * 4) * 60) / bpm;
    const length = Math.floor(sr * dur);
    const buffer = ctx.createBuffer(1, length, sr);
    const data = buffer.getChannelData(0);
    const lead = [392, 494, 587, 494, 440, 587, 523, 392];
    lead.forEach((freq, i) => {
      const start = Math.floor((i / lead.length) * length);
      const n = Math.floor(sr * 0.28);
      for (let s = 0; s < n && start + s < length; s++) {
        const env = Math.exp(-s / (sr * 0.14));
        data[start + s] += Math.sin((2 * Math.PI * freq * s) / sr) * 0.16 * env;
        data[start + s] += Math.sin((4 * Math.PI * freq * s) / sr) * 0.035 * env;
      }
    });
    for (let i = 0; i < bars * 2; i++) {
      const freq = i % 2 === 0 ? 196 : 247;
      const start = Math.floor((i / (bars * 2)) * length);
      const n = Math.floor(sr * 0.34);
      for (let s = 0; s < n && start + s < length; s++) {
        const env = Math.exp(-s / (sr * 0.22));
        data[start + s] += Math.sin((2 * Math.PI * freq * s) / sr) * 0.09 * env;
      }
    }
    music = ctx.createBufferSource();
    music.buffer = buffer;
    music.loop = true;
    music.connect(musicGain);
    music.start();
    musicGain.gain.setTargetAtTime(0.2, ctx.currentTime, 0.6);
  }

  return {
    unlock() {
      const audio = ensure();
      if (!audio || !ctx) return;
      if (ctx.state === "suspended") void ctx.resume();
      if (!noise) {
        const n = Math.floor(ctx.sampleRate * 0.4);
        noise = ctx.createBuffer(1, n, ctx.sampleRate);
        const data = noise.getChannelData(0);
        let last = 0;
        for (let i = 0; i < n; i++) {
          last = (last + (Math.random() * 2 - 1) * 0.55) * 0.62;
          data[i] = last;
        }
      }
    },
    duck(on: boolean) {
      if (!ctx || !musicGain) return;
      musicGain.gain.setTargetAtTime(on ? 0.07 : 0.2, ctx.currentTime, 0.12);
    },
    tap() {
      /* Recorded effects live on the audio bus. These oscillators were the drone. */
    },
    correct(_streak: number) {
      /* Zoey's bark and the cheer clip play instead. */
    },
    wrong() {
      /* Zoey's whine plays instead. */
    },
    whoosh() {
      /* The swoosh clip plays from the round. */
    },
    land() {
      /* The hop clip plays from the round. */
    },
    step() {
      /* Silent on purpose. Simon used to call this every frame, which was the buzz while moving. */
    },
    cheer() {
      /* The cheer clip plays from the round. */
    },
  };
}
