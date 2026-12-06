/**
 * Alien Talk 2D games (Jay 2026-12-06: the 3D games jittered, gameplay first, so the five games are 2D).
 * One flat canvas over the 3D stage. Approved character sprites (the original front sprites),
 * approved place backgrounds and props. Every kid wears a big letter on the shirt.
 * Movement happens only on input (keys or click), always as a smooth eased tween.
 * Feedback is only Zoey's happy bark (right) and soft whine (wrong). No timer, score, lives or buzzer.
 */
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
}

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
  const state: Record<string, unknown> = { game: o.game, target, rounds: 0, busy: true, finished: false, moves: 0 };
  (window as unknown as { __g2d: unknown }).__g2d = state;
  (window as unknown as { __g2dKids: unknown }).__g2dKids = () => actors.filter((a) => a.who !== "alien" && a.who !== "zoey").map((a) => ({ who: a.who, x: Math.round(a.x), y: Math.round(a.y), letter: a.letter }));

  function actor(who: Who, x: number, y: number, letter = ""): Actor {
    const a: Actor = { who, x, y, h: who === "zoey" ? ZOEY_H : KID_H, letter, flip: false, tween: null, hidden: false, clipBottom: 1, jump: 0, wag: 0 };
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

  const zoey = { a: null as Actor | null };
  // One clip at a time: the bark (or whine) plays to its end before the next line starts.
  async function bark(): Promise<void> {
    if (zoey.a) zoey.a.wag = performance.now();
    await say("at_line_zoey_bark_happy");
  }
  async function whine(): Promise<void> {
    state.wrongs = ((state.wrongs as number) || 0) + 1;
    await say("at_line_zoey_whine_soft");
  }

  async function say(id: string): Promise<void> {
    if (closed) return;
    await o.play(id);
  }
  async function sound(letter = target): Promise<void> {
    await say(`at_sound_${letter}`);
  }

  // ---------- drawing ----------
  function drawActor(a: Actor, now: number): void {
    if (a.hidden) return;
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
    if (a.flip && a.who === "zoey") ctx.scale(-1, 1);
    const visH = h * a.clipBottom;
    ctx.drawImage(im, 0, 0, im.naturalWidth, im.naturalHeight * a.clipBottom, -w / 2, -h, w, visH);
    if (a.letter) {
      const size = Math.round(h * 0.25);
      ctx.font = `700 ${size}px Fredoka, "Arial Rounded MT Bold", Arial, sans-serif`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.lineWidth = 9;
      ctx.lineJoin = "round";
      ctx.strokeStyle = "#1d1d3a";
      ctx.fillStyle = "#ffffff";
      const cy = -h * 0.555;
      ctx.strokeText(a.letter.toUpperCase(), 0, cy);
      ctx.fillText(a.letter.toUpperCase(), 0, cy);
    }
    ctx.restore();
  }

  function drawProp(p: Prop): void {
    const im = img(p.img);
    if (im.complete && im.naturalWidth) ctx.drawImage(im, p.x - p.w / 2, p.y - p.h, p.w, p.h);
  }

  function drawSquare(s: Square): void {
    const im = img(s.img);
    ctx.save();
    if (im.complete && im.naturalWidth) ctx.drawImage(im, s.x - s.w / 2, s.y - s.h / 2, s.w, s.h);
    if (s.lit) {
      ctx.globalAlpha = 0.35;
      ctx.fillStyle = "#7CFC00";
      ctx.fillRect(s.x - s.w / 2 + 8, s.y - s.h / 2 + 8, s.w - 16, s.h - 16);
      ctx.globalAlpha = 1;
    }
    ctx.font = `700 ${Math.round(s.h * 0.62)}px Fredoka, "Arial Rounded MT Bold", Arial, sans-serif`;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#1d1d3a";
    ctx.fillText(s.letter.toUpperCase(), s.x, s.y + 3);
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
    for (const ball of balls) {
      if (ball.state === "gone") continue;
      const im = img(ball.img);
      if (im.complete) ctx.drawImage(im, ball.x - 34, ball.y - 34, 68, 68);
    }
    drawButtons();
    drawSpeaker();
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
      if (!busy) void sound(currentSound());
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
      if (!busy) void sound(currentSound());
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
  let currentSound = () => target;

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
    await bark();
    roundsDone += 1;
    state.rounds = roundsDone;
    const lines = ["at_line_good_01", "at_line_good_02", "at_line_good_03", "at_line_good_04", "at_line_good_05", "at_line_good_06"];
    await say(lines[(roundsDone - 1) % lines.length]);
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
    const others = otherLetters(target, o.order, 3);
    let resolveRound: (ok: boolean) => void = () => undefined;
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
              resolveRound(true);
            } else {
              b.state = "gone";
              resolveRound(false);
            }
          } else {
            b.state = "gone";
            if (inLane || near) resolveRound(false);
          }
        }
      }
    };
    await say("at_line_intro_dodgeball");
    while (roundsDone < 5 && !closed) {
      let letters = shuffle([target, ...shuffle(others).slice(0, 3)]);
      while (letters.indexOf(target) === lane) letters = shuffle(letters);
      kids.forEach((k, i) => (k.letter = letters[i]));
      const goodLane = letters.indexOf(target);
      const badLanes = [0, 1, 2, 3].filter((i) => i !== goodLane);
      const badLane = badLanes[Math.floor(Math.random() * badLanes.length)];
      state.goodLane = goodLane;
      state.letters = letters;
      let ok = false;
      for (let tries = 0; tries < 6 && !ok && !closed; tries++) {
        balls.length = 0;
        setBusy(true);
        await wait(300);
        await sound();
        setBusy(false);
        await wait(700);
        const ballP = new Promise<boolean>((r) => (resolveRound = r));
        const now = performance.now();
        const throwBall = (from: number, good: boolean) =>
          balls.push({ x: lanes[from] + 50, y: 430, fx: lanes[from] + 50, fy: 430, tx: lanes[from], ty: 705 - KID_H * 0.55, t0: now, dur: 1850, img: good ? "at_img_prop_ball_red.png" : "at_img_prop_ball_blue.png", good, lane: from, state: "fly" });
        throwBall(goodLane, true);
        throwBall(badLane, false);
        kids[goodLane].jump = now;
        kids[badLane].jump = now;
        ok = await ballP;
        if (ok) await praise();
        else {
          await whine();
          await wait(900);
        }
        await wait(400);
      }
      balls.length = 0;
    }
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
    const others = otherLetters(target, o.order, 3);
    hint = "arrows move   ·   click where to go";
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
    let resolveTag: (who: Actor) => void = () => undefined;
    let lastWrong: Actor | null = null;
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
      // smooth: velocity eases toward the wanted speed, and stops dead when there is no input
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
        const close = Math.abs(kid.x - alien.x) < 85 && Math.abs(kid.y - alien.y) < 55;
        if (close && kid !== lastWrong) {
          resolveTag(kid);
          return;
        }
        if (!close && kid === lastWrong) lastWrong = null;
      }
    };
    kids.forEach((k, i) => setTimeout(() => wander(k, i), 400 + i * 300));
    await say("at_line_intro_tag");
    while (roundsDone < 5 && !closed) {
      const letters = shuffle([target, ...shuffle(others).slice(0, 3)]);
      kids.forEach((k, i) => (k.letter = letters[i]));
      state.letters = letters;
      let ok = false;
      setBusy(true);
      await sound();
      while (!ok && !closed) {
        const who = await new Promise<Actor>((r) => {
          resolveTag = r;
          setBusy(false);
        });
        setBusy(true);
        if (who.letter === target) {
          ok = true;
          who.jump = performance.now();
          await praise();
        } else {
          lastWrong = who;
          await whine();
          await wait(700);
          await sound();
        }
      }
    }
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
    const stepsX = [130, 290, 450, 610, 770, 930];
    const alien = actor("alien", stepsX[0], 700, target);
    alien.letter = "";
    const others = otherLetters(target, o.order, 3);
    const calls = shuffle([target, target, target, target, others[0], others[1] || others[0]]);
    if (calls[0] !== target) {
      const i = calls.indexOf(target);
      [calls[0], calls[i]] = [calls[i], calls[0]];
    }
    let pos = 0;
    let answer: (go: boolean) => void = () => undefined;
    hint = "→ or Space = GO   ·   ↓ = STAY";
    buttons.push({ id: "go", x: 380, y: 112, w: 230, h: 84, label: "GO ➜", color: "#2bb24c" }, { id: "stay", x: 670, y: 112, w: 230, h: 84, label: "STAY ✋", color: "#e0752d" });
    onKey = (k) => {
      if (busy) return;
      if (k === "go" || k === "ArrowRight" || k === "ArrowUp" || k === " " || k === "Enter" || k === "d" || k === "w") answer(true);
      else if (k === "stay" || k === "ArrowDown" || k === "ArrowLeft" || k === "s" || k === "a") answer(false);
    };
    onClick = (x) => {
      if (!busy && x > alien.x + 40) answer(true);
    };
    await say("at_line_hold_still");
    // The alien's own letter: the caller shows it first.
    caller.letter = target;
    await sound();
    await wait(400);
    for (let c = 0; c < calls.length && !closed; c++) {
      const call = calls[c];
      let ok = false;
      while (!ok && !closed) {
        caller.letter = call;
        state.call = call;
        caller.jump = performance.now();
        currentSound = () => call;
        setBusy(true);
        await sound(call);
        const go = await new Promise<boolean>((r) => {
          answer = r;
          setBusy(false);
        });
        setBusy(true);
        const right = go === (call === target);
        if (right) {
          ok = true;
          if (go) {
            pos = Math.min(stepsX.length - 1, pos + 1);
            await moveTo(alien, stepsX[pos], 700, 520, 34);
          }
          await praise();
        } else {
          await whine();
          await wait(900);
        }
      }
    }
    currentSound = () => target;
    await moveTo(alien, 1000, 700, 600, 30);
    await finish();
  }

  async function hide(): Promise<void> {
    bg = "at_img_bg_street.png";
    const spots = [200, 490, 790, 1080];
    const propImgs = ["at_img_prop_bush_1.png", "at_img_prop_crate_1.png", "at_img_prop_bush_2.png", "at_img_prop_crate_2.png"];
    const groundY = 600;
    spots.forEach((x, i) => props.push({ img: propImgs[i], x, y: groundY + 4, w: 230, h: 150 }));
    const kids = KIDS.map((who, i) => actor(who, spots[i], groundY - 2));
    const alien = actor("alien", 640, 712);
    zoey.a!.x = 70;
    zoey.a!.y = 715;
    const others = otherLetters(target, o.order, 3);
    hint = "← → walk   ·   Space = look   ·   click a hiding place";
    let at = -1;
    let pick: (i: number) => void = () => undefined;
    const walkTo = async (i: number) => {
      at = i;
      state.at = i;
      // the path runs in front of the props, so the alien can never walk through them
      await moveTo(alien, spots[i], 712, 420 + Math.abs(spots[i] - alien.x) * 0.5);
    };
    onKey = (k) => {
      if (busy) return;
      if (k === "ArrowLeft" || k === "a") void walkTo(at <= 0 ? 0 : at - 1);
      else if (k === "ArrowRight" || k === "d") void walkTo(at < 0 ? 2 : Math.min(3, at + 1));
      else if ((k === " " || k === "Enter" || k === "ArrowUp") && at >= 0 && !alien.tween) pick(at);
    };
    onClick = (x, y) => {
      if (busy) return;
      let best = 0;
      spots.forEach((sx, i) => {
        if (Math.abs(sx - x) < Math.abs(spots[best] - x)) best = i;
      });
      if (y < 740) void walkTo(best).then(() => pick(best));
    };
    await say("at_line_intro_hide");
    while (roundsDone < 5 && !closed) {
      const letters = shuffle([target, ...shuffle(others).slice(0, 3)]);
      kids.forEach((k, i) => {
        k.letter = letters[i];
        k.x = spots[i];
        k.y = groundY - 2;
        k.tween = null;
      });
      state.letters = letters;
      // peek: head and shirt show above the prop
      kids.forEach((k) => (k.clipBottom = 1));
      setBusy(true);
      await sound();
      let ok = false;
      while (!ok && !closed) {
        const i = await new Promise<number>((r) => {
          pick = r;
          setBusy(false);
        });
        setBusy(true);
        const kid = kids[i];
        if (kid.letter === target) {
          ok = true;
          await moveTo(kid, spots[i] + (i < 3 ? 110 : -110), groundY + 40, 500, 30);
          await praise();
          await moveTo(kid, spots[i], groundY - 2, 400, 20);
        } else {
          kid.jump = performance.now();
          await whine();
          await wait(700);
          await sound();
        }
      }
    }
    await finish();
  }

  async function hopscotch(): Promise<void> {
    bg = "at_img_bg_chalkpath_nohoop.png";
    const cols = [330, 520, 710, 900, 1090];
    const rowsY = [540, 660];
    const chalk = ["at_img_prop_chalk_square_white.png", "at_img_prop_chalk_square_yellow.png", "at_img_prop_chalk_square_pink.png", "at_img_prop_chalk_square_blue.png"];
    const others = otherLetters(target, o.order, 3);
    const goodRow = cols.map(() => (Math.random() < 0.5 ? 0 : 1));
    cols.forEach((x, c) => {
      rowsY.forEach((y, r) => {
        const letter = r === goodRow[c] ? target : others[(c + r) % others.length];
        squares.push({ x, y, w: 160, h: 104, letter, col: c, row: r, img: chalk[(c + r) % chalk.length], lit: 0 });
      });
    });
    state.goodRow = goodRow;
    const alien = actor("alien", 140, 640);
    zoey.a!.x = 70;
    zoey.a!.y = 715;
    zoey.a!.flip = false;
    const homeX = 1210;
    let col = -1;
    hint = "↑ / ↓ hop to the top or bottom square   ·   click a square";
    let hopTo: (row: number) => void = () => undefined;
    onKey = (k) => {
      if (busy) return;
      if (k === "ArrowUp" || k === "w") hopTo(0);
      else if (k === "ArrowDown" || k === "s") hopTo(1);
    };
    onClick = (x, y) => {
      if (busy) return;
      const s = squares.find((q) => q.col === col + 1 && Math.abs(q.x - x) < q.w / 2 + 10 && Math.abs(q.y - y) < q.h / 2 + 70);
      if (s) hopTo(s.row);
    };
    await say("at_line_intro_hopscotch");
    while (col < cols.length - 1 && !closed) {
      setBusy(true);
      await sound();
      const row = await new Promise<number>((r) => {
        hopTo = r;
        setBusy(false);
      });
      setBusy(true);
      const sq = squares.find((q) => q.col === col + 1 && q.row === row)!;
      if (sq.letter === target) {
        col += 1;
        state.col = col;
        sq.lit = 1;
        await moveTo(alien, sq.x, sq.y + 34, 520, 60);
        await bark();
        roundsDone += 1;
        state.rounds = roundsDone;
        await wait(250);
      } else {
        await whine();
        await wait(800);
      }
    }
    // home: hop off the end of the course, then the celebration
    await moveTo(alien, homeX, 650, 560, 60);
    await say("at_line_good_08");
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
