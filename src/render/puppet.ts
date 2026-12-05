import * as THREE from "three";
import type { CastId } from "../characters/rig";
import { loadRigs, viewParts, type PoseTable, type RigJsonPart } from "../characters/sprites";
import { makeBadge, type Actor, type Pose, type Who } from "./cast";

/** Rig units are pixels on a 1920×1080 stage. This many metres per unit keeps the alien about a third of the screen. */
const SCALE = 0.011;

const STATURE: Record<Who, number> = { amy: 1, ben: 1.08, mia: 0.88, sam: 1, alien: 1, zoey: 1 };

interface Ready {
  parts: RigJsonPart[];
  poses: PoseTable;
  textures: Map<string, THREE.Texture>;
}

const ready = new Map<Who, Ready>();

function loadTexture(url: string): Promise<THREE.Texture> {
  return new Promise((resolve, reject) => {
    new THREE.TextureLoader().load(
      url,
      (texture) => {
        texture.colorSpace = THREE.SRGBColorSpace;
        texture.needsUpdate = true;
        resolve(texture);
      },
      undefined,
      () => reject(new Error(url)),
    );
  });
}

/** Load every approved cut-out. A character with a missing part keeps the painted stand-in. */
export async function prepareCutouts(): Promise<void> {
  const base = import.meta.env.BASE_URL;
  await loadRigs(base);
  const cast: Who[] = ["amy", "ben", "mia", "sam", "alien", "zoey"];
  await Promise.all(
    cast.map(async (who) => {
      const view = viewParts(who as CastId, "front");
      if (!view) return;
      const textures = new Map<string, THREE.Texture>();
      const loaded = await Promise.all(
        view.parts.map(async (part) => {
          try {
            textures.set(part.id, await loadTexture(`${base}assets/img/${part.id}.png`));
            return true;
          } catch {
            return false;
          }
        }),
      );
      if (loaded.every(Boolean)) ready.set(who, { parts: view.parts, poses: view.poses, textures });
    }),
  );
}

