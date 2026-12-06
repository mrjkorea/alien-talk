import * as THREE from "three";
import { miniLength, practiceComplete } from "../curriculum/minitest";
import { letterState, miniPassedMap, reviewLetters } from "../curriculum/progress";
import type { Question } from "../curriculum/questions";
import { caseBoard, createActor, KIDS, loadKidFont, type Actor } from "../render/cast";
import { cueZoey, setFootfalls } from "../render/companion";
import { loadRigs } from "../render/rig";
import { confetti } from "../render/fx";
import { createJuice, type Juice } from "../render/juice";
import { buildGoCard, buildGameCard, PICK_CAST } from "../render/pick-cards";
import { buildPark, stone, tickPlace } from "../render/places";
import { createStage, type Stage } from "../render/stage";
import { caption, debugLine, showTeacher } from "./chrome";
import { ABC_SONGS, SONG_LABELS, closeKaraoke, karaokeScreen, loadAbcSong, loadLetterChant, songsForGroup } from "./karaoke";
import { reel } from "./story-reels";
import { buildMiniRounds, closeMiniScreen, MINI_ROUNDS, openMiniScreen } from "./minitest-screen";
import { closeLetterSlide, openLetterSlide, setSlideTalking, showSlideNext } from "./letter-slide";
import { readMotion } from "./feel";
import { runGame2D, type Game2DHandle } from "./games2d";
import { createRound, type FeelInput, type Probe, type Round } from "./rounds";
import {
  bonusOpen,
  canOpen,
  ensureFinale,
  ensureLetter,
  entryOf,
  finishMini,
  GAME_IDS,
  makeQuestion,
  markGameCleared,
  order,
  readyForMini,
  recordAnswer,
  resetTally,
  save,
  world,
  type GameId,
} from "./world";

const CAPTION: Record<GameId, string> = {
  dodgeball: "caption_dodgeball",
  tag: "caption_tag",
  simon: "caption_simon",
  hide: "caption_hide",
  hopscotch: "caption_hop",
};

const PRAISE = ["at_line_good_01", "at_line_good_02", "at_line_good_03", "at_line_good_04", "at_line_good_05", "at_line_good_06"];

type Mode = "tap" | "map" | "slides" | "chant" | "song" | "pick" | "shout" | "play" | "minitest" | "celebrate" | "story" | "bonus" | "lineup";

interface Held {
  question: Question | null;
}

