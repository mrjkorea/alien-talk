import type { Actor } from "./cast";

let puff: ((x: number, z: number) => void) | null = null;

/** Shared dust hook. Rounds do not have to call it; every running actor plants through here. */
export function setFootfalls(fn: (x: number, z: number) => void): void {
  puff = fn;
}

export function footfall(x: number, z: number): void {
  puff?.(x, z);
}

let mood: "happy" | "sad" | null = null;
let moodUntil = 0;

/** Every Zoey actor reads this during update. host.correct and host.wrong set it. */
export function cueZoey(next: "happy" | "sad"): void {
  mood = next;
  moodUntil = performance.now() + (next === "happy" ? 1400 : 1100);
}

export function zoeyMood(): "happy" | "sad" | null {
  return performance.now() < moodUntil ? mood : null;
}

/**
 * Zoey trots after an anchor (usually the alien), with a sniff pause and a hop.
 * Games that want her parked in one spot simply do not call this.
 */
export function trotZoey(zoey: Actor, x: number, z: number, dt: number, t: number, side = -1, ahead = -0.55): void {
  const moodNow = zoeyMood();
  if (moodNow) {
    // Plant and play the bark or the whine. A running override hid both poses.
    zoey.setPose(moodNow === "happy" ? "cheer" : "worry");
    zoey.root.position.y = 0;
    return;
  }
  const goalX = x + side * 1.15;
  const goalZ = z + ahead;
  const dx = goalX - zoey.root.position.x;
  const dz = goalZ - zoey.root.position.z;
  const dist = Math.hypot(dx, dz);
  const sniff = Math.sin(t * 0.65 + 1.2) > 0.93 && dist < 2.2;
  // She stays on the walk cycle, but she has to keep the alien's pace or the camera leaves her.
  const speed = sniff ? 0.35 : dist > 2.4 ? 6.2 : dist > 0.8 ? 3.6 : 1.7;
  if (dist > 0.18) {
    const step = Math.min(dist, speed * dt, 0.95);
    zoey.root.position.x += (dx / dist) * step;
    zoey.root.position.z += (dz / dist) * step;
    zoey.setPose(sniff ? "talk" : "run");
  } else if (zoeyMood() === "happy") zoey.setPose("cheer");
  else if (zoeyMood() === "sad") zoey.setPose("worry");
  else zoey.setPose(sniff ? "talk" : "idle");
  zoey.root.position.y = 0;
}
