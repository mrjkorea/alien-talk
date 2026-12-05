import Phaser from "phaser";
import type { AssetBook } from "../assets/book";
import { Puppet, viewParts } from "./sprites";

export type CastId = "amy" | "ben" | "mia" | "sam" | "alien" | "zoey";
export type ViewId = "side" | "front" | "back" | "top";
export type Mood = "idle" | "happy" | "talk" | "worry";

interface Paint {
  skin: number;
  hair: number;
  shirt: number;
  bottom: number;
  shoe: number;
  accent: number;
  eye: number;
}

/** Colors sampled to the approved sheet in assets/img/at_img_ref_sheet.png. */
const PAINT: Record<CastId, Paint> = {
  amy: { skin: 0xf0c4a0, hair: 0x1a1a1a, shirt: 0xf5d20a, bottom: 0x1aa6b8, shoe: 0xfffdf8, accent: 0xf2c14e, eye: 0x6b3a22 },
  ben: { skin: 0xf6c7a8, hair: 0xd46a2c, shirt: 0xe23b3b, bottom: 0x3d6ea8, shoe: 0xf47b20, accent: 0xffffff, eye: 0x3d8f4a },
  mia: { skin: 0x6a3a28, hair: 0x1a120f, shirt: 0xff8eb8, bottom: 0x7a4bb8, shoe: 0xffc2d4, accent: 0xffffff, eye: 0x2a140e },
  sam: { skin: 0xd09a62, hair: 0x1c140f, shirt: 0x3cbf6a, bottom: 0xd5d8df, shoe: 0x2f6bff, accent: 0x1c140f, eye: 0x3a2414 },
  alien: { skin: 0x86d4a4, hair: 0x14968a, shirt: 0xd5dde6, bottom: 0x2aa8b8, shoe: 0xb7c2cc, accent: 0xf0d056, eye: 0x6a35c9 },
  zoey: { skin: 0xf7f1e6, hair: 0xe7dcc8, shirt: 0xf7f1e6, bottom: 0xf7f1e6, shoe: 0x2a2118, accent: 0xcbbfa8, eye: 0x3a2a22 },
};

/** Ben is the tallest kid on the sheet. Mia is the smallest. Feet stay on y = 0. */
const STATURE: Record<CastId, number> = {
  amy: 1,
  ben: 1.08,
  mia: 0.88,
  sam: 1,
  alien: 1,
  zoey: 1,
};

export interface RigPart {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Part ids match docs/rig.md and the manifest sprite names. */
export function rigParts(who: CastId, view: ViewId): RigPart[] {
  if (view === "top") {
    return [{ id: `at_img_spr_${who}_top_whole`, x: 0, y: -30, w: 120, h: 160 }];
  }
  if (who === "zoey") {
    return [
      { id: `at_img_spr_zoey_${view}_leg_back_upper`, x: -18, y: -28, w: 22, h: 36 },
      { id: `at_img_spr_zoey_${view}_leg_front_upper`, x: 16, y: -28, w: 22, h: 36 },
      { id: `at_img_spr_zoey_${view}_body`, x: 0, y: -48, w: 92, h: 48 },
      { id: `at_img_spr_zoey_${view}_tail_base`, x: -48, y: -58, w: 28, h: 16 },
      { id: `at_img_spr_zoey_${view}_tail_tip`, x: -64, y: -70, w: 18, h: 14 },
      { id: `at_img_spr_zoey_${view}_head`, x: 36, y: -70, w: 46, h: 40 },
      { id: `at_img_spr_zoey_${view}_ear`, x: 28, y: -92, w: 16, h: 18 },
      { id: `at_img_spr_zoey_${view}_eyes_open`, x: 42, y: -74, w: 22, h: 10 },
      { id: `at_img_spr_zoey_${view}_mouth_closed`, x: 50, y: -62, w: 14, h: 8 },
    ];
  }
  const antenna =
    who === "alien"
      ? view === "front"
        ? [
            { id: "at_img_spr_alien_front_antenna_left", x: -16, y: -168, w: 10, h: 28 },
            { id: "at_img_spr_alien_front_antenna_right", x: 16, y: -168, w: 10, h: 28 },
          ]
        : [{ id: `at_img_spr_alien_${view}_antenna`, x: 0, y: -168, w: 12, h: 30 }]
      : [];
  return [
    { id: `at_img_spr_${who}_${view}_leg_upper`, x: -14, y: -52, w: 22, h: 36 },
    { id: `at_img_spr_${who}_${view}_leg_lower`, x: -14, y: -22, w: 20, h: 28 },
    { id: `at_img_spr_${who}_${view}_torso`, x: 0, y: -92, w: 70, h: 64 },
    { id: `at_img_spr_${who}_${view}_arm_upper`, x: 28, y: -100, w: 18, h: 32 },
    { id: `at_img_spr_${who}_${view}_arm_lower`, x: 30, y: -72, w: 16, h: 28 },
    { id: `at_img_spr_${who}_${view}_head`, x: 0, y: -142, w: 64, h: 64 },
    { id: `at_img_spr_${who}_${view}_eyes_open`, x: 0, y: -146, w: 36, h: 14 },
    { id: `at_img_spr_${who}_${view}_mouth_smile`, x: 0, y: -124, w: 22, h: 10 },
    ...antenna,
  ];
}

export class Actor {
  readonly root: Phaser.GameObjects.Container;
  mood: Mood = "idle";
  moving = false;
  facing = 1;
  private g: Phaser.GameObjects.Graphics;
  private images = false;
  private puppet: Puppet | null = null;
  private mirrorSide = false;
  private holder: Phaser.GameObjects.Container | null = null;
  private badge: Phaser.GameObjects.Container | null = null;