function shadowTex(): THREE.Texture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 64;
  const g = canvas.getContext("2d");
  if (g) {
    const gr = g.createRadialGradient(64, 32, 4, 64, 32, 58);
    gr.addColorStop(0, "rgba(28,32,40,0.55)");
    gr.addColorStop(0.42, "rgba(28,32,40,0.28)");
    gr.addColorStop(1, "rgba(28,32,40,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 64);
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

interface Placed {
  x: number;
  y: number;
  r: number;
  ox: number;
  oy: number;
}

export function tryCutout(who: Who): Actor | null {
  const data = ready.get(who);
  if (!data) return null;
  const rig = data;
  const root = new THREE.Group();
  const bob = new THREE.Group();
  bob.scale.setScalar(STATURE[who]);
  root.add(bob);
  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(who === "zoey" ? 1.7 : 1.35, who === "zoey" ? 0.72 : 0.58),
    new THREE.MeshBasicMaterial({ map: shadowTex(), transparent: true, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.015;
  shadow.renderOrder = -1;
  root.add(shadow);

  const byId = new Map<string, RigJsonPart>();
  const pivots = new Map<string, THREE.Group>();
  const sorted = [...data.parts].sort((a, b) => a.z - b.z);
  for (const part of sorted) {
    byId.set(part.id, part);
    const pivot = new THREE.Group();
    const tex = data.textures.get(part.id);
    if (!tex) return null;
    const mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(part.size[0] * SCALE, part.size[1] * SCALE),
      new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.15, side: THREE.DoubleSide }),
    );
    mesh.position.set((0.5 - part.origin[0]) * part.size[0] * SCALE, (part.origin[1] - 0.5) * part.size[1] * SCALE, part.z * 0.004);
    mesh.renderOrder = part.z;
    pivot.add(mesh);
    if (part.swap_of) pivot.visible = false;
    bob.add(pivot);
    pivots.set(part.id, pivot);
  }

  let pose: Pose = "idle";
  let yawLock: number | null = null;
  let squash = 0;
  let squashV = 0;
  let badge: THREE.Mesh | null = null;
  let t = Math.random() * 4;
  let blinkUntil = 0;
  let nextBlink = 1.6 + Math.random() * 2.4;

  function angles(now: number): { a: Record<string, number>; dx: number; dy: number; blink: boolean } {
    const a: Record<string, number> = {};
    let dx = 0;
    let dy = 0;
    const add = (table: Record<string, number | number[] | string[]> | undefined, k: number) => {
      if (!table) return;
      for (const [name, value] of Object.entries(table)) {
        if (name === "_root" && Array.isArray(value)) {
          dx += Number(value[0]) * k;
          dy += Number(value[1]) * k;
        } else if (typeof value === "number") a[name] = (a[name] || 0) + value * k;
      }
    };
    const moving = pose === "run";
    if (moving) {
      const s = Math.sin(now * 11);
      add(rig.poses.walk, s);
      dy += -Math.abs(s) * 3;
    } else if (pose === "jump" || pose === "catch") {
      add(rig.poses.jump, 1);
    } else if (pose === "cheer") {
      const s = 0.5 + 0.5 * Math.sin(now * 8);
      add(rig.poses.wave, 0.65 + 0.35 * s);
      dy += -Math.abs(Math.sin(now * 8)) * 4;
    } else {
      dy += Math.sin(now * 2.2) * 1.4;
      a.head = (a.head || 0) + Math.sin(now * 1.4) * (pose === "worry" || pose === "hide" ? 4 : 1.4);
    }
    if (pose === "talk") a.head = (a.head || 0) + Math.sin(now * 10) * 3;
    if (now > nextBlink) {
      blinkUntil = now + 0.12;
      nextBlink = now + 2.4 + Math.random() * 2.8;
    }
    return { a, dx, dy, blink: now < blinkUntil };
  }

  function solve(part: RigJsonPart, a: Record<string, number>, world: Map<string, Placed>): Placed {
    const done = world.get(part.id);
    if (done) return done;
    const own = ((a[part.part] || 0) * Math.PI) / 180;
    const [px, py] = part.pivot;
    let out: Placed;
    const parent = part.parent ? byId.get(part.parent) : undefined;
    if (!parent) out = { x: px, y: py, r: own, ox: px, oy: py };
    else {
      const p = solve(parent, a, world);
      const rx = px - p.ox;
      const ry = py - p.oy;
      const c = Math.cos(p.r);
      const s = Math.sin(p.r);
      out = { x: p.x + rx * c - ry * s, y: p.y + rx * s + ry * c, r: p.r + own, ox: px, oy: py };
    }
    world.set(part.id, out);
    return out;
  }

  return {
    who,
    root,
    setPose(next) {
      pose = next;
    },
    kick(amount) {
      squashV += amount;
    },
    setBadge(label) {
      if (badge) {
        badge.removeFromParent();
        badge = null;
      }
      if (!label) return;
      badge = makeBadge(label, who === "zoey" ? 0.42 : 0.58);
      badge.position.set(who === "zoey" ? 0.55 : 0.72, who === "zoey" ? 0.7 : 1.45, 0.08);
      root.add(badge);
    },
    face(x, z) {
      yawLock = Math.atan2(x - root.position.x, z - root.position.z);
    },
    update(dt, camera) {
      t += dt;
      const cam = camera.position;
      root.rotation.y = yawLock == null ? Math.atan2(cam.x - root.position.x, cam.z - root.position.z) : yawLock;
      squashV += -squash * 46 * dt;
      squashV *= Math.exp(-dt * 7);
      squash += squashV * dt;
      const sy = 1 + squash;
      const sx = 1 - squash * 0.45;
      bob.scale.set(sx * STATURE[who], sy * STATURE[who], STATURE[who]);
      const { a, dx, dy, blink } = angles(t);
      if (pose === "hide") a.head = (a.head || 0) + 8;
      const world = new Map<string, Placed>();
      for (const part of sorted) {
        const w = solve(part, a, world);
        const pivot = pivots.get(part.id);
        if (!pivot) continue;
        const y = -(w.y + dy) * SCALE + (pose === "hide" ? -0.12 : 0);
        pivot.position.set((w.x + dx) * SCALE, y, part.z * 0.004);
        pivot.rotation.z = -w.r;
        if (part.swap_of) pivot.visible = blink;
        else if (part.part === "eyes_open") pivot.visible = !blink || !sorted.some((other) => other.swap_of === part.id);
      }
      if (badge) badge.scale.setScalar(1 + Math.sin(t * 4) * 0.04);
    },
  };
}
