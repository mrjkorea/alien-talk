import Phaser from "phaser";
import { caption, debugLine } from "./chrome";
import { createMode, paintPlace, type Input, type Probe, type RoundMode } from "./modes";
import type { Question } from "../curriculum/questions";
import { arrive } from "./transition";
import { finishMini, makeQuestion, markGameCleared, recordAnswer, world, type GameId } from "./world";

const CAPTION: Record<GameId, string> = {
  dodgeball: "caption_dodgeball",
  tag: "caption_tag",
  simon: "caption_simon",
  hide: "caption_hide",
  hopscotch: "caption_hop",
};

const PRAISE = ["at_line_good_01", "at_line_good_02", "at_line_good_03", "at_line_good_04", "at_line_good_05", "at_line_good_06"];

export class PlayScene extends Phaser.Scene {
  private mode!: RoundMode;
  private corrects = 0;
  private answers = 0;
  private busy = true;
  private keys!: Record<string, Phaser.Input.Keyboard.Key>;
  private hud = { left: false, right: false, up: false, down: false, act: false };
  private prevDown = false;
  private prevSpace = false;
  private prevLeft = false;
  private prevRight = false;
  private prevUp = false;
  private prevHudAct = false;
  private bits: { x: number; y: number; vx: number; vy: number; life: number; color: number }[] = [];
  private fx!: Phaser.GameObjects.Graphics;

  constructor() {
    super("play");
  }

  create(): void {
    arrive(this);
    this.corrects = 0;
    this.answers = 0;
    this.busy = true;
    this.bits = [];
    world.round = 0;
    paintPlace(this, world.game);
    this.fx = this.add.graphics().setDepth(30);
    caption(CAPTION[world.game]);
    this.keys = this.input.keyboard
      ? (this.input.keyboard.addKeys({
          left: Phaser.Input.Keyboard.KeyCodes.LEFT,
          right: Phaser.Input.Keyboard.KeyCodes.RIGHT,
          up: Phaser.Input.Keyboard.KeyCodes.UP,
          down: Phaser.Input.Keyboard.KeyCodes.DOWN,
          space: Phaser.Input.Keyboard.KeyCodes.SPACE,
        }) as Record<string, Phaser.Input.Keyboard.Key>)
      : {};
    this.input.keyboard?.addCapture([
      Phaser.Input.Keyboard.KeyCodes.LEFT,
      Phaser.Input.Keyboard.KeyCodes.RIGHT,
      Phaser.Input.Keyboard.KeyCodes.UP,
      Phaser.Input.Keyboard.KeyCodes.DOWN,
      Phaser.Input.Keyboard.KeyCodes.SPACE,
    ]);
    this.makeHud();
    holdQuestion(makeQuestion());
    this.mode = createMode(this, world.game, {
      question: () => heldQuestion(),
      busy: () => this.busy,
      correct: () => void this.onCorrect(),
      wrong: (id) => void this.onWrong(id),
      audio: (id) => void world.audio?.play(id),
      burst: (x, y, color) => this.burst(x, y, color),
    });
    void this.openRound(false, true);
  }

  update(_time: number, dt: number): void {
    this.mode?.update(dt, this.readInput());
    this.drawBits(dt);
    if (world.debug) {
      debugLine(`play ${world.game} ${world.focus} ${world.kind}\ncorrect ${this.corrects} answers ${this.answers}`);
      window.__AT = {
        game: world.game,
        focus: world.focus,
        kind: world.kind,
        corrects: this.corrects,
        busy: this.busy,
        question: heldQuestion(),
        probe: this.mode?.probe() || null,
        active: true,
      };
    }
  }

  shutdown(): void {
    if (window.__AT) window.__AT.active = false;
  }

  private async openRound(rebuild: boolean, first: boolean): Promise<void> {
    this.busy = true;
    if (rebuild) holdQuestion(makeQuestion());
    this.mode.retarget();
    if (first) await world.audio?.play("at_line_listen");
    await world.audio?.play(heldQuestion().assetId);
    this.busy = false;
  }

  private async onCorrect(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    const question = heldQuestion();
    const outcome = world.pass === "sound" ? recordAnswer(question.target, true) : { event: "none" as const, mastered: false };
    this.corrects += 1;
    this.answers += 1;
    this.burst(960, 540, 0xffd166);
    const praise = this.corrects >= 4 ? "at_line_good_08" : this.corrects >= 3 ? "at_line_good_07" : PRAISE[(this.corrects - 1) % PRAISE.length];
    void world.audio?.play(praise);
    if (outcome.event === "widened") void world.audio?.play("at_line_more_choices");
    await this.delay(560);
    if (world.kind === "mini" && this.answers >= 4) {
      this.finishMini();
      return;
    }
    if (world.kind === "practice" && this.corrects >= 4) {
      if (!this.sys.isActive()) return;
      if (world.pass === "sound") markGameCleared(world.focus, world.game);
      this.mode.destroy();
      this.scene.start("pick");
      return;
    }
    await this.openRound(true, false);
  }

