import * as THREE from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone as cloneSkinned } from "three/examples/jsm/utils/SkeletonUtils.js";
import { reportBody } from "../game/feel";
import type { Actor, Pose, Who } from "./cast";

/** Standing height, or Zoey's shoulder. The same number in every game. */
const TARGET: Record<Who, number> = {
  amy: 1.2,
  ben: 1.2,
  mia: 1.2,
  sam: 1.2,
  alien: 1.4,
  zoey: 0.5,
};

/**
 * A requested clip plays when the file has it. Otherwise the closest pose,
 * so a v1 file still hops, peeks and sits until the v2 clips arrive.
 */
const CHAIN: Record<string, string[]> = {
  idle: ["idle"],
  walk: ["walk", "run", "idle"],
  run: ["run", "walk", "idle"],
  jump: ["jump", "hop", "idle"],
  hop: ["hop", "jump", "idle"],
  throw: ["throw", "idle"],
  hide: ["hide", "peek", "idle"],
  peek: ["peek", "idle", "hide"],
  cheer: ["cheer", "wave", "idle"],
  wave: ["wave", "cheer", "idle"],
  catch: ["catch", "cheer", "idle"],
  dodge: ["dodge", "run", "walk"],
  worry: ["worry", "idle"],
  talk: ["wave", "talk", "cheer", "idle"],
  sit: ["sit", "idle"],
  bark: ["bark", "cheer", "idle"],
  dig: ["dig", "bark", "idle"],
};

export function resolveClip(have: ReadonlySet<string>, want: string): string {
  const chain = CHAIN[want] || [want, "idle"];
  return chain.find((name) => have.has(name)) || (have.has("idle") ? "idle" : [...have][0] || "idle");
}

interface Fit {
  scene: THREE.Group;
  clips: Map<string, THREE.AnimationClip>;
  names: Set<string>;
  scale: number;
  drop: number;
  restFoot: number;
  height: number;
}

const fits = new Map<Who, Fit>();
let ready = false;

function bodyBox(scene: THREE.Object3D, who: Who): THREE.Box3 {
  const box = new THREE.Box3();
  scene.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    if (who === "alien" && /antenna|bulb/i.test(mesh.name)) return;
    if (who === "zoey" && /legTuft/i.test(mesh.name)) return;
    box.expandByObject(mesh);
  });
  if (box.isEmpty()) box.setFromObject(scene);
  return box;
}

function fitOf(who: Who, scene: THREE.Group, clips: THREE.AnimationClip[]): Fit {
  const mixer = new THREE.AnimationMixer(scene);
  const idle = clips.find((clip) => clip.name === "idle");
  if (idle) mixer.clipAction(idle).play();
  mixer.update(0.05);
  scene.updateMatrixWorld(true);
  const box = bodyBox(scene, who);
  const span = Math.max(0.2, box.max.y - box.min.y);
  let scale = TARGET[who] / span;
  if (who === "zoey") {
    const shoulder = scene.getObjectByName("chest") || scene.getObjectByName("spine");
    const shoulderY = shoulder ? shoulder.getWorldPosition(new THREE.Vector3()).y - Math.min(0, box.min.y) : span * 0.55;
    scale = TARGET.zoey / Math.max(0.15, shoulderY);
  }
  const drop = -Math.min(0, box.min.y) * scale;
  scene.scale.setScalar(scale);
  scene.position.y = drop;
  scene.updateMatrixWorld(true);
  const feet = who === "zoey" ? ["fP_L", "fP_R", "hP_L", "hP_R"] : ["foot_L", "foot_R"];
  let restFoot = Number.POSITIVE_INFINITY;
  for (const name of feet) {
    const bone = scene.getObjectByName(name);
    if (!bone) continue;
    restFoot = Math.min(restFoot, bone.getWorldPosition(new THREE.Vector3()).y);
  }
  if (!Number.isFinite(restFoot)) restFoot = 0.05;
  const names = new Set(clips.map((clip) => clip.name));
  const map = new Map(clips.map((clip) => [clip.name, clip]));
  // The template stays detached. Actors clone it.
  scene.scale.setScalar(1);
  scene.position.y = 0;
  return { scene, clips: map, names, scale, drop, restFoot: Math.max(0.02, restFoot), height: TARGET[who] };
}

/** Fetch the vendored manifest, preferring a v2 file when one was copied in. */
export async function loadRigs(): Promise<void> {
  if (ready) return;
  const base = import.meta.env.BASE_URL;
  const res = await fetch(`${base}assets/models/manifest.json`);
  if (!res.ok) throw new Error("character manifest missing");
  const manifest = (await res.json()) as { characters: Record<string, { file: string }> };
  const loader = new GLTFLoader();
  await Promise.all(
    (Object.keys(TARGET) as Who[]).map(async (who) => {
      const file = manifest.characters[who]?.file || `${who}.glb`;
      const gltf = await loader.loadAsync(`${base}assets/models/${file}`);
      fits.set(who, fitOf(who, gltf.scene, gltf.animations));
    }),
  );
  ready = true;
}

