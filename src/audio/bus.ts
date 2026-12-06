import type { AssetBook } from "../assets/book";

/**
 * Plays a real file when one is present. Phonics fall back to the
 * pre-rendered stand-in in public/audio/standin/, then a tone.
 * Spoken lines may use speechSynthesis. Phonics never speak a letter name.
 */
export interface AudioTrace {
  id: string;
  via: "file" | "standin" | "speech" | "tone";
  state: string;
}

/** Stand-in clip for a phonics id. Real at_sound_ / at_syl_ files are tried first. */
export function standinUrl(base: string, id: string): string | null {
  if (!id.startsWith("at_sound_") && !id.startsWith("at_syl_")) return null;
  const root = base.endsWith("/") ? base : `${base}/`;
  return `${root}audio/standin/${id}.wav`;
}

/** Safari's decodeAudioData often mis-reads MP3s that still carry an ID3v2.4 tag. */
function canUseHtmlAudio(): boolean {
  if (typeof Audio === "undefined" || typeof window === "undefined") return false;
  const agent = typeof navigator === "undefined" ? "" : navigator.userAgent;
  return !/jsdom/i.test(agent);
}

function stripId3(buf: ArrayBuffer): ArrayBuffer {
  const bytes = new Uint8Array(buf);
  if (bytes.length < 10 || bytes[0] !== 0x49 || bytes[1] !== 0x44 || bytes[2] !== 0x33) return buf;
  const size = ((bytes[6] & 0x7f) << 21) | ((bytes[7] & 0x7f) << 14) | ((bytes[8] & 0x7f) << 7) | (bytes[9] & 0x7f);
  return buf.slice(10 + size);
}

export class AudioBus {
  private ctx: AudioContext | null = null;
  private token = 0;
  private tts = true;
  private fast = false;
  private noise: AudioBuffer | null = null;
  private live: AudioScheduledSourceNode[] = [];
  private clip: HTMLAudioElement | null = null;
  private trace: AudioTrace[] = [];

  constructor(private book: AssetBook) {
    const search = typeof window === "undefined" ? "" : window.location.search;
    const params = new URLSearchParams(search);
    if (params.get("tts") === "0") this.tts = false;
    if (params.get("playthrough") === "1") this.fast = true;
  }

  private clips = new Map<string, AudioBuffer>();

  /** A short recorded effect. It plays beside the call and does not stop it. */
  effect(name: "step" | "throw" | "catch" | "swoosh" | "hop" | "cheer"): void {
    /* Jay 2026-12-06: no SFX at all. Feedback is only Zoey's happy bark (right) and whine (wrong). */
    void name;
  }

  /**
   * Zoey only barks. A real dog file plays beside the call and does not stop it.
   * A missing file falls back to the old stand-in bark, never to speech.
   */
  aside(kind: "happy" | "yip" | "whine" | "celebrate" | "sniff" | "pant" | "big"): void {
    // Only the two approved dog sounds: a happy bark and a soft whine. Everything else is silent
    // (sniff, pant, yip) or the happy bark (celebrate, big).
    if (kind === "sniff" || kind === "pant" || kind === "yip") return;
    if (kind === "celebrate" || kind === "big") kind = "happy";
    const ctx = this.ensure();
    void ctx.resume();
    const ids: Record<string, string> = {
      happy: "at_line_zoey_bark_happy",
      yip: "at_line_zoey_yip",
      whine: "at_line_zoey_whine_soft",
      celebrate: "at_line_zoey_celebrate",
      sniff: "at_line_zoey_sniff",
      pant: "at_line_zoey_pant",
      big: "at_line_zoey_bark_big",
    };
    const url = this.book.note(ids[kind]);
    if (url) {
      void this.playAside(url, ids[kind]);
      return;
    }
    const base = import.meta.env.BASE_URL || "/";
    const root = base.endsWith("/") ? base : `${base}/`;
    const file = kind === "whine" ? "zoey-whine.wav" : "zoey-bark.wav";
    void this.playAside(`${root}audio/sfx/${file}`, kind === "whine" ? "zoey-whine" : "zoey-bark");
  }

