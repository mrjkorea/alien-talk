import { describe, expect, it } from "vitest";
import { ALIEN_STATURE, resolveClip } from "../src/render/rig";

describe("alien stature", () => {
  it("stands with the kids, between 1.25 and 1.30 metres", () => {
    expect(ALIEN_STATURE).toBeGreaterThanOrEqual(1.25);
    expect(ALIEN_STATURE).toBeLessThanOrEqual(1.3);
  });
});

describe("3d clip fallback", () => {
  const v1 = new Set(["idle", "walk", "run", "jump", "throw", "hide", "cheer"]);
  const zoey = new Set(["idle", "walk", "run", "jump", "bark"]);

  it("uses a v1 stand-in until the extra clip exists", () => {
    expect(resolveClip(v1, "hop")).toBe("jump");
    expect(resolveClip(v1, "peek")).toBe("hide");
    expect(resolveClip(v1, "catch")).toBe("cheer");
    expect(resolveClip(v1, "throw")).toBe("throw");
    expect(resolveClip(zoey, "sit")).toBe("idle");
    expect(resolveClip(zoey, "bark")).toBe("bark");
    expect(resolveClip(zoey, "dig")).toBe("bark");
  });

  it("prefers the real clip when the file has it", () => {
    const v2 = new Set([...v1, "hop", "peek", "catch", "sit"]);
    expect(resolveClip(v2, "hop")).toBe("hop");
    expect(resolveClip(v2, "peek")).toBe("peek");
    expect(resolveClip(v2, "sit")).toBe("idle");
  });
});
