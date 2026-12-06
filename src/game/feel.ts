import * as THREE from "three";
import type { Stage } from "../render/stage";

/** A flat box the alien and the kids cannot walk through. Positions are world space. */
export interface Solid {
  x: number;
  z: number;
  hx: number;
  hz: number;
}

export interface Bounds {
  minX: number;
  maxX: number;
  minZ: number;
  maxZ: number;
}

export interface Mover {
  x: number;
  z: number;
  vx: number;
  vz: number;
  /** 0 faces into the scene (−z). */
  yaw: number;
  stuck: number;
  nudge: number;
}

export function createMover(x: number, z: number): Mover {
  return { x, z, vx: 0, vz: 0, yaw: 0, stuck: 0, nudge: 1 };
}

const blockPos = new THREE.Vector3();
const blockQuat = new THREE.Quaternion();
const blockEuler = new THREE.Euler();
const blockScale = new THREE.Vector3();

/** Read `userData.block = { hx, hz }` from a place and turn it into world-space boxes. */
export function collectBlocks(root: THREE.Object3D): Solid[] {
  const solids: Solid[] = [];
  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    const block = obj.userData.block as { hx?: number; hz?: number } | undefined;
    if (!block || !block.hx || !block.hz) return;
    obj.getWorldPosition(blockPos);
    obj.getWorldQuaternion(blockQuat);
    obj.getWorldScale(blockScale);
    blockEuler.setFromQuaternion(blockQuat, "YXZ");
    const yaw = blockEuler.y;
    const cos = Math.abs(Math.cos(yaw));
    const sin = Math.abs(Math.sin(yaw));
    const hx0 = block.hx * Math.abs(blockScale.x);
    const hz0 = block.hz * Math.abs(blockScale.z);
    solids.push({
      x: blockPos.x,
      z: blockPos.z,
      hx: hx0 * cos + hz0 * sin,
      hz: hx0 * sin + hz0 * cos,
    });
  });
  return solids;
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

/**
 * Push a circle out of every solid and back inside the bounds.
 * Several passes so a corner between two boxes still resolves.
 */
export function slide(x: number, z: number, radius: number, solids: Solid[], bounds: Bounds): { x: number; z: number } {
  let px = clamp(x, bounds.minX + radius, bounds.maxX - radius);
  let pz = clamp(z, bounds.minZ + radius, bounds.maxZ - radius);
  for (let pass = 0; pass < 6; pass++) {
    for (const s of solids) {
      const cx = clamp(px, s.x - s.hx, s.x + s.hx);
      const cz = clamp(pz, s.z - s.hz, s.z + s.hz);
      let dx = px - cx;
      let dz = pz - cz;
      const d2 = dx * dx + dz * dz;
      if (d2 >= radius * radius) continue;
      if (d2 < 1e-8) {
        const ox = s.hx + radius - Math.abs(px - s.x);
        const oz = s.hz + radius - Math.abs(pz - s.z);
        if (ox < oz) px += (px >= s.x ? 1 : -1) * (ox + 0.01);
        else pz += (pz >= s.z ? 1 : -1) * (oz + 0.01);
        continue;
      }
      const d = Math.sqrt(d2);
      const push = (radius - d) / d;
      px += dx * push;
      pz += dz * push;
    }
    px = clamp(px, bounds.minX + radius, bounds.maxX - radius);
    pz = clamp(pz, bounds.minZ + radius, bounds.maxZ - radius);
  }
  return { x: px, z: pz };
}

/**
 * Final placement for a body that must touch neither a prop nor another body.
 * Slides first; if it is pinned (prop on one side, a body on the other), it takes the nearest
 * clear point on small rings around it (never more than 1.1 m, so it never reads as a teleport).
 */
