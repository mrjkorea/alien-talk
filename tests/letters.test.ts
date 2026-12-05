import { describe, expect, it } from "vitest";
import { letterDisc } from "../src/render/cast";
import { chalkLabel } from "../src/render/scenery";

describe("lowercase phonics letters", () => {
  it("prints a sound as a lowercase letter", () => {
    expect(letterDisc("a")).toBe("a");
    expect(letterDisc("S")).toBe("s");
    expect(letterDisc("sas")).toBe("s");
    expect(letterDisc("beep")).toBe("beep");
    expect(chalkLabel("am")).toBe("am");
    expect(chalkLabel("M")).toBe("m");
    expect(chalkLabel("beep")).toBe("beep");
  });
});
