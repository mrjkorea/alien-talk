/**
 * Alien Talk 2D games (Jay 2026-12-06: the 3D games jittered, gameplay first, so the five games are 2D).
 * One flat canvas over the 3D stage. Approved character sprites (the original front sprites),
 * approved place backgrounds and props. Every kid wears a big letter on the shirt.
 * Movement happens only on input (keys or click), always as a smooth eased tween.
 * Feedback is only Zoey's happy bark (right) and soft whine (wrong). No timer, score, lives or buzzer.
 *
 * Jay 2026-12-07 (t120u): the games run on the curriculum (see curriculum2d.ts). Each round Amy says a
 * closed syllable built from the letters taught so far (about 70% the current letter, 30% review) and
 * the child picks the letter they heard. 8 correct answers end a game. A wrong answer plays only Zoey's
 * whine and re-says the same syllable once; a second miss moves on to a new syllable (not counted).
 * Zoey twirls and hops with her bark, and droops (head and tail down, crouched) with her whine.
 * Simon (Jay t127u): the letter to listen for is shown big top-left ("Bb"), no shirt letters, and each call
 * has a 3-second countdown; no answer by the end counts as STAY.
 */
import { Curriculum2D, type CurItem } from "./curriculum2d";
import { spellChoice } from "../curriculum/questions";
import { BEEP_ID, type SyllablesFile } from "../curriculum/types";
export type Game2D = "dodgeball" | "tag" | "simon" | "hide" | "hopscotch";

export interface Game2DOptions {
  base: string;
  game: Game2D;
  target: string;
  /** Letters in teaching order (for picking the other letters on the kids' shirts). */
  order: string[];
  play(id: string): Promise<void>;
  bark(): void;
  whine(): void;
  fast: boolean;
  /** The curriculum (at_syllables.json). */
  syllables: SyllablesFile;
  /** Newer lookalike letter → its mini-test has been passed. */
  miniPassed: Record<string, boolean>;
  /** Earlier letters, due-for-review ones first (progress.reviewLetters). */
  review: string[];
}

/** Correct answers that end every game. */
export const GOAL = 8;

type Who = "amy" | "ben" | "mia" | "sam" | "alien" | "zoey";

const W = 1280;
const H = 720;
const KID_H = 240;
const ZOEY_H = 132;
const KIDS: Who[] = ["amy", "ben", "mia", "sam"];
const LOOKALIKE: Record<string, string[]> = { b: ["d", "p"], d: ["b", "q"], p: ["q", "b"], q: ["p", "d"], m: ["n", "w"], n: ["m", "u"], e: ["i"], i: ["e", "l"], u: ["n"], w: ["m"], l: ["i"] };

interface Tween {
  fx: number;
  fy: number;
  tx: number;
  ty: number;
  t0: number;
  dur: number;
  hop: number;
  done?: () => void;
}

interface Actor {
  who: Who;
  x: number;
  y: number;
  h: number;
  letter: string;
  /** Printed form of the shirt letter this round ("B" or "b"; "beep" draws the beep icon). */
  label: string;
  flip: boolean;
  tween: Tween | null;
  hidden: boolean;
  /** 0..1 how much of the body is visible from the top (hide and seek peeks). */
  clipBottom: number;
  jump: number;
  wag: number;
}

interface Prop {
  img: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface Ball {
  x: number;
  y: number;
  fx: number;
  fy: number;
  tx: number;
  ty: number;
  t0: number;
  dur: number;
  img: string;
  good: boolean;
  lane: number;
  state: "fly" | "caught" | "gone";
}

interface Square {
  x: number;
  y: number;
  w: number;
  h: number;
  letter: string;
  label: string;
  col: number;
  row: number;
  img: string;
  lit: number;
}

interface Confetto {
  x: number;
  y: number;
  vx: number;
  vy: number;
  c: string;
  r: number;
}

const ease = (t: number): number => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);
const wait = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

