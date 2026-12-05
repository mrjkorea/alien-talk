import Phaser from "phaser";
import { Actor, KIDS, paintShip } from "../characters/rig";
import { queueSpriteParts } from "../characters/sprites";
import { arrive, loadLetterPictures } from "./transition";
import { letterState } from "../curriculum/progress";
import { caption } from "./chrome";
import { GAME_IDS, bonusOpen, canOpen, ensureFinale, ensureLetter, entryOf, order, readyForMini, save, world, type GameId } from "./world";

export class TapScene extends Phaser.Scene {
  constructor() {
    super("tap");
  }

  preload(): void {
    // Cut-out character parts are small; load them once, before the first Actor is built.
    queueSpriteParts(this, world.book);
  }

  create(): void {
    arrive(this);
    this.cameras.main.setBackgroundColor("#8ecae6");
    const g = this.add.graphics();
    g.fillStyle(0x90be6d, 1);
    g.fillRect(0, 780, 1920, 300);
    const alien = new Actor(this, "alien", "front", 820, 820, world.book);
    const zoey = new Actor(this, "zoey", "side", 1120, 860, world.book);
    this.time.addEvent({
      delay: 30,
      loop: true,
      callback: () => {
        alien.mood = "happy";
        alien.paint(this.time.now);
        zoey.paint(this.time.now);
        alien.root.y = 820 + Math.sin(this.time.now / 280) * 10;
      },
    });
    const returning = world.progress.openingSeen || world.progress.unlocked > 1;
    caption(returning ? "welcome_back" : "tap_start");
    this.input.once("pointerdown", () => void this.start(returning));
    this.input.keyboard?.once("keydown-SPACE", () => void this.start(returning));
  }

  private async start(returning: boolean): Promise<void> {
    world.audio?.unlock();
    await world.audio?.play(returning ? "at_line_welcome_back" : "at_line_tap_start");
    if (!world.progress.openingSeen) {
      world.route = { scene: "story", which: "opening", next: "map" };
      this.scene.start("story");
      return;
    }
    this.scene.start("map");
  }
}

export class MapScene extends Phaser.Scene {
  private nodes: { letter: string; x: number; y: number; index: number }[] = [];
  private cursor = 0;

  constructor() {
    super("map");
  }

  create(): void {
    arrive(this);
    this.cameras.main.setBackgroundColor("#caf0f8");
    const g = this.add.graphics();
    g.fillStyle(0xfff6e4, 1);
    g.fillRoundedRect(80, 40, 1760, 980, 36);
    const groups = world.syllables?.groups || [];
    this.nodes = [];
    const left = 220;
    const right = 1520;
    groups.forEach((group, gi) => {
      const y = 230 + gi * 155;
      group.forEach((letter, i) => {
        const span = Math.max(1, group.length - 1);
        const x = group.length === 1 ? (left + right) / 2 : left + (i * (right - left)) / span;
        this.nodes.push({ letter, x, y, index: entryOf(letter).index });
      });
    });
    g.lineStyle(8, 0x90be6d, 1);
    for (let i = 1; i < this.nodes.length; i++) {
      const a = this.nodes[i - 1];
      const b = this.nodes[i];
      if (b.x > a.x) g.lineBetween(a.x, a.y, b.x, b.y);
    }
    const openIndex = this.nodes.findIndex((node) => node.index === world.progress.unlocked);
    this.cursor = openIndex >= 0 ? openIndex : 0;
    for (const node of this.nodes) {
      const open = canOpen(node.index);
      const passed = world.progress.letters[node.letter]?.mini === "pass";
      const circle = this.add.circle(node.x, node.y, 46, passed ? 0xffd166 : open ? 0xffffff : 0xd8dee4, 1);
      circle.setStrokeStyle(8, open ? 0x16303a : 0x9aa5ad);
      const text = this.add
        .text(node.x, node.y - 2, node.letter, {
          fontFamily: "Verdana, sans-serif",
          fontSize: "40px",
          color: open ? "#16303a" : "#8d99ae",
          fontStyle: "700",
        })
        .setOrigin(0.5);
      if (open) {
        circle.setInteractive();
        circle.on("pointerdown", () => this.enter(node.letter));
        text.setInteractive();
        text.on("pointerdown", () => this.enter(node.letter));
      }
    }
    const here = this.nodes[this.cursor];
    if (here) new Actor(this, "alien", "front", here.x + 96, here.y + 56, world.book).paint(0);
    const zoey = new Actor(this, "zoey", "side", 140, 1010, world.book);
    zoey.root.setScale(0.62);
    zoey.paint(0);
    caption("map_hint");
    this.input.keyboard?.on("keydown-LEFT", () => this.move(-1));
    this.input.keyboard?.on("keydown-RIGHT", () => this.move(1));
    this.input.keyboard?.on("keydown-UP", () => this.move(-1));
    this.input.keyboard?.on("keydown-DOWN", () => this.move(1));
    this.input.keyboard?.on("keydown-SPACE", () => {
      const node = this.nodes[this.cursor];
      if (node && canOpen(node.index)) this.enter(node.letter);
    });
    const bonus = this.add.circle(1760, 120, 54, bonusOpen() ? 0xff8fab : 0xd8dee4, 1).setStrokeStyle(8, 0x16303a);
    bonus.setInteractive();
    bonus.on("pointerdown", () => {
      if (!bonusOpen()) {
        caption("bonus_locked");
        return;
      }
      this.scene.start("bonus");
    });
    this.add.text(1760, 116, "♪", { fontSize: "42px", color: "#16303a" }).setOrigin(0.5);
  }