  constructor(
    scene: Phaser.Scene,
    public who: CastId,
    public view: ViewId,
    x: number,
    y: number,
    book?: AssetBook | null,
  ) {
    this.root = scene.add.container(x, y);
    this.g = scene.add.graphics();
    this.root.add(this.g);
    this.mountImages(scene, book);
    this.paint(0);
  }

  set(x: number, y: number, facing?: number): void {
    this.root.setPosition(x, y);
    if (facing) this.facing = facing;
  }

  setBadge(scene: Phaser.Scene, label: string | null): void {
    if (this.badge) {
      this.badge.destroy();
      this.badge = null;
    }
    if (!label) return;
    const g = scene.add.graphics();
    g.fillStyle(0xffffff, 1);
    g.fillCircle(0, -4, 28);
    g.lineStyle(5, 0x16303a, 1);
    g.strokeCircle(0, -4, 28);
    const nodes: Phaser.GameObjects.GameObject[] = [g];
    if (label === "beep") {
      g.lineStyle(4, 0x7b2cbf, 1);
      g.strokeCircle(-8, -4, 6);
      g.strokeCircle(2, -8, 9);
      g.strokeCircle(12, -14, 5);
    } else {
      const text = scene.add
        .text(0, -6, label, { fontFamily: "Verdana, sans-serif", fontSize: "32px", color: "#16303a", fontStyle: "700" })
        .setOrigin(0.5);
      nodes.push(text);
    }
    this.badge = scene.add.container(0, this.who === "zoey" ? -110 : -188, nodes);
    this.root.add(this.badge);
  }

  paint(time: number): void {
    if (this.puppet) {
      this.puppet.update(time, this.mood, this.moving);
      // Side rigs face right; front rigs are never mirrored.
      if (this.mirrorSide && this.holder) this.holder.scaleX = this.facing < 0 ? -1 : 1;
      return;
    }
    if (this.images) return;
    const g = this.g;
    g.clear();
    const paint = PAINT[this.who];
    const step = this.moving ? Math.sin(time / 90) : 0;
    const bob = this.moving ? Math.abs(Math.sin(time / 90)) * 4 : Math.sin(time / 500) * 2;
    const flip = this.facing < 0 ? -1 : 1;
    const happy = this.mood === "happy";
    const worry = this.mood === "worry";
    const talk = this.mood === "talk" && Math.sin(time / 80) > 0;
    if (this.view === "top") {
      this.top(g, paint, step);
      return;
    }
    if (this.who === "zoey") {
      this.dog(g, paint, step, bob, flip, happy);
      return;
    }
    this.person(g, paint, step, bob, flip, happy, worry, talk, time);
  }

