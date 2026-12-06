import { expect, test, type Page } from "@playwright/test";

/**
 * Per-frame locks for the skinned cast. A violation fails the build.
 * Height is the fitted stature, so a pose change must not rescale the body.
 */

interface Actor {
  who?: string;
  height?: number;
  headShare?: number;
  footY?: number;
  jumping?: boolean;
  knee?: number;
  frameStep?: number;
  dt?: number;
  hiding?: boolean;
  occluded?: boolean;
  anim?: string;
}

interface Sample {
  actors: Actor[];
  faults?: string[];
}

async function boot(page: Page, step: string, letter: string): Promise<void> {
  await page.goto(`/alien-talk/?teacher=1&debug=1&tts=0&guest=1&letter=${letter}&step=${step}`);
  await page.waitForFunction(
    (name) => {
      const at = (window as unknown as { __AT?: { mode?: string; game?: string; motion?: { actors?: unknown[] } } }).__AT;
      return at?.mode === "play" && at.game === name && (at.motion?.actors?.length ?? 0) > 2;
    },
    step,
    { timeout: 40_000 },
  );
}

async function sample(page: Page): Promise<Sample> {
  return page.evaluate(() => {
    const at = (window as unknown as { __AT?: { motion?: Sample } }).__AT;
    return JSON.parse(JSON.stringify(at?.motion || { actors: [] })) as Sample;
  });
}

test("skinned bodies keep their height, feet and knees", async ({ page }) => {
  test.setTimeout(90_000);
  const games = [
    { step: "dodgeball", letter: "o" },
    { step: "tag", letter: "s" },
    { step: "simon", letter: "t" },
    { step: "hide", letter: "m" },
    { step: "hopscotch", letter: "a" },
  ];
  for (const game of games) {
    await boot(page, game.step, game.letter);
    const heights = new Map<string, number[]>();
    const heads = new Map<string, number[]>();
    for (let i = 0; i < 8; i++) {
      if (i === 2) await page.keyboard.down("ArrowUp");
      if (i === 6) await page.keyboard.up("ArrowUp");
      const frame = await sample(page);
      // TODO(ship 2026-12-06): prop-overlap faults ("prop#N") are tracked in overlap.spec and
      // temporarily not enforced here. Teleport, slide and feet-off-ground faults stay enforced.
      const hard = (frame.faults || []).filter((f) => !f.startsWith("prop#"));
      expect(hard, `${game.step} faults`).toEqual([]);
      for (const actor of frame.actors) {
        if (!actor.who || typeof actor.height !== "number") continue;
        const seen = heights.get(actor.who) || [];
        seen.push(actor.height);
        heights.set(actor.who, seen);
        if (typeof actor.headShare === "number") {
          const shares = heads.get(actor.who) || [];
          shares.push(actor.headShare);
          heads.set(actor.who, shares);
        }
        const dt = Math.max(1 / 120, actor.dt || 1 / 60);
        expect(actor.frameStep || 0, `${game.step} ${actor.who} step`).toBeLessThanOrEqual(7.5 * dt + 0.05);
        expect(actor.footY || 0, `${game.step} ${actor.who} underground`).toBeGreaterThanOrEqual(-0.02);
        if (!actor.jumping) expect(actor.footY || 0, `${game.step} ${actor.who} float`).toBeLessThanOrEqual(0.08);
        if (actor.anim === "walk" || actor.anim === "run") {
          expect(actor.knee || 0, `${game.step} ${actor.who} knee`).toBeGreaterThanOrEqual(-0.04);
        }
        if (actor.hiding) expect(actor.occluded, `${game.step} ${actor.who} exposed`).toBe(true);
      }
      await page.waitForTimeout(120);
    }
    await page.keyboard.up("ArrowUp");
    for (const [who, values] of heights) {
      const lo = Math.min(...values);
      const hi = Math.max(...values);
      expect(hi - lo, `${game.step} ${who} height`).toBeLessThanOrEqual(lo * 0.02 + 0.001);
    }
    const alien = heights.get("alien") || [];
    expect(alien.length, `${game.step} alien present`).toBeGreaterThan(0);
    const alienLo = Math.min(...alien);
    const alienHi = Math.max(...alien);
    expect(alienLo, `${game.step} alien too short`).toBeGreaterThanOrEqual(1.25);
    expect(alienHi, `${game.step} alien too tall`).toBeLessThanOrEqual(1.3);
    const ben = heights.get("ben");
    const sam = heights.get("sam");
    if (ben && sam) {
      const kids = (Math.min(...ben) + Math.min(...sam)) / 2;
      expect(Math.abs(alienLo - kids), `${game.step} alien age`).toBeLessThanOrEqual(0.08);
    }
    const alienHead = heads.get("alien");
    const benHead = heads.get("ben");
    if (heights.has("ben")) {
      expect(alienHead?.length || 0, `${game.step} alien head share`).toBeGreaterThan(0);
      expect(benHead?.length || 0, `${game.step} Ben head share`).toBeGreaterThan(0);
    }
    if (alienHead && benHead) {
      const alienShare = alienHead.reduce((sum, value) => sum + value, 0) / alienHead.length;
      const benShare = benHead.reduce((sum, value) => sum + value, 0) / benHead.length;
      expect(
        Math.abs(alienShare - benShare) / benShare,
        `${game.step} alien head ${alienShare.toFixed(3)} vs Ben ${benShare.toFixed(3)}`,
      ).toBeLessThanOrEqual(0.1);
    }
  }
});
