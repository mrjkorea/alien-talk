import { expect, test, type Page } from "@playwright/test";

const LETTERS = "abcdefghijklmnopqrstuvwxyz".split("");
const STEPS = ["slideshow", "rap", "dodgeball", "tag", "simon", "hide", "hopscotch", "test"] as const;

interface Probe {
  mode?: string;
  game?: string;
  focus?: string;
  kind?: string;
  question?: { target?: string } | null;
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
      if (step === "rap") return at.mode === "rap";
      if (step === "test") return at.mode === "play" && at.kind === "mini" && at.question?.target === letter;
      return at.mode === "play" && at.game === step && at.kind === "practice" && at.question?.target === letter;
    },
    { letter, step },
    { timeout: 20_000 },
  );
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
  expect(blocked).toEqual([]);
  let open = true;
  for (const letter of LETTERS) {
    for (const step of STEPS) {
      if (!open) {
        await page.locator("#teacher-gear").click();
        await expect(page.locator("#teacher:not([hidden])")).toBeVisible();
      }
      await page.locator(`#teacher [data-letter="${letter}"]`).click();
      await page.locator(`#teacher [data-step="${step}"]`).click();
      await ready(page, letter, step);
      open = false;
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
    await page.locator("#teacher-gear").click();
    await expect(page.locator("#teacher:not([hidden])")).toBeVisible();
  }
  expect(errors).toEqual([]);
});
