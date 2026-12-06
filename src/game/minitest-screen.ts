/**
 * Mini-test screen: its own short check, not a game skin.
 * Four rounds (the intro line says "Four sounds"). Each plays the letter's sound; the child picks the matching picture out of three.
 * No score, timer, buzzer or lives. A wrong pick gets a gentle "listen again" and the same round.
 */

/** Short-vowel picture words per letter (files in assets/karaoke/img/chant_words). */
export const MINI_PICTURES: Record<string, string[]> = {
  a: ["A_ant", "A_apple", "A_ax", "A_animal", "A_attic"],
  b: ["B_bed", "B_box", "B_bus"],
  c: ["C_cap", "C_cat", "C_cup"],
  d: ["D_dad", "D_dog", "D_doll", "D_duck"],
  e: ["E_egg", "E_elbow", "E_elephant", "E_envelope"],
  f: ["F_fan", "F_fish", "F_fox"],
  g: ["G_gum"],
  h: ["H_hand", "H_hat", "H_hen"],
  i: ["I_inch", "I_ink", "I_insect", "I_infant"],
  j: ["J_jam", "J_jet", "J_jug"],
  k: ["K_kid", "K_kitten", "K_kitchen"],
  l: ["L_lamp", "L_leg", "L_log"],
  m: ["M_map", "M_mop", "M_milk"],
  n: ["N_nest", "N_net", "N_nut"],
  o: ["O_octopus", "O_olive", "O_otter", "O_ox"],
  p: ["P_pan", "P_pen", "P_pig", "P_pin", "P_pot"],
  q: ["Q_quilt", "Q_quiz"],
  r: ["R_rabbit", "R_rat", "R_rug"],
  s: ["S_sand", "S_sock", "S_sun"],
  t: ["T_tent", "T_top", "T_tub"],
  u: ["U_umbrella", "U_umpire", "U_uncle", "U_underpass"],
  v: ["V_van", "V_vest", "V_video"],
  w: ["W_web", "W_window"],
  x: ["X_box", "X_fox", "X_six", "X_mix"],
  y: ["Y_yak", "Y_yam"],
  z: ["Z_zip", "Z_zipper"],
};

/** Letters that sound alike or share a picture; never offered as each other's distractor. */
const CLASH: Record<string, string> = {
  c: "kqx",
  k: "cqx",
  q: "ckx",
  x: "bfsmkcq",
  b: "x",
  f: "x",
  s: "x",
  m: "x",
};

export const MINI_ROUNDS = 4;

const LOOKALIKE: Record<string, string> = { b: "d", d: "b", p: "q", q: "p", m: "n", n: "m", e: "i", i: "e" };

export interface MiniRound {
  target: string;
  choices: { id: string; letter: string; picture: string }[];
}

