import * as THREE from "three";
import { tryCutout } from "./puppet";

export type Who = "amy" | "ben" | "mia" | "sam" | "alien" | "zoey";
export type Pose = "idle" | "run" | "jump" | "catch" | "cheer" | "worry" | "talk" | "hide" | "dodge";

const INK = "#1b2830";

export interface Actor {
  who: Who;
  root: THREE.Group;
  setPose(pose: Pose): void;
  kick(amount: number): void;
  setBadge(label: string | null): void;
  face(x: number, z: number): void;
  update(dt: number, camera: THREE.Camera): void;
  /** True on the frame a running foot lands. Optional so older callers stay valid. */
  planted?: boolean;
}

const badgeCache = new Map<string, THREE.CanvasTexture>();

/** Phonics letters stay lowercase. Long ids keep a single letter. Beep stays a picture. */
export function letterDisc(label: string): string {
  if (!label || label === "beep") return label || "?";
  const text = label.toLowerCase();
  return text.length > 2 ? text.slice(0, 1) : text;
}

/** Load the rounded face used on every letter disc and chalk square. */
export function loadKidFont(): Promise<void> {
  if (typeof document === "undefined" || typeof FontFace === "undefined") return Promise.resolve();
  const face = new FontFace("Fredoka", `url(${import.meta.env.BASE_URL}fonts/Fredoka.ttf)`, { weight: "700" });
  return face
    .load()
    .then((loaded) => {
      (document.fonts as unknown as { add(face: FontFace): void }).add(loaded);
    })
    .catch(() => undefined);
}

/** Letter discs are game UI, not characters. The cast itself is only the approved cut-out PNGs. */
export function badgeTexture(label: string): THREE.CanvasTexture {
  const key = letterDisc(label);
  const hit = badgeCache.get(key);
  if (hit) return hit;
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 256;
  const g = canvas.getContext("2d");
  if (!g) throw new Error("canvas");
  g.clearRect(0, 0, 256, 256);
  g.beginPath();
  g.arc(128, 128, 108, 0, Math.PI * 2);
  g.fillStyle = "#fffdf8";
  g.fill();
  g.lineWidth = 16;
  g.strokeStyle = INK;
  g.stroke();
  g.fillStyle = INK;
  g.textAlign = "center";
  g.textBaseline = "middle";
  if (key === "beep") {
    g.lineWidth = 12;
    g.lineCap = "round";
    g.beginPath();
    g.arc(128, 128, 36, -0.8, 0.8);
    g.stroke();
    g.beginPath();
    g.arc(128, 128, 62, -0.7, 0.7);
    g.stroke();
  } else {
    g.font = "700 156px Fredoka, 'Trebuchet MS', Verdana, sans-serif";
    g.fillText(key, 128, 132);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  badgeCache.set(key, tex);
  return tex;
}

export function makeBadge(label: string, size = 0.72): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(size, size),
    new THREE.MeshBasicMaterial({ map: badgeTexture(label), transparent: true, alphaTest: 0.15, side: THREE.DoubleSide }),
  );
  mesh.name = "badge";
  return mesh;
}

/** Approved cut-outs only. A missing rig is a load error, not a drawn stand-in. */
export function createActor(who: Who): Actor {
  const cut = tryCutout(who);
  if (!cut) throw new Error(`approved cut-out missing for ${who}`);
  return cut;
}

export const KIDS: Who[] = ["amy", "ben", "mia", "sam"];
