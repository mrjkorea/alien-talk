import Phaser from "phaser";
import type { Question } from "../curriculum/questions";
import { isCorrectChoice } from "../curriculum/questions";
import { Actor, KIDS, paintShip } from "../characters/rig";
import type { GameId } from "./world";
import { world } from "./world";

export interface Input {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  act: boolean;
  actPressed: boolean;
  leftPressed: boolean;
  rightPressed: boolean;
  upPressed: boolean;
  moveX: number | null;
  moveY: number | null;
}

export interface ModeHooks {
  question: () => Question;
  busy: () => boolean;
  correct: () => void;
  wrong: (choiceId: string) => void;
  audio: (id: string) => void;
  burst: (x: number, y: number, color: number) => void;
}

interface Body {
  x: number;
  y: number;
  vx: number;
  vy: number;
  facing: number;
  onGround: boolean;
  goalX: number | null;
  goalY: number | null;
}

export interface RoundMode {
  update(dt: number, input: Input): void;
  retarget(): void;
  destroy(): void;
}

export function createMode(scene: Phaser.Scene, game: GameId, hooks: ModeHooks): RoundMode {
  if (game === "dodgeball") return new Dodgeball(scene, hooks);
  if (game === "tag") return new Tag(scene, hooks);
  if (game === "simon") return new Simon(scene, hooks);
  if (game === "hide") return new Hide(scene, hooks);
  return new Hopscotch(scene, hooks);
}

export function paintPlace(scene: Phaser.Scene, game: GameId): void {
  const g = scene.add.graphics();
  if (game === "dodgeball") {
    g.fillStyle(0x8ecae6, 1);
    g.fillRect(0, 0, 1920, 620);
    g.fillStyle(0xf4a261, 1);
    g.fillRect(0, 620, 1920, 80);
    g.fillStyle(0xe9c46a, 1);
    g.fillRect(0, 700, 1920, 380);
    for (let i = 0; i < 10; i++) {
      g.fillStyle(i % 2 ? 0xd4a017 : 0xc9840a, 1);
      g.fillRect(i * 192, 700, 192, 380);
    }
    g.fillStyle(0xffffff, 0.35);
    g.fillCircle(1680, 180, 70);
    g.lineStyle(8, 0xffffff, 0.8);
    g.strokeCircle(1680, 420, 46);
    return;
  }
  if (game === "tag") {
    g.fillStyle(0x7bdff2, 1);
    g.fillRect(0, 0, 1920, 640);
    g.fillStyle(0x90be6d, 1);
    g.fillRect(0, 640, 1920, 440);
    g.fillStyle(0xf4d35e, 1);
    g.fillCircle(240, 160, 70);
    g.fillStyle(0x577590, 1);
    g.fillRoundedRect(200, 430, 180, 24, 8);
    g.fillRect(280, 450, 16, 190);
    g.fillStyle(0xf94144, 1);
    g.fillRoundedRect(1380, 520, 220, 28, 10);
    g.fillRect(1470, 360, 18, 180);
    return;
  }
  if (game === "simon") {
    g.fillStyle(0x48cae4, 1);
    g.fillRect(0, 0, 1920, 1080);
    g.fillStyle(0xffb703, 1);
    g.fillRect(80, 180, 280, 360);
    g.fillStyle(0xfb8500, 1);
    g.fillRect(420, 240, 220, 300);
    g.fillStyle(0x8ecae6, 1);
    g.fillRect(1500, 200, 300, 340);
    g.fillStyle(0x6c757d, 1);
    g.fillTriangle(0, 780, 1920, 780, 960, 430);
    g.fillStyle(0xadb5bd, 1);
    g.fillTriangle(200, 1080, 1720, 1080, 960, 500);
    g.fillStyle(0xfff3b0, 1);
    for (let i = 0; i < 6; i++) g.fillRect(860, 560 + i * 70, 200 - i * 18, 16);
    return;
  }
  if (game === "hide") {
    g.fillStyle(0x2d6a4f, 1);
    g.fillRect(0, 0, 1920, 1080);
    g.fillStyle(0x1b4332, 1);
    for (let i = 0; i < 18; i++) g.fillCircle(80 + (i * 220) % 1900, 60 + ((i * 90) % 200), 46);
    g.fillStyle(0xbde0fe, 1);
    g.fillRoundedRect(1500, 120, 280, 120, 40);
    g.fillStyle(0x8d99ae, 1);
    g.fillCircle(1640, 180, 36);
    g.fillRect(1560, 210, 16, 40);
    g.fillRect(1700, 210, 16, 40);
    return;
  }
  g.fillStyle(0x90be6d, 1);
  g.fillRect(0, 0, 1920, 1080);
  g.fillStyle(0xee6c4d, 1);
  g.fillRect(1180, 80, 620, 360);
  g.fillStyle(0xffffff, 0.85);
  g.fillRect(1180, 250, 620, 8);
  g.lineStyle(10, 0xffffff, 0.9);
  g.strokeCircle(1680, 150, 36);
  g.lineStyle(8, 0x6c584c, 1);
  g.strokeRect(1600, 40, 14, 160);
  g.fillStyle(0xf8f9fa, 0.9);
  g.fillEllipse(760, 640, 520, 760);
}