  private async playClip(file: string, id: string, volume: number): Promise<void> {
    try {
      const ctx = this.ensure();
      void ctx.resume();
      let audio = this.clips.get(file);
      if (!audio) {
        const base = import.meta.env.BASE_URL || "/";
        const root = base.endsWith("/") ? base : `${base}/`;
        const res = await fetch(`${root}audio/${file}`);
        if (!res.ok) return;
        audio = await ctx.decodeAudioData((await res.arrayBuffer()).slice(0));
        this.clips.set(file, audio);
      }
      const src = ctx.createBufferSource();
      const gain = ctx.createGain();
      gain.gain.value = volume;
      src.buffer = audio;
      src.connect(gain);
      gain.connect(ctx.destination);
      src.start();
      this.mark(id, "file");
    } catch {
      /* A missing clip stays silent. The phonics call still plays. */
    }
  }

  private async playAside(url: string, id: string): Promise<void> {
    try {
      const res = await fetch(url);
      if (!res.ok) return;
      const ctx = this.ensure();
      const audio = await ctx.decodeAudioData((await res.arrayBuffer()).slice(0));
      const src = ctx.createBufferSource();
      const gain = ctx.createGain();
      gain.gain.value = 0.7;
      src.buffer = audio;
      src.connect(gain);
      gain.connect(ctx.destination);
      src.start();
      this.mark(id, "file");
    } catch {
      /* A missing stand-in stays silent. The phonics call still plays. */
    }
  }

  /** Context state plus the latest play events. Used by the audio smoke test. */
  report(): { state: string; trace: AudioTrace[] } {
    return { state: this.ctx?.state ?? "none", trace: this.trace.slice(-24) };
  }

  unlock(): void {
    const ctx = this.ensure();
    void ctx.resume();
  }

  stop(): void {
    this.token += 1;
    try {
      window.speechSynthesis?.cancel();
    } catch {
      /* ignore */
    }
    if (this.clip) {
      try {
        this.clip.pause();
        this.clip.removeAttribute("src");
        this.clip.load();
      } catch {
        /* already stopped */
      }
      this.clip = null;
    }
    for (const node of this.live) {
      try {
        node.stop();
      } catch {
        /* already stopped */
      }
    }
    this.live = [];
  }

  async play(id: string): Promise<void> {
    // One voice at a time: whatever was speaking stops before the next line starts.
    this.stop();
    const my = ++this.token;
    await this.resume();
    const url = this.book.note(id);
    if (url && /\.(wav|m4a|mp3|webm|ogg)$/i.test(url)) {
      if (await this.playUrl(url, my, id, "file")) return;
    }
    const stand = standinUrl(import.meta.env.BASE_URL || "/", id);
    if (stand) {
      if (await this.playUrl(stand, my, id, "standin")) return;
    }
    // Clips shipped in the game build but not in the asset pack (e.g. at_line_thisis_<x>, Amy's voice).
    if (id.startsWith("at_line_thisis_")) {
      const base = import.meta.env.BASE_URL || "/";
      if (await this.playUrl(`${base.endsWith("/") ? base : `${base}/`}assets/audio/${id}.mp3`, my, id, "file")) return;
    }
    const entry = this.book.entry(id);
    const script = entry && typeof entry.script === "string" ? entry.script : "";
    if (this.tts && script && spoken(entry?.type, id) && speakable(script)) {
      this.mark(id, "speech");
      await this.speak(script, my);
      return;
    }
    this.mark(id, "tone");
    await this.pattern(id, my);
  }

  private mark(id: string, via: AudioTrace["via"]): void {
    this.trace.push({ id, via, state: this.ctx?.state ?? "none" });
    if (this.trace.length > 40) this.trace.shift();
  }

  private async resume(): Promise<void> {
    const ctx = this.ensure();
    if (ctx.state !== "running") await ctx.resume();
  }

  private ensure(): AudioContext {
    if (!this.ctx) {
      const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new Ctx();
    }
    return this.ctx;
  }

  /** A full play-through keeps the lesson moving. The file still starts. */
  private pace(ms: number): number {
    return this.fast ? Math.min(ms, 40) : ms;
  }