const _forward = new THREE.Vector3();
const _quat = new THREE.Quaternion();
const _a = new THREE.Vector3();
const _b = new THREE.Vector3();
const _c = new THREE.Vector3();
const _ray = new THREE.Raycaster();

function bonePos(root: THREE.Object3D, name: string, out: THREE.Vector3): boolean {
  const bone = root.getObjectByName(name);
  if (!bone) return false;
  bone.getWorldPosition(out);
  return true;
}

/** How far the knee sits in front of the thigh-foot line. Negative is a backward bend. */
function kneeForward(model: THREE.Object3D, root: THREE.Group, pairs: [string, string, string][]): number {
  _forward.set(1, 0, 0).applyQuaternion(root.getWorldQuaternion(_quat));
  _forward.y = 0;
  if (_forward.lengthSq() < 1e-6) return 0;
  _forward.normalize();
  let worst = 0;
  let any = false;
  for (const [hip, knee, foot] of pairs) {
    if (!bonePos(model, hip, _a) || !bonePos(model, knee, _b) || !bonePos(model, foot, _c)) continue;
    const line = _c.sub(_a);
    const len2 = line.lengthSq() || 1;
    const along = _b.clone().sub(_a).dot(line) / len2;
    const closest = _a.clone().add(line.multiplyScalar(Math.min(1, Math.max(0, along))));
    const bend = _b.sub(closest);
    bend.y = 0;
    const sign = bend.dot(_forward);
    worst = any ? Math.min(worst, sign) : sign;
    any = true;
  }
  return worst;
}