function steer(body: Body, input: Input, dt: number, opts: {
  speed: number;
  axis: "x" | "xy";
  jump: boolean;
  floor: number;
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}): void {
  const dtS = Math.min(0.05, dt / 1000);
  const horizontal = (input.right ? 1 : 0) - (input.left ? 1 : 0);
  if (horizontal !== 0) {
    body.goalX = null;
    body.vx = horizontal * opts.speed;
  } else if (input.moveX != null) {
    body.goalX = input.moveX;
    if (opts.axis === "xy" && input.moveY != null) body.goalY = input.moveY;
  }
  if (horizontal === 0) {
    if (body.goalX != null) {
      const dx = body.goalX - body.x;
      if (Math.abs(dx) < 12) {
        body.vx = 0;
        body.goalX = null;
      } else body.vx = Math.sign(dx) * opts.speed;
    } else body.vx = 0;
  }
  if (opts.axis === "xy") {
    const vertical = (input.down ? 1 : 0) - (input.up ? 1 : 0);
    if (vertical !== 0) {
      body.goalY = null;
      body.vy = vertical * opts.speed;
    } else if (body.goalY != null) {
      const dy = body.goalY - body.y;
      if (Math.abs(dy) < 12) {
        body.vy = 0;
        body.goalY = null;
      } else body.vy = Math.sign(dy) * opts.speed;
    } else if (input.moveY == null) body.vy = 0;
    body.y += body.vy * dtS;
  } else if (opts.jump) {
    if ((input.actPressed || input.up) && body.onGround) {
      body.vy = -1040;
      body.onGround = false;
    }
    body.vy += 2600 * dtS;
    body.y += body.vy * dtS;
    if (body.y >= opts.floor) {
      body.y = opts.floor;
      body.vy = 0;
      body.onGround = true;
    }
  }
  body.x += body.vx * dtS;
  body.x = Math.max(opts.minX, Math.min(opts.maxX, body.x));
  body.y = Math.max(opts.minY, Math.min(opts.maxY, body.y));
  if (body.vx > 30) body.facing = 1;
  if (body.vx < -30) body.facing = -1;
}

class Dodgeball implements RoundMode {
  private alien: Actor;
  private zoey: Actor;
  private body: Body;
  private balls: { x: number; y: number; vx: number; vy: number; id: string; node: Phaser.GameObjects.Container; r: number }[] = [];
  private spawn = 0;
  private colors = [0xe63946, 0x4895ef, 0xffb703, 0x80b918];

