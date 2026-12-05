import * as THREE from "three";
import { createSprite } from "./views";

export type Who = "amy" | "ben" | "mia" | "sam" | "alien" | "zoey";
export type Pose = "idle" | "run" | "jump" | "catch" | "cheer" | "worry" | "talk" | "hide" | "dodge" | "throw";

const INK = "#1b2830";

export interface Actor {
  who: Who;
  root: THREE.Group;
  setPose(pose: Pose): void;
  /** 0 is the start of a windup, 1 is the release. Holds the manifest throw frames. */
  setThrow(phase: number): void;
  kick(amount: number): void;
  setBadge(label: string | null): void;
  face(x: number, z: number): void;
  /** World position of the throwing hand on the current frame. */
  hand(out: THREE.Vector3): THREE.Vector3;
  update(dt: number, camera: THREE.Camera): void;
  /** True on the frame a running foot lands. Optional so older callers stay valid. */
  planted?: boolean;
  /** Manifest anim currently showing: idle, walk, run, jump, throw, hide, and the rest. */
  anim: string;
  speed: number;
  /** Feet above the ground plane. Jump frames may leave it. */
  footY: number;
  jumping: boolean;
  /** Game marks a kid who should be hidden behind a prop. */
  hiding: boolean;
  /** True when a prop mesh sits between the camera and this sprite. */
  occluded: boolean;
  /** Largest ground step, in world units, after the spawn fade. */
  step: number;
}

const badgeCache = new Map<string, THREE.CanvasTexture>();

/** The spelling already chosen for this choice. Beep stays a picture. Case is kept. */
export function letterDisc(label: string): string {
  if (!label) return "?";
  if (label.toLowerCase() === "beep") return "beep";
  return label;
}

function facePx(text: string, one: number, two: number, more: number): number {
  if (text.length <= 1) return one;
  if (text.length === 2) return two;
  return more;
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
    g.font = `700 ${facePx(key, 156, 112, 84)}px Fredoka, 'Trebuchet MS', Verdana, sans-serif`;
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
    new THREE.MeshBasicMaterial({ map: badgeTexture(label), transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide }),
  );
  mesh.name = "badge";
  mesh.renderOrder = 80;
  return mesh;
}

/** Ink on the shirt itself: the letters only, no card behind them. */
export function makeShirtPatch(label: string): THREE.Mesh {
  const text = letterDisc(label);
  const key = `ink:${text}`;
  let map = badgeCache.get(key);
  if (!map) {
    const canvas = document.createElement("canvas");
    canvas.width = 512;
    canvas.height = 256;
    const g = canvas.getContext("2d");
    if (!g) throw new Error("canvas");
    g.clearRect(0, 0, 512, 256);
    g.textAlign = "center";
    g.textBaseline = "middle";
    if (text === "beep") {
      g.strokeStyle = INK;
      g.lineWidth = 30;
      g.lineCap = "round";
      g.beginPath();
      g.arc(256, 128, 48, -0.9, 0.9);
      g.stroke();
      g.lineWidth = 24;
      g.beginPath();
      g.arc(256, 128, 96, -0.75, 0.75);
      g.stroke();
    } else {
      let size = facePx(text, 176, 168, 128);
      const family = "700 " + size + "px Fredoka, 'Trebuchet MS', Verdana, sans-serif";
      g.font = family;
      const measured = g.measureText(text).width;
      if (measured > 470) {
        size = Math.floor(size * (470 / measured));
        g.font = "700 " + size + "px Fredoka, 'Trebuchet MS', Verdana, sans-serif";
      }
      g.fillStyle = INK;
      g.fillText(text, 256, 132);
    }
    map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.generateMipmaps = false;
    map.minFilter = THREE.LinearFilter;
    map.magFilter = THREE.LinearFilter;
    map.anisotropy = 8;
    badgeCache.set(key, map);
  }
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(0.5, 0.26),
    new THREE.MeshBasicMaterial({ map, transparent: true, alphaTest: 0.2, depthWrite: false, side: THREE.DoubleSide }),
  );
  mesh.name = "badge";
  mesh.renderOrder = 4;
  return mesh;
}

/** Slideshow board: both cases of the call, side by side. */
export function caseBoard(call: string): THREE.Mesh {
  const raw = (call || "?").toLowerCase();
  const titled = raw === "beep" ? "beep" : raw.charAt(0).toUpperCase() + raw.slice(1);
  const canvas = document.createElement("canvas");
  canvas.width = 768;
  canvas.height = 320;
  const g = canvas.getContext("2d");
  if (!g) throw new Error("canvas");
  g.clearRect(0, 0, 768, 320);
  g.beginPath();
  g.roundRect(12, 12, 744, 296, 36);
  g.fillStyle = "#fffdf8";
  g.fill();
  g.lineWidth = 16;
  g.strokeStyle = INK;
  g.stroke();
  g.fillStyle = INK;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.font = "700 128px Fredoka, 'Trebuchet MS', Verdana, sans-serif";
  g.fillText(titled, 210, 168);
  g.fillText(raw, 558, 168);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(2.7, 1.12),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, side: THREE.DoubleSide }),
  );
  mesh.name = "case-board";
  return mesh;
}

/** Whole-frame views. A missing manifest frame is a load error, not a drawn stand-in. */
export function createActor(who: Who): Actor {
  return createSprite(who, makeShirtPatch);
}

export const KIDS: Who[] = ["amy", "ben", "mia", "sam"];
