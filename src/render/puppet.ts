import * as THREE from "three";
import type { CastId, ViewId } from "../characters/rig";
import { loadRigs, viewParts, type PoseTable, type RigJsonPart } from "../characters/sprites";
import { makeShirtPatch, type Actor, type Pose, type Who } from "./cast";
import { footfall, zoeyMood } from "./companion";

/** Rig units are pixels on a 1920×1080 stage. This many metres per unit keeps the alien about a third of the screen. */
const SCALE = 0.011;

const STATURE: Record<Who, number> = { amy: 1, ben: 1.08, mia: 0.88, sam: 1, alien: 1, zoey: 1 };

interface ViewReady {
  real: ViewId;
  parts: RigJsonPart[];
  poses: PoseTable;
  textures: Map<string, THREE.Texture>;
}

interface Ready {
  views: ViewReady[];
}

const GAIT: Record<string, number> = {
  leg_upper_l: 34,
  leg_lower_l: 26,
  leg_upper_r: 34,
  leg_lower_r: 26,
  arm_upper_l: 28,
  arm_lower_l: 16,
  arm_upper_r: 28,
  arm_lower_r: 16,
  leg_upper_near: 36,
  leg_lower_near: 22,
  leg_upper_far: 36,
  leg_lower_far: 22,
  arm_upper_near: 24,
  arm_lower_near: 14,
  arm_upper_far: 24,
  arm_lower_far: 14,
  torso: 8,
  head: 5,
  body: 6,
  leg_front_upper: 32,
  leg_front_lower: 24,
  leg_back_upper: 32,
  leg_back_lower: 24,
  leg_front_far: 28,
  leg_back_far: 28,
  leg_front_l: 30,
  leg_front_r: 30,
  leg_back_l: 30,
  leg_back_r: 30,
};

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

/** Load every approved cut-out view that has its own art. Alias views reuse the front rig. */
export async function prepareCutouts(): Promise<void> {
  const base = import.meta.env.BASE_URL;
  await loadRigs(base);
  const cast: Who[] = ["amy", "ben", "mia", "sam", "alien", "zoey"];
  const order: ViewId[] = ["front", "side", "back"];
  await Promise.all(
    cast.map(async (who) => {
      const seen = new Set<ViewId>();
      const views: ViewReady[] = [];
      for (const view of order) {
        const resolved = viewParts(who as CastId, view);
        if (!resolved || seen.has(resolved.real)) continue;
        seen.add(resolved.real);
        const textures = new Map<string, THREE.Texture>();
        const loaded = await Promise.all(
          resolved.parts.map(async (part) => {
            try {
              textures.set(part.id, await loadTexture(`${base}assets/img/${part.id}.png`));
              return true;
            } catch {
              return false;
            }
          }),
        );
        if (loaded.every(Boolean)) views.push({ real: resolved.real, parts: resolved.parts, poses: resolved.poses, textures });
      }
      if (views.some((view) => view.real === "front")) ready.set(who, { views });
    }),
  );
}

