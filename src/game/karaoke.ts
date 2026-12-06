/**
 * Karaoke screen for the letter chant and the ABC songs.
 * The song plays from a file. Lyric lines and backgrounds follow the timestamps.
 * Nothing on this screen is spoken with speech synthesis.
 */

export interface KaraokeWord {
  t0: number;
  t1: number;
  w: string;
}

export interface KaraokeLine {
  t0: number;
  t1: number;
  text: string;
  words: KaraokeWord[];
}

export interface KaraokeBg {
  t0: number;
  src: string;
}

export interface KaraokeTrack {
  audio: string;
  lines: KaraokeLine[];
  backgrounds: KaraokeBg[];
  title?: string;
}

export interface KaraokeFrame {
  line: number;
  word: number;
  background: string;
}

export const ABC_SONGS = ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10"] as const;

const BACKGROUNDS = [
  "assets/img/at_img_bg_clearing.png",
  "assets/img/at_img_bg_playground.png",
  "assets/img/at_img_bg_forest.png",
  "assets/img/at_img_bg_street.png",
];

/** Two ABC songs follow each letter group. */
export function songsForGroup(group: number): string[] {
  const index = Math.min(5, Math.max(1, group)) - 1;
  return [ABC_SONGS[index * 2], ABC_SONGS[index * 2 + 1]];
}

export function songId(value: string): string {
  const match = String(value || "").match(/(\d{1,2})/);
  if (!match) return "";
  const n = Number(match[1]);
  if (n < 1 || n > 10) return "";
  return String(n).padStart(2, "0");
}

