import { t, fillLanguageSelect, onLocale, setLocale, getLocale } from "../i18n";
import { GAME_IDS, bonusOpen, canOpen, ensureFinale, ensureLetter, entryOf, order, readyForMini, replaceProgress, save, setLocaleOnProgress, world, type GameId } from "./world";
import { freshProgress } from "../curriculum/progress";
import type Phaser from "phaser";

let sceneGetter: () => Phaser.Scene | null = () => null;

export function caption(key: string): void {
  const el = document.getElementById("caption");
  if (el) el.textContent = t(key);
}

export function captionText(text: string): void {
  const el = document.getElementById("caption");
  if (el) el.textContent = text;
}

export function debugLine(extra: string): void {
  const el = document.getElementById("debug");
  if (!el) return;
  const missing = world.book?.missing || [];
  el.hidden = !world.debug;
  if (!world.debug) return;
  el.textContent = `missing ${missing.length}\n${missing.slice(0, 40).join(" ")}\n${extra}`;
}

export function bindChrome(getScene: () => Phaser.Scene | null): void {
  sceneGetter = getScene;
  const select = document.getElementById("lang") as HTMLSelectElement | null;
  const label = document.getElementById("lang-label");
  const paint = () => {
    if (label) label.textContent = t("lang_label");
    if (select) {
      const current = getLocale();
      fillLanguageSelect(select);
      select.value = current;
    }
    const panel = document.getElementById("teacher");
    if (panel && !panel.hidden) buildTeacher();
  };
  onLocale(paint);
  paint();
  select?.addEventListener("change", () => {
    setLocaleOnProgress(select.value);
    setLocale(select.value);
  });
  const zone = document.getElementById("teacher-zone");
  let timer = 0;
  const cancel = () => window.clearTimeout(timer);
  zone?.addEventListener("pointerdown", () => {
    cancel();
    timer = window.setTimeout(() => buildTeacher(), 3000);
  });
  zone?.addEventListener("pointerup", cancel);
  zone?.addEventListener("pointerleave", cancel);
  zone?.addEventListener("pointercancel", cancel);
}

function currentScene(): Phaser.Scene | null {
  return sceneGetter();
}

function go(sceneName: string): void {
  const scene = currentScene();
  if (!scene) return;
  const manager = scene.scene.manager;
  for (const other of manager.getScenes(true)) {
    if (other.scene.key !== sceneName) other.scene.stop();
  }
  manager.start(sceneName);
}

function buildTeacher(): void {
  const panel = document.getElementById("teacher");
  if (!panel) return;
  panel.hidden = false;
  panel.replaceChildren();
  const title = document.createElement("h2");
  title.textContent = t("teacher");
  panel.appendChild(title);
  const close = document.createElement("button");
  close.type = "button";
  close.textContent = t("teacher_close");
  close.addEventListener("click", () => {
    panel.hidden = true;
  });
  panel.appendChild(close);

  const jump = document.createElement("p");
  jump.textContent = t("teacher_jump");
  panel.appendChild(jump);
  const letters = document.createElement("div");
  letters.className = "row";
  for (const id of order()) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = id;
    button.addEventListener("click", () => {
      void (async () => {
        await ensureLetter(id);
        const entry = entryOf(id);
        world.progress.unlocked = Math.max(world.progress.unlocked, entry.index);
        world.focus = id;
        world.pass = "sound";
        world.kind = "practice";
        save();
        panel.hidden = true;
        const row = world.progress.letters[id];
        if (!row?.slides) go("slides");
        else if (!row?.rap) go("rap");
        else go("pick");
      })();
    });
    letters.appendChild(button);
  }
  panel.appendChild(letters);

  const replay = document.createElement("p");
  replay.textContent = t("teacher_replay");
  panel.appendChild(replay);
  const games = document.createElement("div");
  games.className = "row";
  for (const id of GAME_IDS) {
    const button = document.createElement("button");
    button.type = "button";
    button.textContent = t(captionKey(id));
    button.addEventListener("click", () => {
      world.game = id;
      world.pass = "sound";
      world.kind = "practice";
      if (!canOpen(entryOf(world.focus).index)) world.focus = order()[0] || "a";
      panel.hidden = true;
      go("shout");
    });
    games.appendChild(button);
  }
  const mini = document.createElement("button");
  mini.type = "button";
  mini.textContent = t("teacher_mini");
  mini.addEventListener("click", () => {
    world.kind = "mini";
    world.pass = "sound";
    world.game = GAME_IDS[world.progress.miniSkin % GAME_IDS.length] as GameId;
    panel.hidden = true;
    go("shout");
  });
  games.appendChild(mini);
  panel.appendChild(games);

  const bonus = document.createElement("button");
  bonus.type = "button";
  bonus.textContent = t("teacher_bonus");
  bonus.addEventListener("click", () => {
    void (async () => {
      await ensureFinale();
      world.bonusPermit = true;
      panel.hidden = true;
      go("bonus");
    })();
  });
  panel.appendChild(bonus);

  const reset = document.createElement("button");
  reset.type = "button";
  reset.textContent = t("teacher_reset");
  reset.addEventListener("click", () => {
    if (!window.confirm(t("reset_confirm"))) return;
    replaceProgress(freshProgress());
    world.bonusPermit = false;
    world.focus = order()[0] || "a";
    save();
    panel.hidden = true;
    caption("reset_done");
    go("map");
  });
  panel.appendChild(reset);
  void readyForMini;
  void bonusOpen;
}

function captionKey(game: GameId): string {
  if (game === "dodgeball") return "caption_dodgeball";
  if (game === "tag") return "caption_tag";
  if (game === "simon") return "caption_simon";
  if (game === "hide") return "caption_hide";
  return "caption_hop";
}