  private person(
    g: Phaser.GameObjects.Graphics,
    paint: Paint,
    step: number,
    bob: number,
    flip: number,
    happy: boolean,
    worry: boolean,
    talk: boolean,
    time: number,
  ): void {
    const s = STATURE[this.who];
    const y = (n: number) => n * s + bob * 0.35;
    const side = this.view === "side";
    const back = this.view === "back";
    const face = side ? flip : 1;
    const x = (n: number) => n * face;
    const alien = this.who === "alien";
    const leggings = this.who === "mia";
    const swing = step * 8;

    const leg = (sign: number, lift: number) => {
      const lx = x(side ? 4 + sign * 8 : sign * 13);
      const cloth = alien ? paint.shirt : leggings ? paint.bottom : paint.skin;
      round(g, lx - 9, y(-70 + lift), 18, 52, 8, cloth);
      if (!alien && !leggings) round(g, lx - 12, y(-86), 24, 26, 7, paint.bottom);
      round(g, lx - 12, y(-24 + lift), 24, 20, 6, paint.shoe);
      round(g, lx - 13, y(-10 + lift), 26, 8, 3, alien || this.who === "amy" ? paint.bottom : 0x243038);
    };
    leg(-1, step * 8);
    leg(1, -step * 8);

    round(g, x(side ? -22 : -34), y(-140), side ? 46 : 68, alien ? 78 : 62, 16, alien ? paint.shirt : paint.shirt);
    if (alien) {
      round(g, x(side ? 10 : -30), y(-128), 8, 70, 3, paint.bottom);
      if (!side) round(g, x(22), y(-128), 8, 70, 3, paint.bottom);
      if (back) round(g, x(-4), y(-128), 8, 78, 3, paint.bottom);
      if (!back) disk(g, x(side ? 8 : 0), y(-108), 8, paint.accent);
    } else if (!back && this.who === "ben") {
      g.fillStyle(paint.accent, 1);
      g.fillRect(x(-34), y(-108), side ? 44 : 68, 8);
    } else if (!back && this.who === "mia") {
      g.fillStyle(paint.accent, 1);
      star(g, x(side ? 6 : 0), y(-104), 9);
    }

    const arm = (sign: number, dy: number) => {
      const ax = x(side ? 8 : sign * 36);
      round(g, ax - 8, y(-122 + dy), 16, 36, 8, alien ? paint.shirt : paint.skin);
      disk(g, ax, y(-84 + dy), alien ? 9 : 8, paint.skin);
      if (alien) disk(g, ax + x(7), y(-80 + dy), 4, paint.skin);
    };
    if (side) arm(1, -swing);
    else {
      arm(-1, swing);
      arm(1, -swing);
    }

    const hx = x(side ? 8 : 0);
    const hy = y(-162);
    disk(g, hx, hy, side ? 28 : 32, paint.skin);
    this.hair(g, paint, hx, hy, x, y, side, back);

    if (back) return;
    const blink = Math.sin(time / 350) > 0.97;
    const eye = (ex: number) => {
      disk(g, ex, hy - 2, blink ? 2 : this.who === "alien" ? 9 : 8, 0xffffff);
      if (!blink) {
        disk(g, ex, hy - 1, 4, paint.eye);
        g.fillStyle(0xffffff, 1);
        g.fillCircle(ex - 2, hy - 4, 2);
      }
    };
    if (side) eye(x(18));
    else {
      eye(x(-12));
      eye(x(12));
    }
    if (side) disk(g, x(30), hy + 4, 5, paint.skin);
    const mouth = worry ? 0x8d5a44 : 0xc46b6b;
    if (talk) round(g, x(side ? 16 : -7), hy + 14, 14, 10, 4, mouth);
    else if (happy) round(g, x(side ? 14 : -11), hy + 12, 22, 8, 4, mouth);
    else round(g, x(side ? 16 : -8), hy + 14, 16, 5, 3, mouth);
    if (this.who === "ben" && !side) {
      g.fillStyle(0xc47a5a, 1);
      for (const fx of [-6, 4, 10]) g.fillCircle(x(fx), hy + 8, 1.6);
    }
  }