function shuffle<T>(list: T[], rand: () => number): T[] {
  const out = list.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rand() * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** Builds the five rounds. Distractors come from other letters, preferring ones already taught. */
export function buildMiniRounds(letter: string, earlier: string[], rand: () => number = Math.random): MiniRound[] {
  const own = MINI_PICTURES[letter] || [];
  const clash = CLASH[letter] || "";
  const ok = (l: string) => l !== letter && !clash.includes(l) && !(CLASH[l] || "").includes(letter) && (MINI_PICTURES[l] || []).length > 0;
  const taught = earlier.filter(ok);
  const all = Object.keys(MINI_PICTURES).filter(ok);
  const rounds: MiniRound[] = [];
  let lastTarget = "";
  for (let r = 0; r < MINI_ROUNDS; r++) {
    const pool = shuffle(own.filter((p) => p !== lastTarget), rand);
    const target = pool[0] || own[0];
    lastTarget = target;
    const source = taught.length >= 2 ? shuffle(taught, rand).concat(shuffle(all, rand)) : shuffle(all, rand);
    const picked: string[] = [];
    // Lookalike partner (b/d, p/q, m/n, e/i) once it has been taught: on rounds 1, 3 and 5.
    const partner = LOOKALIKE[letter];
    if (partner && earlier.includes(partner) && r % 2 === 0 && (MINI_PICTURES[partner] || []).length) picked.push(partner);
    for (const l of source) if (!picked.includes(l)) { picked.push(l); if (picked.length === 2) break; }
    const choices = [{ id: letter, letter, picture: target }].concat(
      picked.map((l) => {
        const pics = MINI_PICTURES[l];
        return { id: l, letter: l, picture: pics[Math.floor(rand() * pics.length)] };
      }),
    );
    rounds.push({ target: letter, choices: shuffle(choices, rand) });
  }
  return rounds;
}

export interface MiniScreen {
  show(round: MiniRound, onPick: (id: string, el: HTMLElement) => void): void;
  mark(el: HTMLElement, good: boolean): void;
  progress(done: number): void;
  /** Zoey reacts: a happy twirl and hop, or a sad droop. */
  zoey(mood: "happy" | "sad"): void;
  close(): void;
}

/** DOM overlay with three big picture buttons and five quiet progress dots (not a score). */
export function openMiniScreen(base: string, onReplay: () => void): MiniScreen {
  document.getElementById("minitest")?.remove();
  const root = document.createElement("div");
  root.id = "minitest";
  const replay = document.createElement("button");
  replay.className = "minitest-replay";
  replay.type = "button";
  replay.setAttribute("aria-label", "listen");
  replay.textContent = "🔊";
  replay.addEventListener("click", (event) => {
    event.stopPropagation();
    onReplay();
  });
  const row = document.createElement("div");
  row.className = "minitest-row";
  const dots = document.createElement("div");
  dots.className = "minitest-dots";
  for (let i = 0; i < MINI_ROUNDS; i++) dots.appendChild(document.createElement("span"));
  // Jay 2026-12-06: Zoey (approved 2D art, no collar, nothing in her mouth) stands on the floor beside the choices.
  // Two layers of the same cut-out: her body breathes, her tail wags from its root.
  const dog = document.createElement("div");
  dog.className = "minitest-zoey";
  dog.dataset.mood = "idle";
  const dogBody = document.createElement("div");
  dogBody.className = "minitest-zoey-body";
  const body = document.createElement("img");
  body.className = "zoey-body";
  body.src = `${base}assets/img/at_img_zoey_mini_body.png`;
  body.alt = "Zoey";
  body.draggable = false;
  const tail = document.createElement("img");
  tail.className = "zoey-tail";
  tail.src = `${base}assets/img/at_img_zoey_mini_tail.png`;
  tail.alt = "";
  tail.draggable = false;
  dogBody.append(body, tail);
  dog.appendChild(dogBody);
  const stagebox = document.createElement("div");
  stagebox.className = "minitest-stage";
  stagebox.append(dog, row);
  // Its own room, not a game field: a calm backdrop under the chrome and caption.
  document.getElementById("minitest-bg")?.remove();
  const bg = document.createElement("div");
  bg.id = "minitest-bg";
  bg.appendChild(document.createElement("div")).className = "minitest-floor";
  root.append(replay, stagebox, dots);
  document.body.append(bg, root);
  let moodTimer = 0;
  return {
    show(round, onPick) {
      row.textContent = "";
      for (const choice of round.choices) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "minitest-pick";
        button.dataset.pick = choice.id;
        const img = document.createElement("img");
        img.src = `${base}assets/karaoke/img/chant_words/${choice.picture}.jpg`;
        img.alt = "";
        img.draggable = false;
        const word = document.createElement("span");
        word.className = "minitest-word";
        // The picture name is "S_sand": the word is the part after the letter.
        word.textContent = String(choice.picture).split("_").slice(1).join(" ").toLowerCase();
        button.append(img, word);
        button.addEventListener("click", (event) => {
          event.stopPropagation();
          onPick(choice.id, button);
        });
        row.appendChild(button);
      }
    },
    mark(el, good) {
      el.classList.remove("good", "again");
      void el.offsetWidth;
      el.classList.add(good ? "good" : "again");
    },
    progress(done) {
      dots.querySelectorAll("span").forEach((dot, i) => dot.classList.toggle("on", i < done));
    },
    zoey(mood) {
      window.clearTimeout(moodTimer);
      dog.classList.remove("happy", "sad");
      void dog.offsetWidth;
      dog.classList.add(mood);
      dog.dataset.mood = mood;
      moodTimer = window.setTimeout(() => {
        dog.classList.remove(mood);
        dog.dataset.mood = "idle";
      }, mood === "happy" ? 1400 : 1700);
    },
    close() {
      window.clearTimeout(moodTimer);
      root.remove();
      bg.remove();
    },
  };
}

export function closeMiniScreen(): void {
  document.getElementById("minitest")?.remove();
  document.getElementById("minitest-bg")?.remove();
}