  constructor(private scene: Phaser.Scene, private hooks: ModeHooks) {
    this.body = { x: 420, y: 860, vx: 0, vy: 0, facing: 1, onGround: true, goalX: null, goalY: null };
    this.alien = new Actor(scene, "alien", "side", 420, 860, world.book);
    this.zoey = new Actor(scene, "zoey", "side", 200, 980, world.book);
    this.zoey.root.setScale(0.85);
    this.retarget();
  }

  retarget(): void {
    for (const ball of this.balls) ball.node.destroy();
    this.balls = [];
    this.spawn = 0;
  }

  update(dt: number, input: Input): void {
    const time = this.scene.time.now;
    steer(this.body, input, dt, { speed: 720, axis: "x", jump: true, floor: 860, minX: 120, maxX: 1800, minY: 0, maxY: 900 });
    this.alien.moving = Math.abs(this.body.vx) > 20 || !this.body.onGround;
    this.alien.facing = this.body.facing;
    this.alien.set(this.body.x, this.body.y);
    const stretch = this.body.onGround ? 1 : 1.08;
    this.alien.root.setScale(1, stretch);
    this.alien.paint(time);
    this.zoey.moving = true;
    this.zoey.set(160 + Math.sin(time / 400) * 80, 990, 1);
    this.zoey.paint(time);
    if (!this.hooks.busy()) {
      this.spawn += dt;
      const q = this.hooks.question();
      const haveCorrect = this.balls.some((ball) => isCorrectChoice(q, ball.id));
      if (this.spawn > 900 || (!haveCorrect && this.balls.length < 3)) {
        this.spawn = 0;
        this.launch(q, !haveCorrect);
      }
      const dtS = Math.min(0.05, dt / 1000);
      let caught = false;
      for (const ball of this.balls) {
        ball.vy += 1400 * dtS;
        ball.x += ball.vx * dtS;
        ball.y += ball.vy * dtS;
        if (ball.y > 820) {
          ball.y = 820;
          ball.vy *= -0.72;
        }
        ball.node.setPosition(ball.x, ball.y);
        ball.node.rotation += ball.vx * dtS * 0.01;
        if (caught) continue;
        const dx = ball.x - this.body.x;
        const dy = ball.y - (this.body.y - 90);
        if (dx * dx + dy * dy < (ball.r + 58) * (ball.r + 58)) {
          caught = true;
          const id = ball.id;
          ball.node.destroy();
          ball.x = -9999;
          this.hooks.burst(this.body.x, this.body.y - 100, 0xffd166);
          if (isCorrectChoice(q, id)) this.hooks.correct();
          else {
            this.hooks.audio("at_line_zoey_yip");
            this.hooks.wrong(id);
          }
        }
      }
      this.balls = this.balls.filter((ball) => ball.x > -200 && ball.x < 2100);
    }
  }

  private launch(q: Question, forceCorrect: boolean): void {
    const choice = forceCorrect ? q.choices.find((item) => isCorrectChoice(q, item.id)) || q.choices[0] : q.choices[Math.floor(Math.random() * q.choices.length)];
    const fromLeft = Math.random() < 0.5;
    const node = badge(this.scene, choice.id === "beep" ? "beep" : choice.label, this.colors[this.balls.length % this.colors.length]);
    const ball = {
      x: fromLeft ? -40 : 1960,
      y: 280 + Math.random() * 220,
      vx: (fromLeft ? 1 : -1) * (340 + Math.random() * 180),
      vy: -200 - Math.random() * 180,
      id: choice.id,
      node,
      r: 46,
    };
    node.setPosition(ball.x, ball.y);
    this.balls.push(ball);
  }

  destroy(): void {
    this.retarget();
    this.alien.destroy();
    this.zoey.destroy();
  }
}

class Tag implements RoundMode {
  private alien: Actor;
  private zoey: Actor;
  private body: Body;
  private kids: { id: string; actor: Actor; vx: number; min: number; max: number }[] = [];
  private call = 0;