  private move(step: number): void {
    const open = this.nodes.filter((node) => canOpen(node.index));
    if (!open.length) return;
    const current = this.nodes[this.cursor];
    let index = open.findIndex((node) => node.letter === current?.letter);
    if (index < 0) index = 0;
    index = (index + step + open.length) % open.length;
    const next = open[index];
    this.cursor = this.nodes.findIndex((node) => node.letter === next.letter);
    this.scene.restart();
  }

  private enter(letter: string): void {
    void this.openLetter(letter);
  }

  private async openLetter(letter: string): Promise<void> {
    await ensureLetter(letter);
    world.focus = letter;
    world.pass = "sound";
    world.kind = "practice";
    const row = letterState(world.progress, letter);
    if (!row.slides) this.scene.start("slides");
    else if (!row.rap) this.scene.start("rap");
    else this.scene.start("pick");
  }
}

export class SlidesScene extends Phaser.Scene {
  private index = 0;
  private slides: { imageId: string; lineId: string }[] = [];
  private gen = 0;

  constructor() {
    super("slides");
  }

  create(): void {
    arrive(this);
    this.cameras.main.setBackgroundColor("#fff6e4");
    this.slides = world.book?.slidesFor(world.focus) || [];
    if (!this.slides.length) this.slides = [{ imageId: "", lineId: "" }];
    caption("slides");
    void this.begin();
  }

  private async begin(): Promise<void> {
    await ensureLetter(world.focus);
    const jobs = world.book?.letterImages(world.syllables, world.focus) || [];
    await loadLetterPictures(this, jobs);
    this.show();
    this.time.delayedCall(400, () => {
      this.input.on("pointerdown", () => this.skip());
      this.input.keyboard?.on("keydown-SPACE", () => this.skip());
      this.input.keyboard?.on("keydown-RIGHT", () => this.skip());
    });
  }

  private show(): void {
    const my = ++this.gen;
    this.children.removeAll();
    const slide = this.slides[this.index];
    const entry = entryOf(world.focus);
    const url = slide.imageId ? world.book?.note(slide.imageId) : null;
    if (url && this.textures.exists(slide.imageId)) {
      this.add.image(960, 500, slide.imageId).setDisplaySize(1400, 788);
    } else {
      const actor = new Actor(this, "amy", "front", 520, 860, world.book);
      actor.mood = "talk";
      actor.paint(0);
      new Actor(this, "alien", "front", 1100, 860, world.book).paint(0);
      this.add
        .text(960, 360, entry.letter, { fontFamily: "Verdana", fontSize: "180px", color: "#16303a", fontStyle: "700" })
        .setOrigin(0.5);
    }
    void this.play(my, slide.lineId, entry.game_call_asset);
  }

  private async play(my: number, lineId: string, callId: string): Promise<void> {
    if (lineId) await world.audio?.play(lineId);
    else await world.audio?.play(callId);
    if (my !== this.gen) return;
    this.advance();
  }

  private skip(): void {
    world.audio?.stop();
    this.gen += 1;
    this.advance();
  }

  private advance(): void {
    this.index += 1;
    if (this.index >= this.slides.length) {
      letterState(world.progress, world.focus).slides = true;
      save();
      this.scene.start("rap");
      return;
    }
    this.show();
  }
}

export class RapScene extends Phaser.Scene {
  private gen = 0;
  private actors: Actor[] = [];
  private moved = false;