function swingOf(name: string, phase: number): number {
  if (/leg_(front|back)/.test(name)) {
    const back = name.includes("back");
    const right = /(_r|_right)$/.test(name) || name.endsWith("_far");
    return Math.sin(phase + (back !== right ? Math.PI : 0));
  }
  const right = /(_r|_right|_far)$/.test(name);
  const arm = name.startsWith("arm_");
  return Math.sin(phase + (right !== arm ? Math.PI : 0));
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

  interface Built {
    real: ViewId;
    group: THREE.Group;
    parts: RigJsonPart[];
    poses: PoseTable;
    pivots: Map<string, THREE.Group>;
    byId: Map<string, RigJsonPart>;
  }
  const built: Built[] = [];
  for (const view of data.views) {
    const group = new THREE.Group();
    const pivots = new Map<string, THREE.Group>();
    const byId = new Map<string, RigJsonPart>();
    const parts = [...view.parts].sort((a, b) => a.z - b.z);
    for (const part of parts) {
      byId.set(part.id, part);
      const tex = view.textures.get(part.id);
      if (!tex) return null;
      const pivot = new THREE.Group();
      const mesh = new THREE.Mesh(
        new THREE.PlaneGeometry(part.size[0] * SCALE, part.size[1] * SCALE),
        new THREE.MeshBasicMaterial({ map: tex, transparent: true, alphaTest: 0.15, side: THREE.DoubleSide }),
      );
      mesh.position.set((0.5 - part.origin[0]) * part.size[0] * SCALE, (part.origin[1] - 0.5) * part.size[1] * SCALE, part.z * 0.004);
      mesh.renderOrder = part.z;
      pivot.add(mesh);
      if (part.swap_of) pivot.visible = false;
      group.add(pivot);
      pivots.set(part.id, pivot);
    }
    group.visible = view.real === "front";
    bob.add(group);
    built.push({ real: view.real, group, parts, poses: view.poses, pivots, byId });
  }
  if (!built.length) return null;

  let pose: Pose = "idle";
  let yawLock: number | null = null;
  let squash = 0;
  let squashV = 0;
  let t = Math.random() * 4;
  let blinkUntil = 0;
  let nextBlink = 1.6 + Math.random() * 2.4;

  function angles(now: number, poses: PoseTable, action: Pose): { a: Record<string, number>; dx: number; dy: number; blink: boolean } {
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
    if (action === "run") {
      const phase = now * 11;
      const table = poses.walk || {};
      const names = new Set([...Object.keys(table), ...Object.keys(GAIT)]);
      for (const name of names) {
        if (name.startsWith("_")) continue;
        const spec = table[name];
        const listed = typeof spec === "number" ? Math.abs(spec) : 0;
        const mag = Math.max(listed, Math.abs(GAIT[name] || 0));
        if (!mag) continue;
        if (name === "torso" || name === "body" || name === "head" || name.startsWith("antenna")) {
          a[name] = (a[name] || 0) + mag * Math.sin(phase * 0.5);
          continue;
        }
        const sign = name.includes("lower") ? -1 : 1;
        a[name] = sign * mag * swingOf(name, phase);
      }
      a.torso = (a.torso || 0) + 10;
      dy += -Math.abs(Math.sin(phase)) * 8;
    } else if (action === "jump" || action === "catch") {
      add(poses.jump, 1);
    } else if (action === "cheer") {
      const hop = Math.abs(Math.sin(now * 8));
      add(poses.wave, 0.4 + 0.6 * hop);
      dy += -hop * 14;
      a.leg_upper_l = (a.leg_upper_l || 0) + 24 * Math.sin(now * 8);
      a.leg_upper_r = (a.leg_upper_r || 0) - 24 * Math.sin(now * 8);
      a.torso = (a.torso || 0) + Math.sin(now * 6) * 12;
    } else if (action === "dodge") {
      a.torso = 30;
      a.head = -8;
      a.leg_upper_l = 26;
      a.leg_lower_l = -18;
      a.leg_upper_r = -34;
      a.arm_upper_l = -48;
      a.arm_upper_r = 36;
      dy = -6;
    } else {
      dy += Math.sin(now * 2.2) * 2.2;
      a.head = (a.head || 0) + Math.sin(now * 1.3) * (action === "worry" || action === "hide" ? 6 : 3);
      a.torso = (a.torso || 0) + Math.sin(now * 0.45) * 4;
      if (Math.sin(now * 0.55) > 0.86) a.head = (a.head || 0) + 14;
    }
    if (action === "talk") a.head = (a.head || 0) + Math.sin(now * 10) * 4;
    if (who === "zoey") {
      const wag = Math.sin(now * (action === "run" ? 16 : 7));
      a.tail_base = (a.tail_base || 0) + wag * (action === "run" ? 26 : 16);
      a.tail_tip = (a.tail_tip || 0) + Math.sin(now * (action === "run" ? 16 : 7) + 0.7) * (action === "run" ? 34 : 20);
      const mood = zoeyMood();
      if (mood === "sad") {
        a.head = (a.head || 0) + 16;
        dy += 5;
      }
      if (action !== "run" && Math.sin(now * 0.42) > 0.9) {
        a.head = (a.head || 0) + 18;
        dy += 8;
      }
    }
    if (now > nextBlink) {
      blinkUntil = now + 0.12;
      nextBlink = now + 2.4 + Math.random() * 2.8;
    }
    return { a, dx, dy, blink: now < blinkUntil };
  }

  function solve(part: RigJsonPart, a: Record<string, number>, world: Map<string, Placed>, byId: Map<string, RigJsonPart>): Placed {
    const done = world.get(part.id);
    if (done) return done;
    const own = ((a[part.part] || 0) * Math.PI) / 180;
    const [px, py] = part.pivot;
    let out: Placed;
    const parent = part.parent ? byId.get(part.parent) : undefined;
    if (!parent) out = { x: px, y: py, r: own, ox: px, oy: py };
    else {
      const p = solve(parent, a, world, byId);
      const rx = px - p.ox;
      const ry = py - p.oy;
      const c = Math.cos(p.r);
      const s = Math.sin(p.r);
      out = { x: p.x + rx * c - ry * s, y: p.y + rx * s + ry * c, r: p.r + own, ox: px, oy: py };
    }
    world.set(part.id, out);
    return out;
  }

  let lastX = 0;
  let lastZ = 0;
  let primed = false;
  let lastStep = 0;
  let planted = false;
  let shown: ViewId = "front";
  const worldPos = new THREE.Vector3();
  const chest = new THREE.Vector3();
  const toCam = new THREE.Vector3();
  const parentQuat = new THREE.Quaternion();
  const patches: THREE.Mesh[] = [];

  return {
    who,
    root,
    get planted() {
      return planted;
    },
    setPose(next) {
      pose = next;
    },
    kick(amount) {
      squashV += amount;
    },
    setBadge(label) {
      for (const patch of patches) patch.removeFromParent();
      patches.length = 0;
      if (!label || who === "alien" || who === "zoey") return;
      const patch = makeShirtPatch(label);
      root.add(patch);
      patches.push(patch);
    },
    face(x, z) {
      yawLock = Math.atan2(x - root.position.x, z - root.position.z);
    },
    update(dt, camera) {
      t += dt;
      if (!primed) {
        lastX = root.position.x;
        lastZ = root.position.z;
        primed = true;
      }
      const safeDt = Math.max(dt, 0.001);
      const vx = (root.position.x - lastX) / safeDt;
      const vz = (root.position.z - lastZ) / safeDt;
      lastX = root.position.x;
      lastZ = root.position.z;
      const speed = Math.hypot(vx, vz);
      const acted = pose === "jump" || pose === "catch" || pose === "cheer" || pose === "worry" || pose === "hide" || pose === "dodge";
      const action: Pose = acted ? pose : speed > 0.7 ? "run" : pose === "talk" ? "talk" : "idle";
      let view: ViewId = "front";
      let flip = false;
      if (action === "run" && yawLock == null) {
        if (Math.abs(vx) > Math.abs(vz) * 0.75 && built.some((item) => item.real === "side")) {
          view = "side";
          flip = vx < 0;
        } else if (vz < -0.45 && built.some((item) => item.real === "back")) view = "back";
      }
      if (zoeyMood() === "happy" && who === "zoey") view = "front";
      shown = view;
      for (const item of built) {
        item.group.visible = item.real === shown;
        if (item.real === "side") item.group.scale.x = flip ? -1 : 1;
      }
      const active = built.find((item) => item.real === shown) || built[0];
      const cam = camera.position;
      root.getWorldPosition(worldPos);
      let yaw = yawLock == null ? Math.atan2(cam.x - worldPos.x, cam.z - worldPos.z) : yawLock;
      if (who === "zoey" && zoeyMood() === "happy") yaw += ((t * 9) % (Math.PI * 2));
      root.rotation.y = yaw;
      root.rotation.z = THREE.MathUtils.clamp(-vx * 0.045, -0.32, 0.32);
      bob.rotation.x = action === "run" ? 0.26 : 0;
      const step = Math.sin(t * 11);
      const sign = step >= 0 ? 1 : -1;
      planted = false;
      if (action === "run" && sign !== lastStep) {
        lastStep = sign;
        planted = true;
        squashV -= 0.16;
        footfall(worldPos.x, worldPos.z);
      } else lastStep = sign;
      squashV += -squash * 46 * dt;
      squashV *= Math.exp(-dt * 7);
      squash += squashV * dt;
      const sy = 1 + squash;
      const sx = 1 - squash * 0.45;
      bob.scale.set(sx * STATURE[who], sy * STATURE[who], STATURE[who]);
      const { a, dx, dy, blink } = angles(t, active.poses, action);
      if (pose === "hide") a.head = (a.head || 0) + 8;
      const world = new Map<string, Placed>();
      for (const part of active.parts) {
        const w = solve(part, a, world, active.byId);
        const pivot = active.pivots.get(part.id);
        if (!pivot) continue;
        const y = -(w.y + dy) * SCALE + (pose === "hide" ? -0.12 : 0);
        pivot.position.set((w.x + dx) * SCALE, y, part.z * 0.004);
        pivot.rotation.z = -w.r;
        if (part.swap_of) pivot.visible = blink;
        else if (part.part === "eyes_open") pivot.visible = !blink || !active.parts.some((other) => other.swap_of === part.id);
      }
      const patch = patches[0];
      if (patch && patch.visible) {
        const torso = active.parts.find((part) => part.part === "torso");
        const pivot = torso ? active.pivots.get(torso.id) : undefined;
        if (pivot) {
          pivot.getWorldPosition(chest);
          chest.y += 0.04;
          toCam.copy(camera.position).sub(chest);
          toCam.y = 0;
          if (toCam.lengthSq() > 0.0001) chest.add(toCam.normalize().multiplyScalar(0.1));
          const dist = camera.position.distanceTo(chest) || 1;
          root.worldToLocal(chest);
          patch.position.copy(chest);
          root.getWorldQuaternion(parentQuat);
          patch.quaternion.copy(parentQuat).invert().multiply(camera.quaternion);
          patch.scale.setScalar(THREE.MathUtils.clamp(dist * 0.145, 0.85, 1.2));
        }
      }
    },
  };
}