  constructor(private scene: Phaser.Scene, private hooks: ModeHooks) {
    this.body = { x: 300, y: 860, vx: 0, vy: 0, facing: 1, onGround: true, goalX: null, goalY: null };
    this.alien = new Actor(scene, "alien", "side", 300, 860, world.book);
    this.zoey = new Actor(scene, "zoey", "side", 140, 980, world.book);
    this.zoey.root.setScale(0.8);
    this.retarget();
  }

  retarget(): void {
    for (const kid of this.kids) kid.actor.destroy();
    this.kids = [];
    const q = this.hooks.question();
    q.choices.forEach((choice, index) => {
      const who = KIDS[index % KIDS.length];
      const actor = new Actor(this.scene, who, "back", 500 + index * 280, 840, world.book);
      actor.setBadge(this.scene, choice.id === "beep" ? "beep" : choice.label);
      this.kids.push({
        id: choice.id,
        actor,
        vx: (index % 2 === 0 ? 1 : -1) * (160 + index * 30),
        min: 280 + index * 40,
        max: 1500 - index * 20,
      });
    });
    this.call = 0;
  }

  update(dt: number, input: Input): void {
    const time = this.scene.time.now;
    steer(this.body, input, dt, { speed: 980, axis: "x", jump: true, floor: 860, minX: 100, maxX: 1820, minY: 0, maxY: 900 });
    this.alien.moving = Math.abs(this.body.vx) > 20;
    this.alien.facing = this.body.facing;
    this.alien.set(this.body.x, this.body.y);
    this.alien.paint(time);
    this.zoey.moving = true;
    this.zoey.set(120 + (time / 20) % 200, 990);
    this.zoey.paint(time);
    if (this.hooks.busy()) return;
    this.call += dt;
    if (this.call > 4200) {
      this.call = 0;
      this.hooks.audio(this.hooks.question().assetId);
    }
    const dtS = Math.min(0.05, dt / 1000);
    const q = this.hooks.question();
    for (const kid of this.kids) {
      kid.actor.root.x += kid.vx * dtS;
      if (kid.actor.root.x < kid.min || kid.actor.root.x > kid.max) kid.vx *= -1;
      kid.actor.facing = kid.vx >= 0 ? 1 : -1;
      kid.actor.moving = true;
      kid.actor.paint(time);
      const dx = kid.actor.root.x - this.body.x;
      const dy = kid.actor.root.y - this.body.y;
      if (dx * dx + dy * dy < 90 * 90) {
        this.hooks.burst(kid.actor.root.x, kid.actor.root.y - 80, 0xfff3b0);
        if (isCorrectChoice(q, kid.id)) this.hooks.correct();
        else this.hooks.wrong(kid.id);
        return;
      }
    }
  }

  destroy(): void {
    for (const kid of this.kids) kid.actor.destroy();
    this.alien.destroy();
    this.zoey.destroy();
  }
}

class Simon implements RoundMode {
  private alien: Actor;
  private zoey: Actor;
  private caller: Actor;
  private body: Body;
  private card: Phaser.GameObjects.Container;
  private wait = 800;
  private window = 0;
  private called: string | null = null;
  private moved = false;
  private originX = 0;
  private originY = 0;

  constructor(private scene: Phaser.Scene, private hooks: ModeHooks) {
    this.body = { x: 960, y: 860, vx: 0, vy: 0, facing: 1, onGround: true, goalX: null, goalY: null };
    this.alien = new Actor(scene, "alien", "front", 960, 860, world.book);
    this.zoey = new Actor(scene, "zoey", "side", 250, 900, world.book);
    this.caller = new Actor(scene, "sam", "front", 420, 620, world.book);
    this.caller.root.setScale(0.8);
    this.card = badge(scene, "?", 0xffffff);
    this.retarget();
  }

  retarget(): void {
    const q = this.hooks.question();
    this.card.destroy();
    const label = q.target === "beep" ? "beep" : q.choices.find((choice) => choice.id === q.target)?.label || q.target;
    this.card = badge(this.scene, label, 0xfff8e7);
    this.wait = 600;
    this.window = 0;
    this.called = null;
  }

