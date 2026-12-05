import { expect, test, type Page } from "@playwright/test";

/**
 * Scripted walks. A character circle may not sit inside a prop, and the
 * camera may not sit inside one either. The games publish both every frame
 * when ?debug=1 is set.
 */

interface Solid {
  x: number;
  z: number;
  hx: number;
  hz: number;
}

interface Actor {
  x: number;
  z: number;
  r: number;
}

interface Sample {
  solids: Solid[];
  actors: Actor[];
  camera: { x: number; y: number; z: number };
}

const GAMES = [
  { step: "dodgeball", keys: ["ArrowUp", "ArrowRight", "ArrowLeft", "ArrowDown"] },
  { step: "tag", keys: ["ArrowUp", "ArrowLeft", "ArrowRight"] },
  { step: "simon", keys: ["ArrowUp", "ArrowLeft", "ArrowRight", "ArrowDown"] },
  { step: "hide", keys: ["ArrowUp", "ArrowLeft", "ArrowRight"] },
  { step: "hopscotch", keys: ["Space", "ArrowRight", "ArrowLeft"] },
] as const;

function overlap(x: number, z: number, radius: number, solid: Solid): number {
  const cx = Math.max(solid.x - solid.hx, Math.min(solid.x + solid.hx, x));
  const cz = Math.max(solid.z - solid.hz, Math.min(solid.z + solid.hz, z));
  return radius - Math.hypot(x - cx, z - cz);
}

async function sample(page: Page): Promise<Sample | null> {
  return page.evaluate(() => {
    const at = (window as unknown as { __AT?: { motion?: Sample } }).__AT;
    const motion = at?.motion;
    if (!motion || !motion.actors?.length) return null;
    return JSON.parse(JSON.stringify(motion)) as Sample;
  });
}

test.describe("scripted runs stay out of geometry", () => {
  for (const game of GAMES) {
    test(game.step, async ({ page }) => {
      const hits: string[] = [];
      await page.goto(`/alien-talk/?teacher=1&debug=1&tts=0&guest=1&letter=m&step=${game.step}`);
      await page.waitForFunction(
        (step) => {
          const at = (window as unknown as { __AT?: { mode?: string; game?: string; motion?: { actors?: unknown[] } } }).__AT;
          return at?.mode === "play" && at.game === step && (at.motion?.actors?.length ?? 0) > 0;
        },
        game.step,
        { timeout: 25_000 },
      );
      await page.waitForTimeout(400);
      for (const code of game.keys) {
        await page.keyboard.down(code);
        for (let i = 0; i < 12; i++) {
          const frame = await sample(page);
          if (frame) {
            frame.actors.forEach((actor, index) => {
              for (const solid of frame.solids) {
                const deep = overlap(actor.x, actor.z, actor.r, solid);
                if (deep > 0.08) {
                  hits.push(
                    `${game.step} actor ${index} overlaps a prop by ${deep.toFixed(2)} at ${actor.x.toFixed(2)},${actor.z.toFixed(2)}`,
                  );
                }
              }
            });
            for (const solid of frame.solids) {
              const deep = overlap(frame.camera.x, frame.camera.z, 0.2, solid);
              if (deep > 0.02) {
                hits.push(
                  `${game.step} camera sits inside a prop by ${deep.toFixed(2)} at ${frame.camera.x.toFixed(2)},${frame.camera.z.toFixed(2)}`,
                );
              }
            }
          }
          await page.waitForTimeout(90);
        }
        await page.keyboard.up(code);
      }
      expect(hits, hits.slice(0, 6).join("\n")).toEqual([]);
    });
  }
});
