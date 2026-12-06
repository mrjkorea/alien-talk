/**
 * Jay 2026-12-06: the slideshow is one plain white page. Amy (her voice is on the at_name and
 * at_sound clips) teaches; the alien listens beside her at the same height; one big capital
 * letter drawn in code. Approved sprites only. Nothing else on screen.
 */
let root: HTMLElement | null = null;

export function openLetterSlide(letter: string, base: string): void {
  closeLetterSlide();
  const dir = `${base.replace(/\/?$/, "/")}assets/img/`;
  const page = document.createElement("div");
  page.id = "letterslide";
  const kids = document.createElement("div");
  kids.className = "letterslide-cast";
  const amy = document.createElement("img");
  amy.className = "letterslide-kid";
  amy.alt = "";
  amy.src = `${dir}at_img_amy_slide.png`;
  const alien = document.createElement("img");
  alien.className = "letterslide-alien";
  alien.alt = "";
  alien.src = `${dir}at_img_alien_slide.png`;
  kids.append(amy, alien);
  const glyph = document.createElement("div");
  glyph.className = "letterslide-letter";
  glyph.textContent = letter.toUpperCase();
  glyph.dataset.letter = letter.toUpperCase();
  page.append(kids, glyph);
  document.body.appendChild(page);
  root = page;
}

/** Amy bounces gently while her clip plays. */
export function setSlideTalking(on: boolean): void {
  root?.classList.toggle("talking", on);
}

/** A big Next button appears once Amy has finished. */
export function showSlideNext(onNext: () => void): void {
  if (!root || root.querySelector(".letterslide-next")) return;
  const next = document.createElement("button");
  next.type = "button";
  next.className = "letterslide-next";
  next.textContent = "Next ▶";
  next.addEventListener("click", (event) => {
    event.stopPropagation();
    onNext();
  });
  root.appendChild(next);
}

export function closeLetterSlide(): void {
  root?.remove();
  root = null;
  document.getElementById("letterslide")?.remove();
}