  private hair(
    g: Phaser.GameObjects.Graphics,
    paint: Paint,
    hx: number,
    hy: number,
    x: (n: number) => number,
    y: (n: number) => number,
    side: boolean,
    back: boolean,
  ): void {
    if (this.who === "amy") {
      disk(g, hx, hy - 8, 30, paint.hair);
      const px = back ? x(0) : side ? x(-18) : x(26);
      const py = back ? hy + 20 : hy - 6;
      disk(g, px, py, 16, paint.hair);
      disk(g, px, py - 14, 6, paint.accent);
      return;
    }
    if (this.who === "ben") {
      disk(g, hx, hy - 16, 26, paint.hair);
      for (const [dx, dy, r] of [
        [-16, -22, 10],
        [0, -28, 11],
        [16, -20, 10],
        [10, -12, 8],
      ] as const) {
        disk(g, hx + x(dx), hy + dy, r, paint.hair);
      }
      return;
    }
    if (this.who === "mia") {
      disk(g, hx, hy - 6, 28, paint.hair);
      const puffs = back || !side ? [-20, 20] : [side ? -16 : 18];
      for (const dx of puffs) {
        disk(g, hx + x(dx), hy - 24, 15, paint.hair);
        disk(g, hx + x(dx), hy - 36, 5, 0xff8eb8);
      }
      return;
    }
    if (this.who === "sam") {
      disk(g, hx, hy - 10, 30, paint.hair);
      disk(g, hx + x(14), hy - 28, 8, paint.hair);
      g.fillStyle(paint.skin, 1);
      g.fillRect(hx + x(-4), hy - 18, 3, 10);
      return;
    }
    disk(g, hx, hy - 10, 30, paint.hair);
    const tips = back || !side ? [-14, 14] : [0];
    for (const dx of tips) {
      round(g, hx + x(dx) - 3, hy - 58, 6, 22, 3, paint.hair);
      disk(g, hx + x(dx), hy - 62, 6, paint.accent);
    }
  }

  private dog(g: Phaser.GameObjects.Graphics, paint: Paint, step: number, bob: number, flip: number, happy: boolean): void {
    const side = this.view !== "front";
    const face = this.view === "side" ? flip : 1;
    const x = (n: number) => n * face;
    const wag = Math.sin((g.scene?.time?.now || 0) / 80) * 12;
    const coat = paint.skin;
    const fluff = paint.hair;
    const paw = (px: number, py: number) => round(g, px, py + step, 14, 26, 6, coat);
    if (side) {
      paw(x(-28), -34);
      paw(x(6), -36);
      paw(x(22), -32);
    } else {
      paw(-24, -32);
      paw(8, -32);
      paw(-8, -30);
      paw(20, -30);
    }
    disk(g, x(side ? -6 : 0), -62 + bob, 34, coat);
    g.fillStyle(fluff, 1);
    g.fillEllipse(x(side ? -6 : 0), -58 + bob, side ? 108 : 96, 52);
    g.fillStyle(coat, 1);
    g.fillEllipse(x(side ? -4 : 0), -64 + bob, side ? 96 : 84, 40);
    for (const [dx, dy] of [
      [-40, -8],
      [36, -6],
      [-20, 10],
      [18, 12],
    ] as const) {
      disk(g, x(dx), -58 + bob + dy, 12, fluff);
    }
    g.lineStyle(12, coat, 1);
    g.beginPath();
    g.moveTo(x(-48), -70 + bob);
    g.lineTo(x(-70), -96 + bob + wag);
    g.strokePath();
    disk(g, x(-74), -100 + bob + wag, 10, coat);
    const hx = x(side ? 34 : 0);
    disk(g, hx, -84 + bob, 24, coat);
    disk(g, hx + x(side ? -8 : -16), -100 + bob, 10, fluff);
    if (!side) disk(g, hx + 16, -100 + bob, 10, fluff);
    disk(g, hx + x(side ? 16 : 0), -78 + bob, 6, paint.shoe);
    const blink = Math.sin((g.scene?.time?.now || 0) / 400) > 0.97;
    const eye = (ex: number) => {
      g.fillStyle(paint.eye, 1);
      g.fillCircle(ex, -88 + bob, blink ? 1 : 3.5);
    };
    if (side) eye(hx + x(6));
    else {
      eye(hx - 10);
      eye(hx + 10);
    }
    if (happy || this.mood === "talk") {
      g.fillStyle(0xf2b8b8, 1);
      g.fillCircle(hx + x(side ? 18 : 0), -70 + bob, 5);
    }
  }