  update(dt: number, input: Input): void {
    const time = this.scene.time.now;
    const beforeX = this.body.x;
    const beforeY = this.body.y;
    steer(this.body, input, dt, { speed: 460, axis: "xy", jump: false, floor: 860, minX: 180, maxX: 1740, minY: 560, maxY: 980 });
    const depth = (this.body.y - 560) / 420;
    const scale = 0.62 + depth * 0.55;
    this.alien.root.setScale(scale);
    this.alien.moving = Math.abs(this.body.vx) + Math.abs(this.body.vy) > 20;
    this.alien.set(this.body.x, this.body.y, this.body.facing);
    this.alien.paint(time);
    this.card.setPosition(this.body.x + 70 * scale, this.body.y - 150 * scale);
    this.card.setScale(scale);
    this.zoey.set(220, 920);
    this.zoey.paint(time);
    this.caller.mood = this.called ? "talk" : "idle";
    this.caller.paint(time);
    if (this.hooks.busy()) return;
    if (this.window > 0) {
      if (input.left || input.right || input.up || input.down || input.actPressed || input.moveX != null) this.moved = true;
      if (Math.abs(this.body.x - beforeX) + Math.abs(this.body.y - beforeY) > 6) this.moved = true;
      this.window -= dt;
      if (this.window <= 0) this.resolve();
      return;
    }
    this.wait -= dt;
    if (this.wait <= 0) this.callOne();
  }

  private callOne(): void {
    const q = this.hooks.question();
    const roll = Math.random();
    const choice = roll < 0.55 ? q.choices.find((item) => isCorrectChoice(q, item.id)) || q.choices[0] : q.choices[Math.floor(Math.random() * q.choices.length)];
    this.called = choice.id;
    this.moved = false;
    this.originX = this.body.x;
    this.originY = this.body.y;
    this.window = 2100;
    this.caller.mood = "talk";
    this.hooks.audio(choice.assetId);
  }

  private resolve(): void {
    const q = this.hooks.question();
    const id = this.called || q.target;
    const match = isCorrectChoice(q, id);
    const stepped = this.moved || Math.abs(this.body.x - this.originX) + Math.abs(this.body.y - this.originY) > 24;
    this.window = 0;
    this.called = null;
    this.wait = 900;
    if (match && stepped) this.hooks.correct();
    else if (!match && !stepped) this.hooks.correct();
    else this.hooks.wrong(id);
  }

  destroy(): void {
    this.alien.destroy();
    this.zoey.destroy();
    this.caller.destroy();
    this.card.destroy();
  }
}

class Hide implements RoundMode {
  private alien: Actor;
  private zoey: Actor;
  private body: Body;
  private spots: { x: number; y: number; id: string | null; node: Phaser.GameObjects.Container; found: boolean }[] = [];
  private call = 0;

  constructor(private scene: Phaser.Scene, private hooks: ModeHooks) {
    this.body = { x: 960, y: 860, vx: 0, vy: 0, facing: 1, onGround: true, goalX: null, goalY: null };
    this.alien = new Actor(scene, "alien", "top", 960, 860, world.book);
    this.zoey = new Actor(scene, "zoey", "top", 200, 200, world.book);
    this.zoey.root.setScale(0.7);
    this.retarget();
  }

  retarget(): void {
    for (const spot of this.spots) spot.node.destroy();
    this.spots = [];
    const places = [
      [280, 240],
      [640, 180],
      [1040, 260],
      [1460, 200],
      [320, 560],
      [780, 640],
      [1200, 520],
      [1600, 680],
      [500, 900],
      [1500, 920],
    ];
    const q = this.hooks.question();
    places.forEach((place, index) => {
      const choice = q.choices[index];
      const node = bush(this.scene, index % 2 === 0);
      node.setPosition(place[0], place[1]);
      this.spots.push({ x: place[0], y: place[1], id: choice ? choice.id : null, node, found: false });
    });
    const ship = this.scene.add.container(1640, 180);
    const g = this.scene.add.graphics();
    paintShip(g, 0, 10, 1);
    ship.add(g);
    ship.setDepth(1);
    this.spots.push({ x: 1640, y: 220, id: null, node: ship, found: false });
    this.call = 0;
  }