export function clearSpot(
  x: number,
  z: number,
  radius: number,
  solids: Solid[],
  others: { x: number; z: number; r: number }[],
  bounds: Bounds,
): { x: number; z: number } {
  const first = slide(x, z, radius, solids, bounds);
  // Everyone first; if that is impossible, the first body listed (the player) still wins.
  for (const near of [others, others.slice(0, 1)]) {
    const clean = (px: number, pz: number) =>
      !solids.some((s) => overlap(px, pz, radius, s) > 0.01) && !near.some((o) => Math.hypot(px - o.x, pz - o.z) < radius + o.r - 0.02);
    if (clean(first.x, first.z)) return first;
    for (const ring of [0.15, 0.3, 0.45, 0.6, 0.75, 0.9]) {
      for (let k = 0; k < 24; k++) {
        const a = (k / 24) * Math.PI * 2;
        const px = clamp(x + Math.cos(a) * ring, bounds.minX + radius, bounds.maxX - radius);
        const pz = clamp(z + Math.sin(a) * ring, bounds.minZ + radius, bounds.maxZ - radius);
        if (clean(px, pz)) return { x: px, z: pz };
      }
    }
  }
  // Nothing fully clear: take the spot with the least overlap (props count five times as much).
  const cost = (px: number, pz: number) =>
    solids.reduce((sum, s) => sum + Math.max(0, overlap(px, pz, radius, s)) * 5, 0) +
    others.reduce((sum, o) => sum + Math.max(0, radius + o.r - Math.hypot(px - o.x, pz - o.z)), 0);
  let best = first;
  let low = cost(first.x, first.z);
  for (const ring of [0.15, 0.3, 0.45, 0.6, 0.75, 0.9, 1.05]) {
    for (let k = 0; k < 24; k++) {
      const a = (k / 24) * Math.PI * 2;
      const px = clamp(x + Math.cos(a) * ring, bounds.minX + radius, bounds.maxX - radius);
      const pz = clamp(z + Math.sin(a) * ring, bounds.minZ + radius, bounds.maxZ - radius);
      const c = cost(px, pz);
      if (c < low - 1e-6) {
        low = c;
        best = { x: px, z: pz };
      }
    }
  }
  return best;
}

const OPEN: Bounds = { minX: -200, maxX: 200, minZ: -200, maxZ: 200 };

/** How far a circle sits inside a box. Positive means it overlaps. */
export function overlap(x: number, z: number, radius: number, solid: Solid): number {
  const cx = clamp(x, solid.x - solid.hx, solid.x + solid.hx);
  const cz = clamp(z, solid.z - solid.hz, solid.z + solid.hz);
  return radius - Math.hypot(x - cx, z - cz);
}

/** Keep a camera out of walls and props. */
export function parkCamera(x: number, z: number, solids: Solid[], radius = 0.55): { x: number; z: number } {
  return slide(x, z, radius, solids, OPEN);
}

export interface BodyMark {
  x: number;
  z: number;
  r: number;
  anim?: string;
  speed?: number;
  footY?: number;
  jumping?: boolean;
  hiding?: boolean;
  occluded?: boolean;
  /** Largest step this actor has taken, in world units. */
  step?: number;
  who?: string;
  /** Fitted stature in metres. It does not change between poses. */
  height?: number;
  /** Neck-to-crown divided by stature. Compared with Ben for the alien's age. */
  headShare?: number;
  /** Knee offset in front of the thigh-foot line. Negative bends backward. */
  knee?: number;
  frameStep?: number;
  dt?: number;
}

export interface MotionSample {
  solids: Solid[];
  actors: BodyMark[];
  /** Latched failures: teleport, slide, overlap, exposed hider, feet off the ground. */
  faults?: string[];
}

let sample: MotionSample = { solids: [], actors: [] };
const reports: BodyMark[] = [];
const faultSeen = new Set<string>();
const faults: string[] = [];
const streak = new Map<string, number>();

/** A sprite reports itself every frame. publishMotion copies the fields onto the game's actors. */
export function reportBody(mark: BodyMark): void {
  reports.push(mark);
}

function latch(kind: string, index: number, hold = 1): void {
  const key = `${kind}#${index}`;
  if (faultSeen.has(key)) return;
  const seen = (streak.get(key) || 0) + 1;
  streak.set(key, seen);
  if (seen < hold) return;
  faultSeen.add(key);
  faults.push(key);
}

function clearStreak(kind: string, index: number): void {
  streak.delete(`${kind}#${index}`);
}