  constructor() {
    super("rap");
  }

  create(): void {
    arrive(this);
    this.gen += 1;
    this.moved = false;
    this.actors = [];
    this.cameras.main.setBackgroundColor("#ffd6e0");
    caption("rap");
    const cast = ["ben", "mia", "sam", "amy", "alien"] as const;
    cast.forEach((who, i) => {
      const actor = new Actor(this, who, "front", 280 + i * 300, 860, world.book);
      actor.mood = "happy";
      this.actors.push(actor);
    });
    this.time.addEvent({
      delay: 40,
      loop: true,
      callback: () => {
        for (const actor of this.actors) {
          actor.moving = true;
          actor.root.y = 860 - Math.abs(Math.sin(this.time.now / 140 + actor.root.x)) * 30;
          actor.paint(this.time.now);
        }
      },
    });
    this.time.delayedCall(400, () => {
      this.input.once("pointerdown", () => this.finish());
      this.input.keyboard?.once("keydown-SPACE", () => this.finish());
    });
    void this.play(this.gen);
  }

  private async play(my: number): Promise<void> {
    await ensureLetter(world.focus);
    if (my !== this.gen) return;
    await world.audio?.play(`at_line_rapintro_${world.focus}`);
    if (my !== this.gen) return;
    await world.audio?.play(`at_rap_${world.focus}`);
    if (my !== this.gen) return;
    this.finish();
  }

  private finish(): void {
    if (this.moved) return;
    this.moved = true;
    this.gen += 1;
    world.audio?.stop();
    letterState(world.progress, world.focus).rap = true;
    save();
    this.scene.start("pick");
  }
}

export class PickScene extends Phaser.Scene {
  constructor() {
    super("pick");
  }

  create(): void {
    arrive(this);
    this.cameras.main.setBackgroundColor("#fff6e4");
    caption("pick_game");
    void world.audio?.play("at_line_pick_game");
    GAME_IDS.forEach((id, i) => {
      const x = 280 + i * 320;
      const done = !!world.progress.letters[world.focus]?.games?.includes(id);
      const circle = this.add.circle(x, 520, 110, done ? 0xffd166 : 0xffffff, 1).setStrokeStyle(10, 0x16303a).setInteractive();
      drawGameMark(this, id, x, 520);
      circle.on("pointerdown", () => this.pick(id, "practice"));
    });
    if (world.pass === "sound" && readyForMini(world.focus)) {
      const mini = this.add.circle(960, 860, 80, 0xff8fab, 1).setStrokeStyle(10, 0x16303a).setInteractive();
      this.add.text(960, 848, "★", { fontSize: "64px" }).setOrigin(0.5);
      mini.on("pointerdown", () => {
        world.game = GAME_IDS[world.progress.miniSkin % GAME_IDS.length];
        this.pick(world.game, "mini");
      });
    }
    const back = this.add.circle(120, 120, 48, 0xffffff, 1).setStrokeStyle(8, 0x16303a).setInteractive();
    this.add.text(120, 112, "←", { fontSize: "40px", color: "#16303a" }).setOrigin(0.5);
    back.on("pointerdown", () => {
      const pass = world.pass;
      world.pass = "sound";
      this.scene.start(pass === "name" ? "bonus" : "map");
    });
    new Actor(this, "zoey", "side", 200, 980, world.book).paint(0);
    this.input.keyboard?.on("keydown-ONE", () => this.pick("dodgeball", "practice"));
    this.input.keyboard?.on("keydown-TWO", () => this.pick("tag", "practice"));
    this.input.keyboard?.on("keydown-THREE", () => this.pick("simon", "practice"));
    this.input.keyboard?.on("keydown-FOUR", () => this.pick("hide", "practice"));
    this.input.keyboard?.on("keydown-FIVE", () => this.pick("hopscotch", "practice"));
  }

  private pick(game: GameId, kind: "practice" | "mini"): void {
    world.game = game;
    world.kind = kind;
    this.scene.start("shout");
  }
}

export class ShoutScene extends Phaser.Scene {
  private started = false;
  private visit = 0;
  constructor() {
    super("shout");
  }

