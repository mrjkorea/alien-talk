import { inflateSync } from "node:zlib";
import { expect, test, type Page } from "@playwright/test";

const LETTERS = "abcdefghijklmnopqrstuvwxyz".split("");
const STEPS = ["slideshow", "chant", "dodgeball", "tag", "simon", "hide", "hopscotch", "test"] as const;

interface Probe {
  mode?: string;
  game?: string;
  focus?: string;
  kind?: string;
  question?: { target?: string; choices?: { id: string; label: string }[] } | null;
}

function ignore(text: string): boolean {
  return /favicon|Failed to load resource/i.test(text) && /favicon/i.test(text);
}

function watch(page: Page, errors: string[]): void {
  page.on("pageerror", (error) => errors.push(error.message));
  page.on("console", (msg) => {
    if (msg.type() !== "error") return;
    if (ignore(msg.text())) return;
    errors.push(msg.text());
  });
}

async function ready(page: Page, letter: string, step: string): Promise<void> {
  await page.waitForFunction(
    ({ letter, step }) => {
      const at = (window as unknown as { __AT?: Probe }).__AT;
      if (!at || at.focus !== letter) return false;
      if (step === "slideshow") return at.mode === "slides";
      if (step === "chant" || step === "rap") return at.mode === "chant";
      if (step === "test") return at.mode === "minitest" && at.kind === "mini" && at.question?.target === letter;
      return at.mode === "play" && at.game === step && at.kind === "practice" && at.question?.target === letter;
    },
    { letter, step },
    { timeout: 20_000 },
  );
}

function paeth(left: number, up: number, upLeft: number): number {
  const guess = left + up - upLeft;
  const da = Math.abs(guess - left);
  const db = Math.abs(guess - up);
  const dc = Math.abs(guess - upLeft);
  if (da <= db && da <= dc) return left;
  if (db <= dc) return up;
  return upLeft;
}

/** Spread of the pixels Playwright actually shows. A blank canvas compresses to one colour. */
function pngSpread(png: Buffer): number {
  if (png.length < 24 || png.readUInt32BE(0) !== 0x89504e47) return 0;
  let offset = 8;
  let width = 0;
  let height = 0;
  let color = 6;
  let interlace = 0;
  const parts: Buffer[] = [];
  while (offset + 12 <= png.length) {
    const length = png.readUInt32BE(offset);
    const type = png.toString("ascii", offset + 4, offset + 8);
    const data = png.subarray(offset + 8, offset + 8 + length);
    if (type === "IHDR") {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      color = data[9];
      interlace = data[12];
    } else if (type === "IDAT") parts.push(Buffer.from(data));
    else if (type === "IEND") break;
    offset += 12 + length;
  }
  const channels = color === 6 ? 4 : color === 2 ? 3 : color === 0 ? 1 : 0;
  if (!width || !height || !channels || interlace) return 0;
  const raw = inflateSync(Buffer.concat(parts));
  const stride = width * channels;
  let min = 255 * 3;
  let max = 0;
  const prev = Buffer.alloc(stride);
  const row = Buffer.alloc(stride);
  for (let y = 0; y < height; y++) {
    const start = y * (stride + 1);
    const filter = raw[start];
    for (let i = 0; i < stride; i++) {
      const left = i >= channels ? row[i - channels] : 0;
      const up = prev[i];
      const upLeft = i >= channels ? prev[i - channels] : 0;
      const sample = raw[start + 1 + i];
      let value = sample;
      if (filter === 1) value = (sample + left) & 255;
      else if (filter === 2) value = (sample + up) & 255;
      else if (filter === 3) value = (sample + ((left + up) >> 1)) & 255;
      else if (filter === 4) value = (sample + paeth(left, up, upLeft)) & 255;
      row[i] = value;
    }
    if (y % 24 === 0) {
      for (let x = 0; x < width; x += 24) {
        const i = x * channels;
        const sum = row[i] + (channels > 1 ? row[i + 1] + row[i + 2] : row[i] * 2);
        if (sum < min) min = sum;
        if (sum > max) max = sum;
      }
    }
    prev.set(row);
  }
  return max - min;
}

/** Once a letter is on screen, the badge is that letter. The child has to listen for the syllable. */
async function letterBadges(page: Page): Promise<void> {
  const choices = await page.evaluate(() => {
    const at = (window as unknown as { __AT?: Probe }).__AT;
    return at?.question?.choices || [];
  });
  expect(choices.length).toBeGreaterThan(1);
  for (const choice of choices) {
    if (choice.id === "beep") {
      expect(choice.label).toBe("beep");
      continue;
    }
    expect(choice.label.toLowerCase()).toBe(choice.id);
  }
}

