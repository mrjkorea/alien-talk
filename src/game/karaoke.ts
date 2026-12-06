/**
 * Karaoke for the letter chant and the ten ABC songs.
 * Three stages only: Listen, Tap, Practice. There is no quiz.
 * Estimated word times light the whole line. Measured times light one word.
 * Letter-card pictures are never used as backdrops.
 */

import { t } from "../i18n";

export interface KaraokeWord {
  t0: number;
  t1: number;
  w: string;
  pic?: string;
}

export interface KaraokeLine {
  t0: number;
  t1: number;
  text: string;
  words: KaraokeWord[];
  pic?: string;
  /** "measured" may highlight one word. Anything else highlights the whole line. */
  timing: string;
}

export interface KaraokeTrack {
  id?: string;
  kind?: string;
  letter?: string;
  audio: string;
  duration?: number;
  title?: string;
  picBase?: string;
  picExt?: string;
  lines: KaraokeLine[];
}

export interface KaraokeFrame {
  line: number;
  /** -1 means every word in the line is the highlight. */
  word: number;
  background: string;
}

export const ABC_SONGS = ["01", "02", "03", "04", "05", "06", "07", "08", "09", "10"] as const;

export const SONG_LABELS = ["Country", "Pop", "Rock", "Reggae", "Hiphop", "Disco", "Jazz", "Blues", "Metal", "Lullaby"] as const;

const GAME_BACKGROUNDS = [
  "assets/img/at_img_bg_clearing.png",
  "assets/img/at_img_bg_playground.png",
  "assets/img/at_img_bg_forest.png",
  "assets/img/at_img_bg_street.png",
];

type StageName = "listen" | "tap" | "practice";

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