export function startDirector(host: HTMLElement): { go(name: string): void } {
  const stage = createStage(host);
  const juice = createJuice();
  const raycaster = new THREE.Raycaster();
  const pointer = new THREE.Vector2();
  const keys = new Set<string>();
  let mode: Mode = "tap";
  let game2d: Game2DHandle | null = null;
  let round: Round | null = null;
  let place: THREE.Object3D | null = null;
  const pickCards: THREE.Group[] = [];
  const cast: Actor[] = [];
  let token = 0;
  let corrects = 0;
  let answers = 0;
  let streak = 0;
  let busy = true;
  let question: Question | null = null;
  let slideIndex = 0;
  let slides: { imageId: string; lineId: string }[] = [];
  let cursor = 0;
  let prevAct = false;
  let prevLeft = false;
  let prevRight = false;
  const pending: { pickId: string | null; move: { x: number; z: number } | null } = { pickId: null, move: null };
  const clock = new THREE.Clock();
  let timeScale = 1;
  let hitStop = 0;
  let followId: string | null = null;
  let callLeft = 3;
  let callHeld = true;
  let autoLock = false;
  const fast = new URLSearchParams(window.location.search).get("playthrough") === "1";
  const playedVideos: string[] = [];
  const videoErrors: string[] = [];
  const pads = makePads();
  let lastStep = 0;
  setFootfalls(() => {
    const now = performance.now();
    if (now - lastStep < 180) return;
    lastStep = now;
    world.audio?.effect("step");
  });
  const armAudio = () => {
    juice.unlock();
    world.audio?.unlock();
  };
  window.addEventListener("pointerdown", armAudio, true);
  window.addEventListener("keydown", armAudio, true);

  function clearWorld(): void {
    round?.destroy();
    round = null;
    place?.removeFromParent();
    place = null;
    for (const actor of cast) actor.root.removeFromParent();
    cast.length = 0;
    pickCards.length = 0;
    while (stage.world.children.length) stage.world.remove(stage.world.children[0]);
  }

  function spawn(who: Actor["who"], x: number, y: number, z: number, pose: Parameters<Actor["setPose"]>[0] = "idle"): Actor {
    const actor = createActor(who);
    actor.root.position.set(x, y, z);
    actor.setPose(pose);
    stage.world.add(actor.root);
    cast.push(actor);
    return actor;
  }

  function usePlace(next: THREE.Object3D): void {
    place = next;
    stage.world.add(next);
  }

  async function say(id: string): Promise<void> {
    juice.duck(true);
    await world.audio?.play(id);
    juice.duck(false);
  }

  function mine(): number {
    const mineToken = ++token;
    return mineToken;
  }

  function live(mineToken: number): boolean {
    return mineToken === token;
  }

  function go(name: string): void {
    const next = name as Mode;
    const mineToken = mine();
    autoLock = false;
    releaseClip();
    game2d?.close();
    game2d = null;
    closeKaraoke();
    closeMiniScreen();
    closeLetterSlide();
    clearWorld();
    mode = next;
    pads.hidden = next !== "play";
    callLeft = 3;
    callHeld = true;
    busy = true;
    if (next === "tap") enterTap(mineToken);
    else if (next === "map") enterMap();
    else if (next === "slides") void enterSlides(mineToken);
    else if (next === "chant") void enterChant(mineToken);
    else if (next === "song") void enterSong(mineToken);
    else if (next === "pick") enterPick();
    else if (next === "shout") void enterShout(mineToken);
    else if (next === "play") void enterPlay(mineToken);
    else if (next === "minitest") void enterMinitest(mineToken);
    else if (next === "celebrate") void enterCelebrate(mineToken);
    else if (next === "story") void enterStory(mineToken);
    else if (next === "bonus") void enterBonus(mineToken);
    else if (next === "lineup") enterLineup();
  }

  function enterLineup(): void {
    const pose = new URLSearchParams(location.search).get("pose") || "idle";
    stage.setSky(0xb9dcff, 0xe7f3ff, 0xf6efe2);
    stage.setFog(0xd7ecff, 16, 30);
    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(8, 48),
      new THREE.MeshStandardMaterial({ color: 0xc5d4bc, roughness: 1 }),
    );
    ground.rotation.x = -Math.PI / 2;
    ground.receiveShadow = true;
    usePlace(ground);
    const row = ["amy", "ben", "mia", "sam", "alien", "zoey"] as const;
    row.forEach((who, index) => {
      const actor = spawn(who, (index - 2.5) * 0.95, 0, 0, pose as Parameters<Actor["setPose"]>[0]);
      actor.root.add(namePlate(who));
    });
    stage.aim({ pos: new THREE.Vector3(0, 1.02, 4.6), look: new THREE.Vector3(0, 0.7, 0), fov: 34 });
    busy = false;
  }

  function enterTap(mineToken: number): void {
    stage.setSky(0x3aa0ff, 0xb7e4ff, 0xfff3c4);
    stage.setFog(0xd4f0ff, 20, 40);
    usePlace(buildPark());
    const alien = spawn("alien", -0.4, 0, 0.2, "cheer");
    const zoey = spawn("zoey", 1.3, 0, 0.6);
    void alien;
    void zoey;
    const returning = world.progress.openingSeen || world.progress.unlocked > 1;
    caption(returning ? "welcome_back" : "tap_start");
    busy = false;
    void mineToken;
  }

  async function beginFromTap(): Promise<void> {
    if (world.session.teacher) return;
    const mineToken = token;
    juice.unlock();
    world.audio?.unlock();
    const returning = world.progress.openingSeen || world.progress.unlocked > 1;
    await say(returning ? "at_line_welcome_back" : "at_line_tap_start");
    if (!live(mineToken)) return;
    if (!world.progress.openingSeen) {
      world.route = { scene: "story", which: "opening", next: "map" };
      go("story");
      return;
    }
    resumeFocus();
    startLetter(world.focus);
  }

  function resumeFocus(): void {
    const letters = order();
    if (!letters.length) return;
    for (const id of letters) {
      const row = letterState(world.progress, id);
      const gamesDone = GAME_IDS.every((game) => row.games.includes(game));
      if (!row.slides || !row.rap || !gamesDone || row.mini !== "pass") {
        world.focus = id;
        return;
      }
    }
    world.focus = letters[letters.length - 1];
  }

  /** Slideshow, then games 1–5, then the chant, then the mini-test. No game menu. */
  function continueLesson(): void {
    world.pass = "sound";
    const row = letterState(world.progress, world.focus);
    if (!row.slides) {
      go("slides");
      return;
    }
    // Jay 2026-12-06: slideshow, the five games (each with its shout-out), then the chant, then the mini-test.
    const next = GAME_IDS.find((id) => !row.games.includes(id));
    if (next) {
      world.game = next;
      world.kind = "practice";
      go(world.session.teacher ? "play" : "shout");
      return;
    }
    if (!row.rap) {
      go("chant");
      return;
    }
    if (row.mini !== "pass") {
      world.kind = "mini";
      go("minitest");
      return;
    }
    const letters = order();
    const index = letters.indexOf(world.focus);
    if (index >= 0 && index + 1 < letters.length) {
      startLetter(letters[index + 1]);
      return;
    }
    if (!world.progress.endingSeen) {
      world.route = { scene: "story", which: "ending", next: "bonus" };
      go("story");
      return;
    }
    go("bonus");
  }

  function startLetter(letter: string): void {
    const mineToken = token;
    void (async () => {
      await ensureLetter(letter);
      if (!live(mineToken)) return;
      world.focus = letter;
      world.pass = "sound";
      world.kind = "practice";
      continueLesson();
    })();
  }

  function mapNodes(): { letter: string; x: number; z: number; index: number }[] {
    const groups = world.syllables?.groups || [];
    const nodes: { letter: string; x: number; z: number; index: number }[] = [];
    groups.forEach((group, gi) => {
      group.forEach((letter, i) => {
        const span = Math.max(1, group.length - 1);
        const x = group.length === 1 ? 0 : -5.2 + (i * 10.4) / span;
        nodes.push({ letter, x, z: 1.5 - gi * 2.6, index: entryOf(letter).index });
      });
    });
    return nodes;
  }

  function enterMap(): void {
    stage.setSky(0x3aa0ff, 0xc7ecff, 0xfff6d0);
    stage.setFog(0xd8f3dc, 14, 30);
    usePlace(buildPark());
    const nodes = mapNodes();
    const openIndex = nodes.findIndex((node) => node.index === world.progress.unlocked);
    cursor = openIndex >= 0 ? openIndex : 0;
    for (const node of nodes) {
      const open = canOpen(node.index);
      const passed = world.progress.letters[node.letter]?.mini === "pass";
      const rock = stone(node.letter, open, passed);
      rock.scale.setScalar(1.35);
      rock.position.set(node.x, 0, node.z);
      rock.userData.pick = open ? `letter:${node.letter}` : "";
      stage.world.add(rock);
    }
    const here = nodes[cursor] || nodes[0];
    if (here) spawn("alien", here.x + 0.9, 0, here.z + 0.7, "idle");
    spawn("zoey", -3.6, 0, 3.4);
    caption("map_hint");
    busy = false;
  }

  async function openLetter(letter: string): Promise<void> {
    const mineToken = token;
    await ensureLetter(letter);
    if (!live(mineToken)) return;
    world.focus = letter;
    world.pass = "sound";
    world.kind = "practice";
    continueLesson();
  }

  async function enterSlides(mineToken: number): Promise<void> {
    // Jay 2026-12-06: a plain white page; Amy teaches, the alien listens, one big capital letter. One clip at a time.
    stage.setSky(0xffffff, 0xffffff, 0xffffff);
    caption("slides");
    slides = [{ imageId: "", lineId: "" }];
    slideIndex = 0;
    const entry = entryOf(world.focus);
    openLetterSlide(entry.letter || world.focus, import.meta.env.BASE_URL || "/");
    await showSlide(mineToken);
  }

  async function showSlide(mineToken: number): Promise<void> {
    if (!live(mineToken)) return;
    const id = world.focus.toLowerCase();
    world.audio?.stop();
    busy = true;
    // Amy: "This is the letter X. It says" then the letter's sound. One clip at a time.
    for (const clipId of [`at_line_thisis_${id}`, `at_sound_${id}`]) {
      await wait(fast ? 10 : 400);
      if (!live(mineToken)) return;
      setSlideTalking(true);
      await say(clipId);
      setSlideTalking(false);
      if (!live(mineToken)) return;
    }
    // The slide stays up 2 s after the audio, then a Next button waits for the child (no auto-jump).
    await wait(fast ? 10 : 2000);
    if (!live(mineToken)) return;
    busy = false;
    if (fast) {
      advanceSlide();
      return;
    }
    showSlideNext(() => {
      if (mode === "slides" && live(mineToken)) advanceSlide();
    });
  }

  function advanceSlide(): void {
    if (mode !== "slides") return;
    closeLetterSlide();
    letterState(world.progress, world.focus).slides = true;
    save();
    if (world.session.teacher) {
      world.game = GAME_IDS[0];
      world.kind = "practice";
      go("play");
      return;
    }
    continueLesson();
  }

  async function enterChant(mineToken: number): Promise<void> {
    stage.setSky(0xff8eb8, 0xffd6e0, 0xfff6d8);
    stage.setFog(0xffd0e0, 10, 24);
    usePlace(buildPark());
    caption("chant");
    world.audio?.stop();
    const track = await loadLetterChant(world.focus);
    if (!live(mineToken)) return;
    await karaokeScreen().play(track);
    if (!live(mineToken)) return;
    finishChant();
  }

  function finishChant(): void {
    if (mode !== "chant") return;
    closeKaraoke();
    letterState(world.progress, world.focus).rap = true;
    save();
    if (world.session.teacher) {
      world.kind = "mini";
      go("minitest");
      return;
    }
    continueLesson();
  }

  async function enterSong(mineToken: number): Promise<void> {
    const route = world.route.scene === "song" ? world.route : { scene: "song" as const, which: "01", next: "map" as const };
    const ids = /^g[1-5]$/.test(route.which) ? songsForGroup(Number(route.which.slice(1))) : [route.which];
    caption("teacher_songs");
    world.audio?.stop();
    const view = karaokeScreen();
    for (const id of ids) {
      if (!live(mineToken)) return;
      const track = await loadAbcSong(id);
      if (!live(mineToken)) return;
      const how = await view.play(track);
      if (!live(mineToken)) return;
      if (how === "skipped") break;
    }
    if (!live(mineToken)) return;
    closeKaraoke();
    if (/^g[1-5]$/.test(route.which)) {
      mode = "story";
      finishStory(route.which, true);
      return;
    }
    if (route.next === "bonus") {
      go("bonus");
      return;
    }
    if (world.session.teacher) showTeacher();
  }

  function enterPick(): void {
    pickCards.length = 0;
    stage.setSky(0x9ad7ff, 0xfff6d8, 0xc7f0c2);
    stage.setFog(0xe5f6ea, 16, 36);
    usePlace(buildPark());
    PICK_CAST.forEach((spec, i) => {
      const card = buildGameCard(spec, !!world.progress.letters[world.focus]?.games?.includes(spec.id));
      card.position.set(-4.1 + i * 2.05, 0, -1.15);
      stage.world.add(card);
      pickCards.push(card);
      const actor = spawn(spec.who, 0, 0, 0.72, spec.pose);
      card.add(actor.root);
      actor.root.position.set(0, 0, 0.72);
      actor.root.traverse((obj) => {
        obj.userData.pick = `game:${spec.id}`;
      });
    });
    if (world.pass === "sound" && readyForMini(world.focus)) {
      const go = buildGoCard();
      go.position.set(0, 0, 1.65);
      stage.world.add(go);
      pickCards.push(go);
      spawn("zoey", 1.85, 0, 2.2, "cheer");
    } else spawn("zoey", -0.2, 0, 2.25, "cheer");
    caption("pick_game");
    void say("at_line_pick_game");
    busy = false;
  }

  function playClip(url: string, mineToken: number, holdLast = false, id = ""): Promise<boolean> {
    const video = document.getElementById("clip") as HTMLVideoElement | null;
    if (!video) return Promise.resolve(false);
    return new Promise((resolve) => {
      let settled = false;
      let watch = 0;
      let hurry = 0;
      let bail = 0;
      const finish = (ok: boolean) => {
        if (settled) return;
        settled = true;
        window.clearInterval(watch);
        window.clearTimeout(hurry);
        window.clearTimeout(bail);
        video.onended = null;
        video.onerror = null;
        video.onloadedmetadata = null;
        video.onplaying = null;
        if (!holdLast || !ok || !live(mineToken)) releaseClip();
        else video.pause();
        resolve(ok && live(mineToken));
      };
      const rate = () => {
        if (fast) video.playbackRate = 16;
      };
      watch = window.setInterval(() => {
        if (!live(mineToken)) finish(false);
      }, 40);
      hurry = window.setTimeout(() => {
        if (settled || !fast) return;
        if (Number.isFinite(video.duration) && video.duration > 0.2) video.currentTime = Math.max(0, video.duration - 0.08);
      }, 250);
      bail = window.setTimeout(() => {
        if (settled || !fast || video.readyState < 2) return;
        if (id) playedVideos.push(id);
        finish(true);
      }, 500);
      video.hidden = false;
      video.playsInline = true;
      video.src = url;
      video.onloadedmetadata = rate;
      video.onplaying = rate;
      video.onended = () => {
        if (id) playedVideos.push(id);
        finish(true);
      };
      video.onerror = () => {
        if (live(mineToken)) videoErrors.push(id || url);
        finish(false);
      };
      void video.play().then(rate).catch(() => {
        if (live(mineToken)) videoErrors.push(id || url);
        finish(false);
      });
    });
  }

  async function playReel(ids: string[], mineToken: number, holdLast: boolean): Promise<boolean> {
    let any = false;
    for (let i = 0; i < ids.length; i++) {
      if (!live(mineToken)) return any;
      const id = ids[i];
      const url = world.book?.note(id);
      if (!url) continue;
      const ok = await playClip(url, mineToken, holdLast && i === ids.length - 1, id);
      if (!live(mineToken)) return any;
      if (ok) any = true;
    }
    return any;
  }

  async function enterShout(mineToken: number): Promise<void> {
    const who = KIDS[GAME_IDS.indexOf(world.game) % KIDS.length];
    stage.setSky(0xffe566, 0xfff3b0, 0xfff6e4);
    stage.setFog(0xfff3c4, 8, 18);
    usePlace(buildPark());
    spawn(who, 0, 0, 0, "cheer");
    spawn("zoey", 1.8, 0, 0.8);
    caption(CAPTION[world.game]);
    const shoutId = `at_vid_shout_${world.game}`;
    const video = world.book?.note(shoutId);
    if (video) {
      const played = await playClip(video, mineToken, false, shoutId);
      if (!live(mineToken)) return;
      if (played) {
        go("play");
        return;
      }
    }
    await say(`at_line_intro_${world.game}`);
    if (!live(mineToken)) return;
    go("play");
  }

  function lessonEarlier(): boolean {
    return entryOf(world.focus).index > 1;
  }

  /**
   * Mini-test (Jay 2026-12-06): its own calm screen, not a game. Four rounds: hear the letter's sound,
   * pick the matching picture out of three (each with its word underneath). Zoey sits beside the choices:
   * right = her happy bark + a twirl and hop, wrong = her whine + a sad droop, then a gentle retry.
   * Only those two dog sounds as feedback, one clip at a time. No score, timer, buzzer or lives.
   */
  async function enterMinitest(mineToken: number): Promise<void> {
    world.kind = "mini";
    corrects = 0;
    answers = 0;
    stage.setSky(0x3aa0ff, 0xc7ecff, 0xfff6d0);
    stage.setFog(0xd8f3dc, 14, 30);
    usePlace(buildPark());
    stage.aim({ pos: new THREE.Vector3(0, 1.3, 6.2), look: new THREE.Vector3(0, 0.9, 0), fov: 40 });
    caption("listen");
    const letter = world.focus;
    const letters = order();
    const earlier = letters.slice(0, Math.max(0, letters.indexOf(letter)));
    const rounds = buildMiniRounds(letter, earlier);
    const sound = `at_sound_${letter}`;
    const screen = openMiniScreen(import.meta.env.BASE_URL || "/", () => {
      if (!busy) void say(sound);
    });
    let firstTry = 0;
    for (let r = 0; r < rounds.length; r++) {
      if (!live(mineToken)) return;
      const round = rounds[r];
      question = {
        mode: "sound",
        target: letter,
        choices: round.choices.map((c) => ({ id: c.id, label: c.letter, assetId: sound })),
        assetId: sound,
        correct: [letter],
        callText: letter,
      } as unknown as Question;
      let missed = false;
      const picked = new Promise<void>((resolve) => {
        screen.show(round, (id, el) => {
          if (busy) return;
          busy = true;
          if (id === letter) {
            screen.mark(el, true);
            screen.zoey("happy");
            // Happy bark, then let the twirl finish before the next round.
            void say("at_line_zoey_bark_happy")
              .then(() => wait(fast ? 20 : 900))
              .then(() => resolve());
          } else {
            missed = true;
            screen.mark(el, false);
            screen.zoey("sad");
            // Whine, a breath, then the gentle retry: "Listen again!" and the sound.
            void say("at_line_zoey_whine_soft")
              .then(() => wait(fast ? 20 : 700))
              .then(() => (live(mineToken) ? say("at_line_listen_again") : undefined))
              .then(() => (live(mineToken) ? say(sound) : undefined))
              .then(() => {
                busy = false;
              });
          }
        });
      });
      busy = true;
      await say(r === 0 ? "at_line_mini_intro" : "at_line_mini_next");
      if (!live(mineToken)) return;
      await say(sound);
      if (!live(mineToken)) return;
      busy = false;
      if (fast) {
        const good = document.querySelector<HTMLElement>(`#minitest [data-pick="${letter}"]`);
        good?.click();
      }
      await picked;
      if (!live(mineToken)) return;
      if (!missed) firstTry += 1;
      corrects += 1;
      answers += 1;
      screen.progress(r + 1);
    }
    if (!live(mineToken)) return;
    // The end: Zoey's happy bark and twirl, then the alien's cheer line, still on the mini-test screen.
    screen.zoey("happy");
    await say("at_line_zoey_bark_happy");
    if (!live(mineToken)) return;
    await say("at_line_alien_cheer");
    if (!live(mineToken)) return;
    const passed = finishMini(letter, firstTry, MINI_ROUNDS);
    if (world.session.teacher) {
      await say("at_line_mini_pass");
      if (!live(mineToken)) return;
      screen.close();
      showTeacher();
      return;
    }
    screen.close();
    world.route = { scene: "celebrate", passed, correct: firstTry };
    go("celebrate");
  }

  async function enterPlay(mineToken: number): Promise<void> {
    if (world.kind === "practice" && world.pass === "sound") {
      await enterPlay2D(mineToken);
      return;
    }
    corrects = 0;
    answers = 0;
    streak = 0;
    resetTally();
    question = makeQuestion();
    busy = true;
    caption(CAPTION[world.game]);
    round = createRound(world.game, {
      stage,
      juice,
      question: () => question as Question,
      busy: () => busy,
      heat: () => corrects,
      correct: () => {
        if (!fast) void onCorrect();
      },
      wrong: (id) => {
        if (!fast) void onWrong(id);
      },
      hear: (id) => void say(id),
      effect: (name) => world.audio?.effect(name),
    });
    stage.fx.clear();
    round.retarget();
    if (world.game === "hide") world.audio?.aside("sniff");
    else if (world.game === "dodgeball") world.audio?.aside("yip");
    else if (world.game === "tag") world.audio?.aside("pant");
    await say("at_line_listen");
    if (!live(mineToken) || !question) return;
    await say(question.assetId);
    if (!live(mineToken)) return;
    busy = false;
  }

  /** Jay 2026-12-06: the five games are 2D (the 3D movement jittered). */
  async function enterPlay2D(mineToken: number): Promise<void> {
    pads.hidden = true;
    busy = true;
    game2d?.close();
    const handle = runGame2D({
      base: import.meta.env.BASE_URL || "/",
      game: world.game,
      target: world.focus,
      order: order(),
      play: (id) => say(id),
      bark: () => world.audio?.aside("happy"),
      whine: () => world.audio?.aside("whine"),
      fast,
      syllables: world.syllables!,
      miniPassed: miniPassedMap(world.progress),
      review: world.syllables ? reviewLetters(world.progress, world.syllables.letters, order().indexOf(world.focus) + 1) : [],
    });
    game2d = handle;
    await handle.done;
    if (game2d === handle) game2d = null;
    if (!live(mineToken) || mode !== "play") return;
    if (world.pass === "sound") markGameCleared(world.focus, world.game);
    const shoutId = `at_vid_shout_${world.game}`;
    const video = world.book?.note(shoutId);
    if (video && !fast) await playClip(video, mineToken, false, shoutId);
    if (!live(mineToken)) return;
    if (world.session.teacher) {
      const next = GAME_IDS[GAME_IDS.indexOf(world.game) + 1];
      if (next) {
        world.kind = "practice";
        world.game = next;
        go("play");
      } else {
        go("chant");
      }
      return;
    }
    continueLesson();
  }

  async function onCorrect(): Promise<void> {
    if (busy || !question) return;
    busy = true;
    const outcome = world.pass === "sound" ? recordAnswer(question.target, true, !!question.review) : { event: "none" as const, mastered: false };
    corrects += 1;
    answers += 1;
    streak += 1;
    juice.correct(streak);
    world.audio?.aside("happy");
    world.audio?.effect("cheer");
    cueZoey("happy");
    stage.kick(0.35 + Math.min(0.3, streak * 0.05));
    stage.punch();
    round?.celebrate();
    confetti(stage.fx, 0, 1.4, 0, 8);
    const praise = corrects >= 4 ? "at_line_good_08" : corrects >= 3 ? "at_line_good_07" : PRAISE[(corrects - 1) % PRAISE.length];
    void say(praise);
    hitStop = 0.09;
    const hold = round?.celebrateHold?.() ?? 0.62;
    await wait(fast ? 20 : Math.round(Math.max(0.3, hold) * 1000));
    if (mode !== "play") return;
    const earlier = lessonEarlier();
    const group = entryOf(world.focus).group;
    if (world.kind === "mini" && answers >= miniLength(earlier)) {
      const passed = finishMini(world.focus, corrects, answers);
      if (world.session.teacher) {
        showTeacher();
        return;
      }
      world.route = { scene: "celebrate", passed, correct: corrects };
      go("celebrate");
      return;
    }
    if (world.kind === "practice" && round?.done?.()) {
      await finishCourse();
      return;
    }
    if (world.kind === "practice" && practiceComplete(group, earlier, world.tally.focus, world.tally.review)) {
      if (world.pass === "sound") {
        markGameCleared(world.focus, world.game);
        if (world.session.teacher) {
          question = makeQuestion();
          round?.retarget();
          await say(question.assetId);
          if (mode === "play") busy = false;
          return;
        }
        world.audio?.aside("celebrate");
        continueLesson();
      } else go("bonus");
      return;
    }
    question = makeQuestion();
    round?.retarget();
    await say(question.assetId);
    if (mode === "play") busy = false;
  }

  /**
   * A course that has an end (hopscotch home): celebrate (Zoey's happy bark, the kids cheer),
   * play the game's shout-out video, then move on to the next step.
   */
  async function finishCourse(): Promise<void> {
    const mineToken = token;
    if (world.pass === "sound") markGameCleared(world.focus, world.game);
    world.audio?.aside("happy");
    cueZoey("happy");
    round?.celebrate();
    confetti(stage.fx, 0, 1.6, 0, 30);
    await wait(fast ? 20 : 2200);
    if (!live(mineToken) || mode !== "play") return;
    const shoutId = `at_vid_shout_${world.game}`;
    const video = world.book?.note(shoutId);
    if (video && !fast) await playClip(video, mineToken, false, shoutId);
    if (!live(mineToken)) return;
    if (world.session.teacher) {
      const next = GAME_IDS[GAME_IDS.indexOf(world.game) + 1];
      if (next) {
        world.kind = "practice";
        world.game = next;
        go("play");
      } else {
        go("chant");
      }
      return;
    }
    continueLesson();
  }

  async function onWrong(choiceId: string): Promise<void> {
    if (busy || !question) return;
    busy = true;
    streak = 0;
    const outcome = world.pass === "sound" ? recordAnswer(question.target, false) : { event: "none" as const, mastered: false };
    answers += 1;
    juice.wrong();
    world.audio?.aside("whine");
    cueZoey("sad");
    // Only Zoey's whine marks a miss; then the target sound repeats. No other voice lines.
    void choiceId;
    await wait(fast ? 20 : 700);
    if (mode !== "play") return;
    if (world.kind === "mini" && answers >= miniLength(lessonEarlier())) {
      const passed = finishMini(world.focus, corrects, answers);
      if (world.session.teacher) {
        showTeacher();
        return;
      }
      world.route = { scene: "celebrate", passed, correct: corrects };
      go("celebrate");
      return;
    }
    if (outcome.event !== "none") {
      question = makeQuestion();
      round?.retarget();
    }
    await say((question as Question).assetId);
    if (mode === "play") busy = false;
  }

  async function enterCelebrate(mineToken: number): Promise<void> {
    const route = world.route.scene === "celebrate" ? world.route : { scene: "celebrate" as const, passed: true, correct: corrects };
    stage.setSky(route.passed ? 0xffd166 : 0xfff6e4, 0xfff1c9, 0x8ecae6);
    stage.setFog(0xfff0c8, 10, 24);
    usePlace(buildPark());
    KIDS.forEach((who, i) => spawn(who, -2.2 + i * 1.5, 0, 0, route.passed ? "cheer" : "worry"));
    spawn("alien", 0, 0, 1.6, "cheer");
    spawn("zoey", 2.8, 0, 1.2, route.passed ? "cheer" : "worry");
    caption(route.passed ? "the_end" : "continue");
    juice.cheer();
    confetti(stage.fx, 0, 1.6, 0, 40);
    stage.punch();
    world.audio?.aside("pant");
    await say(route.passed ? "at_line_mini_pass" : "at_line_mini_retry");
    if (!live(mineToken)) return;
    await say(route.passed ? "at_line_zoey_bark_big" : "at_line_zoey_whine_soft");
    if (!live(mineToken)) return;
    await say(route.passed ? "at_line_cheer_group" : "at_line_cheer_04");
    if (!live(mineToken)) return;
    nextAfterCelebrate(route.passed);
  }

  function nextAfterCelebrate(passed: boolean): void {
    if (mode !== "celebrate") return;
    if (!passed) {
      world.kind = "mini";
      world.pass = "sound";
      go("minitest");
      return;
    }
    const entry = entryOf(world.focus);
    const groups = world.syllables?.groups || [];
    const group = groups[entry.group - 1] || [];
    const last = group[group.length - 1] === entry.letter;
    if (world.pass === "sound" && last && !world.progress.groupBeats.includes(entry.group)) {
      world.progress.groupBeats.push(entry.group);
      save();
      const letters = order();
      const done = entry.index >= letters.length;
      world.route = { scene: "story", which: `g${entry.group}`, next: done ? "bonus" : "map" };
      go("story");
      return;
    }
    const letters = order();
    const index = letters.indexOf(world.focus);
    if (index >= 0 && index + 1 < letters.length) {
      startLetter(letters[index + 1]);
      return;
    }
    if (!world.progress.endingSeen) {
      world.route = { scene: "story", which: "ending", next: "bonus" };
      go("story");
      return;
    }
    go("bonus");
  }

  async function enterStory(mineToken: number): Promise<void> {
    const which = world.route.scene === "story" ? world.route.which : "opening";
    stage.setSky(0x8ecae6, 0xc7f0c2, 0xfff6d8);
    stage.setFog(0xd7f0e4, 12, 28);
    usePlace(buildPark());
    caption("story");
    if (which === "g5") {
      spawn("zoey", 0, 0, 0.4);
      const lineup: { who: Actor["who"]; x: number }[] = [
        { who: "amy", x: -2.8 },
        { who: "ben", x: -1.4 },
        { who: "alien", x: -0.2 },
        { who: "mia", x: 1.6 },
        { who: "sam", x: 2.8 },
      ];
      for (const member of lineup) {
        const actor = spawn(member.who, member.x, 0, -0.6, member.who === "alien" ? "talk" : "worry");
        actor.face(0, 0.4);
      }
    } else {
      spawn("alien", 0.4, 0, 0.2, "talk");
      KIDS.forEach((who, i) => spawn(who, -2.6 + i * 1.2, 0, -0.4));
      spawn("zoey", 2.4, 0, 0.8);
    }
    if (which.startsWith("at_vid_")) {
      const url = world.book?.note(which);
      if (url) await playClip(url, mineToken, false, which);
      if (!live(mineToken)) return;
      if (world.session.teacher) showTeacher();
      return;
    }
    if (which.startsWith("g")) await world.book?.ensurePart(which);
    if (which === "g5" || which === "ending") await ensureFinale();
    if (!live(mineToken)) return;
    const shots = reel(which);
    if (which === "g5") {
      const played = shots ? await playReel(shots, mineToken, true) : false;
      if (!live(mineToken)) return;
      if (!played) await say("at_line_alien_g5");
      if (!live(mineToken)) return;
      await say("at_line_g5_meaning");
      if (!live(mineToken)) return;
      await say("at_line_g5_reaction");
      if (!live(mineToken)) return;
      releaseClip();
      const endingPlayed = await playReel(reel("ending") ?? [], mineToken, false);
      if (!live(mineToken)) return;
      if (!endingPlayed) {
        await say("at_line_cheer_group");
        await say("at_line_zoey_celebrate");
      }
    } else if (shots) {
      const played = await playReel(shots, mineToken, false);
      if (!live(mineToken)) return;
      if (!played && which === "opening") {
        await say("at_line_alien_curious");
        if (!live(mineToken)) return;
        await say("at_line_tap_start");
      } else if (!played && which === "ending") {
        await say("at_line_cheer_group");
        await say("at_line_zoey_celebrate");
      } else if (!played) {
        await say(`at_line_alien_${which}`);
        if (!live(mineToken)) return;
        await say("at_line_alien_happy");
      }
    }
    if (!live(mineToken)) return;
    finishStory(which);
  }

  function finishStory(which: string, songsPlayed = false): void {
    if (mode !== "story" && mode !== "song") return;
    world.audio?.stop();
    releaseClip();
    if (!songsPlayed && /^g[1-5]$/.test(which)) {
      world.route = { scene: "song", which, next: which === "g5" ? "bonus" : "map" };
      go("song");
      return;
    }
    if (which === "opening") {
      world.progress.openingSeen = true;
      save();
      startLetter(order()[0] || "a");
      return;
    }
    if (which === "ending" || which === "g5") {
      world.progress.endingSeen = true;
      world.progress.bonusUnlocked = true;
      save();
      go("bonus");
      return;
    }
    save();
    const letters = order();
    const index = letters.indexOf(world.focus);
    if (index >= 0 && index + 1 < letters.length) startLetter(letters[index + 1]);
    else go("bonus");
  }

  async function enterBonus(mineToken: number): Promise<void> {
    await ensureFinale();
    if (!live(mineToken)) return;
    stage.setSky(0xfff6e4, 0xffd166, 0x8ecae6);
    stage.setFog(0xfff3d4, 14, 30);
    usePlace(buildPark());
    if (!bonusOpen()) {
      caption("bonus_locked");
      spawn("zoey", 0, 0, 1);
      busy = false;
      return;
    }
    caption("names");
    ABC_SONGS.forEach((id, i) => {
      const orb = stone(SONG_LABELS[i], true, false);
      orb.position.set(-4.2 + (i % 5) * 2.1, 0.2, i < 5 ? -1.2 : 0.6);
      orb.userData.pick = `song:${id}`;
      stage.world.add(orb);
    });
    "abcdefghijklmnopqrstuvwxyz".split("").forEach((letter, i) => {
      const rock = stone(letter, true, false);
      rock.position.set(-6 + (i % 13) * 1, 0, 2.4 + Math.floor(i / 13) * 1.3);
      rock.scale.setScalar(0.72);
      rock.userData.pick = `name:${letter}`;
      stage.world.add(rock);
    });
    spawn("alien", 0, 0, 4.2, "cheer");
    spawn("zoey", 1.6, 0, 4.4);
    busy = false;
  }

  function onPick(id: string): void {
    if (mode === "map" && id.startsWith("letter:")) {
      const letter = id.slice(7);
      if (canOpen(entryOf(letter).index)) void openLetter(letter);
      return;
    }
    if (mode === "pick" && id.startsWith("game:")) {
      world.game = id.slice(5) as GameId;
      world.kind = "practice";
      go("play");
      return;
    }
    if (mode === "pick" && id === "mini") {
      world.kind = "mini";
      world.pass = "sound";
      go("minitest");
      return;
    }
    if (mode === "bonus" && id.startsWith("song:")) {
      juice.tap();
      world.route = { scene: "song", which: id.slice(5), next: "bonus" };
      go("song");
      return;
    }
    if (mode === "bonus" && id.startsWith("name:")) {
      world.focus = id.slice(5);
      world.pass = "name";
      world.kind = "practice";
      world.game = "dodgeball";
      go("play");
    }
  }

  function skip(): void {
    if (mode === "tap") {
      if (world.session.teacher) return;
      void beginFromTap();
      return;
    }
    if (mode === "slides") {
      if (!busy) advanceSlide();
    }
    else if (mode === "chant" || mode === "song") karaokeScreen().skip();
    else if (mode === "shout") go("play");
    else if (mode === "story") {
      const which = world.route.scene === "story" ? world.route.which : "opening";
      if (which.startsWith("at_vid_")) {
        mine();
        showTeacher();
        return;
      }
      finishStory(which);
    } else if (mode === "celebrate") {
      const passed = world.route.scene === "celebrate" ? world.route.passed : true;
      nextAfterCelebrate(passed);
    } else if (mode === "bonus" && !bonusOpen()) go("map");
  }

  function readInput(): FeelInput {
    const tiltLeft = stick.x < -0.4;
    const tiltRight = stick.x > 0.4;
    const tiltUp = stick.z > 0.4;
    const tiltDown = stick.z < -0.4;
    const left = keys.has("ArrowLeft") || keys.has("KeyA") || padHeld.left || tiltLeft;
    const right = keys.has("ArrowRight") || keys.has("KeyD") || padHeld.right || tiltRight;
    const up = keys.has("ArrowUp") || keys.has("KeyW") || padHeld.up || tiltUp;
    const down = keys.has("ArrowDown") || keys.has("KeyS") || padHeld.down || tiltDown;
    const act = keys.has("Space") || padHeld.act;
    const input: FeelInput = {
      left,
      right,
      up,
      down,
      act,
      actPressed: act && !prevAct,
      leftPressed: left && !prevLeft,
      rightPressed: right && !prevRight,
      stickX: stick.x,
      stickZ: stick.z,
      move: pending.move,
      pickId: pending.pickId,
    };
    prevAct = act;
    prevLeft = left;
    prevRight = right;
    pending.move = null;
    pending.pickId = null;
    return input;
  }

  function frame(): void {
    const real = Math.min(0.05, clock.getDelta());
    if (hitStop > 0) {
      hitStop -= real;
      timeScale = 0.28;
    } else timeScale += (1 - timeScale) * Math.min(1, real * 6);
    const dt = real * timeScale;
    const t = clock.elapsedTime;
    if (place) tickPlace(place, t);
    for (const actor of cast) actor.update(dt, stage.camera);
    if (mode === "lineup") {
      const cam = stage.camera.position;
      for (const actor of cast) actor.face(cam.x, cam.z);
      stage.aim({ pos: new THREE.Vector3(0, 1.02, 4.6), look: new THREE.Vector3(0, 0.7, 0), fov: 34 });
    }
    if (mode === "minitest") {
      stage.aim({ pos: new THREE.Vector3(0, 1.3, 6.2), look: new THREE.Vector3(0, 0.9, 0), fov: 40 });
      const cam = stage.camera.position;
      for (const actor of cast) actor.face(cam.x, cam.z);
    }
    const input = readInput();
    if (mode === "play" && round) round.update(dt, input, t);
    else if (mode === "map") {
      if (input.pickId) onPick(input.pickId);
      else if (input.leftPressed || input.rightPressed) nudgeMap(input.rightPressed ? 1 : -1);
      else if (input.actPressed) {
        const nodes = mapNodes();
        const node = nodes[cursor];
        if (node && canOpen(node.index)) void openLetter(node.letter);
      }
    } else if (input.actPressed && (mode === "tap" || mode === "slides" || mode === "chant" || mode === "song" || mode === "shout" || mode === "story" || mode === "celebrate")) skip();
    else if (input.pickId) onPick(input.pickId);
    const here = mapNodes()[cursor];
    if (mode === "map" && here) {
      stage.aim({ pos: new THREE.Vector3(0, 5.6, here.z + 8.2), look: new THREE.Vector3(0, 0.2, here.z - 3.2), fov: 46 });
    } else if (mode === "tap") {
      stage.aim({ pos: new THREE.Vector3(Math.sin(t * 0.25) * 0.2, 1.55, 4.7), look: new THREE.Vector3(0, 0.95, 0), fov: 40 });
    } else if (mode === "pick") {
      for (const card of pickCards) tickPlace(card, t);
      stage.aim({ pos: new THREE.Vector3(0, 2.55, 8.2), look: new THREE.Vector3(0, 1.2, -0.9), fov: 42 });
    } else if (mode === "shout" || mode === "slides" || mode === "chant" || mode === "song" || mode === "celebrate" || mode === "story" || mode === "bonus") {
      stage.aim({ pos: new THREE.Vector3(Math.sin(t * 0.2) * 0.2, 1.5, 4.2), look: new THREE.Vector3(0, 1.0, 0), fov: mode === "shout" ? 34 : 40 });
    }
    if (followId && mode === "play" && round) {
      const watched = round.probe();
      const target = watched?.targets.find((item) => item.id === followId) || watched?.targets.find((item) => item.id);
      if (target) {
        stage.aim({
          pos: new THREE.Vector3(target.x, 1.28, target.z + 1.35),
          look: new THREE.Vector3(target.x, 0.92, target.z),
          fov: 20,
        });
      }
    }
    if (!fast && mode === "play" && question) {
      if (busy) callHeld = true;
      else {
        if (callHeld) {
          callHeld = false;
          callLeft = 3;
        }
        callLeft -= real;
        if (callLeft <= 0) {
          callLeft = 3;
          void say(question.assetId);
        }
      }
    }
    stage.update(real);
    if (!fast || Math.floor(t * 8) % 4 === 0) stage.render();
    if (world.debug) {
      const probe: Probe | null = round?.probe() || null;
      debugLine(`${mode} ${world.game} ${world.focus}\ncorrect ${corrects}`);
      window.__AT = {
        active: mode === "play",
        mode,
        game: world.game,
        focus: world.focus,
        kind: world.kind,
        corrects,
        busy,
        question,
        probe,
        motion: { ...readMotion(), camera: { x: stage.camera.position.x, y: stage.camera.position.y, z: stage.camera.position.z } },
        audio: world.audio?.report() ?? { state: "none", trace: [] },
        videos: playedVideos.slice(),
        videoErrors: videoErrors.slice(),
        follow(id) {
          followId = id;
        },
      };
    }
    if (fast && (mode === "chant" || mode === "song") && karaokeScreen().open) karaokeScreen().skip();
    if (fast && !autoLock) {
      if (mode === "tap" && !busy) {
        autoLock = true;
        void beginFromTap();
      } else if (mode === "play" && !busy && question) {
        autoLock = true;
        void onCorrect().finally(() => {
          autoLock = false;
        });
      }
    }
    requestAnimationFrame(frame);
  }

  function nudgeMap(step: number): void {
    const nodes = mapNodes();
    const open = nodes.filter((node) => canOpen(node.index));
    if (!open.length) return;
    let index = open.findIndex((node) => node.letter === nodes[cursor]?.letter);
    if (index < 0) index = 0;
    index = (index + step + open.length) % open.length;
    cursor = nodes.findIndex((node) => node.letter === open[index].letter);
    go("map");
  }

  host.addEventListener("pointerdown", (event) => {
    const bounds = stage.camera ? host.getBoundingClientRect() : null;
    if (!bounds) return;
    pointer.x = ((event.clientX - bounds.left) / bounds.width) * 2 - 1;
    pointer.y = -((event.clientY - bounds.top) / bounds.height) * 2 + 1;
    raycaster.setFromCamera(pointer, stage.camera);
    const hits = raycaster.intersectObjects(stage.world.children, true);
    let pickId: string | null = null;
    let move: { x: number; z: number } | null = null;
    for (const hit of hits) {
      let node: THREE.Object3D | null = hit.object;
      while (node) {
        if (typeof node.userData.pick === "string" && node.userData.pick) {
          pickId = node.userData.pick;
          break;
        }
        node = node.parent;
      }
      if (pickId) break;
      if (!move && hit.point) move = { x: hit.point.x, z: hit.point.z };
    }
    pending.pickId = pickId;
    pending.move = move;
    if (!pickId && (mode === "tap" || mode === "slides" || mode === "chant" || mode === "song" || mode === "shout" || mode === "story" || mode === "celebrate")) skip();
  });

  window.addEventListener("keydown", (event) => {
    keys.add(event.code);
  });
  window.addEventListener("keyup", (event) => keys.delete(event.code));

  void Promise.all([loadRigs(), loadKidFont()]).then(() => {
    document.documentElement.dataset.atReady = "1";
    window.dispatchEvent(new Event("at-ready"));
    go(new URLSearchParams(location.search).get("lineup") === "1" ? "lineup" : "tap");
    clock.getDelta();
    requestAnimationFrame(frame);
  });
  return { go };
}