  create(): void {
    arrive(this);
    this.visit += 1;
    this.started = false;
    const visit = this.visit;
    this.cameras.main.setBackgroundColor("#ffe566");
    const who = KIDS[GAME_IDS.indexOf(world.game) % KIDS.length];
    const actor = new Actor(this, who, "front", 960, 860, world.book);
    actor.mood = "happy";
    actor.paint(0);
    caption(world.game === "hopscotch" ? "caption_hop" : world.game === "hide" ? "caption_hide" : world.game === "simon" ? "caption_simon" : world.game === "tag" ? "caption_tag" : "caption_dodgeball");
    this.time.delayedCall(400, () => {
      this.input.once("pointerdown", () => this.go());
      this.input.keyboard?.once("keydown-SPACE", () => this.go());
    });
    void this.play(visit);
  }

  private async play(visit: number): Promise<void> {
    const videoId = `at_vid_shout_${world.game}`;
    const url = world.book?.note(videoId);
    if (url) {
      const done = await playClip(url);
      if (visit !== this.visit) return;
      if (done) {
        this.go();
        return;
      }
    }
    const intro = `at_line_intro_${world.game === "hide" ? "hide" : world.game === "hopscotch" ? "hopscotch" : world.game === "simon" ? "simon" : world.game === "tag" ? "tag" : "dodgeball"}`;
    await world.audio?.play(intro);
    if (visit !== this.visit) return;
    this.go();
  }

  private go(): void {
    if (this.started) return;
    this.started = true;
    this.scene.start("play");
  }
}

export class CelebrateScene extends Phaser.Scene {
  private moved = false;
  private visit = 0;
  constructor() {
    super("celebrate");
  }

  create(): void {
    arrive(this);
    this.visit += 1;
    this.moved = false;
    const visit = this.visit;
    const route = world.route.scene === "celebrate" ? world.route : { scene: "celebrate" as const, passed: true, correct: 4 };
    this.cameras.main.setBackgroundColor(route.passed ? "#ffd166" : "#fff6e4");
    KIDS.forEach((who, i) => {
      const actor = new Actor(this, who, "front", 300 + i * 280, 860, world.book);
      actor.mood = route.passed ? "happy" : "worry";
      actor.paint(0);
    });
    const zoey = new Actor(this, "zoey", "side", 1500, 900, world.book);
    zoey.mood = route.passed ? "happy" : "worry";
    zoey.paint(0);
    const alien = new Actor(this, "alien", "front", 960, 700, world.book);
    alien.mood = "happy";
    alien.paint(0);
    caption(route.passed ? "the_end" : "continue");
    this.time.delayedCall(400, () => {
      this.input.once("pointerdown", () => this.next(route.passed));
      this.input.keyboard?.once("keydown-SPACE", () => this.next(route.passed));
    });
    void this.play(route.passed, visit);
  }

  private async play(passed: boolean, visit: number): Promise<void> {
    await world.audio?.play(passed ? "at_line_mini_pass" : "at_line_mini_retry");
    if (visit !== this.visit) return;
    await world.audio?.play(passed ? "at_line_zoey_celebrate" : "at_line_zoey_whine_soft");
    if (visit !== this.visit) return;
    await world.audio?.play(passed ? "at_line_cheer_group" : "at_line_cheer_04");
    if (visit !== this.visit) return;
    this.next(passed);
  }

  private next(passed: boolean): void {
    if (this.moved) return;
    this.moved = true;
    const entry = entryOf(world.focus);
    const groups = world.syllables?.groups || [];
    const group = groups[entry.group - 1] || [];
    const last = group[group.length - 1] === entry.letter;
    if (world.pass === "sound" && last && !world.progress.groupBeats.includes(entry.group)) {
      world.progress.groupBeats.push(entry.group);
      save();
      const next = entry.index >= order().length ? "bonus" : "map";
      world.route = { scene: "story", which: `g${entry.group}`, next };
      this.scene.start("story");
      return;
    }
    if (entry.index >= order().length && !world.progress.endingSeen) {
      world.route = { scene: "story", which: "ending", next: "map" };
      this.scene.start("story");
      return;
    }
    void passed;
    this.scene.start("map");
  }
}

export class StoryScene extends Phaser.Scene {
  private moved = false;
  private visit = 0;
  constructor() {
    super("story");
  }

