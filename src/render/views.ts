import * as THREE from "three";
import { reportBody } from "../game/feel";
import { footfall } from "./companion";
import type { Actor, Pose, Who } from "./cast";

/**
 * Whole-frame sprites from data/at_views_v2_manifest.json.
 * Pose names and anim frame lists come from the manifest, so a later
 * run/walk pass on art/views-v2 is picked up without new frame indexes.
 * There are no limb rigs.
 */

const SCALE = 0.01;

export type ViewName = "front" | "front34" | "side" | "back34" | "back";

/** Screen-space move: +along is away from the camera, +across is screen-right. */
export function viewName(along: number, across: number): ViewName {
  const span = Math.hypot(along, across) || 1;
  const az = along / span;
  const ax = Math.abs(across / span);
  if (az > 0.82 && ax < 0.4) return "back";
  if (az < -0.82 && ax < 0.4) return "front";
  if (az > 0.35) return "back34";
  if (az < -0.35) return "front34";
  return "side";
}

/** Idle at rest, walk at a stroll, run when the ground speed is a real run. */
export function gait(speed: number): "idle" | "walk" | "run" {
  if (speed < 0.45) return "idle";
  if (speed < 2.5) return "walk";
  return "run";
}

interface FrameDef {
  pose: string;
  file: string;
  size_px: [number, number];
  origin: [number, number];
  lift_px: number;
  facing?: string;
  hand?: { u: number; v: number };
}

interface AnimDef {
  frames: string[];
  fps: number;
  loop?: boolean;
  yoyo?: boolean;
}

interface CharacterDef {
  px_per_unit?: number;
  frames: FrameDef[];
  anims: Record<string, AnimDef>;
}

interface LoadedFrame extends FrameDef {
  texture: THREE.Texture;
  worldW: number;
  worldH: number;
}

interface LoadedCharacter {
  px: number;
  frames: Map<string, LoadedFrame>;
  anims: Record<string, AnimDef>;
}

const cast = new Map<Who, LoadedCharacter>();
let loading: Promise<void> | null = null;

const forward = new THREE.Vector3();
const right = new THREE.Vector3();
const chest = new THREE.Vector3();
const raycaster = new THREE.Raycaster();

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(url));
    img.src = url;
  });
}

/** The throw hand is the forward arm: the fingertip on a windup and on a release. */
function measureHand(img: HTMLImageElement, pose: string): { u: number; v: number } | undefined {
  if (pose !== "throw_windup" && pose !== "throw_release") return undefined;
  const canvas = document.createElement("canvas");
  canvas.width = img.width;
  canvas.height = img.height;
  const g = canvas.getContext("2d", { willReadFrequently: true });
  if (!g) return undefined;
  g.drawImage(img, 0, 0);
  const data = g.getImageData(0, 0, img.width, img.height).data;
  let bestU = 0.7;
  let bestV = 0.4;
  let best = -Infinity;
  const step = Math.max(1, Math.floor(img.width / 80));
  for (let y = 0; y < img.height; y += step) {
    for (let x = 0; x < img.width; x += step) {
      if (data[(y * img.width + x) * 4 + 3] < 48) continue;
      const u = x / img.width;
      const v = y / img.height;
      let score = -Infinity;
      if (pose === "throw_release") {
        if (v < 0.2 || v > 0.72) continue;
        score = u;
      } else if (v > 0.18 && v < 0.55 && u > 0.55) {
        // The forward hand, not the hair or the antennae at the top of the frame.
        score = u - Math.abs(v - 0.34);
      }
      if (score > best) {
        best = score;
        bestU = u;
        bestV = v;
      }
    }
  }
  if (best === -Infinity) return undefined;
  return { u: bestU, v: bestV };
}

export function prepareViews(): Promise<void> {
  if (!loading) loading = loadAll();
  return loading;
}

