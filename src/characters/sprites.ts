import type Phaser from "phaser";
import type { AssetBook } from "../assets/book";
import type { CastId, Mood, ViewId } from "./rig";

/** One cut-out part from data/at_rig_<who>.json (see docs/rig.md). */
export interface RigJsonPart {
  id: string;
  part: string;
  parent: string | null;
  z: number;
  origin: [number, number];
  pivot: [number, number];
  size: [number, number];
  swap_of?: string;
  overlay?: boolean;
}

export interface RigJsonView {
  alias_of?: ViewId;
  note?: string;
  height?: number;
  parts?: RigJsonPart[];
}

export type PoseTable = Record<string, Record<string, number | number[] | string[]>>;

export interface RigJson {
  character: CastId;
  views: Partial<Record<ViewId, RigJsonView>>;
  poses?: Partial<Record<ViewId, PoseTable>>;
}

const CAST: CastId[] = ["amy", "ben", "mia", "sam", "alien", "zoey"];
const RIGS = new Map<CastId, RigJson>();

export async function loadRigs(base: string): Promise<void> {
  await Promise.all(
    CAST.map(async (who) => {
      try {
        const res = await fetch(`${base}data/at_rig_${who}.json`);
        if (res.ok) RIGS.set(who, (await res.json()) as RigJson);
      } catch {
        /* the vector stand-in stays */
      }
    }),
  );
}

export function rigFor(who: CastId): RigJson | undefined {
  return RIGS.get(who);
}

/** Resolve a view (following alias_of) to its parts and the pose table for it. */
export function viewParts(who: CastId, view: ViewId): { parts: RigJsonPart[]; poses: PoseTable; real: ViewId } | null {
  const rig = RIGS.get(who);
  if (!rig) return null;
  let v: ViewId = view;
  for (let i = 0; i < 3; i++) {
    const entry = rig.views[v];
    if (!entry) return null;
    if (entry.alias_of) {
      v = entry.alias_of;
      continue;
    }
    if (!entry.parts?.length) return null;
    return { parts: entry.parts, poses: (rig.poses?.[v] || {}) as PoseTable, real: v };
  }
  return null;
}

/** Queue every sprite part that has a file on disk. Call from a scene's preload(). */
export function queueSpriteParts(scene: Phaser.Scene, book: AssetBook | null | undefined): void {
  if (!book) return;
  for (const rig of RIGS.values()) {
    for (const view of Object.values(rig.views)) {
      for (const part of view?.parts || []) {
        if (scene.textures.exists(part.id)) continue;
        const url = book.urlFor(part.id);
        if (url) scene.load.image(part.id, url);
      }
    }
  }
}

interface Node {
  part: RigJsonPart;
  img: Phaser.GameObjects.Image;
}

/** Puppet built from cut-out parts. Forward kinematics on rigid parts, pivot rotation only. */
export class Puppet {
  private nodes: Node[] = [];
  private byId = new Map<string, Node>();
  private blinkUntil = 0;
  private nextBlink = 1500 + Math.random() * 2500;

  constructor(
    scene: Phaser.Scene,
    container: Phaser.GameObjects.Container,
    parts: RigJsonPart[],
    private poses: PoseTable,
  ) {
    const sorted = [...parts].sort((a, b) => a.z - b.z);
    for (const part of sorted) {
      const img = scene.add.image(part.pivot[0], part.pivot[1], part.id);
      img.setOrigin(part.origin[0], part.origin[1]);
      img.setDisplaySize(part.size[0], part.size[1]);
      container.add(img);
      const node = { part, img };
      this.nodes.push(node);
      this.byId.set(part.id, node);
    }
    for (const node of this.nodes) if (node.part.swap_of) node.img.setVisible(false);
  }

  static ready(scene: Phaser.Scene, parts: RigJsonPart[]): boolean {
    return parts.every((p) => scene.textures.exists(p.id));
  }

  /** Angles in degrees for this frame, from the rig's own pose keys. */
  private angles(time: number, mood: Mood, moving: boolean): { a: Record<string, number>; dx: number; dy: number; blink: boolean } {
    const a: Record<string, number> = {};
    let dx = 0;
    let dy = 0;
    const add = (pose: Record<string, unknown> | undefined, k: number) => {
      if (!pose) return;
      for (const [name, value] of Object.entries(pose)) {
        if (name === "_root" && Array.isArray(value)) {
          dx += Number(value[0]) * k;
          dy += Number(value[1]) * k;
        } else if (typeof value === "number") a[name] = (a[name] || 0) + value * k;
      }
    };
    if (moving) {
      const s = Math.sin(time / 110);
      add(this.poses.walk as Record<string, unknown>, s);
      dy += -Math.abs(s) * 3;
    } else if (mood === "happy") {
      const s = 0.5 + 0.5 * Math.sin(time / 160);
      add(this.poses.wave as Record<string, unknown>, 0.6 + 0.4 * s);
    } else {
      dy += Math.sin(time / 500) * 1.5;
      a.head = (a.head || 0) + Math.sin(time / 700) * (mood === "worry" ? 4 : 1.5);
    }
    if (mood === "talk") a.head = (a.head || 0) + Math.sin(time / 90) * 3;
    if (time > this.nextBlink) {
      this.blinkUntil = time + 130;
      this.nextBlink = time + 2500 + Math.random() * 3000;
    }
    return { a, dx, dy, blink: time < this.blinkUntil || mood === "happy" && Math.sin(time / 160) > 0.92 };
  }

  update(time: number, mood: Mood, moving: boolean): void {
    const { a, dx, dy, blink } = this.angles(time, mood, moving);
    const world = new Map<string, { x: number; y: number; r: number; ox: number; oy: number }>();
    for (const node of this.nodes) this.place(node, a, world);
    for (const node of this.nodes) {
      const w = world.get(node.part.id)!;
      node.img.setPosition(w.x + dx, w.y + dy);
      node.img.setRotation(w.r);
      if (node.part.swap_of) node.img.setVisible(blink);
      else if (node.part.part === "eyes_open") node.img.setVisible(!blink || !this.hasSwap(node.part.id));
    }
  }

  private hasSwap(id: string): boolean {
    return this.nodes.some((n) => n.part.swap_of === id);
  }

  /** World pivot position and rotation of a part, parents first. */
  private place(
    node: Node,
    a: Record<string, number>,
    world: Map<string, { x: number; y: number; r: number; ox: number; oy: number }>,
  ): { x: number; y: number; r: number; ox: number; oy: number } {
    const done = world.get(node.part.id);
    if (done) return done;
    const own = ((a[node.part.part] || 0) * Math.PI) / 180;
    const [px, py] = node.part.pivot;
    let out: { x: number; y: number; r: number; ox: number; oy: number };
    const parent = node.part.parent ? this.byId.get(node.part.parent) : undefined;
    if (!parent) {
      out = { x: px, y: py, r: own, ox: px, oy: py };
    } else {
      const p = this.place(parent, a, world);
      // rotate this pivot's rest offset from the parent pivot by the parent's world rotation
      const rx = px - p.ox;
      const ry = py - p.oy;
      const c = Math.cos(p.r);
      const s = Math.sin(p.r);
      out = { x: p.x + rx * c - ry * s, y: p.y + rx * s + ry * c, r: p.r + own, ox: px, oy: py };
    }
    world.set(node.part.id, out);
    return out;
  }
}
