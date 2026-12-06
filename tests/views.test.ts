import { describe, expect, it } from "vitest";
import { gait, viewName } from "../src/render/views";

describe("views v2 locomotion", () => {
  it("stands, walks, then runs as the ground speed rises", () => {
    expect(gait(0)).toBe("idle");
    expect(gait(0.44)).toBe("idle");
    expect(gait(1.2)).toBe("walk");
    expect(gait(4)).toBe("run");
  });

  it("picks the view from the move relative to the camera", () => {
    expect(viewName(1, 0)).toBe("back");
    expect(viewName(-1, 0)).toBe("front");
    expect(viewName(0, 1)).toBe("side");
    expect(viewName(0, -1)).toBe("side");
    expect(viewName(0.6, 0.5)).toBe("back34");
    expect(viewName(-0.6, 0.5)).toBe("front34");
  });
});