/** Turn a pack path or file name into a URL the page can load. */
export function resolveMedia(src: string, base: string): string {
  const raw = String(src || "").trim();
  if (!raw) return "";
  if (/^https?:\/\//i.test(raw)) return raw;
  const root = base.endsWith("/") ? base : `${base}/`;
  let clean = raw.replace(/^\/+/, "");
  if (clean.startsWith("public/")) clean = clean.slice("public/".length);
  if (clean.startsWith("game-assets/")) clean = clean.slice("game-assets/".length);
  if (clean.startsWith("assets/")) return root + clean;
  return `${root}assets/${clean}`;
}

export function parseTrack(data: unknown, fallbackAudio: string): KaraokeTrack | null {
  if (!data || typeof data !== "object") return null;
  const row = data as { audio?: unknown; lines?: unknown; backgrounds?: unknown; title?: unknown };
  if (!Array.isArray(row.lines) || row.lines.length === 0) return null;
  const lines: KaraokeLine[] = [];
  for (const item of row.lines) {
    if (!item || typeof item !== "object") continue;
    const line = item as { t0?: unknown; t1?: unknown; text?: unknown; words?: unknown };
    const words: KaraokeWord[] = [];
    if (Array.isArray(line.words)) {
      for (const word of line.words) {
        if (!word || typeof word !== "object") continue;
        const token = word as { t0?: unknown; t1?: unknown; w?: unknown };
        const w = String(token.w ?? "").trim();
        if (!w) continue;
        words.push({ t0: Number(token.t0) || 0, t1: Number(token.t1) || 0, w });
      }
    }
    const text = String(line.text ?? words.map((word) => word.w).join(" "));
    lines.push({ t0: Number(line.t0) || 0, t1: Number(line.t1) || 0, text, words });
  }
  if (!lines.length) return null;
  const backgrounds: KaraokeBg[] = [];
  if (Array.isArray(row.backgrounds)) {
    for (const item of row.backgrounds) {
      if (!item || typeof item !== "object") continue;
      const bg = item as { t0?: unknown; src?: unknown };
      const src = String(bg.src ?? "").trim();
      if (!src) continue;
      backgrounds.push({ t0: Number(bg.t0) || 0, src });
    }
  }
  return {
    audio: String(row.audio || fallbackAudio),
    lines,
    backgrounds,
    title: row.title ? String(row.title) : undefined,
  };
}

/** Which line, word, and background are current at this time. */
export function frameAt(track: KaraokeTrack, time: number): KaraokeFrame {
  let background = track.backgrounds[0]?.src || "";
  for (const bg of track.backgrounds) {
    if (time >= bg.t0) background = bg.src;
  }
  let line = 0;
  for (let i = 0; i < track.lines.length; i++) {
    if (time >= track.lines[i].t0) line = i;
  }
  const words = track.lines[line]?.words || [];
  let word = -1;
  for (let i = 0; i < words.length; i++) {
    if (time >= words[i].t0) word = i;
    if (time >= words[i].t0 && time < words[i].t1) {
      word = i;
      break;
    }
  }
  return { line, word, background };
}

export function trackEnd(track: KaraokeTrack): number {
  let end = 0;
  for (const line of track.lines) end = Math.max(end, line.t1);
  return end > 0 ? end : 4;
}

/** Used when the pack has not published this letter's karaoke file yet. */
export function stubLetter(letter: string): KaraokeTrack {
  const token = letter.toLowerCase();
  const beats = [token, token, token, token, `${token}${token}`, token];
  return stubTrack(`audio/chants/chant6_${token}.mp3`, beats, token.toUpperCase());
}

export function stubSong(id: string): KaraokeTrack {
  const n = songId(id) || "01";
  const sets = [
    ["A", "B", "C", "D"],
    ["E", "F", "G"],
    ["H", "I", "J", "K"],
    ["L", "M", "N", "O", "P"],
    ["Q", "R", "S"],
    ["T", "U", "V"],
    ["W", "X", "Y", "Z"],
    ["a", "b", "c", "d", "e"],
    ["f", "g", "h", "i", "j"],
    ["k", "l", "m", "n", "o", "p"],
  ];
  const words = sets[Number(n) - 1] || sets[0];
  return stubTrack(`audio/songs/abc_${n}.mp3`, words, `ABC ${n}`);
}

function stubTrack(audio: string, words: string[], title: string): KaraokeTrack {
  const step = 0.55;
  const lineWords = words.map((w, i) => ({ t0: i * step, t1: (i + 1) * step - 0.05, w }));
  const firstEnd = lineWords[lineWords.length - 1]?.t1 || 1;
  const second = lineWords.map((word) => ({ ...word, t0: word.t0 + firstEnd + 0.3, t1: word.t1 + firstEnd + 0.3 }));
  const end = second[second.length - 1]?.t1 || 2;
  return {
    audio,
    title,
    lines: [
      { t0: 0, t1: firstEnd, text: words.join(" "), words: lineWords },
      { t0: firstEnd + 0.3, t1: end, text: words.join(" "), words: second },
    ],
    backgrounds: BACKGROUNDS.map((src, i) => ({ t0: i * 1.2, src })),
  };
}

export async function loadLetterChant(letter: string, base = import.meta.env.BASE_URL || "/"): Promise<KaraokeTrack> {
  const name = letter.toLowerCase();
  const fallback = `audio/chants/chant6_${name}.mp3`;
  const loaded = await fetchTrack(`${base}assets/karaoke/${name}.json`, fallback);
  return loaded || stubLetter(name);
}

export async function loadAbcSong(id: string, base = import.meta.env.BASE_URL || "/"): Promise<KaraokeTrack> {
  const name = songId(id) || "01";
  const fallback = `audio/songs/abc_${name}.mp3`;
  const loaded = await fetchTrack(`${base}assets/karaoke/songs/${name}.json`, fallback);
  return loaded || stubSong(name);
}

async function fetchTrack(url: string, fallbackAudio: string): Promise<KaraokeTrack | null> {
  try {
    const res = await fetch(url);
    if (!res.ok) return null;
    return parseTrack(await res.json(), fallbackAudio);
  } catch {
    return null;
  }
}

export interface KaraokeScreen {
  play(track: KaraokeTrack, base?: string): Promise<"ended" | "skipped">;
  skip(): void;
  close(): void;
  readonly open: boolean;
}

let screen: KaraokeScreen | null = null;

export function karaokeScreen(): KaraokeScreen {
  if (!screen) screen = createKaraokeScreen();
  return screen;
}

export function closeKaraoke(): void {
  screen?.close();
}

function createKaraokeScreen(): KaraokeScreen {
  const root = document.createElement("div");
  root.id = "karaoke";
  root.hidden = true;
  const lines = document.createElement("div");
  lines.className = "karaoke-lines";
  root.appendChild(lines);
  document.body.appendChild(root);

  const audio = document.createElement("audio");
  audio.id = "karaoke-audio";
  audio.preload = "auto";
  root.appendChild(audio);

  let playing: Promise<"ended" | "skipped"> | null = null;
  let stop: ((how: "ended" | "skipped") => void) | null = null;
  let frame = 0;

  root.addEventListener("pointerdown", () => {
    if (root.hidden) return;
    skip();
  });

  function skip(): void {
    stop?.("skipped");
  }

  function close(): void {
    stop?.("skipped");
    audio.pause();
    audio.removeAttribute("src");
    root.hidden = true;
    lines.replaceChildren();
  }

  function play(track: KaraokeTrack, base = import.meta.env.BASE_URL || "/"): Promise<"ended" | "skipped"> {
    stop?.("skipped");
    const job = new Promise<"ended" | "skipped">((resolve) => {
      let settled = false;
      const finish = (how: "ended" | "skipped") => {
        if (settled) return;
        settled = true;
        cancelAnimationFrame(frame);
        audio.pause();
        if (stop === finish) stop = null;
        if (how === "ended") root.hidden = true;
        resolve(how);
      };
      stop = finish;
      root.hidden = false;
      root.dataset.karaoke = track.title || "chant";
      const end = trackEnd(track);
      const started = performance.now();
      let heard = false;
      const src = resolveMedia(track.audio, base);
      audio.src = src;
      const clock = () => (heard && Number.isFinite(audio.currentTime) ? audio.currentTime : (performance.now() - started) / 1000);
      const paint = () => {
        if (settled) return;
        const time = clock();
        render(lines, track, time, base);
        if (time >= end || (heard && audio.ended)) {
          finish("ended");
          return;
        }
        frame = requestAnimationFrame(paint);
      };
      audio.onplaying = () => {
        heard = true;
      };
      audio.onerror = () => {
        heard = false;
      };
      void audio.play().catch(() => {
        heard = false;
      });
      paint();
    });
    playing = job;
    void playing;
    return job;
  }

  return {
    play,
    skip,
    close,
    get open() {
      return !root.hidden;
    },
  };
}

function render(host: HTMLElement, track: KaraokeTrack, time: number, base: string): void {
  const frame = frameAt(track, time);
  const bg = resolveMedia(frame.background, base);
  const root = host.parentElement;
  if (root && bg && root.dataset.bg !== bg) {
    root.dataset.bg = bg;
    root.style.backgroundImage = `linear-gradient(rgba(22,48,58,.28), rgba(22,48,58,.45)), url("${bg}")`;
  }
  const shown = [frame.line - 1, frame.line, frame.line + 1].filter((index) => index >= 0 && index < track.lines.length);
  const key = `${shown.join(".")}:${frame.word}`;
  if (host.dataset.key === key) return;
  host.dataset.key = key;
  host.replaceChildren();
  for (const index of shown) {
    const line = track.lines[index];
    const row = document.createElement("p");
    row.className = index === frame.line ? "karaoke-line on" : "karaoke-line";
    line.words.forEach((word, i) => {
      const span = document.createElement("span");
      span.className = "karaoke-word";
      if (index === frame.line && i === frame.word) span.classList.add("now");
      else if (index < frame.line || (index === frame.line && i < frame.word)) span.classList.add("sung");
      span.textContent = word.w;
      row.appendChild(span);
      row.appendChild(document.createTextNode(" "));
    });
    host.appendChild(row);
  }
}