async function loadAll(): Promise<void> {
  const base = import.meta.env.BASE_URL;
  const res = await fetch(`${base}data/at_views_v2_manifest.json`);
  if (!res.ok) throw new Error("views v2 manifest missing");
  const manifest = (await res.json()) as {
    px_per_unit?: number;
    repo_base?: string;
    characters: Record<string, CharacterDef>;
  };
  const root = `${base}${manifest.repo_base || "assets/img/views_v2/"}`;
  const pxDefault = manifest.px_per_unit || 2.5;
  await Promise.all(
    (Object.keys(manifest.characters) as Who[]).map(async (who) => {
      const spec = manifest.characters[who];
      const px = spec.px_per_unit || pxDefault;
      const frames = new Map<string, LoadedFrame>();
      await Promise.all(
        spec.frames.map(async (frame) => {
          const img = await loadImage(`${root}${frame.file}`);
          const texture = new THREE.Texture(img);
          texture.colorSpace = THREE.SRGBColorSpace;
          texture.magFilter = THREE.LinearFilter;
          texture.minFilter = THREE.LinearFilter;
          texture.generateMipmaps = false;
          texture.needsUpdate = true;
          const [w, h] = frame.size_px;
          frames.set(frame.pose, {
            ...frame,
            texture,
            worldW: (w / px) * SCALE,
            worldH: (h / px) * SCALE,
            hand: measureHand(img, frame.pose),
          });
        }),
      );
      cast.set(who, { px, frames, anims: spec.anims });
    }),
  );
}

function framesOf(who: Who): LoadedCharacter {
  const found = cast.get(who);
  if (!found) throw new Error(`views v2 not loaded for ${who}`);
  return found;
}

function findFrame(ch: LoadedCharacter, name: string): LoadedFrame {
  const found =
    ch.frames.get(name) ||
    ch.frames.get("idle") ||
    ch.frames.get("stand34") ||
    ch.frames.get("front") ||
    ch.frames.values().next().value;
  if (!found) throw new Error(`views v2 frame missing: ${name}`);
  return found;
}

/** Anim frames from the manifest. A view-specific cycle wins when a later art pass adds one. */
function cycle(ch: LoadedCharacter, kind: "walk" | "run", view: ViewName): string[] {
  const named = ch.anims[`${kind}_${view}`] || ch.anims[kind];
  const list = (named?.frames || []).filter((pose) => ch.frames.has(pose));
  if (list.length) return list;
  const side = ch.anims[kind];
  return (side?.frames || []).filter((pose) => ch.frames.has(pose));
}

function animFps(ch: LoadedCharacter, key: string, fallback: number): number {
  return ch.anims[key]?.fps || fallback;
}