/** `Apple,` becomes `apple`, the file name under audio/words/. */
export function wordFile(word: string): string {
  const name = String(word || "")
    .toLowerCase()
    .replace(/[^a-z0-9']/g, "");
  return name ? `audio/words/${name}.mp3` : "";
}

export function letterOf(line: KaraokeLine, track: KaraokeTrack): string {
  const first = line.words[0]?.w || "";
  if (/^[A-Za-z]$/.test(first)) return first.toLowerCase();
  const pic = line.pic || "";
  const marked = pic.match(/_([A-Za-z])$/);
  if (marked) return marked[1].toLowerCase();
  return (track.letter || "a").toLowerCase();
}

export function isLetterCard(src: string): boolean {
  return /letter_cards/i.test(src) || /^[a-z]+_[A-Z]$/.test(src);
}

function picturePath(track: KaraokeTrack, pic: string): string {
  if (/^https?:/i.test(pic) || pic.includes("/")) return pic;
  return `${track.picBase || ""}${pic}${track.picExt || ""}`;
}

/** A line picture, or the letter's first slideshow still when the pack only has a letter card. */
export function backdropFor(track: KaraokeTrack, line: KaraokeLine | undefined, word?: KaraokeWord): string {
  const wordPic = word?.pic ? picturePath(track, word.pic) : "";
  if (wordPic && !isLetterCard(wordPic)) return wordPic;
  const linePic = line?.pic ? picturePath(track, line.pic) : "";
  const base = track.picBase || "";
  if (linePic && !isLetterCard(linePic) && !isLetterCard(base)) return linePic;
  // Jay 2026-12-06: never a wrong object. No matching object picture means a neutral scene.
  return NEUTRAL_BACKGROUND;
}

/** Plain scene (no object, no letter) for any word without a matching picture. */
export const NEUTRAL_BACKGROUND = "assets/img/at_img_bg_clearing.png";
const PICTURE_LEAD = 0.15;

/** The picture of the most recent word (by start time) that carries one, up to `time`. */
function firstPicture(track: KaraokeTrack): string {
  for (const line of track.lines) for (const word of line.words) if (word.pic) return picturePath(track, word.pic);
  return "";
}

function lastPicture(track: KaraokeTrack, time: number): string {
  let best = "";
  let bestT = -1;
  for (const line of track.lines) {
    if (line.t0 > time) break;
    for (const word of line.words) {
      if (word.pic && word.t0 <= time && word.t0 >= bestT) {
        best = word.pic;
        bestT = word.t0;
      }
    }
  }
  return best ? picturePath(track, best) : "";
}

/** Lines that repeat the same words are one tap target. */
export function distinctLines(track: KaraokeTrack): KaraokeLine[] {
  const out: KaraokeLine[] = [];
  const seen = new Set<string>();
  for (const line of track.lines) {
    const key = line.words.map((word) => word.w.toLowerCase()).join("\0");
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(line);
  }
  return out;
}

/** The sung slice of a line, held inside the gap before the next line. */
export function sliceOf(line: KaraokeLine, next?: KaraokeLine): { start: number; end: number } {
  const start = Math.max(0, line.t0 - 0.05);
  let end = line.t1 + 0.35;
  if (next) end = Math.min(end, next.t0 - 0.04);
  if (end < start + 0.05) end = Math.max(start + 0.05, line.t1);
  return { start, end };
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
  const row = data as {
    id?: unknown;
    kind?: unknown;
    letter?: unknown;
    audio?: unknown;
    duration?: unknown;
    title?: unknown;
    picBase?: unknown;
    picExt?: unknown;
    lines?: unknown;
  };
  if (!Array.isArray(row.lines) || row.lines.length === 0) return null;
  const lines: KaraokeLine[] = [];
  for (const item of row.lines) {
    if (!item || typeof item !== "object") continue;
    const line = item as {
      t0?: unknown;
      t1?: unknown;
      start?: unknown;
      end?: unknown;
      text?: unknown;
      pic?: unknown;
      timing?: unknown;
      words?: unknown;
    };
    const words: KaraokeWord[] = [];
    if (Array.isArray(line.words)) {
      for (const word of line.words) {
        if (!word || typeof word !== "object") continue;
        const token = word as { t0?: unknown; t1?: unknown; start?: unknown; end?: unknown; w?: unknown; t?: unknown; pic?: unknown };
        const w = String(token.w ?? token.t ?? "").trim();
        if (!w) continue;
        words.push({
          t0: Number(token.t0 ?? token.start) || 0,
          t1: Number(token.t1 ?? token.end) || 0,
          w,
          pic: token.pic ? String(token.pic) : undefined,
        });
      }
    }
    const text = String(line.text ?? words.map((word) => word.w).join(" "));
    // A line spans its words exactly, so a word can never fall outside its own line.
    const w0 = words.length ? Math.min(...words.map((word) => word.t0)) : NaN;
    const w1 = words.length ? Math.max(...words.map((word) => word.t1)) : NaN;
    lines.push({
      t0: Number.isFinite(w0) ? w0 : Number(line.t0 ?? line.start) || 0,
      t1: Number.isFinite(w1) ? w1 : Number(line.t1 ?? line.end) || 0,
      text,
      words,
      pic: line.pic ? String(line.pic) : undefined,
      timing: String(line.timing || "estimated"),
    });
  }
  if (!lines.length) return null;
  return {
    id: row.id ? String(row.id) : undefined,
    kind: row.kind ? String(row.kind) : undefined,
    letter: row.letter ? String(row.letter) : undefined,
    audio: String(row.audio || fallbackAudio),
    duration: Number(row.duration) || undefined,
    title: row.title ? String(row.title) : undefined,
    picBase: row.picBase ? String(row.picBase) : undefined,
    picExt: row.picExt ? String(row.picExt) : undefined,
    lines,
  };
}

function wordLevel(line: KaraokeLine | undefined): boolean {
  return line?.timing === "measured";
}

/** Which line and word are current. Estimated lines report word -1, the whole line. */
export function frameAt(track: KaraokeTrack, time: number): KaraokeFrame {
  let line = 0;
  for (let i = 0; i < track.lines.length; i++) {
    if (time >= track.lines[i].t0) line = i;
  }
  const row = track.lines[line];
  // A line stays lit until the next line starts (short rests never blank the words), at most 1.2 s past its end.
  const nextT0 = track.lines[line + 1]?.t0 ?? Infinity;
  const inside = !!row && time >= row.t0 && time < Math.min(nextT0, row.t1 + 1.2);
  // The picture switches on the object word's onset (a 0.15 s lead hides the image swap) and holds until the next one.
  // Chants open on their first object picture (never a blank scene while the intro plays).
  const shown = lastPicture(track, time + PICTURE_LEAD) || (track.letter ? firstPicture(track) : "");
  const usesWordPics = track.lines.some((item) => item.words.some((word) => !!word.pic));
  const bg = shown && !isLetterCard(shown) ? shown : usesWordPics ? NEUTRAL_BACKGROUND : backdropFor(track, row);
  if (!row || !inside) return { line, word: -2, background: bg };
  if (!wordLevel(row)) return { line, word: -1, background: bg };
  // The last word that has started stays lit until the next word's onset.
  let word = -2;
  for (let i = 0; i < row.words.length; i++) {
    if (time >= row.words[i].t0) word = i;
  }
  return { line, word, background: bg };
}

export function trackEnd(track: KaraokeTrack): number {
  let end = track.duration || 0;
  for (const line of track.lines) end = Math.max(end, line.t1);
  return end > 0 ? end : 4;
}

/** Used when the pack has not published this letter's karaoke file yet. */
export function stubLetter(letter: string): KaraokeTrack {
  const token = letter.toLowerCase();
  return stubTrack(`audio/chants/chant6_${token.toUpperCase()}.mp3`, [token, token, token, token, token], token.toUpperCase(), token);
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

function stubTrack(audio: string, words: string[], title: string, letter?: string): KaraokeTrack {
  const step = 0.55;
  const lineWords = words.map((w, i) => ({ t0: i * step, t1: (i + 1) * step - 0.05, w }));
  const firstEnd = lineWords[lineWords.length - 1]?.t1 || 1;
  return {
    audio,
    title,
    letter,
    lines: [{ t0: 0, t1: firstEnd, text: words.join(" "), words: lineWords, timing: "estimated" }],
  };
}

export async function loadLetterChant(letter: string, base = import.meta.env.BASE_URL || "/"): Promise<KaraokeTrack> {
  const name = letter.toLowerCase();
  const fallback = `audio/chants/chant6_${name.toUpperCase()}.mp3`;
  const loaded = await fetchTrack(`${base}assets/karaoke/${name}.json`, fallback);
  return loaded || stubLetter(name);
}

export async function loadAbcSong(id: string, base = import.meta.env.BASE_URL || "/"): Promise<KaraokeTrack> {
  const name = songId(id) || "01";
  const fallback = `audio/songs/${name}.mp3`;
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

function marksKey(id: string): string {
  return `at-karaoke:${id || "track"}`;
}

function readMarks(id: string): Record<StageName, boolean> {
  const blank = { listen: false, tap: false, practice: false };
  try {
    const raw = localStorage.getItem(marksKey(id));
    if (!raw) return blank;
    const data = JSON.parse(raw) as Partial<Record<StageName, boolean>>;
    return { listen: !!data.listen, tap: !!data.tap, practice: !!data.practice };
  } catch {
    return blank;
  }
}

function writeMark(id: string, stage: StageName): void {
  const marks = readMarks(id);
  marks[stage] = true;
  try {
    localStorage.setItem(marksKey(id), JSON.stringify(marks));
  } catch {
    /* private mode keeps the mark for this page only */
  }
}

function createKaraokeScreen(): KaraokeScreen {
  const root = document.createElement("div");
  root.id = "karaoke";
  root.hidden = true;
  const stages = document.createElement("div");
  stages.className = "karaoke-stages";
  const hint = document.createElement("p");
  hint.className = "karaoke-hint";
  const lines = document.createElement("div");
  lines.className = "karaoke-lines";
  const actions = document.createElement("div");
  actions.className = "karaoke-actions";
  root.append(stages, hint, lines, actions);
  document.body.appendChild(root);

  const song = document.createElement("audio");
  song.id = "karaoke-audio";
  song.preload = "auto";
  const clip = document.createElement("audio");
  clip.preload = "auto";
  root.append(song, clip);

  let stop: ((how: "ended" | "skipped") => void) | null = null;
  let token = 0;
  let track: KaraokeTrack | null = null;
  let base = "/";
  let stage: StageName = "listen";
  let frame = 0;

  function alive(mine: number): boolean {
    return mine === token;
  }

  function skip(): void {
    stop?.("skipped");
  }

  function close(): void {
    token += 1;
    stop?.("skipped");
    song.pause();
    clip.pause();
    song.removeAttribute("src");
    clip.removeAttribute("src");
    root.hidden = true;
    lines.replaceChildren();
    actions.replaceChildren();
    hint.textContent = "";
  }

  function setBackground(src: string): void {
    const url = resolveMedia(src, base);
    if (!url || root.dataset.bg === url) return;
    root.dataset.bg = url;
    root.style.backgroundImage = `linear-gradient(rgba(22,48,58,.28), rgba(22,48,58,.42)), url("${url}")`;
  }

  function paintStages(): void {
    if (!track) return;
    const marks = readMarks(track.id || track.audio);
    stages.replaceChildren();
    const names: StageName[] = ["listen", "tap", "practice"];
    const labels = [t("karaoke_listen"), t("karaoke_tap"), t("karaoke_practice")];
    names.forEach((name, index) => {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "karaoke-stage";
      if (name === stage) button.classList.add("on");
      if (marks[name]) button.classList.add("done");
      button.textContent = labels[index];
      button.addEventListener("click", (event) => {
        event.stopPropagation();
        begin(name);
      });
      stages.appendChild(button);
    });
  }

  /** Every picture the track can show is fetched before the music starts (max 2.5 s wait). */
  function preloadPictures(item: KaraokeTrack): Promise<void> {
    const urls = new Set<string>();
    for (const line of item.lines) {
      for (const word of line.words) if (word.pic) urls.add(resolveMedia(picturePath(item, word.pic), base));
      if (line.pic) urls.add(resolveMedia(picturePath(item, line.pic), base));
    }
    urls.add(resolveMedia(NEUTRAL_BACKGROUND, base));
    const loads = [...urls].filter(Boolean).map(
      (url) =>
        new Promise<void>((done) => {
          const img = new Image();
          img.onload = () => done();
          img.onerror = () => {
            console.warn("karaoke picture missing", url);
            done();
          };
          img.src = url;
        }),
    );
    return Promise.race([Promise.all(loads).then(() => undefined), new Promise<void>((done) => window.setTimeout(done, 2500))]);
  }

  function play(next: KaraokeTrack, nextBase = import.meta.env.BASE_URL || "/"): Promise<"ended" | "skipped"> {
    stop?.("skipped");
    const job = new Promise<"ended" | "skipped">((resolve) => {
      let settled = false;
      const finish = (how: "ended" | "skipped") => {
        if (settled) return;
        settled = true;
        token += 1;
        cancelAnimationFrame(frame);
        song.pause();
        clip.pause();
        if (stop === finish) stop = null;
        if (how === "ended") root.hidden = true;
        resolve(how);
      };
      stop = finish;
      track = next;
      base = nextBase;
      root.hidden = false;
      root.dataset.karaoke = next.title || next.kind || "chant";
      delete root.dataset.bg;
      // Paint the opening picture at once, before the audio and pictures finish loading.
      setBackground(frameAt(next, 0).background || NEUTRAL_BACKGROUND);
      const src = resolveMedia(next.audio, nextBase);
      song.src = src;
      begin("listen");
    });
    return job;
  }

  function begin(name: StageName): void {
    if (!track) return;
    stage = name;
    const mine = ++token;
    cancelAnimationFrame(frame);
    song.pause();
    clip.pause();
    paintStages();
    actions.replaceChildren();
    hint.textContent = "";
    if (name === "listen") void runListen(mine);
    else if (name === "tap") void runTap(mine);
    else void runPractice(mine);
  }

  function runListen(mine: number): void {
    if (!track) return;
    const end = trackEnd(track);
    song.currentTime = 0;
    let heard = false;
    let blocked = false;
    let started = performance.now();
    // The audio element's own clock drives every frame. A wall clock is used only if the browser
    // refuses to play (autoplay blocked), so the words still move. LEAD covers output latency.
    const LEAD = 0.04;
    const clock = () =>
      blocked ? (performance.now() - started) / 1000 : Number.isFinite(song.currentTime) ? song.currentTime + (heard ? LEAD : 0) : 0;
    const paint = () => {
      if (!alive(mine) || !track) return;
      const time = clock();
      const view = frameAt(track, time);
      setBackground(view.background || backdropFor(track, track.lines[0]));
      paintLines(view.line, view.word, false);
      if (time >= end + 0.05 || (heard && song.ended)) {
        writeMark(track.id || track.audio, "listen");
        paintStages();
        // Listen flows straight into Tap (and Tap into Practice), so a child is never left waiting.
        window.setTimeout(() => {
          if (alive(mine)) begin("tap");
        }, 900);
        return;
      }
      frame = requestAnimationFrame(paint);
    };
    song.onplaying = () => {
      heard = true;
    };
    void preloadPictures(track).then(() => {
      if (!alive(mine)) return;
      started = performance.now();
      void song.play().catch(() => {
        blocked = true;
        started = performance.now();
      });
    });
    paint();
  }

  function paintLines(current: number, word: number, tappable: boolean, tapped?: Set<number>): void {
    if (!track) return;
    const row = track.lines[current];
    const next = track.lines[current + 1];
    lines.replaceChildren();
    if (row) lines.appendChild(lineNode(row, true, word, tappable, tapped));
    if (next) lines.appendChild(lineNode(next, false, -1, false));
  }

  function lineNode(line: KaraokeLine, current: boolean, word: number, tappable: boolean, tapped?: Set<number>): HTMLElement {
    const row = document.createElement("p");
    row.className = current ? "karaoke-line on" : "karaoke-line";
    line.words.forEach((token, index) => {
      const span = document.createElement("span");
      span.className = "karaoke-word";
      if (current && word === -1) span.classList.add("now");
      else if (current && index === word) span.classList.add("now");
      if (tapped?.has(index)) span.classList.add("tapped");
      span.textContent = token.w;
      if (tappable) {
        span.classList.add("live");
        span.tabIndex = 0;
        span.addEventListener("pointerdown", (event) => {
          event.preventDefault();
          event.stopPropagation();
          span.dispatchEvent(new CustomEvent("word", { bubbles: true, detail: index }));
        });
      }
      row.appendChild(span);
      row.appendChild(document.createTextNode(" "));
    });
    return row;
  }

  async function playUrl(audio: HTMLAudioElement, url: string): Promise<boolean> {
    if (!url) return false;
    return new Promise((resolve) => {
      const done = (ok: boolean) => {
        audio.onended = null;
        audio.onerror = null;
        resolve(ok);
      };
      audio.onended = () => done(true);
      audio.onerror = () => done(false);
      audio.src = url;
      void audio.play().catch(() => done(false));
    });
  }

  async function playSlice(start: number, end: number, mine: number): Promise<void> {
    if (!alive(mine)) return;
    const begin = Math.max(0, start);
    const stopAt = Math.max(begin + 0.05, end);
    await new Promise<void>((resolve) => {
      let done = false;
      const finish = () => {
        if (done) return;
        done = true;
        song.removeEventListener("timeupdate", onTime);
        song.pause();
        resolve();
      };
      const onTime = () => {
        if (!alive(mine) || song.currentTime >= stopAt) finish();
      };
      song.addEventListener("timeupdate", onTime);
      const startPlay = () => {
        try {
          song.currentTime = begin;
        } catch {
          /* the file may not be seekable yet */
        }
        void song.play().catch(() => finish());
      };
      if (song.readyState >= 1) startPlay();
      else {
        song.addEventListener("loadedmetadata", startPlay, { once: true });
        window.setTimeout(startPlay, 400);
      }
      window.setTimeout(finish, Math.max(600, (stopAt - begin) * 1000 + 800));
    });
  }

  async function playWord(word: KaraokeWord, mine: number): Promise<void> {
    const file = resolveMedia(wordFile(word.w), base);
    const ok = await playUrl(clip, file);
    if (!alive(mine)) return;
    if (!ok) await playSlice(word.t0, word.t1, mine);
  }

  function wait(ms: number, mine: number): Promise<void> {
    return new Promise((resolve) => {
      window.setTimeout(() => resolve(), ms);
      void mine;
    });
  }

  async function runTap(mine: number): Promise<void> {
    if (!track) return;
    const rows = distinctLines(track);
    for (let i = 0; i < rows.length; i++) {
      if (!alive(mine) || !track) return;
      const line = rows[i];
      const tapped = new Set<number>();
      hint.textContent = `${t("karaoke_line_n", { n: i + 1, total: rows.length })}  ${t("karaoke_tap_hint")}`;
      setBackground(backdropFor(track, line));
      paintTap(line, tapped);
      await new Promise<void>((resolve) => {
        let busy = false;
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          window.clearInterval(stopWatch);
          lines.removeEventListener("word", onWord);
          resolve();
        };
        const onWord = (event: Event) => {
          if (!alive(mine)) {
            finish();
            return;
          }
          if (busy) return;
          const index = Number((event as CustomEvent).detail);
          if (!Number.isInteger(index) || tapped.has(index) || !line.words[index]) return;
          busy = true;
          tapped.add(index);
          paintTap(line, tapped);
          void playWord(line.words[index], mine).then(() => {
            busy = false;
            if (tapped.size >= line.words.length) finish();
          });
        };
        lines.addEventListener("word", onWord);
        const stopWatch = window.setInterval(() => {
          if (!alive(mine)) finish();
        }, 200);
      });
      if (!alive(mine)) return;
      hint.textContent = t("karaoke_listen_line");
      await wait(300, mine);
      if (!alive(mine)) return;
      const slice = sliceOf(line, rows[i + 1]);
      await playSlice(slice.start, slice.end, mine);
      await wait(500, mine);
    }
    if (!alive(mine) || !track) return;
    writeMark(track.id || track.audio, "tap");
    hint.textContent = `${t("karaoke_done")} ${t("karaoke_tap_done")}`;
    paintStages();
    await wait(700, mine);
    if (alive(mine)) begin("practice");
  }

  function paintTap(line: KaraokeLine, tapped: Set<number>): void {
    lines.replaceChildren(lineNode(line, true, -2, true, tapped));
  }

  async function runPractice(mine: number): Promise<void> {
    if (!track) return;
    const rows = distinctLines(track);
    let index = 0;
    while (index >= 0 && index < rows.length) {
      if (!alive(mine) || !track) return;
      const line = rows[index];
      setBackground(backdropFor(track, line));
      let jumped = 0;
      const bar = document.createElement("div");
      const back = document.createElement("button");
      const next = document.createElement("button");
      back.type = "button";
      next.type = "button";
      back.textContent = t("karaoke_back");
      next.textContent = t("karaoke_next");
      back.addEventListener("click", () => {
        jumped = -1;
      });
      next.addEventListener("click", () => {
        jumped = 1;
      });
      actions.replaceChildren(back, next);
      for (let rep = 1; rep <= 3; rep++) {
        if (!alive(mine) || jumped) break;
        hint.textContent = t("karaoke_rep", { n: rep });
        lines.replaceChildren(lineNode(line, true, -2, true));
        const onWord = (event: Event) => {
          const at = Number((event as CustomEvent).detail);
          const word = line.words[at];
          if (word) void playWord(word, mine);
        };
        lines.addEventListener("word", onWord);
        const slice = sliceOf(line, rows[index + 1]);
        await playSlice(slice.start, slice.end, mine);
        lines.removeEventListener("word", onWord);
        if (!alive(mine) || jumped) break;
        await wait(350, mine);
      }
      if (!alive(mine)) return;
      if (jumped < 0) index = Math.max(0, index - 1);
      else index += 1;
    }
    if (!alive(mine) || !track) return;
    writeMark(track.id || track.audio, "practice");
    hint.textContent = `${t("karaoke_done")} ${t("karaoke_practice_done")}`;
    lines.replaceChildren();
    actions.replaceChildren();
    paintStages();
    await wait(600, mine);
    if (alive(mine)) stop?.("ended");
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