async function painted(page: Page): Promise<void> {
  const box = await page.locator("canvas").boundingBox();
  expect(box && box.width > 200 && box.height > 200).toBeTruthy();
  const shot = await page.locator("canvas").screenshot();
  expect(pngSpread(shot)).toBeGreaterThan(24);
}

test("teacher panel opens every letter and step", async ({ page }) => {
  test.setTimeout(1_500_000);
  const errors: string[] = [];
  const blocked: string[] = [];
  watch(page, errors);
  page.on("request", (req) => {
    if (req.url().includes("mrj-signin")) blocked.push(req.url());
  });
  await page.goto("/alien-talk/?teacher=1&debug=1&tts=0");
  await page.waitForFunction(() => document.documentElement.dataset.atReady === "1");
  await expect(page.locator("#teacher:not([hidden])")).toBeVisible();
  await expect(page.locator("#teacher [data-letter][data-step]")).toHaveCount(26 * 8);
  expect(blocked).toEqual([]);
  let open = true;
  for (const letter of LETTERS) {
    for (const step of STEPS) {
      if (!open) {
        await page.locator("#teacher-back").click();
        await expect(page.locator("#teacher:not([hidden])")).toBeVisible();
      }
      await page.locator(`#teacher [data-letter="${letter}"][data-step="${step}"]`).click();
      await ready(page, letter, step);
      if (step !== "slideshow" && step !== "chant" && step !== "test") await letterBadges(page);
      if (letter === "a") await painted(page);
      await expect(page.locator("#teacher-back")).toBeVisible();
      open = false;
    }
  }
  expect(errors).toEqual([]);
});

test("teacher deep links open every letter and step", async ({ page }) => {
  test.setTimeout(1_800_000);
  const errors: string[] = [];
  watch(page, errors);
  for (const letter of LETTERS) {
    for (const step of STEPS) {
      await page.goto(`/alien-talk/?teacher=1&debug=1&tts=0&guest=1&letter=${letter}&step=${step}`);
      await ready(page, letter, step);
      if (letter === "q" && step === "test") {
        const ids = await page.evaluate(() => {
          const at = (window as unknown as { __AT?: Probe }).__AT;
          return (at?.question?.choices || []).map((choice) => choice.id);
        });
        expect(ids).toContain("q");
        expect(ids).toContain("p");
      }
    }
  }
  expect(errors).toEqual([]);
});

test("teacher deep links open the letter and step", async ({ page }) => {
  const errors: string[] = [];
  watch(page, errors);
  const cases = [
    { letter: "b", step: "simon" },
    { letter: "q", step: "test" },
    { letter: "s", step: "slideshow" },
    { letter: "m", step: "hopscotch" },
  ];
  for (const item of cases) {
    await page.goto(`/alien-talk/?teacher=1&debug=1&tts=0&letter=${item.letter}&step=${item.step}`);
    await ready(page, item.letter, item.step);
    if (item.step !== "slideshow" && item.step !== "test") await letterBadges(page);
    if (item.letter === "q" && item.step === "test") {
      const ids = await page.evaluate(() => {
        const at = (window as unknown as { __AT?: Probe }).__AT;
        return (at?.question?.choices || []).map((choice) => choice.id);
      });
      expect(ids).toContain("q");
      expect(ids).toContain("p");
    }
    await painted(page);
    await expect(page.locator("#teacher-back")).toBeVisible();
    await page.locator("#teacher-back").click();
    await expect(page.locator("#teacher:not([hidden])")).toBeVisible();
  }
  expect(errors).toEqual([]);
});

test("teacher panel links every story video", async ({ page }) => {
  const errors: string[] = [];
  watch(page, errors);
  await page.goto("/alien-talk/?teacher=1&debug=1&tts=0");
  await page.waitForFunction(() => document.documentElement.dataset.atReady === "1");
  await expect(page.locator("#teacher [data-letter][data-step]")).toHaveCount(26 * 8);
  await expect(page.locator("#teacher [data-video]")).toHaveCount(35);
  await page.locator('#teacher [data-video="at_vid_opening_s09b"]').click();
  await page.waitForFunction(() => {
    const clip = document.getElementById("clip") as HTMLVideoElement | null;
    return !!clip && !clip.hidden && clip.currentSrc.includes("at_vid_opening_s09b");
  });
  expect(errors).toEqual([]);
});

test("a video deep link plays that shot", async ({ page }) => {
  const errors: string[] = [];
  watch(page, errors);
  await page.goto("/alien-talk/?teacher=1&debug=1&tts=0&video=at_vid_shout_hide");
  await page.waitForFunction(() => {
    const clip = document.getElementById("clip") as HTMLVideoElement | null;
    return !!clip && !clip.hidden && clip.currentSrc.includes("at_vid_shout_hide");
  });
  expect(errors).toEqual([]);
});