function shuffle<T>(items: T[]): T[] {
  const a = items.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Other letters for the shirts: earlier letters first, never a lookalike of the target. */
export function otherLetters(target: string, order: string[], count: number): string[] {
  const blocked = new Set([target, ...(LOOKALIKE[target] || [])]);
  const at = order.indexOf(target);
  const earlier = shuffle(order.slice(0, Math.max(0, at)).filter((l) => !blocked.has(l)));
  const later = order.slice(at + 1).filter((l) => !blocked.has(l));
  const pool = [...earlier, ...later];
  const out: string[] = [];
  for (const l of pool) {
    if (out.length >= count) break;
    if (!out.includes(l)) out.push(l);
  }
  return out;
}

export interface Game2DHandle {
  done: Promise<void>;
  close(): void;
}

export function runGame2D(o: Game2DOptions): Game2DHandle {
  const root = o.base.endsWith("/") ? o.base : `${o.base}/`;
  const wrap = document.createElement("div");
  wrap.id = "game2d";
  wrap.dataset.game = o.game;
  wrap.style.cssText = "position:fixed;inset:0;z-index:5;background:#fff8e7;display:flex;align-items:center;justify-content:center;";
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  canvas.style.cssText = "max-width:100vw;max-height:100vh;width:100vw;height:56.25vw;cursor:pointer;touch-action:none;";
  wrap.appendChild(canvas);
  document.body.appendChild(wrap);
  const fit = () => {
    const s = Math.min(window.innerWidth / W, window.innerHeight / H);
    canvas.style.width = `${Math.round(W * s)}px`;
    canvas.style.height = `${Math.round(H * s)}px`;
  };
  fit();
  window.addEventListener("resize", fit);
  const ctx = canvas.getContext("2d")!;
  const imgs = new Map<string, HTMLImageElement>();
  const img = (file: string): HTMLImageElement => {
    let i = imgs.get(file);
    if (!i) {
      i = new Image();
      i.src = `${root}assets/img/${file}`;
      imgs.set(file, i);
    }
    return i;
  };
  const sprite = (who: Who) => img(`2d/${who}.png`);

  let closed = false;
  let raf = 0;
  let resolveDone: () => void = () => undefined;
  const done = new Promise<void>((r) => (resolveDone = r));
  const target = o.target;
  const T = target.toUpperCase();

  // ---------- shared scene state ----------
  let bg = "at_img_bg_playground.png";
  const actors: Actor[] = [];
  const props: Prop[] = [];
  const balls: Ball[] = [];
  const squares: Square[] = [];
  const confetti: Confetto[] = [];
  const buttons: { id: string; x: number; y: number; w: number; h: number; label: string; color: string }[] = [];
  let busy = true;
  let roundsDone = 0;
  let hint = "";
  /** Simon: the letter to listen for, drawn big in the top-left ("Bb"). */
  let bigLetter = "";
  /** Simon: start of the 3-second answer window (0 = none). */
  let countdownT0 = 0;
  const cur = new Curriculum2D(o.syllables, target, o.miniPassed || {}, o.review || []);
  const history: { call: string; target: string; choices: string[]; review: boolean; picks: string[]; result: "right" | "moved_on" }[] = [];
  const state: Record<string, unknown> = {
    game: o.game,
    target,
    focus: target,
    goal: GOAL,
    rounds: 0,
    busy: true,
    finished: false,
    moves: 0,
    call: "",
    choices: [] as string[],
    correct: [] as string[],
    review: false,
    history,
    taught: cur.taught,
    reviewLetters: cur.review,
    inventory: cur.inventory(),
    zoeyMood: "idle",
  };
  (window as unknown as { __g2d: unknown }).__g2d = state;
  (window as unknown as { __g2dKids: unknown }).__g2dKids = () => actors.filter((a) => a.who !== "alien" && a.who !== "zoey").map((a) => ({ who: a.who, x: Math.round(a.x), y: Math.round(a.y), letter: a.letter }));

  function actor(who: Who, x: number, y: number, letter = ""): Actor {
    const a: Actor = { who, x, y, h: who === "zoey" ? ZOEY_H : KID_H, letter, label: letter, flip: false, tween: null, hidden: false, clipBottom: 1, jump: 0, wag: 0 };
    actors.push(a);
    return a;
  }

  function moveTo(a: Actor, tx: number, ty: number, dur: number, hop = 0): Promise<void> {
    return new Promise((res) => {
      if (Math.abs(tx - a.x) > 1) a.flip = tx < a.x;
      const prev = a.tween;
      a.tween = { fx: a.x, fy: a.y, tx, ty, t0: performance.now(), dur: Math.max(1, dur), hop, done: res };
      prev?.done?.();
      if (a.who === "alien") state.moves = (state.moves as number) + 1;
    });
  }

  const zoey = { a: null as Actor | null, mood: "idle" as "idle" | "happy" | "sad", t0: 0 };
  function zoeyMood(m: "happy" | "sad"): void {
    zoey.mood = m;
    zoey.t0 = performance.now();
    state.zoeyMood = m;
    state.zoeyMoodAt = Date.now();
  }
  // One clip at a time: the bark (or whine) plays to its end before the next line starts.
  async function bark(): Promise<void> {
    zoeyMood("happy");
    await Promise.all([say("at_line_zoey_bark_happy"), wait(1300)]);
  }
  async function whine(): Promise<void> {
    state.wrongs = ((state.wrongs as number) || 0) + 1;
    zoeyMood("sad");
    // the sad pose holds about a second (and as long as the whine)
    await Promise.all([say("at_line_zoey_whine_soft"), wait(1600)]);
  }

  async function say(id: string): Promise<void> {
    if (closed) return;
    await o.play(id);
  }
  /** The syllable now being asked (re-said by the speaker button and the R key). */
  let currentAsset = "";
  async function sound(asset = currentAsset): Promise<void> {
    if (asset) await say(asset);
  }
  function labelFor(id: string): string {
    if (id === BEEP_ID) return BEEP_ID;
    return spellChoice(id, Math.random);
  }
  /** Publish the round for the test hook. */
  function showItem(item: CurItem | { call: string; asset: string; target: string; choices: string[]; correct: string[]; review: boolean }): void {
    currentAsset = item.asset;
    state.call = item.call;
    state.callAsset = item.asset;
    state.target = item.target;
    state.choices = item.choices;
    state.correct = item.correct;
    state.review = item.review;
  }
  function logRound(item: { call: string; target: string; choices: string[]; review: boolean }, picks: string[], result: "right" | "moved_on"): void {
    history.push({ call: item.call, target: item.target, choices: item.choices.slice(), review: item.review, picks, result });
  }

  // ---------- drawing ----------
  /** Zoey (approved mini-test art: body + tail layers, no collar). She stands on the ground; she only hops briefly when happy. */
  function drawZoey(a: Actor, now: number): void {
    const body = img("at_img_zoey_mini_body.png");
    const tail = img("at_img_zoey_mini_tail.png");
    if (!body.complete || !body.naturalWidth) return;
    const h = a.h * 1.05;
    const w = (body.naturalWidth / body.naturalHeight) * h;
    let lift = 0;
    let spin = 1;
    let sx = 1;
    let sy = 1;
    let tilt = 0;
    let tailAngle = Math.sin(now / 75) * 0.16;
    let droop = 0;
    let dim = 0;
    const t = (now - zoey.t0) / 1000;
    if (zoey.mood === "happy") {
      const p = t / 1.3;
      if (p >= 1) zoey.mood = "idle";
      else {
        // twirl: a full turn (seen from the front, so she narrows, flips and comes back), with a hop
        spin = Math.cos(Math.min(1, p / 0.62) * Math.PI * 2);
        if (p < 0.15) { sx = 1.04; sy = 0.94; }
        else if (p < 0.62) lift = Math.sin(((p - 0.15) / 0.47) * Math.PI) * 46;
        else if (p < 0.9) lift = Math.sin(((p - 0.62) / 0.28) * Math.PI) * 20;
        tailAngle = Math.sin(now / 35) * 0.3;
      }
    } else if (zoey.mood === "sad") {
      const p = t / 1.6;
      if (p >= 1) zoey.mood = "idle";
      else {
        const k = p < 0.15 ? p / 0.15 : p > 0.85 ? (1 - p) / 0.15 : 1;
        sx = 1 + 0.03 * k;
        sy = 1 - 0.1 * k; // crouch
        tilt = 0.05 * k;
        tailAngle = 0.55 * k; // tail hangs down
        droop = k; // head and ears drop
        dim = k;
      }
    } else {
      // idle breathing
      sy = 1 + Math.sin(now / 290) * 0.012;
    }
    if (Math.abs(spin) < 0.08) spin = spin < 0 ? -0.08 : 0.08;
    ctx.save();
    ctx.globalAlpha = 0.22;
    ctx.fillStyle = "#000";
    ctx.beginPath();
    ctx.ellipse(a.x, a.y, w * 0.34 * Math.max(0.6, 1 - lift / 120), 9, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.translate(a.x, a.y - lift);
    ctx.rotate(tilt);
    const flip = a.flip ? -1 : 1;
    ctx.scale(flip * spin * sx, sy);
    if (dim) ctx.filter = `saturate(${1 - 0.3 * dim}) brightness(${1 - 0.06 * dim})`;
    const x0 = -w / 2;
    const y0 = -h;
    const bw = body.naturalWidth;
    const bh = body.naturalHeight;
    // tail first (behind), rotating from its root
    if (tail.complete && tail.naturalWidth) {
      ctx.save();
      const px = x0 + w * 0.8;
      const py = y0 + h * 0.46;
      ctx.translate(px, py);
      ctx.rotate(tailAngle);
      ctx.translate(-px, -py);
      ctx.drawImage(tail, x0, y0, w, h);
      ctx.restore();
    }
    if (!droop) ctx.drawImage(body, x0, y0, w, h);
    else {
      // body without the head, then the head lowered and squashed so the ears hang
      const hx = 0.66;
      const hy = 0.47;
      ctx.save();
      ctx.beginPath();
      ctx.rect(x0 - 2, y0 - 2, w + 4, h + 4);
      ctx.rect(x0 - 2, y0 - 2, w * hx + 2, h * hy + 2);
      ctx.clip("evenodd");
      ctx.drawImage(body, x0, y0, w, h);
      ctx.restore();
      ctx.save();
      const cx = x0 + w * 0.33;
      const cy = y0 + h * hy;
      ctx.translate(cx, cy + h * 0.07 * droop);
      ctx.rotate(0.1 * droop);
      ctx.scale(1 + 0.04 * droop, 1 - 0.1 * droop);
      ctx.translate(-cx, -cy);
      ctx.drawImage(body, 0, 0, bw * hx, bh * hy, x0, y0, w * hx, h * hy);
      ctx.restore();
    }
    ctx.restore();
  }

  function drawLabel(label: string, cx: number, cy: number, size: number): void {
    if (label === BEEP_ID) {
      const icon = img("at_img_prop_beep_icon.png");
      if (icon.complete && icon.naturalWidth) ctx.drawImage(icon, cx - size * 0.6, cy - size * 0.6, size * 1.2, size * 1.2);
      return;
    }
    ctx.font = `700 ${size}px Fredoka, "Arial Rounded MT Bold", Arial, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.lineWidth = 9;
    ctx.lineJoin = "round";
    ctx.strokeStyle = "#1d1d3a";
    ctx.fillStyle = "#ffffff";
    ctx.strokeText(label, cx, cy);
    ctx.fillText(label, cx, cy);
  }

  function drawHeadTag(a: Actor, now: number): void {
    let lift = 0;
    if (a.tween && a.tween.hop) lift = Math.sin(Math.min(1, (now - a.tween.t0) / a.tween.dur) * Math.PI) * a.tween.hop;
    if (a.jump) {
      const p = (now - a.jump) / 700;
      if (p >= 0 && p < 1) lift = Math.max(lift, Math.sin(p * Math.PI) * 40);
    }
    const headTop = a.y - lift - a.h * (a.clipBottom < 1 ? a.clipBottom : 1) - 14;
    const label = a.label || a.letter;
    ctx.save();
    if (label === BEEP_ID) {
      ctx.fillStyle = "rgba(255,255,255,0.95)";
      ctx.beginPath();
      ctx.roundRect(a.x - 42, headTop - 84, 84, 78, 18);
      ctx.fill();
      drawLabel(BEEP_ID, a.x, headTop - 45, 56);
      ctx.restore();
      return;
    }
    const size = label.length <= 1 ? 64 : 50;
    ctx.font = `700 ${size}px Fredoka, "Arial Rounded MT Bold", Arial, sans-serif`;
    const tw = ctx.measureText(label).width;
    const bw = Math.max(80, tw + 36);
    const bh = size + 26;
    const bx = a.x - bw / 2;
    const by = headTop - bh - 12;
    ctx.fillStyle = "#ffffff";
    ctx.strokeStyle = "#1d1d3a";
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.roundRect(bx, by, bw, bh, 20);
    ctx.moveTo(a.x - 12, by + bh);
    ctx.lineTo(a.x, by + bh + 14);
    ctx.lineTo(a.x + 12, by + bh);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(a.x - 10, by + bh - 4, 20, 6);
    ctx.fillStyle = "#1d1d3a";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(label, a.x, by + bh / 2 + 3);
    ctx.restore();
  }

  function drawActor(a: Actor, now: number): void {
    if (a.hidden) return;
    if (a.who === "zoey") {
      drawZoey(a, now);
      return;
    }
    const im = sprite(a.who);
    if (!im.complete || !im.naturalWidth) return;
    const h = a.h;
    const w = (im.naturalWidth / im.naturalHeight) * h;
    let lift = 0;
    let tilt = 0;
    if (a.tween) {
      const p = Math.min(1, (now - a.tween.t0) / a.tween.dur);
      if (a.tween.hop) lift = Math.sin(p * Math.PI) * a.tween.hop;
      else tilt = Math.sin(p * Math.PI * 4) * 0.04 * Math.sin(p * Math.PI);
    }
    if (a.jump) {
      const p = (now - a.jump) / 700;
      if (p >= 0 && p < 1) lift = Math.max(lift, Math.sin(p * Math.PI) * 40);
      else if (p >= 1) a.jump = 0;
    }
    if (a.wag) {
      const p = (now - a.wag) / 900;
      if (p < 1) tilt = Math.sin(p * Math.PI * 6) * 0.06 * (1 - p);
      else a.wag = 0;
    }
    // ground shadow (stays on the ground)
    ctx.save();
    ctx.globalAlpha = 0.22 * a.clipBottom;
    ctx.fillStyle = "#000";
    ctx.beginPath();
    ctx.ellipse(a.x, a.y, w * 0.32, 10, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    ctx.save();
    ctx.translate(a.x, a.y - lift);
    ctx.rotate(tilt);
    const visH = h * a.clipBottom;
    ctx.drawImage(im, 0, 0, im.naturalWidth, im.naturalHeight * a.clipBottom, -w / 2, -h, w, visH);
    ctx.restore();
  }

  function drawProp(p: Prop): void {
    const im = img(p.img);
    if (im.complete && im.naturalWidth) ctx.drawImage(im, p.x - p.w / 2, p.y - p.h, p.w, p.h);
  }

  function drawSquare(s: Square): void {
    const im = img(s.img);
    ctx.save();
    if (s.row === 0) {
      // chalk step number beside the course
      ctx.font = `700 46px Fredoka, "Arial Rounded MT Bold", Arial, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "rgba(255,255,255,0.85)";
      ctx.fillText(String(s.col + 1), s.x - s.w / 2 - 40, s.y + 2);
    }
    if (im.complete && im.naturalWidth) ctx.drawImage(im, s.x - s.w / 2, s.y - s.h / 2, s.w, s.h);
    if (s.lit) {
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = "#7CFC00";
      ctx.fillRect(s.x - s.w / 2 + 8, s.y - s.h / 2 + 8, s.w - 16, s.h - 16);
      ctx.globalAlpha = 1;
    }
    if (s.label === BEEP_ID) drawLabel(BEEP_ID, s.x, s.y, Math.round(s.h * 0.55));
    else if (s.label) {
      ctx.font = `700 ${Math.round(s.h * 0.62)}px Fredoka, "Arial Rounded MT Bold", Arial, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#1d1d3a";
      ctx.fillText(s.label, s.x, s.y + 3);
    }
    ctx.restore();
  }

  function drawSpeaker(): void {
    ctx.save();
    ctx.fillStyle = "rgba(255,255,255,0.85)";
    ctx.beginPath();
    ctx.roundRect(18, 18, 84, 70, 18);
    ctx.fill();
    ctx.fillStyle = "#1d1d3a";
    ctx.beginPath();
    ctx.moveTo(36, 44);
    ctx.lineTo(50, 44);
    ctx.lineTo(66, 30);
    ctx.lineTo(66, 76);
    ctx.lineTo(50, 62);
    ctx.lineTo(36, 62);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#1d1d3a";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(70, 53, 12, -0.9, 0.9);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(70, 53, 22, -0.9, 0.9);
    ctx.stroke();
    ctx.restore();
  }

  function drawButtons(): void {
    for (const b of buttons) {
      ctx.save();
      ctx.fillStyle = b.color;
      ctx.beginPath();
      ctx.roundRect(b.x, b.y, b.w, b.h, 22);
      ctx.fill();
      ctx.font = `700 40px Fredoka, "Arial Rounded MT Bold", Arial, sans-serif`;
      ctx.fillStyle = "#fff";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 2);
      ctx.restore();
    }
  }

  function step(now: number): void {
    for (const a of actors) {
      const t = a.tween;
      if (!t) continue;
      const p = Math.min(1, (now - t.t0) / t.dur);
      const e = ease(p);
      a.x = t.fx + (t.tx - t.fx) * e;
      a.y = t.fy + (t.ty - t.fy) * e;
      if (p >= 1) {
        a.tween = null;
        t.done?.();
      }
    }
    for (const b of balls) {
      if (b.state !== "fly") continue;
      const p = Math.min(1, (now - b.t0) / b.dur);
      b.x = b.fx + (b.tx - b.fx) * p;
      b.y = b.fy + (b.ty - b.fy) * p - Math.sin(p * Math.PI) * 120;
    }
    for (const c of confetti) {
      c.x += c.vx;
      c.y += c.vy;
      c.vy += 0.15;
    }
  }

  function render(now: number): void {
    if (closed) return;
    step(now);
    gameTick(now);
    const b = img(bg);
    if (b.complete && b.naturalWidth) ctx.drawImage(b, 0, 0, W, H);
    else {
      ctx.fillStyle = "#cfe8ff";
      ctx.fillRect(0, 0, W, H);
    }
    for (const s of squares) drawSquare(s);
    // depth sort: actors and props by their ground line
    const items: { y: number; draw: () => void }[] = [];
    for (const a of actors) items.push({ y: a.y, draw: () => drawActor(a, now) });
    for (const p of props) items.push({ y: p.y + 1, draw: () => drawProp(p) });
    items.sort((p, q) => p.y - q.y);
    for (const it of items) it.draw();
    // Jay t128u: labels float in a tag ABOVE each kid's head, never on the body
    for (const a of actors) if (a.letter && !a.hidden && a.who !== "zoey") drawHeadTag(a, now);
    for (const ball of balls) {
      if (ball.state === "gone") continue;
      const im = img(ball.img);
      if (im.complete) ctx.drawImage(im, ball.x - 34, ball.y - 34, 68, 68);
    }
    drawButtons();
    drawSpeaker();
    if (bigLetter) {
      ctx.save();
      ctx.font = `700 210px Fredoka, "Arial Rounded MT Bold", Arial, sans-serif`;
      ctx.textAlign = "left";
      ctx.textBaseline = "alphabetic";
      ctx.lineWidth = 14;
      ctx.lineJoin = "round";
      ctx.strokeStyle = "#1d1d3a";
      ctx.fillStyle = "#ffffff";
      ctx.strokeText(bigLetter, 120, 250);
      ctx.fillText(bigLetter, 120, 250);
      ctx.restore();
    }
    if (countdownT0) {
      const left = Math.max(0, 3 - (now - countdownT0) / 1000);
      const cx = 1060;
      const cy = 160;
      ctx.save();
      ctx.fillStyle = "rgba(255,255,255,0.9)";
      ctx.beginPath();
      ctx.arc(cx, cy, 70, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = left > 1 ? "#2bb24c" : "#e0752d";
      ctx.lineWidth = 14;
      ctx.lineCap = "round";
      ctx.beginPath();
      ctx.arc(cx, cy, 62, -Math.PI / 2, -Math.PI / 2 + (left / 3) * Math.PI * 2);
      ctx.stroke();
      ctx.font = `700 76px Fredoka, Arial, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#1d1d3a";
      ctx.fillText(String(Math.max(1, Math.ceil(left))), cx, cy + 4);
      ctx.restore();
    }
    for (const c of confetti) {
      ctx.fillStyle = c.c;
      ctx.fillRect(c.x, c.y, c.r, c.r * 0.6);
    }
    if (hint) {
      ctx.save();
      ctx.font = `700 30px Fredoka, Arial, sans-serif`;
      ctx.textAlign = "center";
      const tw = ctx.measureText(hint).width + 40;
      ctx.fillStyle = "rgba(255,255,255,0.8)";
      ctx.beginPath();
      ctx.roundRect(W / 2 - tw / 2, 54, tw, 44, 18);
      ctx.fill();
      ctx.fillStyle = "rgba(29,29,58,0.9)";
      ctx.fillText(hint, W / 2, 87);
      ctx.restore();
    }
    raf = requestAnimationFrame(render);
  }

  function burst(n = 140): void {
    const colors = ["#ff595e", "#ffca3a", "#8ac926", "#1982c4", "#6a4c93", "#ff9f1c"];
    for (let i = 0; i < n; i++) {
      confetti.push({ x: W / 2 + (Math.random() - 0.5) * 300, y: H * 0.35, vx: (Math.random() - 0.5) * 14, vy: -Math.random() * 10 - 3, c: colors[i % colors.length], r: 8 + Math.random() * 8 });
    }
  }

  // ---------- input ----------
  let onKey: (key: string) => void = () => undefined;
  let onClick: (x: number, y: number) => void = () => undefined;
  let gameTick: (now: number) => void = () => undefined;
  const keyHandler = (ev: KeyboardEvent) => {
    if (closed) return;
    const k = ev.key;
    if (["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " ", "Enter", "a", "d", "w", "s", "r", "R"].includes(k)) {
      ev.preventDefault();
      ev.stopPropagation();
    } else return;
    if (k === "r" || k === "R") {
      if (!busy) void sound();
      return;
    }
    onKey(k);
  };
  const pointerHandler = (ev: PointerEvent) => {
    if (closed) return;
    const r = canvas.getBoundingClientRect();
    const x = ((ev.clientX - r.left) / r.width) * W;
    const y = ((ev.clientY - r.top) / r.height) * H;
    ev.stopPropagation();
    if (x < 110 && y < 100) {
      if (!busy) void sound();
      return;
    }
    for (const b of buttons) {
      if (x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h) {
        onKey(b.id);
        return;
      }
    }
    onClick(x, y);
  };
  window.addEventListener("keydown", keyHandler, true);
  canvas.addEventListener("pointerdown", pointerHandler);

  function setBusy(v: boolean): void {
    busy = v;
    state.busy = v;
  }

  async function finish(): Promise<void> {
    setBusy(true);
    hint = "";
    buttons.length = 0;
    for (const a of actors) a.jump = performance.now() + Math.random() * 200;
    burst();
    await bark();
    await say("at_line_cheer_group");
    burst(80);
    for (const a of actors) a.jump = performance.now();
    await wait(1200);
    state.finished = true;
    close();
    resolveDone();
  }

  async function praise(): Promise<void> {
    roundsDone += 1;
    state.rounds = roundsDone;
    await bark();
  }

  /** Test hook: answer the current round with a letter id (or "go" / "stay" in Simon). */
  let answerHook: ((id: string) => void) | null = null;
  (window as unknown as { __g2dAnswer: unknown }).__g2dAnswer = (id: string) => {
    if (busy || !answerHook) return false;
    const h = answerHook;
    answerHook = null;
    h(id);
    return true;
  };
  function waitPick(arm?: (resolve: (id: string) => void) => void): Promise<string> {
    return new Promise<string>((resolve) => {
      let done = false;
      const fin = (id: string) => {
        if (done) return;
        done = true;
        answerHook = null;
        resolve(id);
      };
      answerHook = fin;
      arm?.(fin);
      setBusy(false);
    });
  }

  /**
   * The curriculum round loop shared by the pick-a-letter games.
   * present(item): put the choices on the shirts / squares.  ask(item): wait for the pick ("" = no pick, a miss).
   */
  async function playRounds(
    present: (item: CurItem) => void | Promise<void>,
    ask: (item: CurItem) => Promise<string>,
    onRight: (item: CurItem, pick: string) => Promise<void>,
    onWrong: (item: CurItem, pick: string) => void | Promise<void> = () => undefined,
    nextItem: () => CurItem = () => cur.next(),
  ): Promise<void> {
    while (roundsDone < GOAL && !closed) {
      const item = nextItem();
      showItem(item);
      setBusy(true);
      await present(item);
      await wait(250);
      await sound();
      const picks: string[] = [];
      let misses = 0;
      let right = false;
      while (!closed) {
        const pick = await ask(item);
        setBusy(true);
        picks.push(pick);
        if (pick && item.correct.includes(pick)) {
          right = true;
          await onRight(item, pick);
          await praise();
          break;
        }
        await onWrong(item, pick);
        await whine();
        misses += 1;
        if (misses >= 2) {
          cur.narrowed = true;
          break;
        }
        await wait(250);
        await sound();
      }
      logRound(item, picks, right ? "right" : "moved_on");
      await wait(300);
    }
  }

  function close(): void {
    if (closed) return;
    closed = true;
    cancelAnimationFrame(raf);
    window.removeEventListener("keydown", keyHandler, true);
    window.removeEventListener("resize", fit);
    wrap.remove();
  }

  // ---------- games ----------
  zoey.a = actor("zoey", 1190, 712);

  /** Put this round's choices on the kids' shirts (kids without a choice wear no letter). */
  function dress(kids: Actor[], ids: string[]): void {
    kids.forEach((k, i) => {
      const id = ids[i] || "";
      k.letter = id;
      k.label = id ? (id.length > 1 && id !== BEEP_ID ? id : labelFor(id)) : "";
    });
    state.letters = kids.map((k) => k.letter);
  }

  async function dodgeball(): Promise<void> {
    bg = "at_img_bg_gym_nohoops.jpg";
    zoey.a!.x = 1210;
    zoey.a!.y = 712;
    zoey.a!.flip = true;
    const lanes = [250, 510, 770, 1030];
    const kids = KIDS.map((who, i) => actor(who, lanes[i], 548));
    const alien = actor("alien", lanes[0], 705);
    let lane = 0;
    hint = "← → move   ·   click a spot";
    const goLane = (n: number) => {
      if (n < 0 || n >= lanes.length || n === lane) return;
      lane = n;
      state.lane = lane;
      void moveTo(alien, lanes[n], 705, 260);
    };
    onKey = (k) => {
      if (k === "ArrowLeft" || k === "a") goLane(lane - 1);
      else if (k === "ArrowRight" || k === "d") goLane(lane + 1);
    };
    onClick = (x) => {
      let best = 0;
      lanes.forEach((lx, i) => {
        if (Math.abs(lx - x) < Math.abs(lanes[best] - x)) best = i;
      });
      goLane(best);
    };
    let resolveBall: (id: string) => void = () => undefined;
    gameTick = (now) => {
      for (const b of balls) {
        if (b.state !== "fly") continue;
        const p = (now - b.t0) / b.dur;
        if (p >= 1) {
          const inLane = lane === b.lane && !alien.tween;
          const near = Math.abs(alien.x - lanes[b.lane]) < 90;
          if (b.good) {
            if (inLane || near) {
              b.state = "caught";
              b.x = alien.x;
              b.y = alien.y - KID_H * 0.55;
              resolveBall(kids[b.lane].letter);
            } else {
              b.state = "gone";
              resolveBall("");
            }
          } else {
            b.state = "gone";
            if (inLane || near) resolveBall(kids[b.lane].letter);
          }
        }
      }
    };
    await say("at_line_intro_dodgeball");
    let goodLane = 0;
    await playRounds(
      (item) => {
        // the target kid is never in the alien's lane, so the alien has to move
        let slots = shuffle([0, 1, 2, 3]).slice(0, item.choices.length);
        while (lanes.length > 1 && slots[item.choices.indexOf(item.target)] === lane) slots = shuffle([0, 1, 2, 3]).slice(0, item.choices.length);
        const ids = ["", "", "", ""];
        item.choices.forEach((id, i) => (ids[slots[i]] = id));
        dress(kids, ids);
        goodLane = ids.indexOf(item.target);
        state.goodLane = goodLane;
      },
      async () => {
        balls.length = 0;
        const bad = kids.map((k, i) => (k.letter && i !== goodLane ? i : -1)).filter((i) => i >= 0);
        const badLane = bad[Math.floor(Math.random() * bad.length)];
        const pick = waitPick((fin) => (resolveBall = fin));
        await wait(500);
        const now = performance.now();
        const throwBall = (from: number, good: boolean) =>
          balls.push({ x: lanes[from] + 50, y: 430, fx: lanes[from] + 50, fy: 430, tx: lanes[from], ty: 705 - KID_H * 0.55, t0: now, dur: 1850, img: good ? "at_img_prop_ball_red.png" : "at_img_prop_ball_blue.png", good, lane: from, state: "fly" });
        throwBall(goodLane, true);
        kids[goodLane].jump = now;
        if (badLane !== undefined) {
          throwBall(badLane, false);
          kids[badLane].jump = now;
        }
        const id = await pick;
        resolveBall = () => undefined;
        return id;
      },
      async () => {
        await wait(200);
      },
      () => {
        balls.length = 0;
      },
    );
    balls.length = 0;
    await finish();
  }

  async function tag(): Promise<void> {
    bg = "at_img_bg_playground.png";
    zoey.a!.x = 70;
    zoey.a!.y = 715;
    const zones = [
      { x0: 140, x1: 560, y0: 470, y1: 560 },
      { x0: 720, x1: 1150, y0: 470, y1: 560 },
      { x0: 140, x1: 560, y0: 610, y1: 700 },
      { x0: 720, x1: 1150, y0: 610, y1: 700 },
    ];
    const kids = KIDS.map((who, i) => actor(who, (zones[i].x0 + zones[i].x1) / 2, (zones[i].y0 + zones[i].y1) / 2));
    const alien = actor("alien", 640, 600);
    const ko = (document.documentElement.lang || "").startsWith("ko");
    hint = ko ? "맞는 단어를 가진 친구를 찾아요." : "Find the kid with the matching word.";
    const held = new Set<string>();
    const keyDown = (ev: KeyboardEvent) => {
      if (ev.key.startsWith("Arrow")) held.add(ev.key);
    };
    const keyUp = (ev: KeyboardEvent) => held.delete(ev.key);
    window.addEventListener("keydown", keyDown, true);
    window.addEventListener("keyup", keyUp, true);
    window.addEventListener("blur", () => held.clear());
    onKey = () => undefined;
    let clickGoal: { x: number; y: number } | null = null;
    onClick = (x, y) => {
      clickGoal = { x: Math.max(80, Math.min(1200, x)), y: Math.max(450, Math.min(710, y + KID_H * 0.4)) };
    };
    let vx = 0;
    let vy = 0;
    let last = performance.now();
    const wander = (k: Actor, i: number) => {
      if (closed || k.tween) return;
      const z = zones[i];
      const tx = z.x0 + Math.random() * (z.x1 - z.x0);
      const ty = z.y0 + Math.random() * (z.y1 - z.y0);
      const d = Math.hypot(tx - k.x, ty - k.y);
      void moveTo(k, tx, ty, Math.max(1500, d * 14)).then(() => setTimeout(() => wander(k, i), 900 + Math.random() * 900));
    };
    let resolveTag: (id: string) => void = () => undefined;
    let lastWrong: Actor | null = null;
    let tagged: Actor | null = null;
    gameTick = (now) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      let ix = (held.has("ArrowRight") ? 1 : 0) - (held.has("ArrowLeft") ? 1 : 0);
      let iy = (held.has("ArrowDown") ? 1 : 0) - (held.has("ArrowUp") ? 1 : 0);
      if (ix || iy) clickGoal = null;
      else if (clickGoal) {
        const dx = clickGoal.x - alien.x;
        const dy = clickGoal.y - alien.y;
        const d = Math.hypot(dx, dy);
        if (d < 8) clickGoal = null;
        else {
          ix = dx / d;
          iy = dy / d;
        }
      }
      const speed = 300;
      const n = Math.hypot(ix, iy) || 1;
      const wantX = (ix / n) * speed;
      const wantY = (iy / n) * speed * 0.7;
      const k = 1 - Math.exp(-dt * 14);
      vx += (wantX - vx) * k;
      vy += (wantY - vy) * k;
      if (!ix && !iy && Math.hypot(vx, vy) < 12) {
        vx = 0;
        vy = 0;
      }
      if (vx || vy) {
        state.moves = (state.moves as number) + 1;
        alien.x = Math.max(80, Math.min(1200, alien.x + vx * dt));
        alien.y = Math.max(450, Math.min(712, alien.y + vy * dt));
        if (Math.abs(vx) > 5) alien.flip = vx < 0;
      }
      state.alien = { x: Math.round(alien.x), y: Math.round(alien.y) };
      if (busy) return;
      for (const kid of kids) {
        const near = Math.abs(kid.x - alien.x) < 85 && Math.abs(kid.y - alien.y) < 55;
        if (near && kid !== lastWrong && kid.letter) {
          tagged = kid;
          resolveTag(kid.letter);
          return;
        }
        if (!near && kid === lastWrong) lastWrong = null;
      }
    };
    kids.forEach((k, i) => setTimeout(() => wander(k, i), 400 + i * 300));
    await say("at_line_intro_tag");
    await playRounds(
      (item) => {
        const ids = ["", "", "", ""];
        const slots = shuffle([0, 1, 2, 3]).slice(0, item.choices.length);
        item.choices.forEach((id, i) => (ids[slots[i]] = id));
        dress(kids, ids);
        tagged = null;
      },
      () => waitPick((fin) => (resolveTag = fin)),
      async () => {
        if (tagged) tagged.jump = performance.now();
        lastWrong = tagged;
      },
      () => {
        lastWrong = tagged;
      },
      () => cur.nextWords(),
    );
    window.removeEventListener("keydown", keyDown, true);
    window.removeEventListener("keyup", keyUp, true);
    await finish();
  }

  async function simon(): Promise<void> {
    bg = "at_img_bg_clearing.png";
    const caller = actor("sam", 1100, 690);
    caller.flip = true;
    zoey.a!.x = 1230;
    zoey.a!.y = 715;
    const stepsX = [130, 230, 330, 430, 530, 630, 730, 830, 930];
    const alien = actor("alien", stepsX[0], 700);
    let pos = 0;
    let answer: (id: string) => void = () => undefined;
    hint = "→ or Space = GO   ·   ↓ = STAY";
    buttons.push({ id: "go", x: 470, y: 112, w: 230, h: 84, label: "GO ➜", color: "#2bb24c" }, { id: "stay", x: 740, y: 112, w: 230, h: 84, label: "STAY ✋", color: "#e0752d" });
    onKey = (k) => {
      if (busy) return;
      if (k === "go" || k === "ArrowRight" || k === "ArrowUp" || k === " " || k === "Enter" || k === "d" || k === "w") answer("go");
      else if (k === "stay" || k === "ArrowDown" || k === "ArrowLeft" || k === "s" || k === "a") answer("stay");
    };
    onClick = (x) => {
      if (!busy && x > alien.x + 40) answer("go");
    };
    await say("at_line_hold_still");
    // Jay t127u: no letters on the caller or kids; the letter to listen for is shown big, top-left, all game.
    bigLetter = target.toUpperCase() + target;
    state.bigLetter = bigLetter;
    const entry = o.syllables.letters.find((e) => e.letter === target);
    await sound(entry?.game_call_asset || `at_sound_${target}`);
    await wait(400);
    while (roundsDone < GOAL && !closed) {
      const it = cur.nextSimon();
      const want = it.go ? "go" : "stay";
      showItem({ call: it.call, asset: it.asset, target: it.from, choices: ["go", "stay"], correct: [want], review: it.review });
      const picks: string[] = [];
      let misses = 0;
      let right = false;
      setBusy(true);
      caller.jump = performance.now();
      await sound();
      while (!closed) {
        // 3-second answer window after the call; no answer counts as STAY
        countdownT0 = performance.now();
        state.countdown = true;
        const pick = await waitPick((fin) => {
          answer = fin;
          const t = setTimeout(() => fin("stay"), 3000);
          answer = (id: string) => {
            clearTimeout(t);
            fin(id);
          };
          answerHook = answer;
        });
        countdownT0 = 0;
        state.countdown = false;
        setBusy(true);
        picks.push(pick);
        if (pick === want) {
          right = true;
          if (it.go) {
            pos = Math.min(stepsX.length - 1, pos + 1);
            await moveTo(alien, stepsX[pos], 700, 520, 34);
          }
          await praise();
          break;
        }
        await whine();
        misses += 1;
        if (misses >= 2) break;
        await wait(250);
        caller.jump = performance.now();
        await sound();
      }
      logRound({ call: it.call, target: it.from, choices: ["go", "stay"], review: it.review }, picks, right ? "right" : "moved_on");
      await wait(300);
    }
    await moveTo(alien, 1000, 700, 600, 30);
    await finish();
  }

  async function hide(): Promise<void> {
    // Jay t129u: a memory game. Kids show their words in the open, the sound plays, ~1 s later they run
    // behind the objects (fully hidden), then the child taps the object hiding the kid with the matching word.
    bg = "at_img_bg_street.png";
    const spots = [200, 490, 790, 1080];
    const propImgs = ["at_img_prop_bush_1.png", "at_img_prop_crate_1.png", "at_img_prop_bush_2.png", "at_img_prop_crate_2.png"];
    const groundY = 600;
    const openY = 706;
    spots.forEach((x, i) => props.push({ img: propImgs[i], x, y: groundY + 30, w: 250, h: 250 }));
    const kids = KIDS.map((who, i) => actor(who, spots[i], openY));
    kids.forEach((k) => (k.h = 175));
    const alien = actor("alien", 640, 716);
    alien.h = 190;
    zoey.a!.x = 70;
    zoey.a!.y = 715;
    hint = "click the hiding place";
    let pick: (i: number) => void = () => undefined;
    onKey = () => undefined;
    onClick = (x, y) => {
      if (busy || y > 700) return;
      let best = 0;
      spots.forEach((sx, i) => {
        if (Math.abs(sx - x) < Math.abs(spots[best] - x)) best = i;
      });
      if (Math.abs(spots[best] - x) < 140) pick(best);
    };
    const hidden = () => kids.every((k) => !k.letter || k.hidden);
    /** Kids stand in the open with their words, the sound plays, then they run behind the objects. */
    const showThenHide = async () => {
      state.phase = "show";
      kids.forEach((k, i) => {
        k.tween = null;
        k.x = spots[i];
        k.y = openY;
        k.hidden = !k.letter;
      });
      const said = sound();
      await wait(1000);
      state.phase = "run";
      await Promise.all(kids.map((k, i) => (k.letter ? moveTo(k, spots[i], groundY - 10, 800) : Promise.resolve())));
      // behind the object: fully covered (no head, label or limbs)
      kids.forEach((k) => (k.hidden = true));
      state.phase = "hidden";
      state.allHidden = hidden();
      await said;
    };
    await say("at_line_intro_hide");
    while (roundsDone < GOAL && !closed) {
      const item = cur.nextWords();
      showItem(item);
      setBusy(true);
      const ids = ["", "", "", ""];
      const slots = shuffle([0, 1, 2, 3]).slice(0, item.choices.length);
      item.choices.forEach((id, i) => (ids[slots[i]] = id));
      dress(kids, ids);
      const picks: string[] = [];
      let misses = 0;
      let right = false;
      await showThenHide();
      while (!closed) {
        const i = await waitPick((fin) => {
          pick = (n: number) => {
            if (!kids[n].letter) return;
            fin(String(n));
          };
          answerHook = (id: string) => {
            const n = kids.findIndex((k) => k.letter === id);
            if (n >= 0) fin(String(n));
          };
        }).then(Number);
        setBusy(true);
        const kid = kids[i];
        picks.push(kid.letter);
        // the tapped object shows who was behind it
        kid.hidden = false;
        await moveTo(kid, spots[i] + (i < 3 ? 120 : -120), openY, 380, 34);
        if (item.correct.includes(kid.letter)) {
          right = true;
          await praise();
          break;
        }
        await whine();
        misses += 1;
        if (misses >= 2) {
          cur.narrowed = true;
          break;
        }
        await wait(200);
        await showThenHide();
      }
      logRound(item, picks, right ? "right" : "moved_on");
      await wait(300);
    }
    kids.forEach((k) => (k.hidden = false));
    await finish();
  }

  async function hopscotch(): Promise<void> {
    // Jay t131u: a VERTICAL course. The alien starts at the bottom and hops up; two squares per step (left / right).
    bg = "at_img_bg_chalkpath_nohoop.png";
    const stepY = [640, 540, 440, 340, 240];
    const sideX = [565, 715];
    const chalk = ["at_img_prop_chalk_square_white.png", "at_img_prop_chalk_square_yellow.png", "at_img_prop_chalk_square_pink.png", "at_img_prop_chalk_square_blue.png"];
    stepY.forEach((y, c) => {
      sideX.forEach((x, r) => {
        squares.push({ x, y, w: 140, h: 88, letter: "", label: "", col: c, row: r, img: chalk[(c + r) % chalk.length], lit: 0 });
      });
    });
    // playground around the course (approved props only)
    props.push(
      { img: "at_img_prop_bush_1.png", x: 90, y: 330, w: 170, h: 170 },
      { img: "at_img_prop_bush_3.png", x: 1190, y: 330, w: 170, h: 170 },
      { img: "at_img_prop_crate_1.png", x: 160, y: 720, w: 150, h: 150 },
      { img: "at_img_prop_bush_2.png", x: 1120, y: 725, w: 190, h: 190 },
      { img: "at_img_prop_crate_2.png", x: 1230, y: 560, w: 120, h: 120 },
    );
    const balls2 = [
      { img: "at_img_prop_ball_red.png", x: 300, y: 690 },
      { img: "at_img_prop_ball_yellow.png", x: 985, y: 300 },
      { img: "at_img_prop_ball_blue.png", x: 1010, y: 700 },
    ];
    balls2.forEach((b) => props.push({ img: b.img, x: b.x, y: b.y, w: 56, h: 56 }));
    // the other kids watch and cheer from both sides
    const fans = [actor("amy", 300, 470), actor("ben", 420, 620), actor("mia", 860, 620), actor("sam", 980, 470)];
    fans.forEach((k) => (k.h = 190));
    fans[0].flip = false;
    fans[2].flip = true;
    fans[3].flip = true;
    const startY = 712;
    const alien = actor("alien", 640, startY);
    alien.h = 150;
    zoey.a!.x = 70;
    zoey.a!.y = 600;
    zoey.a!.flip = false;
    let col = -1;
    hint = "← / → hop to the left or right square   ·   click a square";
    let hopTo: (row: number) => void = () => undefined;
    onKey = (k) => {
      if (busy) return;
      if (k === "ArrowLeft" || k === "a") hopTo(0);
      else if (k === "ArrowRight" || k === "d") hopTo(1);
    };
    onClick = (x, y) => {
      if (busy) return;
      const s = squares.find((q) => q.col === col + 1 && Math.abs(q.x - x) < q.w / 2 + 10 && Math.abs(q.y - y) < q.h / 2 + 60);
      if (s) hopTo(s.row);
      else if (Math.abs(y - (stepY[col + 1] ?? 0)) < 120) hopTo(x < 640 ? 0 : 1);
    };
    await say("at_line_intro_hopscotch");
    let landed: Square | null = null;
    await playRounds(
      async (item) => {
        // top of the course: hop off the top, and a new lap starts at the bottom
        if (col >= stepY.length - 1) {
          await moveTo(alien, 640, 150, 520, 50);
          for (const q of squares) {
            q.lit = 0;
            q.letter = "";
            q.label = "";
          }
          alien.x = 640;
          alien.y = startY;
          col = -1;
        }
        const wrong = item.choices.find((id) => !item.correct.includes(id)) || BEEP_ID;
        const goodRow = Math.random() < 0.5 ? 0 : 1;
        for (const q of squares) {
          if (q.col !== col + 1) continue;
          q.letter = q.row === goodRow ? item.target : wrong;
          q.label = labelFor(q.letter);
        }
        state.goodRow = goodRow;
        state.col = col;
      },
      () =>
        waitPick((fin) => {
          hopTo = (row: number) => {
            const sq = squares.find((q) => q.col === col + 1 && q.row === row);
            if (!sq) return;
            landed = sq;
            fin(sq.letter);
          };
        }),
      async () => {
        const sq = landed!;
        col += 1;
        state.col = col;
        sq.lit = 1;
        const now = performance.now();
        fans.forEach((k, i) => (k.jump = now + i * 90));
        await moveTo(alien, sq.x, sq.y + 30, 520, 60);
      },
    );
    await moveTo(alien, 640, 150, 520, 50);
    fans.forEach((k) => (k.jump = performance.now()));
    await finish();
  }

  if (o.fast) {
    setTimeout(() => {
      state.finished = true;
      close();
      resolveDone();
    }, 30);
  } else {
    raf = requestAnimationFrame(render);
    const run = { dodgeball, tag, simon, hide, hopscotch }[o.game];
    void run().catch((err) => {
      console.error("game2d", err);
      close();
      resolveDone();
    });
  }
  return { done, close };
}