export function createSprite(who: Who, shirtPatch: (label: string) => THREE.Mesh): Actor {
  const ch = framesOf(who);
  const root = new THREE.Group();
  root.name = who;
  const body = new THREE.Mesh(
    new THREE.PlaneGeometry(1, 1),
    new THREE.MeshBasicMaterial({
      transparent: true,
      alphaTest: 0.45,
      depthWrite: true,
      depthTest: true,
      side: THREE.DoubleSide,
    }),
  );
  body.userData.sprite = true;
  body.renderOrder = 2;
  const handAnchor = new THREE.Object3D();
  handAnchor.position.z = 0.04;
  body.add(handAnchor);
  const handWorld = new THREE.Vector3();
  const shadow = new THREE.Mesh(
    new THREE.CircleGeometry(1, 18),
    new THREE.MeshBasicMaterial({ color: 0x1b2830, transparent: true, opacity: 0.32, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.03;
  shadow.userData.sprite = true;
  root.add(shadow, body);

  let pose: Pose = "idle";
  let throwPhase = 0;
  let lookX = 0;
  let lookZ = 0;
  let lookSet = false;
  let badge: THREE.Mesh | null = null;
  let badgeOn = false;
  let prevX = 0;
  let prevZ = 0;
  let havePrev = false;
  let age = 0;
  let clock = 0;
  let shown = "";
  let lastFlip = false;
  let lastAcross = 1;
  let maxStep = 0;
  const actor: Actor = {
    who,
    root,
    anim: "idle",
    speed: 0,
    footY: 0,
    jumping: false,
    hiding: false,
    occluded: false,
    step: 0,
    planted: false,
    setPose(next) {
      pose = next;
    },
    setThrow(phase) {
      pose = "throw";
      throwPhase = Math.max(0, Math.min(1, phase));
    },
    kick() {
      /* The frame art carries the squash. A rig kick would detach nothing, but it would bob the feet. */
    },
    setBadge(label) {
      badge?.removeFromParent();
      badge = null;
      badgeOn = !!label;
      if (!label) return;
      badge = shirtPatch(label);
      badge.userData.sprite = true;
      body.add(badge);
    },
    face(x, z) {
      lookX = x;
      lookZ = z;
      lookSet = true;
    },
    hand(out) {
      return out.copy(handWorld);
    },
    update(dt, camera) {
      age += dt;
      const dx = root.position.x - prevX;
      const dz = root.position.z - prevZ;
      const moved = havePrev ? Math.hypot(dx, dz) : 0;
      const speed = dt > 1e-4 ? moved / dt : 0;
      if (havePrev && age > 0.45) maxStep = Math.max(maxStep, moved);
      prevX = root.position.x;
      prevZ = root.position.z;
      havePrev = true;

      camera.getWorldDirection(forward);
      forward.y = 0;
      if (forward.lengthSq() < 1e-8) forward.set(0, 0, -1);
      else forward.normalize();
      right.set(-forward.z, 0, forward.x);
      const along = dx * forward.x + dz * forward.z;
      const across = dx * right.x + dz * right.z;
      if (Math.abs(across) > 0.002) lastAcross = across;
      const view = viewName(along, across);
      const legs = gait(speed);

      let action: Pose | "walk" = pose;
      const hold = pose === "throw" || pose === "jump" || pose === "catch";
      if (!hold && speed >= 0.8 && (pose === "cheer" || pose === "talk" || pose === "worry" || pose === "dodge" || pose === "hide")) {
        action = "run";
      } else if (pose === "run" || pose === "idle") action = legs === "idle" ? "idle" : "run";

      let names: string[] = [];
      let fps = 8;
      let loop = true;
      let yoyo = false;
      let single: string | null = null;
      if (who === "zoey" && action === "cheer") single = "bark";
      else if (who === "zoey" && action === "worry") single = "whine";
      else if (who === "zoey" && action === "talk") single = "sniff";
      else if (who === "zoey" && action === "hide") single = "sit";
      else if (action === "jump") single = root.position.y > 0.08 ? "hop_two" : "hop_one";
      else if (action === "throw") single = throwPhase < 0.45 ? "throw_windup" : "throw_release";
      else if (action === "worry") single = "sad";
      else if (action === "talk") single = ch.anims.wave ? "wave" : "idle";
      else if (action === "hide") single = "crouch_hide";
      else if (action === "catch" || action === "dodge" || action === "cheer") single = action;
      else if (legs === "idle" || action === "idle") {
        const idle = ch.anims.idle;
        names = (idle?.frames || ["idle"]).filter((name) => ch.frames.has(name));
        fps = idle?.fps || 1.5;
        yoyo = !!idle?.yoyo;
        loop = idle?.loop !== false;
      } else {
        const kind = legs === "walk" ? "walk" : "run";
        names = cycle(ch, kind, view);
        const spec = ch.anims[`${kind}_${view}`] || ch.anims[kind];
        fps = spec?.fps || (kind === "run" ? 12 : 8);
        const ref = kind === "run" ? 4.8 : 1.8;
        fps *= Math.max(0.7, Math.min(1.65, speed / ref));
        loop = true;
      }
      if (single) {
        names = [single];
        fps = animFps(ch, single, 1);
        loop = false;
      }
      if (!names.length) names = ["idle"];

      clock += dt;
      let index = 0;
      if (names.length > 1 && loop) {
        const span = yoyo ? names.length * 2 - 2 : names.length;
        const tick = Math.floor(clock * fps) % Math.max(1, span);
        index = yoyo && tick >= names.length ? span - tick : tick % names.length;
      }
      const frame = findFrame(ch, names[index] || names[0]);
      if (frame.pose !== shown) {
        shown = frame.pose;
        const mat = body.material as THREE.MeshBasicMaterial;
        mat.map = frame.texture;
        mat.needsUpdate = true;
        if ((frame.pose === "walk_1" || frame.pose === "run_1") && speed > 0.45) {
          const at = new THREE.Vector3();
          root.getWorldPosition(at);
          footfall(at.x, at.z);
          actor.planted = true;
        } else actor.planted = false;
      } else actor.planted = false;

      let flip = lastFlip;
      if (action === "throw" && lookSet) {
        const tx = lookX - root.position.x;
        const tz = lookZ - root.position.z;
        const side = tx * right.x + tz * right.z;
        flip = side < 0;
      } else if (speed > 0.35) flip = across < 0;
      else if (Math.abs(lastAcross) > 0) flip = lastAcross < 0;
      if (frame.facing === "front" || action === "idle" || action === "jump" || action === "cheer") flip = false;
      lastFlip = flip;

      const originY = root.position.y > 0.05 ? Math.min(frame.origin[1], 1) : frame.origin[1];
      const cx = (0.5 - frame.origin[0]) * frame.worldW;
      body.position.set(flip ? -cx : cx, (originY - 0.5) * frame.worldH, 0);
      body.scale.set(flip ? -frame.worldW : frame.worldW, frame.worldH, 1);
      const dxCam = camera.position.x - root.position.x;
      const dzCam = camera.position.z - root.position.z;
      body.rotation.y = Math.atan2(dxCam, dzCam);

      if (badge) {
        badge.position.set(0, 0.12, 0.02);
        const sx = 0.46 / frame.worldW;
        const sy = 0.22 / frame.worldH;
        badge.scale.set(flip ? -sx : sx, sy, 1);
        badge.visible = badgeOn && frame.facing !== "right" && frame.facing !== "back";
      }
      if (frame.hand) {
        // The scan hits the fingertip. A short step back along the arm lands in the palm.
        const pull = Math.min(0.045, Math.abs(frame.hand.u - 0.5));
        const u = frame.hand.u + Math.sign(0.5 - frame.hand.u) * pull;
        handAnchor.position.set(u - 0.5, 0.5 - frame.hand.v, 0.08);
      }
      handAnchor.getWorldPosition(handWorld);

      const fade = Math.min(1, age / 0.35);
      const mat = body.material as THREE.MeshBasicMaterial;
      mat.opacity = fade;
      mat.depthWrite = fade > 0.92;
      shadow.position.y = 0.03 - root.position.y;
      const shade = Math.max(0.22, 0.34 - root.position.y * 0.12);
      shadow.scale.set(shade, shade, shade);
      (shadow.material as THREE.MeshBasicMaterial).opacity = 0.26 * fade;

      // lift_px is the run and jump art. The ground anchor is the root.
      const footY = root.position.y;
      const jumping = action === "jump";
      let occluded = false;
      const cover = root.userData.cover as { x?: number; z?: number } | undefined;
      if (actor.hiding && cover && typeof cover.x === "number" && typeof cover.z === "number") {
        // Far side of the cover: further from the camera than the prop, so the prop draws in front.
        const coverD = Math.hypot(cover.x - camera.position.x, cover.z - camera.position.z);
        const selfD = Math.hypot(root.position.x - camera.position.x, root.position.z - camera.position.z);
        occluded = selfD > coverD + 0.15;
      } else if (actor.hiding && root.parent) {
        root.getWorldPosition(chest);
        chest.y += 0.55;
        const origin = camera.position;
        const dir = chest.clone().sub(origin);
        const dist = dir.length();
        if (dist > 0.3) {
          dir.multiplyScalar(1 / dist);
          raycaster.set(origin, dir);
          raycaster.far = dist - 0.18;
          const hits = raycaster.intersectObjects(root.parent.children, true);
          occluded = hits.some((hit) => hit.object.visible && !hit.object.userData.sprite);
        }
      }

      let anim = legs === "idle" ? "idle" : legs;
      if (action === "jump") anim = "jump";
      else if (action === "throw") anim = "throw";
      else if (action === "hide" && speed < 0.8) anim = "hide";
      else if (action === "catch") anim = "catch";
      else if (single === "bark" || single === "whine" || single === "sniff" || single === "sit") anim = single;
      else if (action === "cheer" && speed < 0.8) anim = "cheer";
      else if (action === "talk" && speed < 0.8) anim = who === "zoey" ? "sniff" : "wave";
      else if (action === "worry" && speed < 0.8) anim = who === "zoey" ? "whine" : "sad";
      else if (action === "dodge" && speed < 0.8) anim = "dodge";

      actor.anim = anim;
      actor.speed = speed;
      actor.footY = footY;
      actor.jumping = jumping;
      actor.occluded = occluded;
      actor.step = maxStep;
      const radius = who === "zoey" ? 0.4 : who === "alien" ? 0.46 : 0.38;
      reportBody({
        x: root.position.x,
        z: root.position.z,
        r: radius,
        anim,
        speed,
        footY,
        jumping,
        hiding: actor.hiding,
        occluded,
        step: maxStep,
      });
    },
  };
  return actor;
}