function noteFaults(actors: BodyMark[], solids: Solid[]): void {
  for (let i = 0; i < actors.length; i++) {
    const actor = actors[i];
    if ((actor.step || 0) > 1.35) latch("teleport", i);
    else clearStreak("teleport", i);
    const movingPose = actor.anim === "walk" || actor.anim === "run" || actor.jumping;
    if ((actor.speed || 0) > 1.15 && !movingPose) latch("slide", i);
    else clearStreak("slide", i);
    if ((actor.footY || 0) > 0.08 && !actor.jumping) latch("air", i);
    else clearStreak("air", i);
    if (actor.hiding && !actor.occluded) latch("exposed", i, 3);
    else clearStreak("exposed", i);
    const inProp = solids.some((solid) => overlap(actor.x, actor.z, actor.r, solid) > 0.04);
    if (inProp) latch("prop", i, 4);
    else clearStreak("prop", i);
    for (let j = i + 1; j < actors.length; j++) {
      const other = actors[j];
      const need = actor.r + other.r;
      const id = i * 20 + j;
      if (Math.hypot(actor.x - other.x, actor.z - other.z) < need - 0.04) latch("actor", id, 4);
      else clearStreak("actor", id);
    }
  }
}

export function publishMotion(next: MotionSample): void {
  const extras = reports.splice(0, reports.length);
  const actors = next.actors.map((actor) => {
    let best: BodyMark | null = null;
    let bestD = 0.45;
    for (const extra of extras) {
      const dist = Math.hypot(extra.x - actor.x, extra.z - actor.z);
      if (dist < bestD) {
        best = extra;
        bestD = dist;
      }
    }
    if (!best) return { ...actor };
    return {
      ...actor,
      anim: best.anim,
      speed: best.speed,
      footY: best.footY,
      jumping: best.jumping,
      hiding: best.hiding,
      occluded: best.occluded,
      step: best.step,
      who: best.who,
      height: best.height,
      headShare: best.headShare,
      knee: best.knee,
      frameStep: best.frameStep,
      dt: best.dt,
    };
  });
  noteFaults(actors, next.solids);
  sample = {
    solids: next.solids.map((item) => ({ ...item })),
    actors,
    faults: faults.slice(),
  };
}

export function readMotion(): MotionSample {
  return sample;
}

export function dampAngle(from: number, to: number, dt: number, rate: number): number {
  let delta = to - from;
  while (delta > Math.PI) delta -= Math.PI * 2;
  while (delta < -Math.PI) delta += Math.PI * 2;
  const k = 1 - Math.exp(-rate * dt);
  return from + delta * k;
}

/**
 * Camera-relative stick and keys, or a walk target.
 * `stickZ` and Up are forward, into the scene. `camYaw` is the direction the camera looks.
 */
export function wishWorld(
  camYaw: number,
  keys: { left: boolean; right: boolean; up: boolean; down: boolean; stickX: number; stickZ: number },
  goal: { x: number; z: number } | null,
  x: number,
  z: number,
): { x: number; z: number; steered: boolean } {
  let ix = (keys.left ? -1 : 0) + (keys.right ? 1 : 0) + keys.stickX;
  let iz = (keys.up ? 1 : 0) + (keys.down ? -1 : 0) + keys.stickZ;
  const mag = Math.hypot(ix, iz);
  if (mag > 0.08) {
    const scale = Math.min(1, mag) / mag;
    ix *= scale;
    iz *= scale;
    return {
      x: ix * Math.cos(camYaw) + iz * Math.sin(camYaw),
      z: ix * Math.sin(camYaw) - iz * Math.cos(camYaw),
      steered: true,
    };
  }
  if (goal) {
    const dx = goal.x - x;
    const dz = goal.z - z;
    const dist = Math.hypot(dx, dz);
    if (dist > 0.22) return { x: dx / dist, z: dz / dist, steered: false };
  }
  return { x: 0, z: 0, steered: false };
}

