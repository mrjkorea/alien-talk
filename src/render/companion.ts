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
  moodUntil = performance.now() + (next === "happy" ? 900 : 700);
}

export function zoeyMood(): "happy" | "sad" | null {
  return performance.now() < moodUntil ? mood : null;
}

/**
 * Zoey trots after an anchor (usually the alien), with a sniff pause and a hop.
 * Games that want her parked in one spot simply do not call this.
 */
export function trotZoey(zoey: Actor, x: number, z: number, dt: number, t: number): void {
  const goalX = x - 1.2;
  const goalZ = z + 0.75;
  const dx = goalX - zoey.root.position.x;
  const dz = goalZ - zoey.root.position.z;
  const dist = Math.hypot(dx, dz);
  const sniff = Math.sin(t * 0.65 + 1.2) > 0.93 && dist < 2.2;
  const speed = sniff ? 0.35 : dist > 3 ? 5.2 : 3.3;
  if (dist > 0.18) {
    const step = Math.min(dist, speed * dt);
    zoey.root.position.x += (dx / dist) * step;
    zoey.root.position.z += (dz / dist) * step;
    zoey.setPose(sniff ? "talk" : "run");
  } else if (zoeyMood() === "happy") zoey.setPose("cheer");
  else zoey.setPose(sniff ? "talk" : "idle");
  const hop = sniff ? 0 : Math.abs(Math.sin(t * 12)) * 0.07;
  zoey.root.position.y = hop;
}