  update(dt: number, input: Input): void {
    const time = this.scene.time.now;
    steer(this.body, input, dt, { speed: 520, axis: "xy", jump: false, floor: 980, minX: 80, maxX: 1840, minY: 120, maxY: 1000 });
    this.alien.moving = Math.abs(this.body.vx) + Math.abs(this.body.vy) > 20;
    this.alien.set(this.body.x, this.body.y, this.body.facing);
    this.alien.root.setDepth(this.body.y);
    this.alien.paint(time);
    this.zoey.moving = true;
    this.zoey.mood = "talk";
    this.zoey.set(180 + Math.sin(time / 500) * 40, 180 + Math.cos(time / 700) * 30);
    this.zoey.paint(time);
    if (this.hooks.busy()) return;
    this.call += dt;
    if (this.call > 5000) {
      this.call = 0;
      this.hooks.audio(this.hooks.question().assetId);
    }
    const searching = input.actPressed || input.moveX != null;
    if (!searching) return;
    const q = this.hooks.question();
    for (const spot of this.spots) {
      const dx = spot.x - this.body.x;
      const dy = spot.y - this.body.y;
      const near = dx * dx + dy * dy < 120 * 120;
      const clicked = input.moveX != null && (input.moveX - spot.x) ** 2 + ((input.moveY || 0) - spot.y) ** 2 < 140 * 140;
      if (!near && !clicked) continue;
      if (!spot.id) {
        spot.node.setScale(1.08);
        return;
      }
      this.hooks.burst(spot.x, spot.y, 0xffe066);
      if (isCorrectChoice(q, spot.id)) this.hooks.correct();
      else this.hooks.wrong(spot.id);
      return;
    }
  }

  destroy(): void {
    for (const spot of this.spots) spot.node.destroy();
    this.alien.destroy();
    this.zoey.destroy();
  }
}

class Hopscotch implements RoundMode {
  private alien: Actor;
  private zoey: Actor;
  private row = 0;
  private lane = 0;
  private squares: { row: number; lane: number; id: string; node: Phaser.GameObjects.Container }[] = [];
  private hopping = false;

  constructor(private scene: Phaser.Scene, private hooks: ModeHooks) {
    this.alien = new Actor(scene, "alien", "front", 760, 980, world.book);
    this.zoey = new Actor(scene, "zoey", "side", 200, 980, world.book);
    this.retarget();
  }

  retarget(): void {
    for (const square of this.squares) square.node.destroy();
    this.squares = [];
    this.row = 0;
    this.lane = 0;
    const q = this.hooks.question();
    const colors = [0xfff1, 0xffd6e0, 0xfff3bf, 0xcde7ff];
    for (let row = 0; row < 5; row++) {
      q.choices.forEach((choice, lane) => {
        const node = badge(this.scene, choice.id === "beep" ? "beep" : choice.label, colors[lane % colors.length]);
        const pos = this.pos(row, lane, q.choices.length);
        node.setPosition(pos.x, pos.y);
        node.setScale(pos.scale);
        this.squares.push({ row, lane, id: choice.id, node });
      });
    }
    this.placeAlien();
  }

  update(dt: number, input: Input): void {
    const time = this.scene.time.now;
    this.zoey.set(180, 990);
    this.zoey.paint(time);
    this.alien.paint(time);
    if (this.hooks.busy() || this.hopping) return;
    const q = this.hooks.question();
    const lanes = q.choices.length;
    if (input.leftPressed) this.lane = Math.max(0, this.lane - 1);
    if (input.rightPressed) this.lane = Math.min(lanes - 1, this.lane + 1);
    if (input.moveX != null) {
      let best = this.lane;
      let bestDist = 9999;
      for (let lane = 0; lane < lanes; lane++) {
        const pos = this.pos(Math.min(4, this.row), lane, lanes);
        const dist = Math.abs(pos.x - input.moveX) + Math.abs(pos.y - (input.moveY || pos.y));
        if (dist < bestDist) {
          bestDist = dist;
          best = lane;
        }
      }
      this.lane = best;
    }
    this.placeAlien();
    if (input.actPressed || input.upPressed || input.moveX != null) this.hop();
  }