/** Keys, the joystick, or a click target, then acceleration and sliding. */
export function steer(
  body: Mover,
  dt: number,
  input: { left: boolean; right: boolean; up: boolean; down: boolean; stickX: number; stickZ: number; move: { x: number; z: number } | null },
  goal: { x: number; z: number } | null,
  camYaw: number,
  speed: number,
  radius: number,
  solids: Solid[],
  bounds: Bounds,
): { goal: { x: number; z: number } | null; moving: boolean } {
  let next = goal;
  if (input.move) next = { x: input.move.x, z: input.move.z };
  const wish = wishWorld(camYaw, input, next, body.x, body.z);
  if (wish.steered) next = null;
  else if (next && Math.hypot(next.x - body.x, next.z - body.z) < 0.22) next = null;
  const moving = tickMover(body, dt, { wishX: wish.x, wishZ: wish.z, speed, radius, solids, bounds });
  return { goal: next, moving };
}

/** Accelerate toward a wish, slide along solids, and turn to face the travel direction. */
export function tickMover(
  body: Mover,
  dt: number,
  opts: { wishX: number; wishZ: number; speed: number; radius: number; solids: Solid[]; bounds: Bounds },
): boolean {
  const wishLen = Math.hypot(opts.wishX, opts.wishZ);
  const nx = wishLen > 0.001 ? opts.wishX / wishLen : 0;
  const nz = wishLen > 0.001 ? opts.wishZ / wishLen : 0;
  const power = Math.min(1, wishLen);
  let tx = nx * opts.speed * power;
  let tz = nz * opts.speed * power;
  if (body.stuck > 0.22 && power > 0.2) {
    tx += -nz * body.nudge * opts.speed * 0.85;
    tz += nx * body.nudge * opts.speed * 0.85;
  }
  const rate = power > 0.08 ? 9.5 : 7.5;
  const k = 1 - Math.exp(-rate * dt);
  body.vx += (tx - body.vx) * k;
  body.vz += (tz - body.vz) * k;
  const next = slide(body.x + body.vx * dt, body.z + body.vz * dt, opts.radius, opts.solids, opts.bounds);
  const movedX = next.x - body.x;
  const movedZ = next.z - body.z;
  if (Math.abs(body.vx * dt) > 0.01 && Math.abs(movedX) < Math.abs(body.vx * dt) * 0.45) body.vx *= 0.2;
  if (Math.abs(body.vz * dt) > 0.01 && Math.abs(movedZ) < Math.abs(body.vz * dt) * 0.45) body.vz *= 0.2;
  const moved = Math.hypot(movedX, movedZ);
  if (power > 0.2 && moved < opts.speed * dt * 0.25) {
    body.stuck += dt;
    if (body.stuck > 0.35) body.nudge = -body.nudge;
  } else body.stuck = Math.max(0, body.stuck - dt * 2);
  body.x = next.x;
  body.z = next.z;
  const travel = Math.hypot(body.vx, body.vz);
  if (travel > 0.45) body.yaw = dampAngle(body.yaw, Math.atan2(body.vx, -body.vz), dt, 8);
  return travel > 0.4;
}

/** Push a circle out of other circles, then the caller slides against the solids. */
export function separate(x: number, z: number, radius: number, others: { x: number; z: number; r: number }[]): { x: number; z: number } {
  let px = x;
  let pz = z;
  for (const other of others) {
    let dx = px - other.x;
    let dz = pz - other.z;
    const dist = Math.hypot(dx, dz);
    const need = radius + other.r;
    if (dist >= need) continue;
    if (dist < 1e-5) {
      dx = 1;
      dz = 0;
    }
    const gap = need - dist;
    const len = Math.hypot(dx, dz) || 1;
    px += (dx / len) * gap;
    pz += (dz / len) * gap;
  }
  return { x: px, z: pz };
}

const aim = new THREE.Vector3();
const look = new THREE.Vector3();

/**
 * Keep a person from reaching the lens. The step is capped so they walk back,
 * they do not pop, and their drawn size stays the standing size.
 */
export function easeFromCamera(
  x: number,
  z: number,
  camera: THREE.Camera,
  minDist: number,
  cap: number,
  blocked?: { solids?: Solid[]; radius?: number; others?: { x: number; z: number; r: number }[] },
): { x: number; z: number } {
  const dx = x - camera.position.x;
  const dz = z - camera.position.z;
  const d = Math.hypot(dx, dz);
  if (d >= minDist || d < 1e-3) return { x, z };
  const need = Math.min(cap, minDist - d);
  const nx = x + (dx / d) * need;
  const nz = z + (dz / d) * need;
  const radius = blocked?.radius ?? 0.42;
  if (blocked?.solids?.some((solid) => overlap(nx, nz, radius, solid) > 0.02)) return { x, z };
  if (blocked?.others?.some((other) => Math.hypot(nx - other.x, nz - other.z) < radius + other.r - 0.02)) return { x, z };
  return { x: nx, z: nz };
}

