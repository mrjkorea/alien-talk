import { t, fillLanguageSelect, onLocale, setLocale, getLocale } from "../i18n";
import { freshProgress, letterState } from "../curriculum/progress";
import { GAME_IDS, ensureFinale, ensureLetter, entryOf, order, replaceProgress, save, setLocaleOnProgress, world, type GameId } from "./world";
import { ABC_SONGS, songId } from "./karaoke";
import { everyVideo } from "./story-reels";

let goImpl: (name: string) => void = () => undefined;

export function bindGo(fn: (name: string) => void): void {
  goImpl = fn;
}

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

export function bindChrome(): void {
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
  const teacher = teacherLink() || world.session.teacher;
  if (teacher) {
    world.session.teacher = true;
    const gear = ensureGear(true);
    gear.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      showTeacher();
    });
    buildTeacher();
    const params = new URLSearchParams(window.location.search);
    const letter = (params.get("letter") || "").toLowerCase();
    const step = params.get("step") || "";
    const video = params.get("video") || "";
    const song = params.get("song") || "";
    if (video.startsWith("at_vid_")) {
      const start = () => playTeacherVideo(video);
      if (document.documentElement.dataset.atReady === "1") start();
      else window.addEventListener("at-ready", start, { once: true });
    } else if (songId(song)) {
      const start = () => playTeacherSong(song);
      if (document.documentElement.dataset.atReady === "1") start();
      else window.addEventListener("at-ready", start, { once: true });
    } else if (letter && canonStep(step)) {
      const start = () => {
        void jumpTo(letter, step);
      };
      if (document.documentElement.dataset.atReady === "1") start();
      else window.addEventListener("at-ready", start, { once: true });
    }
  } else {
    const zone = document.getElementById("teacher-zone");
    if (zone) holdToOpen(zone);
    holdToOpen(ensureGear(false));
  }
}

function teacherLink(): boolean {
  return new URLSearchParams(window.location.search).get("teacher") === "1";
}

/** Opens the panel at once. Used by the gear, the back button, and when a teacher step finishes. */
export function showTeacher(): void {
  world.session.teacher = true;
  buildTeacher();
  syncBack();
}

function ensureBack(): HTMLButtonElement {
  const existing = document.getElementById("teacher-back") as HTMLButtonElement | null;
  if (existing) return existing;
  const back = document.createElement("button");
  back.id = "teacher-back";
  back.type = "button";
  back.textContent = "🏠 Index";
  back.addEventListener("click", (event) => {
    event.preventDefault();
    event.stopPropagation();
    showTeacher();
  });
  document.body.appendChild(back);
  return back;
}

function syncBack(): void {
  if (!world.session.teacher) return;
  const back = ensureBack();
  const panel = document.getElementById("teacher");
  back.hidden = !panel || !panel.hidden;
  back.textContent = "🏠 Index";
}

function ensureGear(instant: boolean): HTMLButtonElement {
  const existing = document.getElementById("teacher-gear") as HTMLButtonElement | null;
  if (existing) return existing;
  const gear = document.createElement("button");
  gear.id = "teacher-gear";
  gear.type = "button";
  gear.setAttribute("aria-label", t("teacher"));
  const mark = document.createElement("span");
  mark.textContent = "⚙";
  gear.append(mark);
  if (!instant) {
    const hold = document.createElement("small");
    const paint = () => {
      hold.textContent = t("teacher_hold");
      gear.setAttribute("aria-label", t("teacher"));
    };
    paint();
    onLocale(paint);
    gear.append(hold);
  }
  document.body.appendChild(gear);
  return gear;
}

function holdToOpen(el: HTMLElement): void {
  let timer = 0;
  el.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    try {
      el.setPointerCapture(event.pointerId);
    } catch {
      /* The pointer can end before capture. */
    }
    window.clearTimeout(timer);
    timer = window.setTimeout(() => {
      world.session.teacher = true;
      buildTeacher();
    }, 3000);
  });
  const cancel = () => window.clearTimeout(timer);
  el.addEventListener("pointerup", cancel);
  el.addEventListener("pointercancel", cancel);
}