  create(): void {
    arrive(this);
    this.visit += 1;
    this.moved = false;
    const visit = this.visit;
    const which = world.route.scene === "story" ? world.route.which : "opening";
    this.cameras.main.setBackgroundColor("#8ecae6");
    const g = this.add.graphics();
    g.fillStyle(0x90be6d, 1);
    g.fillRect(0, 760, 1920, 320);
    if (which === "g5") this.stageFinale();
    else {
      paintShip(g, 960, 300, 1.6);
      const alien = new Actor(this, "alien", "front", 1180, 820, world.book);
      alien.mood = "talk";
      alien.paint(0);
      KIDS.forEach((who, i) => new Actor(this, who, "front", 180 + i * 230, 860, world.book).paint(0));
      new Actor(this, "zoey", "side", 1560, 900, world.book).paint(0);
    }
    caption("story");
    this.time.delayedCall(400, () => {
      this.input.once("pointerdown", () => this.done(which));
      this.input.keyboard?.once("keydown-SPACE", () => this.done(which));
    });
    void this.play(which, visit);
  }

  /** Group 5's last frame: the cast turned toward Zoey. */
  private stageFinale(): void {
    const zoey = new Actor(this, "zoey", "side", 960, 900, world.book);
    zoey.paint(0);
    const cast: { who: "amy" | "ben" | "mia" | "sam" | "alien"; x: number }[] = [
      { who: "amy", x: 260 },
      { who: "ben", x: 480 },
      { who: "alien", x: 700 },
      { who: "mia", x: 1220 },
      { who: "sam", x: 1480 },
    ];
    for (const member of cast) {
      const actor = new Actor(this, member.who, "side", member.x, 860, world.book);
      actor.set(member.x, 860, member.x < 960 ? 1 : -1);
      actor.mood = member.who === "alien" ? "talk" : "worry";
      actor.paint(0);
    }
  }

  private async play(which: string, visit: number): Promise<void> {
    if (which.startsWith("g")) await world.book?.ensurePart(which);
    if (visit !== this.visit || this.moved) return;
    if (which === "g5" || which === "ending") await ensureFinale();
    if (visit !== this.visit || this.moved) return;
    if (which === "g5") {
      await this.playGroupFive(visit);
      if (visit !== this.visit) return;
      this.done(which);
      return;
    }
    const videoId = which === "opening" ? "at_vid_opening" : which === "ending" ? "at_vid_ending" : `at_vid_${which}`;
    const url = world.book?.note(videoId);
    if (url) {
      const played = await playClip(url);
      if (visit !== this.visit) return;
      if (played) {
        this.done(which);
        return;
      }
    }
    if (which === "opening") {
      await world.audio?.play("at_line_alien_curious");
      if (visit !== this.visit) return;
      await world.audio?.play("at_line_tap_start");
    } else if (which.startsWith("g")) {
      const line = `at_line_alien_${which}`;
      await world.audio?.play(line);
      if (visit !== this.visit) return;
      await world.audio?.play("at_line_alien_happy");
    } else {
      await world.audio?.play("at_line_cheer_group");
      if (visit !== this.visit) return;
      await world.audio?.play("at_line_zoey_celebrate");
    }
    if (visit !== this.visit) return;
    this.done(which);
  }

  /**
   * at_vid_g5 ends on the cast looking at Zoey. Hold that frame, play the
   * meaning line and Mia's reaction over it, then the ending, then the names pass.
   */
  private async playGroupFive(visit: number): Promise<void> {
    const url = world.book?.note("at_vid_g5");
    const held = url ? await playClip(url, true) : false;
    if (visit !== this.visit || this.moved) return;
    if (!held) await world.audio?.play("at_line_alien_g5");
    if (visit !== this.visit || this.moved) return;
    await world.audio?.play("at_line_g5_meaning");
    if (visit !== this.visit || this.moved) return;
    await world.audio?.play("at_line_g5_reaction");
    if (visit !== this.visit || this.moved) return;
    releaseClip();
    const ending = world.book?.note("at_vid_ending");
    if (ending) {
      await playClip(ending);
      return;
    }
    await world.audio?.play("at_line_cheer_group");
    await world.audio?.play("at_line_zoey_celebrate");
  }

  private done(which: string): void {
    if (this.moved) return;
    this.moved = true;
    world.audio?.stop();
    releaseClip();
    if (which === "opening") world.progress.openingSeen = true;
    if (which === "ending" || which === "g5") {
      world.progress.endingSeen = true;
      world.progress.bonusUnlocked = true;
    }
    save();
    const next = which === "g5" ? "bonus" : world.route.scene === "story" ? world.route.next : "map";
    this.scene.start(next === "bonus" ? "bonus" : "map");
  }
}

export class BonusScene extends Phaser.Scene {
  constructor() {
    super("bonus");
  }