  private async onWrong(choiceId: string): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    const question = heldQuestion();
    const outcome = world.pass === "sound" ? recordAnswer(question.target, false) : { event: "none" as const, mastered: false };
    this.answers += 1;
    const choice = question.choices.find((item) => item.id === choiceId);
    if (choice) await world.audio?.play(choice.assetId);
    if (outcome.event === "narrowed") await world.audio?.play("at_line_two_choices");
    if (world.kind === "mini" && this.answers >= 4) {
      this.finishMini();
      return;
    }
    if (outcome.event !== "none") {
      const next = makeQuestion();
      holdQuestion(next);
      this.mode.retarget();
    }
    await world.audio?.play(heldQuestion().assetId);
    this.busy = false;
  }

  private delay(ms: number): Promise<void> {
    return new Promise((resolve) => {
      window.setTimeout(() => resolve(), ms);
    });
  }

  private finishMini(): void {
    const passed = finishMini(world.focus, this.corrects);
    this.mode.destroy();
    world.route = { scene: "celebrate", passed, correct: this.corrects };
    this.scene.start("celebrate");
  }

  private readInput(): Input {
    const pointer = this.input.activePointer;
    const down = pointer.isDown;
    const pressed = down && !this.prevDown;
    this.prevDown = down;
    const space = !!this.keys.space?.isDown;
    const actPressed = space && !this.prevSpace;
    this.prevSpace = space;
    const hudAct = this.hud.act && !this.prevHudAct;
    this.prevHudAct = this.hud.act;
    const left = !!this.keys.left?.isDown || this.hud.left;
    const right = !!this.keys.right?.isDown || this.hud.right;
    const up = !!this.keys.up?.isDown || this.hud.up;
    const hits = pressed ? this.input.hitTestPointer(pointer) : [];
    const onHud = hits.some((obj) => obj.getData("hud") === true);
    const move = pressed && !onHud && pointer.y < 980;
    const input: Input = {
      left,
      right,
      up,
      down: !!this.keys.down?.isDown || this.hud.down,
      act: space || this.hud.act,
      actPressed: actPressed || hudAct,
      leftPressed: left && !this.prevLeft,
      rightPressed: right && !this.prevRight,
      upPressed: up && !this.prevUp,
      moveX: move ? pointer.x : null,
      moveY: move ? pointer.y : null,
    };
    this.prevLeft = left;
    this.prevRight = right;
    this.prevUp = up;
    return input;
  }

  private burst(x: number, y: number, color: number): void {
    for (let i = 0; i < 16; i++) {
      const a = (Math.PI * 2 * i) / 16;
      this.bits.push({ x, y, vx: Math.cos(a) * (120 + Math.random() * 220), vy: Math.sin(a) * (120 + Math.random() * 220), life: 500, color });
    }
  }

  private drawBits(dt: number): void {
    const g = this.fx;
    g.clear();
    const dtS = Math.min(0.05, dt / 1000);
    for (const bit of this.bits) {
      bit.life -= dt;
      bit.x += bit.vx * dtS;
      bit.y += bit.vy * dtS;
      bit.vy += 400 * dtS;
      g.fillStyle(bit.color, Math.max(0, bit.life / 500));
      g.fillCircle(bit.x, bit.y, 7);
    }
    this.bits = this.bits.filter((bit) => bit.life > 0);
  }

  private makeHud(): void {
    const specs: { x: number; y: number; glyph: string; set: (v: boolean) => void }[] = [
      { x: 110, y: 980, glyph: "◀", set: (v) => (this.hud.left = v) },
      { x: 270, y: 980, glyph: "▶", set: (v) => (this.hud.right = v) },
      { x: 1560, y: 900, glyph: "▲", set: (v) => (this.hud.up = v) },
      { x: 1560, y: 1020, glyph: "▼", set: (v) => (this.hud.down = v) },
      { x: 1760, y: 960, glyph: "●", set: (v) => (this.hud.act = v) },
    ];
    for (const spec of specs) {
      const circle = this.add.circle(spec.x, spec.y, 64, 0x16303a, 0.28).setInteractive().setDepth(40);
      circle.setData("hud", true);
      circle.on("pointerdown", () => spec.set(true));
      circle.on("pointerup", () => spec.set(false));
      circle.on("pointerout", () => spec.set(false));
      this.add
        .text(spec.x, spec.y, spec.glyph, { fontFamily: "Verdana", fontSize: "48px", color: "#ffffff" })
        .setOrigin(0.5)
        .setDepth(41);
    }
  }
}

let currentQuestion: ReturnType<typeof makeQuestion> = {
  mode: "sound",
  target: "a",
  choices: [],
  assetId: "at_sound_a",
  correct: ["a"],
  callText: "a",
};

function holdQuestion(question: ReturnType<typeof makeQuestion>): void {
  currentQuestion = question;
}

function heldQuestion() {
  return currentQuestion;
}

interface AtDebug {
  game: string;
  focus: string;
  kind: string;
  corrects: number;
  busy: boolean;
  question: Question;
  probe: Probe | null;
  active: boolean;
}

declare global {
  interface Window {
    __AT?: AtDebug;
  }
}