function alphabet(): string[] {
  const listed = order();
  if (listed.length >= 26) return listed;
  return "abcdefghijklmnopqrstuvwxyz".split("");
}

let picked = "a";

function go(sceneName: string): void {
  goImpl(sceneName);
}

function buildTeacher(): void {
  const panel = document.getElementById("teacher");
  if (!panel) return;
  world.session.teacher = true;
  const letters = alphabet();
  if (!letters.includes(picked)) picked = letters[0] || "a";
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
    syncBack();
  });
  panel.appendChild(close);

  const jump = document.createElement("p");
  jump.textContent = t("teacher_jump");
  panel.appendChild(jump);
  const grid = document.createElement("div");
  grid.className = "grid";
  const steps: { id: string; label: string }[] = [
    { id: "slideshow", label: t("teacher_slideshow") },
    { id: "dodgeball", label: t("teacher_col_dodge") },
    { id: "tag", label: t("teacher_col_tag") },
    { id: "simon", label: t("teacher_col_simon") },
    { id: "hide", label: t("teacher_col_hide") },
    { id: "hopscotch", label: t("teacher_col_hop") },
    { id: "chant", label: t("teacher_chant") },
    { id: "test", label: t("teacher_mini") },
  ];
  const corner = document.createElement("span");
  grid.appendChild(corner);
  for (const step of steps) {
    const head = document.createElement("span");
    head.className = "head";
    head.textContent = step.label;
    grid.appendChild(head);
  }
  for (const id of letters) {
    const name = document.createElement("span");
    name.className = "letter";
    name.textContent = id;
    grid.appendChild(name);
    for (const step of steps) {
      const button = document.createElement("button");
      button.type = "button";
      button.textContent = id;
      button.dataset.letter = id;
      button.dataset.step = step.id;
      button.title = `${id} · ${step.label}`;
      button.addEventListener("click", () => {
        picked = id;
        void jumpTo(id, step.id);
      });
      grid.appendChild(button);
    }
  }
  panel.appendChild(grid);
  const videos = document.createElement("p");
  videos.textContent = t("teacher_videos");
  panel.appendChild(videos);
  const videoRow = document.createElement("div");
  videoRow.className = "grid";
  for (const item of everyVideo()) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.video = item.id;
    button.textContent = item.id.replace(/^at_vid_/, "").replaceAll("_", " ");
    button.addEventListener("click", () => playTeacherVideo(item.id));
    videoRow.appendChild(button);
  }
  panel.appendChild(videoRow);
  const songs = document.createElement("p");
  songs.textContent = t("teacher_songs");
  panel.appendChild(songs);
  const songRow = document.createElement("div");
  songRow.className = "row";
  for (const id of ABC_SONGS) {
    const button = document.createElement("button");
    button.type = "button";
    button.dataset.song = id;
    button.textContent = t("abc_song", { n: String(Number(id)) });
    button.addEventListener("click", () => playTeacherSong(id));
    songRow.appendChild(button);
  }
  panel.appendChild(songRow);
  const cards = document.createElement("button");
  cards.type = "button";
  cards.textContent = t("teacher_cards");
  cards.dataset.step = "cards";
  cards.addEventListener("click", () => {
    void jumpTo(picked, "cards");
  });
  panel.appendChild(cards);

  const unlock = document.createElement("button");
  unlock.type = "button";
  unlock.textContent = t("teacher_unlock");
  unlock.addEventListener("click", () => {
    world.session.teacher = true;
    const last = letters[letters.length - 1];
    try {
      world.progress.unlocked = Math.max(world.progress.unlocked, entryOf(last).index);
    } catch {
      world.progress.unlocked = 26;
    }
    save();
    caption("teacher_unlock");
  });
  panel.appendChild(unlock);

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
    world.focus = letters[0] || "a";
    world.session.teacher = true;
    save();
    panel.hidden = true;
    caption("reset_done");
    go("tap");
  });
  panel.appendChild(reset);
  syncBack();
}