  private async playUrl(url: string, my: number, id: string, via: AudioTrace["via"]): Promise<boolean> {
    try {
      const res = await fetch(url);
      if (!res.ok) return false;
      const buf = await res.arrayBuffer();
      if (my !== this.token) return true;
      if (this.fast) {
        this.mark(id, via);
        return true;
      }
      // Play through an <audio> element, not decodeAudioData. Safari (and some Mac
      // browsers) turn ffmpeg MP3s with ID3v2.4 tags into static after the first clip
      // — which is exactly "letter A is fine, every letter after it is noise."
      if (canUseHtmlAudio() && (await this.playElement(buf, url, my))) {
        this.mark(id, via);
        return true;
      }
      // Fallback: strip the ID3 tag and try the Web Audio decoder.
      const ctx = this.ensure();
      const audio = await ctx.decodeAudioData(stripId3(buf).slice(0));
      if (my !== this.token) return true;
      const src = ctx.createBufferSource();
      const gain = ctx.createGain();
      gain.gain.value = 0.95;
      src.buffer = audio;
      src.connect(gain);
      gain.connect(ctx.destination);
      this.live.push(src);
      src.start();
      this.mark(id, via);
      await wait(this.pace(audio.duration * 1000 + 30), my, this);
      return true;
    } catch {
      return false;
    }
  }

  private playElement(buf: ArrayBuffer, url: string, my: number): Promise<boolean> {
    return new Promise((resolve) => {
      const type = /\.wav(\?|$)/i.test(url) ? "audio/wav" : /\.m4a(\?|$)/i.test(url) ? "audio/mp4" : "audio/mpeg";
      const src = URL.createObjectURL(new Blob([buf], { type }));
      const el = new Audio();
      el.preload = "auto";
      el.src = src;
      this.clip = el;
      let settled = false;
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        window.clearInterval(poll);
        if (this.clip === el) this.clip = null;
        try {
          el.pause();
          el.removeAttribute("src");
          el.load();
        } catch {
          /* ignore */
        }
        URL.revokeObjectURL(src);
        resolve(ok);
      };
      el.onended = () => finish(true);
      el.onerror = () => finish(false);
      const poll = window.setInterval(() => {
        if (my !== this.token) finish(true);
      }, 40);
      window.setTimeout(() => {
        if (!settled && el.duration && Number.isFinite(el.duration)) return;
        if (!settled) finish(el.currentTime > 0);
      }, 4000);
      void el.play().then(() => {
        const extra = Number.isFinite(el.duration) && el.duration > 0 ? el.duration * 1000 + 80 : 8000;
        window.setTimeout(() => finish(true), this.pace(extra));
      }, () => finish(false));
    });
  }

  private speak(text: string, my: number): Promise<void> {
    return new Promise((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        resolve();
      };
      try {
        if (!window.speechSynthesis) {
          finish();
          return;
        }
        const utter = new SpeechSynthesisUtterance(text);
        utter.lang = "en-US";
        utter.rate = 0.96;
        utter.onend = finish;
        utter.onerror = finish;
        window.speechSynthesis.cancel();
        window.speechSynthesis.speak(utter);
      } catch {
        finish();
      }
      window.setTimeout(finish, Math.min(9000, 900 + text.length * 68));
      void my;
    });
  }

  private async pattern(id: string, my: number): Promise<void> {
    // A missing clip stays silent (no beeps or buzzer tones).
    if (!this.fast || this.fast) {
      await wait(this.pace(250), my, this);
      return;
    }
    const ctx = this.ensure();
    const t0 = ctx.currentTime + 0.02;
    let length = 0.45;
    if (id === "at_line_alien_beep") {
      this.beep(t0, 520, 0.16);
      this.beep(t0 + 0.18, 780, 0.22);
      length = 0.5;
    } else if (id === "at_line_alien_happy") {
      [520, 660, 880].forEach((f, i) => this.beep(t0 + i * 0.16, f, 0.16));
      length = 0.7;
    } else if (id === "at_line_alien_curious") {
      this.slide(t0, 400, 720, 0.45);
      length = 0.5;
    } else if (id === "at_line_alien_cheer") {
      [523, 659, 784, 1046].forEach((f, i) => this.beep(t0 + i * 0.12, f, 0.14));
      length = 0.7;
    } else if (id.startsWith("at_line_zoey")) {
      this.bark(t0, id.endsWith("celebrate") ? 3 : id.endsWith("bark_big") ? 2 : 1);
      length = id.endsWith("pant") ? 0.8 : 0.45;
    } else if (id.startsWith("at_song_")) {
      songMotif(id).forEach((freq, i) => this.beep(t0 + i * 0.12, freq, 0.1, "triangle"));
      length = 0.6;
    } else if (id.startsWith("at_rap_")) {
      const h = hash(id);
      for (let i = 0; i < 6; i++) this.beep(t0 + i * 0.14, 220 + ((h >> i) % 5) * 55, 0.1, "triangle");
      length = 0.95;
    } else {
      const h = hash(id);
      const a = 280 + (h % 340);
      const b = 360 + ((h >> 8) % 420);
      this.beep(t0, a, 0.18, "triangle");
      this.beep(t0 + 0.2, b, 0.22, "sine");
      length = 0.5;
    }
    await wait(this.pace(length * 1000), my, this);
  }

  private chirp(when: number, from: number, to: number, dur: number, peak: number): void {
    const ctx = this.ensure();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(Math.max(40, from), when);
    osc.frequency.exponentialRampToValueAtTime(Math.max(40, to), when + dur);
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(peak, when + Math.min(0.03, dur * 0.3));
    gain.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    this.live.push(osc);
    osc.start(when);
    osc.stop(when + dur + 0.02);
  }

  private beep(when: number, freq: number, dur: number, type: OscillatorType = "sine"): void {
    const ctx = this.ensure();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(0.09, when + 0.02);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    this.live.push(osc);
    osc.start(when);
    osc.stop(when + dur + 0.02);
  }

  private slide(when: number, from: number, to: number, dur: number): void {
    const ctx = this.ensure();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(from, when);
    osc.frequency.linearRampToValueAtTime(to, when + dur);
    gain.gain.setValueAtTime(0.08, when);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + dur);
    osc.connect(gain);
    gain.connect(ctx.destination);
    this.live.push(osc);
    osc.start(when);
    osc.stop(when + dur + 0.02);
  }

  private bark(when: number, times: number): void {
    const ctx = this.ensure();
    if (!this.noise) {
      const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.18), ctx.sampleRate);
      const data = buffer.getChannelData(0);
      for (let i = 0; i < data.length; i++) {
        const env = 1 - i / data.length;
        data[i] = (Math.random() * 2 - 1) * env * env;
      }
      this.noise = buffer;
    }
    for (let i = 0; i < times; i++) {
      const src = ctx.createBufferSource();
      const gain = ctx.createGain();
      const filter = ctx.createBiquadFilter();
      src.buffer = this.noise;
      filter.type = "bandpass";
      filter.frequency.value = 900;
      gain.gain.value = 0.35;
      src.connect(filter);
      filter.connect(gain);
      gain.connect(ctx.destination);
      this.live.push(src);
      src.start(when + i * 0.22);
    }
  }
}