  private top(g: Phaser.GameObjects.Graphics, paint: Paint, step: number): void {
    const alien = this.who === "alien";
    const zoey = this.who === "zoey";
    g.fillStyle(zoey ? paint.skin : alien ? paint.shirt : paint.shirt, 1);
    g.fillEllipse(0, 8, alien ? 48 : 54, 76);
    if (alien) {
      g.fillStyle(paint.bottom, 1);
      g.fillRect(-4, -20, 8, 50);
    }
    g.fillStyle(alien ? paint.skin : zoey ? paint.skin : paint.hair, 1);
    g.fillCircle(0, -36, 26);
    if (alien) {
      disk(g, 0, -40, 18, paint.hair);
      disk(g, -10, -58, 5, paint.accent);
      disk(g, 10, -58, 5, paint.accent);
    }
    g.fillStyle(alien ? paint.shoe : paint.bottom, 1);
    g.fillCircle(-16, 40 + step * 4, 8);
    g.fillCircle(16, 40 - step * 4, 8);
  }

  private mountImages(scene: Phaser.Scene, book?: AssetBook | null): void {
    // Cut-out rig from data/at_rig_<who>.json, when its parts are loaded.
    const rig = viewParts(this.who, this.view);
    if (rig && Puppet.ready(scene, rig.parts)) {
      this.holder = scene.add.container(0, 0);
      this.root.add(this.holder);
      this.puppet = new Puppet(scene, this.holder, rig.parts, rig.poses);
      this.mirrorSide = rig.real === "side";
      this.images = true;
      this.g.setVisible(false);
      return;
    }
    const parts = rigParts(this.who, this.view);
    for (const part of parts) {
      const url = book?.note(part.id);
      if (url && scene.textures.exists(part.id)) {
        const image = scene.add.image(part.x, part.y, part.id).setDisplaySize(part.w, part.h);
        this.root.add(image);
        this.images = true;
      }
    }
    if (this.images) this.g.setVisible(false);
  }

  destroy(): void {
    this.root.destroy();
  }
}

const INK = 0x243038;

function round(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, r: number, color: number): void {
  g.fillStyle(color, 1);
  g.fillRoundedRect(x, y, w, h, r);
  g.lineStyle(3, INK, 1);
  g.strokeRoundedRect(x, y, w, h, r);
}

function disk(g: Phaser.GameObjects.Graphics, x: number, y: number, r: number, color: number): void {
  g.fillStyle(color, 1);
  g.fillCircle(x, y, r);
  g.lineStyle(3, INK, 1);
  g.strokeCircle(x, y, r);
}

/** Silver-blue saucer from the approved sheet: teal rim, round window, two fins, three legs. */
export function paintShip(g: Phaser.GameObjects.Graphics, x: number, y: number, scale = 1): void {
  const s = scale;
  g.fillStyle(0x2aa8b8, 1);
  g.fillTriangle(x - 78 * s, y - 4 * s, x - 48 * s, y - 16 * s, x - 58 * s, y + 8 * s);
  g.fillTriangle(x + 78 * s, y - 4 * s, x + 48 * s, y - 16 * s, x + 58 * s, y + 8 * s);
  g.fillStyle(0xd5dde6, 1);
  g.fillEllipse(x, y - 22 * s, 150 * s, 70 * s);
  g.lineStyle(3, INK, 1);
  g.strokeEllipse(x, y - 22 * s, 150 * s, 70 * s);
  g.fillStyle(0x9fd4ea, 1);
  g.fillEllipse(x, y - 34 * s, 86 * s, 42 * s);
  g.fillStyle(0x48cae4, 1);
  g.fillCircle(x + 6 * s, y - 34 * s, 14 * s);
  g.fillStyle(0xffffff, 0.8);
  g.fillCircle(x + 1 * s, y - 38 * s, 5 * s);
  g.fillStyle(0x2aa8b8, 1);
  g.fillEllipse(x, y - 2 * s, 176 * s, 34 * s);
  g.lineStyle(3, INK, 1);
  g.strokeEllipse(x, y - 2 * s, 176 * s, 34 * s);
  for (const lx of [-48, 0, 48]) {
    g.fillStyle(0x2aa8b8, 1);
    g.fillRoundedRect(x + lx * s - 5 * s, y + 6 * s, 10 * s, 28 * s, 4 * s);
  }
}

function star(g: Phaser.GameObjects.Graphics, x: number, y: number, r: number): void {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const rad = i % 2 === 0 ? r : r * 0.45;
    const a = -Math.PI / 2 + (i * Math.PI) / 5;
    const px = x + Math.cos(a) * rad;
    const py = y + Math.sin(a) * rad;
    if (i === 0) g.moveTo(px, py);
    else g.lineTo(px, py);
  }
  g.closePath();
  g.fillPath();
}

export const KIDS: CastId[] = ["amy", "ben", "mia", "sam"];
