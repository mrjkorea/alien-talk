import { describe, expect, it } from "vitest";
import { overlap, parkCamera, slide } from "../src/game/feel";

const bounds = { minX: -10, maxX: 10, minZ: -10, maxZ: 10 };

describe("slide", () => {
  it("stops a circle at the face of a box and keeps the rest of the motion", () => {
    const solids = [{ x: 0, z: 0, hx: 1, hz: 1 }];
    const beside = slide(0.2, 3, 0.4, solids, bounds);
    expect(beside.z).toBeGreaterThan(1.3);
    expect(beside.x).toBeCloseTo(0.2, 1);
    const inside = slide(0, 0, 0.4, solids, bounds);
    expect(Math.abs(inside.x) > 1.3 || Math.abs(inside.z) > 1.3).toBe(true);
  });

  it("keeps the circle inside the world bounds", () => {
    const held = slide(40, -40, 0.5, [], bounds);
    expect(held.x).toBeLessThanOrEqual(9.5);
    expect(held.z).toBeGreaterThanOrEqual(-9.5);
  });
});

describe("overlap and parkCamera", () => {
  const wall = { x: 2, z: 0, hx: 1, hz: 2 };

  it("measures how far a circle sits inside a box", () => {
    expect(overlap(2, 0, 0.4, wall)).toBeGreaterThan(0.3);
    expect(overlap(4, 0, 0.4, wall)).toBeLessThan(0);
  });

  it("slides a camera back out of a wall", () => {
    const parked = parkCamera(2, 0, [wall], 0.6);
    expect(overlap(parked.x, parked.z, 0.6, wall)).toBeLessThanOrEqual(0.02);
  });
});