export function createRig(who: Who, makePatch: (label: string) => THREE.Mesh): Actor {
  const found = fits.get(who);
  if (!found) throw new Error(`3D rig for ${who} is not loaded`);
  const fit: Fit = found;
  const root = new THREE.Group();
  root.name = who;
  const model = cloneSkinned(fit.scene) as THREE.Group;
  model.scale.setScalar(fit.scale);
  model.position.y = fit.drop;
  model.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    mesh.castShadow = true;
    mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    if (who === "zoey" && /collar/i.test(mesh.name)) mesh.visible = false;
  });
  root.add(model);
  const mixer = new THREE.AnimationMixer(model);
  const actions = new Map<string, THREE.AnimationAction>();
  let current: THREE.AnimationAction | null = null;
  let pose: Pose = "idle";
  let throwing = false;
  let badge: THREE.Mesh | null = null;
  let age = 0;
  let havePrev = false;
  let prevX = 0;
  let prevZ = 0;
  let maxStep = 0;
  let frameStep = 0;
  let lastSpeed = 0;
  let knee = 0;
  const handWorld = new THREE.Vector3(0, 1, 0);
  const footNames = who === "zoey" ? ["fP_L", "fP_R", "hP_L", "hP_R"] : ["foot_L", "foot_R"];
  const knees: [string, string, string][] =
    who === "zoey"
      ? [
          ["hU_L", "hL_L", "hP_L"],
          ["hU_R", "hL_R", "hP_R"],
        ]
      : [
          ["thigh_L", "shin_L", "foot_L"],
          ["thigh_R", "shin_R", "foot_R"],
        ];

  function actionFor(name: string): THREE.AnimationAction {
    const hit = actions.get(name);
    if (hit) return hit;
    const clip = fit.clips.get(name);
    if (!clip) throw new Error(`${who} has no clip ${name}`);
    const action = mixer.clipAction(clip);
    action.clampWhenFinished = false;
    actions.set(name, action);
    return action;
  }

  function fadeTo(name: string): THREE.AnimationAction {
    const action = actionFor(name);
    if (current === action) return action;
    action.enabled = true;
    action.paused = false;
    action.reset().fadeIn(0.18).play();
    if (current) {
      current.paused = false;
      current.fadeOut(0.18);
    }
    current = action;
    return action;
  }

  function clipFor(next: Pose): string {
    if (who === "zoey" && (next === "cheer" || next === "bark")) return resolveClip(fit.names, "bark");
    if (who === "zoey" && (next === "idle" || next === "sit")) return resolveClip(fit.names, "sit");
    if (who === "zoey" && (next === "worry" || next === "talk")) return resolveClip(fit.names, "idle");
    if (next === "run") return resolveClip(fit.names, lastSpeed < 2.6 ? "walk" : "run");
    if (next === "talk") return resolveClip(fit.names, "wave");
    return resolveClip(fit.names, next);
  }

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
      throwing = false;
      const clip = clipFor(next);
      fadeTo(clip);
      actor.anim = clip;
      actor.jumping = next === "jump" || next === "hop";
    },
    setThrow(phase) {
      pose = "throw";
      throwing = true;
      const clip = resolveClip(fit.names, "throw");
      const action = fadeTo(clip);
      action.paused = true;
      const dur = Math.max(0.2, action.getClip().duration);
      action.time = Math.min(dur - 1 / 60, Math.max(0, phase) * dur);
      actor.anim = phase >= 0.62 ? "throw_follow" : "throw_release";
      actor.jumping = false;
    },
    kick() {
      /* The landing is the clip. A scale punch used to squash the sprite. */
    },
    setBadge(label) {
      badge?.removeFromParent();
      badge = null;
      if (!label) return;
      badge = makePatch(label);
      // Models face +X. The letter sits on the chest, in front of the suit.
      badge.position.set(0.2, who === "zoey" ? 0.42 : 0.92, 0);
      badge.rotation.y = Math.PI / 2;
      badge.scale.setScalar(who === "zoey" ? 0.45 : 0.72);
      model.add(badge);
    },
    face(x, z) {
      const dx = x - root.position.x;
      const dz = z - root.position.z;
      if (dx * dx + dz * dz < 1e-4) return;
      // Local +X is the nose.
      root.rotation.y = Math.atan2(-dz, dx);
    },
    hand(out) {
      return out.copy(handWorld);
    },
    update(dt, camera) {
      const stepDt = Math.max(dt, 1e-4);
      age += dt;
      const moved = havePrev ? Math.hypot(root.position.x - prevX, root.position.z - prevZ) : 0;
      frameStep = moved;
      lastSpeed = havePrev ? moved / stepDt : 0;
      if (havePrev && age > 0.45) maxStep = Math.max(maxStep, moved);
      prevX = root.position.x;
      prevZ = root.position.z;
      havePrev = true;
      if (!throwing && pose === "run") {
        const clip = clipFor("run");
        if (!current || current.getClip().name !== clip) fadeTo(clip);
        actor.anim = clip;
      }
      mixer.update(throwing ? 0 : dt);
      model.updateMatrixWorld(true);
      let lowest = Number.POSITIVE_INFINITY;
      for (const name of footNames) {
        if (!bonePos(model, name, _a)) continue;
        lowest = Math.min(lowest, _a.y);
      }
      const above = Number.isFinite(lowest) ? lowest - root.position.y : fit.restFoot;
      if (!actor.jumping) model.position.y += fit.restFoot - above;
      const footY = actor.jumping ? Math.max(0, above - fit.restFoot) : 0;
      if (bonePos(model, who === "zoey" ? "chest" : "hand_R", handWorld) && who !== "zoey") {
        /* hand_R is the throw hand */
      } else if (who === "zoey") {
        handWorld.set(root.position.x, root.position.y + 0.35, root.position.z);
      }
      knee = kneeForward(model, root, knees);
      let occluded = false;
      if (actor.hiding && root.parent) {
        const chest = model.getObjectByName("chest") || model.getObjectByName("spine") || model;
        chest.getWorldPosition(_b);
        const origin = camera.position;
        _c.copy(_b).sub(origin);
        const dist = _c.length();
        if (dist > 0.4) {
          _c.multiplyScalar(1 / dist);
          _ray.set(origin, _c);
          _ray.far = dist - 0.12;
          const hits = _ray.intersectObjects(root.parent.children, true);
          occluded = hits.some((hit) => {
            if (!hit.object.visible || hit.point.y < 0.22) return false;
            let node: THREE.Object3D | null = hit.object;
            while (node) {
              if (node === root) return false;
              node = node.parent;
            }
            return true;
          });
        }
      }
      actor.speed = lastSpeed;
      actor.footY = footY;
      actor.occluded = occluded;
      actor.step = maxStep;
      actor.planted = !actor.jumping && footY < 0.04;
      root.userData.height = fit.height;
      root.userData.knee = knee;
      root.userData.frameStep = frameStep;
      root.userData.dt = stepDt;
      reportBody({
        x: root.position.x,
        z: root.position.z,
        r: who === "zoey" ? 0.34 : who === "alien" ? 0.46 : 0.38,
        anim: actor.anim,
        speed: lastSpeed,
        footY,
        jumping: actor.jumping,
        hiding: actor.hiding,
        occluded,
        step: maxStep,
        who,
        height: fit.height,
        knee,
        frameStep,
        dt: stepDt,
      });
    },
  };
  actor.setPose("idle");
  return actor;
}