  create(): void {
    arrive(this);
    this.cameras.main.setBackgroundColor("#fff6e4");
    if (!bonusOpen()) {
      caption("bonus_locked");
      this.input.once("pointerdown", () => this.scene.start("map"));
      return;
    }
    caption("names");
    void ensureFinale();
    this.add.text(160, 80, "♪", { fontSize: "64px", color: "#16303a" });
    world.songs.forEach((style, i) => {
      const x = 180 + (i % 5) * 200;
      const y = 240 + Math.floor(i / 5) * 180;
      const circle = this.add.circle(x, y, 64, 0xffd166, 1).setStrokeStyle(8, 0x16303a).setInteractive();
      circle.on("pointerdown", () => void world.audio?.play(`at_song_${style}`));
    });
    orderAlphabet().forEach((letter, i) => {
      const col = i % 13;
      const row = Math.floor(i / 13);
      const x = 180 + col * 120;
      const y = 680 + row * 140;
      const circle = this.add.circle(x, y, 42, 0xffffff, 1).setStrokeStyle(6, 0x16303a).setInteractive();
      this.add.text(x, y - 2, letter.toUpperCase(), { fontFamily: "Verdana", fontSize: "28px", color: "#16303a", fontStyle: "700" }).setOrigin(0.5);
      circle.on("pointerdown", () => {
        world.focus = letter;
        world.pass = "name";
        world.kind = "practice";
        world.game = "dodgeball";
        this.scene.start("pick");
      });
    });
    const back = this.add.circle(1760, 120, 50, 0xffffff, 1).setStrokeStyle(8, 0x16303a).setInteractive();
    this.add.text(1760, 112, "←", { fontSize: "42px", color: "#16303a" }).setOrigin(0.5);
    back.on("pointerdown", () => {
      world.pass = "sound";
      this.scene.start("map");
    });
  }
}

function drawGameMark(scene: Phaser.Scene, id: GameId, x: number, y: number): void {
  const g = scene.add.graphics();
  if (id === "dodgeball") {
    g.fillStyle(0xe23b3b, 1);
    g.fillCircle(x, y, 36);
    g.fillStyle(0xffffff, 0.45);
    g.fillCircle(x - 12, y - 12, 10);
  } else if (id === "tag") {
    g.fillStyle(0xf6c7a8, 1);
    g.fillCircle(x, y - 18, 14);
    g.fillStyle(0xe23b3b, 1);
    g.fillRoundedRect(x - 16, y - 2, 32, 26, 8);
    g.fillStyle(0xffffff, 1);
    g.fillRect(x - 16, y + 8, 32, 6);
    g.fillStyle(0x3d6ea8, 1);
    g.fillRoundedRect(x - 14, y + 22, 12, 16, 4);
    g.fillRoundedRect(x + 2, y + 22, 12, 16, 4);
  } else if (id === "simon") {
    g.fillStyle(0xfff6e4, 1);
    g.fillRoundedRect(x - 26, y - 36, 52, 70, 8);
    g.lineStyle(6, 0x16303a, 1);
    g.strokeRoundedRect(x - 26, y - 36, 52, 70, 8);
  } else if (id === "hide") {
    g.fillStyle(0x2d6a4f, 1);
    g.fillEllipse(x, y + 8, 80, 42);
    g.fillStyle(0x40916c, 1);
    g.fillEllipse(x - 16, y - 10, 44, 30);
    g.fillStyle(0xff8eb8, 1);
    g.fillCircle(x + 18, y, 5);
  } else {
    g.lineStyle(8, 0xf4d35e, 1);
    for (let i = 0; i < 3; i++) g.strokeRoundedRect(x - 30, y - 30 + i * 24, 60, 18, 4);
  }
}

function orderAlphabet(): string[] {
  return "abcdefghijklmnopqrstuvwxyz".split("");
}

function playClip(url: string, holdLast = false): Promise<boolean> {
  const video = document.getElementById("clip") as HTMLVideoElement | null;
  if (!video) return Promise.resolve(false);
  return new Promise((resolve) => {
    const finish = (ok: boolean) => {
      if (!holdLast || !ok) releaseClip();
      else video.pause();
      video.onended = null;
      video.onerror = null;
      resolve(ok);
    };
    video.hidden = false;
    video.src = url;
    video.onended = () => finish(true);
    video.onerror = () => finish(false);
    void video.play().catch(() => finish(false));
  });
}

function releaseClip(): void {
  const video = document.getElementById("clip") as HTMLVideoElement | null;
  if (!video) return;
  video.pause();
  video.hidden = true;
  video.removeAttribute("src");
  video.load();
}
