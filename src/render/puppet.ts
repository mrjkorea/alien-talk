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

/** Small swings. The cut-outs are one front drawing, so a wide angle reads as a flail. */
const GAIT: Record<string, number> = {
  leg_upper_l: 16,
  leg_lower_l: 12,
  leg_upper_r: 16,
  leg_lower_r: 12,
  arm_upper_l: 12,
  arm_lower_l: 8,
  arm_upper_r: 12,
  arm_lower_r: 8,
  leg_upper_near: 16,
  leg_lower_near: 12,
  leg_upper_far: 16,
  leg_lower_far: 12,
  arm_upper_near: 11,
  arm_lower_near: 7,
  arm_upper_far: 11,
  arm_lower_far: 7,
  torso: 4,
  head: 3,
  body: 3,
  leg_front_upper: 15,
  leg_front_lower: 11,
  leg_back_upper: 15,
  leg_back_lower: 11,
  leg_front_far: 13,
  leg_back_far: 13,
  leg_front_l: 14,
  leg_front_r: 14,
  leg_back_l: 14,
  leg_back_r: 14,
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

  function angles(now: number, poses: PoseTable, action: Pose, speed = 0): { a: Record<string, number>; dx: number; dy: number; blink: boolean } {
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
      const phase = now * (6.2 + Math.min(3.4, speed * 0.45));
      const wave = Math.sin(phase);
      const eased = Math.sign(wave) * Math.pow(Math.abs(wave), 0.72);
      const names = new Set([...Object.keys(poses.walk || {}), ...Object.keys(GAIT)]);
      for (const name of names) {
        if (name.startsWith("_")) continue;
        const mag = GAIT[name] ?? 0;
        if (!mag) continue;
        const opposite = name.endsWith("_r") || name.includes("far") || name.includes("back");
        const side = opposite ? -1 : 1;
        if (name === "torso" || name === "body" || name === "head" || name.startsWith("antenna")) a[name] = mag * Math.sin(phase * 0.5);
        else if (name.includes("arm") && name.includes("lower")) a[name] = -eased * side * mag - 30;
        else if (name.includes("leg") && name.includes("lower")) a[name] = -eased * side * mag * 0.7 - Math.abs(eased) * 12;
        else if (name.includes("arm")) a[name] = -eased * side * mag;
        else a[name] = eased * side * mag;
      }
      dy += -Math.abs(eased) * 4;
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
      a.arm_upper_l = -36;
      a.arm_upper_r = 28;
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
    for (const key of Object.keys(a)) {
      const cap = key.includes("tail") ? 42 : key.startsWith("leg") || key.startsWith("arm") ? 42 : key === "head" || key.startsWith("antenna") ? 22 : 16;
      a[key] = Math.max(-cap, Math.min(cap, a[key]));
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
  let faceYaw = 0;
  const worldPos = new THREE.Vector3();
  let print: THREE.Mesh | null = null;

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
      if (print) {
        print.removeFromParent();
        print = null;
      }
      if (!label || who === "alien" || who === "zoey") return;
      print = makeShirtPatch(label);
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
      root.getWorldPosition(worldPos);
      const cam = camera.position;
      const toCamX = cam.x - worldPos.x;
      const toCamZ = cam.z - worldPos.z;
      const toLen = Math.hypot(toCamX, toCamZ) || 1;
      const nx = toCamX / toLen;
      const nz = toCamZ / toLen;
      const pace = Math.max(speed, 0.8);
      const toward = (vx * nx + vz * nz) / pace;
      const sideAmt = (vx * nz - vz * nx) / pace;
      let view: ViewId = "front";
      let flip = false;
      const hasView = (id: ViewId) => built.some((item) => item.real === id);
      // Kids only have a front drawing. A full turn would show the edge of the plane.
      if (action === "run" && yawLock == null && (who === "alien" || who === "zoey")) {
        if (Math.abs(sideAmt) > Math.abs(toward) * 0.85 && hasView("side")) {
          view = "side";
          flip = sideAmt < 0;
        } else if (toward < -0.28 && hasView("back")) view = "back";
      }
      if (zoeyMood() === "happy" && who === "zoey" && action !== "run") view = "front";
      shown = view;
      for (const item of built) {
        item.group.visible = item.real === shown;
        if (item.real === "side") item.group.scale.x = flip ? -1 : 1;
      }
      const active = built.find((item) => item.real === shown) || built[0];
      let yaw = yawLock == null ? Math.atan2(toCamX, toCamZ) : yawLock;
      if (yawLock == null && who !== "alien" && who !== "zoey" && speed > 0.8) {
        const moveYaw = Math.atan2(vx, vz);
        let delta = moveYaw - yaw;
        while (delta > Math.PI) delta -= Math.PI * 2;
        while (delta < -Math.PI) delta += Math.PI * 2;
        const glance = Math.sin(t * 1.15 + who.charCodeAt(0)) > 0.78;
        const limit = glance ? 0.06 : 0.62;
        delta = Math.max(-limit, Math.min(limit, delta));
        const want = yaw + delta;
        let turn = want - faceYaw;
        while (turn > Math.PI) turn -= Math.PI * 2;
        while (turn < -Math.PI) turn += Math.PI * 2;
        faceYaw += turn * (1 - Math.exp(-dt * 8));
        yaw = faceYaw;
      } else faceYaw = yaw;
      if (who === "zoey" && zoeyMood() === "happy" && action !== "run") yaw += Math.sin(t * 5) * 0.35;
      root.rotation.y = yaw;
      root.rotation.z = THREE.MathUtils.clamp(-sideAmt * 0.16, -0.14, 0.14);
      bob.rotation.x = action === "run" ? 0.12 : Math.sin(t * 1.6) * 0.025;
      const step = Math.sin(t * (6.2 + Math.min(3.4, speed * 0.45)));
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
      const { a, dx, dy, blink } = angles(t, active.poses, action, speed);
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
      if (print) {
        const torso = active.parts.find((part) => part.part === "torso");
        const pivot = torso ? active.pivots.get(torso.id) : undefined;
        if (torso && pivot) {
          if (print.parent !== pivot) pivot.add(print);
          const chestX = (0.5 - torso.origin[0]) * torso.size[0] * SCALE;
          const chestY = (torso.origin[1] - 0.42) * torso.size[1] * SCALE;
          print.position.set(chestX, chestY, torso.z * 0.004 + 0.02);
          print.rotation.set(0, 0, 0);
          print.scale.set(1, 1, 1);
        }
      }
    },
  };
}