function namePlate(text: string): THREE.Sprite {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  if (!ctx) return new THREE.Sprite();
  ctx.fillStyle = "rgba(18, 28, 24, 0.55)";
  ctx.fillRect(16, 8, 224, 48);
  ctx.fillStyle = "#f4f7f2";
  ctx.font = "bold 36px sans-serif";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 128, 32);
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(canvas), transparent: true }));
  sprite.position.set(0, 0.16, 0.62);
  sprite.scale.set(0.72, 0.18, 1);
  return sprite;
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

function releaseClip(): void {
  const video = document.getElementById("clip") as HTMLVideoElement | null;
  if (!video) return;
  video.pause();
  video.hidden = true;
  video.removeAttribute("src");
  video.load();
}

const padHeld = { left: false, right: false, up: false, down: false, act: false };
const stick = { x: 0, z: 0 };

function makePads(): HTMLElement {
  const bar = document.createElement("div");
  bar.className = "pads";
  const base = document.createElement("div");
  base.className = "stick";
  const knob = document.createElement("div");
  knob.className = "knob";
  base.appendChild(knob);
  let pointer = -1;
  const place = (clientX: number, clientY: number) => {
    const rect = base.getBoundingClientRect();
    const cx = rect.left + rect.width / 2;
    const cy = rect.top + rect.height / 2;
    const dx = clientX - cx;
    const dy = clientY - cy;
    const max = rect.width * 0.34;
    const mag = Math.hypot(dx, dy) || 1;
    const reach = Math.min(max, mag);
    knob.style.transform = `translate(${(dx / mag) * reach}px, ${(dy / mag) * reach}px)`;
    stick.x = Math.max(-1, Math.min(1, dx / max));
    stick.z = Math.max(-1, Math.min(1, -dy / max));
  };
  const release = (event: PointerEvent) => {
    if (event.pointerId !== pointer) return;
    pointer = -1;
    stick.x = 0;
    stick.z = 0;
    knob.style.transform = "";
  };
  base.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    event.stopPropagation();
    pointer = event.pointerId;
    try {
      base.setPointerCapture(event.pointerId);
    } catch {
      /* The pointer can end before capture. */
    }
    place(event.clientX, event.clientY);
  });
  base.addEventListener("pointermove", (event) => {
    if (event.pointerId !== pointer) return;
    place(event.clientX, event.clientY);
  });
  base.addEventListener("pointerup", release);
  base.addEventListener("pointercancel", release);
  const act = document.createElement("button");
  act.type = "button";
  act.textContent = "●";
  act.addEventListener("pointerdown", (event) => {
    event.preventDefault();
    event.stopPropagation();
    padHeld.act = true;
  });
  const up = () => {
    padHeld.act = false;
  };
  act.addEventListener("pointerup", up);
  act.addEventListener("pointerleave", up);
  act.addEventListener("pointercancel", up);
  bar.append(base, act);
  bar.hidden = true;
  document.body.appendChild(bar);
  return bar;
}

declare global {
  interface Window {
    __AT?: {
      active: boolean;
      mode: string;
      game: string;
      focus: string;
      kind: string;
      corrects: number;
      busy: boolean;
      question: Question | null;
      probe: Probe | null;
      motion?: {
        solids: { x: number; z: number; hx: number; hz: number }[];
        actors: { x: number; z: number; r: number }[];
        camera: { x: number; y: number; z: number };
      };
      audio?: { state: string; trace: { id: string; via: string; state: string }[] };
      videos?: string[];
      videoErrors?: string[];
      follow?: (id: string | null) => void;
    };
  }
}