function canonStep(step: string): "slides" | "chant" | "pick" | "mini" | GameId | "" {
  const name = step.toLowerCase();
  if (name === "slideshow" || name === "slides") return "slides";
  if (name === "chant" || name === "rap") return "chant";
  if (name === "test" || name === "mini") return "mini";
  if (name === "cards" || name === "pick") return "pick";
  if (name === "hop") return "hopscotch";
  if ((GAME_IDS as readonly string[]).includes(name)) return name as GameId;
  return "";
}

function playTeacherSong(id: string): void {
  const which = songId(id);
  if (!which) return;
  window.setTimeout(() => {
    world.session.teacher = true;
    world.route = { scene: "song", which, next: "map" };
    const panel = document.getElementById("teacher");
    if (panel) panel.hidden = true;
    syncBack();
    go("song");
  }, 0);
}

function playTeacherVideo(id: string): void {
  window.setTimeout(() => {
    world.session.teacher = true;
    world.route = { scene: "story", which: id, next: "map" };
    const panel = document.getElementById("teacher");
    if (panel) panel.hidden = true;
    syncBack();
    go("story");
  }, 0);
}

async function jumpTo(letter: string, step: string): Promise<void> {
  const target = canonStep(step);
  if (!target) return;
  if (document.documentElement.dataset.atReady !== "1") {
    await new Promise<void>((resolve) => window.addEventListener("at-ready", () => resolve(), { once: true }));
  }
  world.session.teacher = true;
  world.focus = letter;
  world.pass = "sound";
  try {
    await ensureLetter(letter);
    world.progress.unlocked = Math.max(world.progress.unlocked, entryOf(letter).index);
    const row = letterState(world.progress, letter);
    if (target !== "slides") row.slides = true;
    if (target !== "slides" && target !== "chant") row.rap = true;
    const gameIndex = GAME_IDS.indexOf(target as GameId);
    if (gameIndex > 0) {
      for (let i = 0; i < gameIndex; i++) {
        const earlier = GAME_IDS[i];
        if (!row.games.includes(earlier)) row.games.push(earlier);
      }
    }
    if (target === "mini" || target === "pick") {
      for (const id of GAME_IDS) if (!row.games.includes(id)) row.games.push(id);
    }
  } catch {
    /* The letter list is still the alphabet if the curriculum has not loaded. */
  }
  save();
  const panel = document.getElementById("teacher");
  if (panel) panel.hidden = true;
  syncBack();
  if (target === "slides") go("slides");
  else if (target === "chant") go("chant");
  else if (target === "pick") go("pick");
  else if (target === "mini") {
    world.kind = "mini";
    go("minitest");
  } else {
    world.kind = "practice";
    world.game = target;
    go("play");
  }
}


/** Jay 2026-12-07: collapse the language menu into a small globe button in the corner. */
function collapseLanguage(): void {
  const wrap = document.getElementById("lang-wrap");
  const select = document.getElementById("lang") as HTMLSelectElement | null;
  if (!wrap || !select || document.getElementById("lang-globe")) return;
  const globe = document.createElement("button");
  globe.id = "lang-globe";
  globe.type = "button";
  globe.textContent = "🌐";
  globe.setAttribute("aria-label", "Language");
  globe.addEventListener("click", (event) => {
    event.stopPropagation();
    wrap.classList.toggle("open");
    if (wrap.classList.contains("open")) select.focus();
  });
  select.addEventListener("change", () => wrap.classList.remove("open"));
  wrap.prepend(globe);
}
if (typeof document !== "undefined") {
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", collapseLanguage);
  else collapseLanguage();
}