  private hop(): void {
    const q = this.hooks.question();
    const lanes = q.choices.length;
    const lane = Math.max(0, Math.min(lanes - 1, this.lane));
    const square = this.squares.find((item) => item.row === this.row && item.lane === lane);
    if (!square) return;
    this.hopping = true;
    const pos = this.pos(this.row, lane, lanes);
    this.scene.tweens.add({
      targets: this.alien.root,
      x: pos.x,
      y: pos.y + 40,
      scaleX: pos.scale,
      scaleY: pos.scale * 1.12,
      duration: 260,
      ease: "Quad.easeOut",
      onComplete: () => {
        this.hopping = false;
        this.alien.root.setScale(pos.scale);
        if (isCorrectChoice(q, square.id)) {
          this.hooks.burst(pos.x, pos.y, 0xffd166);
          this.row += 1;
          if (this.row >= 5) this.hooks.correct();
          else this.placeAlien();
        } else {
          this.hooks.wrong(square.id);
          this.placeAlien();
        }
      },
    });
  }

  private placeAlien(): void {
    const q = this.hooks.question();
    const pos = this.pos(Math.max(0, this.row - 1), this.lane, q.choices.length);
    const y = this.row === 0 ? 1000 : pos.y + 70;
    const x = this.row === 0 ? this.pos(0, this.lane, q.choices.length).x : pos.x;
    this.alien.set(x, y);
    this.alien.root.setScale(this.row === 0 ? 1 : pos.scale);
  }

  private pos(row: number, lane: number, lanes: number): { x: number; y: number; scale: number } {
    const scale = 1 - row * 0.1;
    const y = 860 - row * 130;
    const spread = 180 * scale;
    const x = 760 + (lane - (lanes - 1) / 2) * spread;
    return { x, y, scale };
  }

  destroy(): void {
    for (const square of this.squares) square.node.destroy();
    this.alien.destroy();
    this.zoey.destroy();
  }
}

function badge(scene: Phaser.Scene, label: string, color: number): Phaser.GameObjects.Container {
  const g = scene.add.graphics();
  g.fillStyle(color, 1);
  g.fillCircle(0, 0, 46);
  g.lineStyle(7, 0x16303a, 1);
  g.strokeCircle(0, 0, 46);
  const node = scene.add.container(0, 0, [g]);
  if (label === "beep") {
    g.lineStyle(5, 0x7b2cbf, 1);
    g.strokeCircle(-10, 2, 8);
    g.strokeCircle(4, -6, 12);
    g.strokeCircle(18, -16, 6);
  } else {
    const text = scene.add
      .text(0, -2, label, { fontFamily: "Verdana, sans-serif", fontSize: "42px", color: "#16303a", fontStyle: "700" })
      .setOrigin(0.5);
    node.add(text);
  }
  return node;
}

function bush(scene: Phaser.Scene, crate: boolean): Phaser.GameObjects.Container {
  const g = scene.add.graphics();
  if (crate) {
    g.fillStyle(0xbc6c25, 1);
    g.fillRoundedRect(-40, -36, 80, 72, 8);
    g.lineStyle(4, 0x7f4f24, 1);
    g.strokeRoundedRect(-40, -36, 80, 72, 8);
  } else {
    g.fillStyle(0x40916c, 1);
    g.fillCircle(-16, 0, 32);
    g.fillCircle(18, -6, 36);
    g.fillCircle(0, -20, 28);
  }
  return scene.add.container(0, 0, [g]);
}