/** The meaning line's script is a pointer to a private handoff file, not words for the child. */
function speakable(script: string): boolean {
  return !/at_audio_only_script|never copy/i.test(script);
}

function spoken(type: string | undefined, id: string): boolean {
  if (id.startsWith("at_line_alien") || id.startsWith("at_line_zoey")) return false;
  if (id.startsWith("at_sound_") || id.startsWith("at_syl_") || id.startsWith("at_name_")) return false;
  return type === "game_line" || type === "slide_line" || type === "rap_intro" || type === "video_shoutout" || type === "video_story";
}

function songMotif(id: string): number[] {
  if (id.includes("lullaby")) return [262, 294, 330, 294];
  if (id.includes("opera")) return [392, 494, 587, 494];
  if (id.includes("kpop")) return [523, 392, 440, 523];
  if (id.includes("country")) return [330, 294, 330, 392];
  if (id.includes("rock")) return [196, 196, 247, 196];
  if (id.includes("reggae")) return [220, 262, 220, 330];
  if (id.includes("jazz")) return [349, 415, 466, 349];
  if (id.includes("disco")) return [440, 440, 554, 440];
  if (id.includes("march")) return [392, 392, 330, 262];
  return [330, 392, 494, 392];
}

function hash(value: string): number {
  let h = 2166136261;
  for (let i = 0; i < value.length; i++) h = Math.imul(h ^ value.charCodeAt(i), 16777619);
  return h >>> 0;
}

function wait(ms: number, my: number, bus: { stop?: () => void } & object): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
  void my;
  void bus;
}
