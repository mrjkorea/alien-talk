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

/** Quiet swings. A front cut-out with a wide angle reads as a flailing puppet. */
const GAIT: Record<string, number> = {
  leg_upper_l: 11,
  leg_lower_l: 7,
  leg_upper_r: 11,
  leg_lower_r: 7,
  arm_upper_l: 6,
  arm_lower_l: 3,
  arm_upper_r: 6,
  arm_lower_r: 3,
  leg_upper_near: 8,
  leg_lower_near: 5,
  leg_upper_far: 8,
  leg_lower_far: 5,
  arm_upper_near: 6,
  arm_lower_near: 3,
  arm_upper_far: 6,
  arm_lower_far: 3,
  torso: 2,
  head: 1.5,
  body: 2,
  leg_front_upper: 7,
  leg_front_lower: 4,
  leg_back_upper: 7,
  leg_back_lower: 4,
  leg_front_far: 6,
  leg_back_far: 6,
  leg_front_l: 7,
  leg_front_r: 7,
  leg_back_l: 7,
  leg_back_r: 7,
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
    new THREE.PlaneGeometry(who === "zoey" ? 1.85 : 1.65, who === "zoey" ? 0.82 : 0.72),
    new THREE.MeshBasicMaterial({ map: shadowTex(), transparent: true, depthWrite: false, opacity: 0.9 }),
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
  let throwPhase = 0;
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
      const phase = now * (4.6 + Math.min(1.6, speed * 0.22));
      const wave = Math.sin(phase);
      const eased = Math.sign(wave) * Math.pow(Math.abs(wave), 0.85);
      const names = new Set([...Object.keys(poses.walk || {}), ...Object.keys(GAIT)]);
      for (const name of names) {
        if (name.startsWith("_")) continue;
        const mag = GAIT[name] ?? 0;
        if (!mag) continue;
        const opposite = name.endsWith("_r") || name.includes("far") || name.includes("back");
        const side = opposite ? -1 : 1;
        if (name === "torso" || name === "body" || name === "head" || name.startsWith("antenna")) a[name] = mag * Math.sin(phase * 0.5);
        else if (name.includes("arm") && name.includes("lower")) a[name] = -eased * side * mag * 0.35;
        else if (name.includes("leg") && name.includes("lower")) a[name] = -eased * side * mag * 0.4 - Math.abs(eased) * 3;
        else if (name.includes("arm")) a[name] = -eased * side * mag;
        else a[name] = eased * side * mag;
      }
      dy += -Math.abs(eased) * 2;
    } else if (action === "jump" || action === "catch") {
      const tuck = action === "jump";
      a.leg_upper_l = tuck ? 38 : 14;
      a.leg_upper_r = tuck ? 34 : 10;
      a.leg_lower_l = tuck ? -46 : -16;
      a.leg_lower_r = tuck ? -40 : -12;
      a.arm_upper_l = tuck ? -28 : -12;
      a.arm_upper_r = tuck ? -24 : -8;
      a.arm_lower_l = tuck ? -16 : -6;
      a.arm_lower_r = tuck ? -14 : -4;
      a.torso = tuck ? -18 : 4;
      a.head = tuck ? -8 : -4;
      dy += tuck ? -6 : -1;
    } else if (action === "throw") {
      const p = Math.max(0, Math.min(1, throwPhase));
      const cock = Math.sin(Math.min(1, p / 0.45) * Math.PI * 0.5);
      const swing = p <= 0.45 ? 0 : Math.min(1, (p - 0.45) / 0.4);
      a.torso = 14 * cock - 8 * swing;
      a.head = -8 * cock;
      a.arm_upper_r = -96 * cock + 130 * swing;
      a.arm_lower_r = -48 * cock + 70 * swing;
      a.arm_upper_l = 8 * cock;
      a.arm_lower_l = 4 * cock;
      a.leg_upper_l = 12 * cock;
      a.leg_upper_r = -6 * cock;
    } else if (action === "cheer") {
      const hop = Math.abs(Math.sin(now * 4));
      a.arm_upper_l = -16;
      a.arm_upper_r = -16;
      dy += -hop * 4;
    } else if (action === "dodge") {
      a.torso = 10;
      a.head = -4;
      a.arm_upper_r = -22;
      a.arm_upper_l = 8;
      a.leg_upper_l = 6;
      a.leg_upper_r = -4;
    } else {
      dy += Math.sin(now * 1.5) * 0.6;
      a.head = (a.head || 0) + Math.sin(now * 0.7) * (action === "worry" || action === "hide" ? 3 : 0.8);
      a.torso = (a.torso || 0) + Math.sin(now * 0.35) * 0.6;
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
    const kid = who !== "alien" && who !== "zoey";
    for (const key of Object.keys(a)) {
      const limb = action === "throw" ? 100 : action === "jump" && !kid ? 48 : kid ? 11 : 16;
      const cap = key.includes("tail") ? 22 : key.startsWith("leg") || key.startsWith("arm") ? limb : key === "head" || key.startsWith("antenna") ? 10 : 8;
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

  const nowhere = new THREE.Vector3();
  return {
    who,
    root,
    anim: "idle",
    speed: 0,
    footY: 0,
    jumping: false,
    hiding: false,
    occluded: false,
    step: 0,
    get planted() {
      return planted;
    },
    hand(out) {
      return out.copy(nowhere);
    },
    setPose(next) {
      pose = next;
      if (next !== "throw") throwPhase = 0;
    },
    setThrow(phase) {
      pose = "throw";
      throwPhase = phase;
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
      const acted = pose === "jump" || pose === "catch" || pose === "cheer" || pose === "worry" || pose === "hide" || pose === "dodge" || pose === "throw";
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
      const kid = who !== "alien" && who !== "zoey";
      let yaw = yawLock == null ? Math.atan2(toCamX, toCamZ) : yawLock;
      let mirror = 1;
      if (yawLock == null && kid) {
        let turn = yaw - faceYaw;
        while (turn > Math.PI) turn -= Math.PI * 2;
        while (turn < -Math.PI) turn += Math.PI * 2;
        faceYaw += turn * (1 - Math.exp(-dt * 3));
        yaw = faceYaw;
        if (action === "run" && Math.abs(sideAmt) > 0.2) mirror = sideAmt > 0 ? -1 : 1;
      } else faceYaw = yaw;
      if (who === "zoey" && zoeyMood() === "happy" && action !== "run") yaw += Math.sin(t * 5) * 0.18;
      root.rotation.y = yaw;
      const lean = kid ? 0.24 : 0.08;
      root.rotation.z = THREE.MathUtils.clamp(-sideAmt * lean, -lean, lean);
      bob.rotation.x = action === "jump" ? (kid ? 0.16 : 0.36) : action === "run" ? (kid ? 0.05 : 0.08) : Math.sin(t * 1.2) * 0.008;
      bob.position.y = action === "run" ? Math.abs(Math.sin(t * 9)) * (kid ? 0.09 : 0.05) : 0;
      const step = Math.sin(t * (4.6 + Math.min(1.6, speed * 0.22)));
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
      bob.scale.set(sx * STATURE[who] * mirror, sy * STATURE[who], STATURE[who]);
      const { a, dx, dy, blink } = angles(t, active.poses, action, speed);
      if (pose === "hide") {
        a.head = (a.head || 0) + 12;
        a.torso = (a.torso || 0) + 16;
        a.arm_upper_l = Math.min(a.arm_upper_l || 0, -12);
        a.arm_upper_r = Math.min(a.arm_upper_r || 0, -12);
      }
      const world = new Map<string, Placed>();
      for (const part of active.parts) {
        const w = solve(part, a, world, active.byId);
        const pivot = active.pivots.get(part.id);
        if (!pivot) continue;
        const y = -(w.y + dy) * SCALE + (pose === "hide" ? -0.34 : 0);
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
          print.scale.set(mirror, 1, 1);
        }
      }
    },
  };
}