/** The furthest a person may move in one frame without it reading as a teleport. */
export function capStep(
  fromX: number,
  fromZ: number,
  toX: number,
  toZ: number,
  speed: number,
  dt: number,
): { x: number; z: number } {
  const dx = toX - fromX;
  const dz = toZ - fromZ;
  const dist = Math.hypot(dx, dz);
  const allow = Math.min(Math.max(0, speed) * Math.max(0, dt), 0.2);
  if (dist <= allow || dist < 1e-6) return { x: toX, z: toZ };
  const k = allow / dist;
  return { x: fromX + dx * k, z: fromZ + dz * k };
}

/**
 * Apparent size is the camera's perspective and nothing else.
 * A person closer than the anchor is walked back along the same view ray
 * until they share that depth, so a kid at the edge of the picture is not a giant.
 */
export function holdDepth(
  x: number,
  z: number,
  anchorX: number,
  anchorZ: number,
  camera: THREE.Camera,
  slack = 0.45,
): { x: number; z: number } {
  const ax = anchorX - camera.position.x;
  const az = anchorZ - camera.position.z;
  const ad = Math.hypot(ax, az) || 1;
  const dx = x - camera.position.x;
  const dz = z - camera.position.z;
  const d = Math.hypot(dx, dz) || 1;
  const minD = Math.max(1.4, ad - slack);
  if (d >= minD) return { x, z };
  return {
    x: camera.position.x + (dx / d) * minD,
    z: camera.position.z + (dz / d) * minD,
  };
}

/** A camera that eases in behind and above the mover, looking further into the scene. */
export function createChase(x: number, z: number, dist = 7.6, height = 3.55) {
  let cx = x;
  let cz = z + dist;
  let cy = height;
  let yaw = 0;
  return {
    get yaw() {
      return yaw;
    },
    follow(stage: Stage, body: Mover, dt: number, fov = 40, solids: Solid[] = [], lane?: Bounds): void {
      // A full orbit swings the lens into the building across the street.
      // Keep it behind the player, with only a little of the facing direction.
      const orbitX = body.x - Math.sin(body.yaw) * dist;
      const orbitZ = body.z + Math.cos(body.yaw) * dist;
      let tx = body.x * 0.55 + orbitX * 0.12;
      let tz = body.z + dist * 0.78 + (orbitZ - body.z - dist) * 0.18;
      if (lane) {
        tx = clamp(tx, lane.minX, lane.maxX);
        tz = clamp(tz, lane.minZ, lane.maxZ);
      }
      const parked = parkCamera(tx, tz, solids, 1.15);
      const k = 1 - Math.exp(-dt * 2.6);
      cx += (parked.x - cx) * k;
      cz += (parked.z - cz) * k;
      if (lane) {
        cx = clamp(cx, lane.minX, lane.maxX);
        cz = clamp(cz, lane.minZ, lane.maxZ);
      }
      const held = parkCamera(cx, cz, solids, 1.15);
      cx = held.x;
      cz = held.z;
      const gap = Math.hypot(cx - body.x, cz - body.z);
      const lift = Math.min(1.1, gap < dist * 0.62 ? (dist * 0.62 - gap) * 0.28 : 0);
      cy += (height + lift - cy) * k;
      yaw = dampAngle(yaw, body.yaw, dt, 3.1);
      aim.set(cx, cy, cz);
      const narrow = !!lane && lane.maxX - lane.minX < 3;
      // When a wall shoves the lens in, look at the player. A point far ahead becomes the floor.
      const lead = Math.max(0.7, Math.min(2.2, gap * 0.38));
      look.set(
        narrow ? body.x * 0.35 : body.x + Math.sin(yaw) * Math.min(1.1, lead),
        1.2,
        narrow ? body.z - 1.5 : body.z - Math.cos(yaw) * lead,
      );
      stage.aim({ pos: aim, look, fov });
    },
  };
}
