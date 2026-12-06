import * as THREE from "three";
import { isCorrectChoice } from "../curriculum/questions";
import { createActor, KIDS, type Actor, type Who } from "../render/cast";
import { trotZoey } from "../render/companion";
import { confetti, dust } from "../render/fx";
import { bigTrunk, buildDeepForest, crateStack, flapBird, hideBush, landedShip, makeBird, type Bird, type HideSpot } from "../render/scenery";
import { capStep, clearSpot, collectBlocks, createChase, createMover, easeFromCamera, overlap, publishMotion, separate, slide, steer, type Bounds, type Solid } from "./feel";
import type { Probe, Round, RoundHost } from "./rounds";

type SpotState = "hidden" | "peek" | "out" | "empty" | "flushed";

interface Spot {
  spot: HideSpot;
  x: number;
  z: number;
  id: string | null;
  who: Actor | null;
  hint: THREE.Mesh | null;
  hintS: number;
  side: number;
  state: SpotState;
  /** Seconds before a queued peek starts. */
  queued: number;
  peekT: number;
  shake: number;
  pop: number;
  popV: number;
  grow: number;
  kx: number;
  ky: number;
  kz: number;
  arc: { t: number; dur: number; fx: number; fy: number; fz: number; tx: number; tz: number; then: () => void } | null;
  cheerT: number;
  featured: boolean;
  /** The first placement may jump. After that the kid only walks. */
  parked: boolean;
}

const LEAVES = [0x7cc35a, 0xa8d86a, 0xf4b942, 0xe76f51, 0x95d5b2];
const SEATS: [number, number][] = [
  [-3.5, -0.6],
  [3.4, -1.0],
  [-1.3, -3.6],
  [1.9, -4.0],
  [-4.6, -4.6],
  [4.8, -4.8],
  [0.3, -6.8],
  [-2.8, -7.2],
];
function shuffled<T>(items: T[]): T[] {
  const copy = items.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function badgesOf(actor: Actor): THREE.Object3D[] {
  const found: THREE.Object3D[] = [];
  actor.root.traverse((obj) => {
    if (obj.name === "badge") found.push(obj);
  });
  return found;
}

export function hideRound(host: RoundHost): Round {
  const { stage, juice } = host;
  const forest = buildDeepForest();
  stage.world.add(forest.group);
  stage.setSky(0x5fb4ff, 0xc9f0d4, 0xfff1c9);
  stage.setFog(0xbfe3c6, 12, 40);

  const alien = createActor("alien");
  let x = 0;
  let z = 3.0;
  let y = 0;
  let vy = 0;
  let goal: { x: number; z: number } | null = null;
  let goalSpot: Spot | null = null;
  const solids = collectBlocks(forest.group);
  const spotSolids: Solid[] = [];
  const body = createMover(0, 3);
  const chase = createChase(0, 3, 7.4, 3.65);
  const woods: Bounds = { minX: -8.2, maxX: 8.2, minZ: -14, maxZ: 5.2 };
  stage.world.add(alien.root);
  const zoey = createActor("zoey");
  zoey.root.position.set(-1.4, 0, 4.0);
  stage.world.add(zoey.root);

  const spots: Spot[] = [];
  const watchers: { who: Actor; x: number; z: number; tx: number; tz: number }[] = [];
  const flyers: { bird: Bird; t: number; vx: number; vz: number; y: number; px: number; pz: number }[] = [];
  let peekTimer = 3;
  let lastPeek: Spot | null = null;
  let leafAcc = 0;
  let clock = 0;
  let slow = 0;
  let celebrateT = 0;
  let focus: { x: number; z: number; t: number } | null = null;
  let found: Spot | null = null;
  let revealing = false;

  function clearSpots(): void {
    spotSolids.length = 0;
    for (const spot of spots) {
      spot.spot.group.removeFromParent();
      spot.who?.root.removeFromParent();
      spot.hint?.removeFromParent();
    }
    spots.length = 0;
    for (const w of watchers) w.who.root.removeFromParent();
    watchers.length = 0;
  }

  function layout(): void {
    clearSpots();
    const q = host.question();
    const extra = Math.min(3, 1 + Math.floor(host.heat() * 0.75));
    const count = Math.min(SEATS.length, Math.max(KIDS.length, q.choices.length + extra));
    const featuredSeat: [number, number] = [-2.5, -0.8];
    const rest = shuffled(SEATS).filter(([sx, sz]) => Math.hypot(sx - featuredSeat[0], sz - featuredSeat[1]) > 1.6 && Math.hypot(sx - x, sz - z) > 2.2);
    const seats: [number, number][] = [featuredSeat, ...rest].slice(0, count);
    while (seats.length < count) seats.push(SEATS[seats.length % SEATS.length]);
    const kids = shuffled(KIDS);
    // Seat 0 is the bush the first child hides behind. The rest stay mixed, with the ship somewhere.
    const order = [0, ...shuffled(seats.map((_, i) => i).filter((i) => i !== 0))];
    const used = new Set<Who>();
    const kinds = ["bush", ...shuffled(["ship", "bush", "crate", "trunk", "bush", "crate", "trunk"])].slice(0, count);
    seats.forEach(([sx, sz], i) => {
      const kind = kinds[i];
      const spot = kind === "ship" ? landedShip() : kind === "crate" ? crateStack() : kind === "trunk" ? bigTrunk(i + 3) : hideBush(i + 4);
      spot.group.position.set(sx, 0, sz);
      spot.group.rotation.y = i === 0 ? 0 : (Math.random() - 0.5) * 0.4;
      spot.group.scale.setScalar(1);
      stage.world.add(spot.group);
      const slot = order.indexOf(i);
      const choice = slot < q.choices.length ? q.choices[slot] : null;
      let who: Actor | null = null;
      const hint: THREE.Mesh | null = null;
      if (choice) {
        const name = kids.find((kid) => !used.has(kid)) || kids[slot % kids.length];
        used.add(name);
        who = createActor(name);
        who.setBadge(choice.label);
        who.setPose("hide");
        stage.world.add(who.root);
      }
      const item: Spot = {
        spot,
        x: sx,
        z: sz,
        id: choice ? choice.id : null,
        who,
        hint,
        hintS: 0,
        side: sx > 0 ? -1 : 1,
        state: who ? (i === 0 ? "peek" : "hidden") : "empty",
        queued: who && i !== 0 ? 1.1 + slot * 0.35 : -1,
        peekT: i === 0 ? 30 : 0,
        shake: 0.6,
        pop: 0,
        popV: 0,
        grow: 1,
        kx: sx,
        ky: 0,
        kz: sz - spot.radius - 0.5,
        arc: null,
        cheerT: 0,
        featured: i === 0,
        parked: false,
      };
      const tag = `hide:${spots.length}`;
      spot.group.traverse((obj) => {
        obj.userData.pick = tag;
      });
      who?.root.traverse((obj) => {
        obj.userData.pick = tag;
      });
      const bush = spot.kind === "bush";
      // Jay 2026-12-06: you could walk into the bush. The collider now covers most of the drawn prop.
      const oldHx = bush ? 0.58 : Math.min(spot.radius, 1.05);
      const oldHz = bush ? 0.46 : Math.min(spot.radius, 0.9);
      spotSolids.push({ x: sx, z: sz, hx: Math.max(oldHx, spot.half * 0.85), hz: Math.max(oldHz, spot.half * 0.75) });
      spots.push(item);
    });
    const sparePosts = [
      { x: 2.15, z: 1.7, tx: 2.45, tz: 0.2 },
      { x: -0.5, z: 2.2, tx: 0.4, tz: 0.75 },
      { x: 1.1, z: 2.5, tx: 1.5, tz: 1.1 },
    ];
    let spare = 0;
    KIDS.forEach((name) => {
      if (used.has(name)) return;
      const who = createActor(name);
      // Near the start, on the camera side of the featured bush, clear of the hide spots.
      const post = sparePosts[spare % sparePosts.length];
      spare += 1;
      who.setPose("run");
      who.root.position.set(post.x, 0, post.z);
      stage.world.add(who.root);
      watchers.push({ who, x: post.x, z: post.z, tx: post.tx, tz: post.tz });
    });
    alien.setBadge(null);
    peekTimer = 3.2;
    revealing = false;
    found = null;
  }

  function leaves(px: number, py: number, pz: number, n: number): void {
    stage.fx.burst(px, py, pz, n, { colors: LEAVES, speed: 2.6, up: 3.2, life: 1.4, size: 0.3, g: 1.6, spread: 1.4 });
  }

  function rustle(spot: Spot, amount = 1): void {
    spot.shake = Math.max(spot.shake, amount);
    if (spot.spot.kind !== "ship") leaves(spot.x, 1.2, spot.z, 6);
    else stage.fx.burst(spot.x, 1.1, spot.z, 6, { colors: [0x9ee7ff, 0xffffff, 0xffd166], speed: 1.8, up: 2, life: 0.8, size: 0.22, g: 0.4 });
    juice.step();
  }

  function flush(spot: Spot): void {
    const bird = makeBird(Math.random() > 0.5 ? 0xff7b54 : 0x3a86ff);
    bird.root.position.set(spot.x, 1.2, spot.z);
    stage.world.add(bird.root);
    const a = Math.random() * Math.PI * 2;
    flyers.push({ bird, t: 0, vx: Math.cos(a) * 3, vz: -2 - Math.random() * 2, y: 1.2, px: spot.x, pz: spot.z });
  }

  function reveal(spot: Spot): void {
    if (revealing || host.busy()) return;
    if (spot.state === "out" || spot.state === "flushed") return;
    spot.shake = 1.8;
    spot.popV += 9;
    dust(stage.fx, spot.x, 0.25, spot.z + 0.6, 16);
    leaves(spot.x, 1.3, spot.z, spot.spot.kind === "ship" ? 4 : 18);
    stage.kick(0.32);
    stage.punch();
    host.effect("swoosh");
    slow = 0.28;
    focus = { x: spot.x, z: spot.z, t: 1.5 };
    goal = null;
    goalSpot = null;
    if (spot.state === "empty") {
      spot.state = "flushed";
      flush(spot);
      juice.tap();
      return;
    }
    revealing = true;
    const who = spot.who as Actor;
    spot.state = "out";
    who.setPose("jump");
    const toward = Math.sign(x - spot.x) || spot.side;
    const tx = spot.x + toward * (spot.spot.half + 0.7);
    const tz = spot.z + 0.15;
    spot.arc = {
      t: 0,
      dur: 0.42,
      fx: spot.kx,
      fy: spot.ky,
      fz: spot.kz,
      tx,
      tz,
      then: () => {
        revealing = false;
        dust(stage.fx, tx, 0.1, tz, 10);
        who.kick(-0.3);
        juice.land();
        if (!spot.id) {
          who.setPose("cheer");
          spot.cheerT = 1.3;
          juice.tap();
          stage.fx.burst(tx, 1.6, tz, 10, { colors: [0xffd166, 0xff8fab, 0x8ecae6], speed: 2, up: 3, life: 0.8, size: 0.25, g: 2 });
          return;
        }
        const right = isCorrectChoice(host.question(), spot.id as string);
        if (right) {
          found = spot;
          who.setPose("cheer");
          spot.cheerT = 99;
          host.correct();
        } else {
          who.setPose("talk");
          spot.cheerT = 0;
          host.wrong(spot.id as string);
        }
      },
    };
  }

  function nearestSpot(maxGap: number): Spot | null {
    let best: Spot | null = null;
    let bestD = Infinity;
    for (const spot of spots) {
      if (spot.state === "out" || spot.state === "flushed") continue;
      const d = Math.hypot(spot.x - x, spot.z - z) - spot.spot.radius;
      if (d < maxGap && d < bestD) {
        best = spot;
        bestD = d;
      }
    }
    return best;
  }

  const raycaster = new THREE.Raycaster();
  const eye = new THREE.Vector3();
  const aimAt = new THREE.Vector3();
  const worldPt = new THREE.Vector3();

  function fadeBlockers(px: number, py: number, pz: number): void {
    eye.set(px, py, pz);
    const goals: THREE.Vector3[] = [new THREE.Vector3(x, 1.35, z)];
    zoey.root.getWorldPosition(worldPt);
    goals.push(new THREE.Vector3(worldPt.x, Math.max(0.55, worldPt.y + 0.45), worldPt.z));
    for (const spot of spots) {
      if (spot.who && (spot.state === "peek" || spot.state === "out")) goals.push(new THREE.Vector3(spot.kx, Math.max(0.85, spot.ky + 1.05), spot.kz));
    }
    const blocked = new Set<THREE.Object3D>();
    const roots = [forest.group, ...spots.map((spot) => spot.spot.group)];
    for (const goal of goals) {
      aimAt.copy(goal).sub(eye);
      const dist = aimAt.length();
      if (dist < 0.25) continue;
      raycaster.set(eye, aimAt.multiplyScalar(1 / dist));
      raycaster.far = dist - 0.25;
      for (const hit of raycaster.intersectObjects(roots, true)) {
        let node: THREE.Object3D | null = hit.object;
        while (node) {
          if (node.userData.occlude) {
            blocked.add(node);
            break;
          }
          node = node.parent;
        }
      }
    }
    const groups: THREE.Object3D[] = [];
    forest.group.traverse((obj) => {
      if (obj.userData.occlude) groups.push(obj);
    });
    for (const spot of spots) if (spot.spot.group.userData.occlude) groups.push(spot.spot.group);
    for (const group of groups) {
      group.getWorldPosition(worldPt);
      if (worldPt.distanceTo(eye) < 2.2) blocked.add(group);
      const on = blocked.has(group);
      group.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh) return;
        const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const mat of list) {
          if (!mat || !("opacity" in mat)) continue;
          const std = mat as THREE.MeshStandardMaterial;
          const data = std.userData as { baseOpacity?: number };
          if (data.baseOpacity == null) data.baseOpacity = std.opacity;
          const goalOp = on ? Math.min(0.07, data.baseOpacity) : data.baseOpacity;
          std.transparent = true;
          std.opacity += (goalOp - std.opacity) * 0.5;
          std.depthWrite = std.opacity > 0.55;
        }
      });
    }
  }

  function screen(px: number, py: number, pz: number): { sx: number; sy: number } {
    const v = new THREE.Vector3(px, py, pz).project(stage.camera);
    return { sx: ((v.x + 1) / 2) * window.innerWidth, sy: ((1 - v.y) / 2) * window.innerHeight };
  }

  return {
    retarget() {
      layout();
    },
    celebrate() {
      celebrateT = 2;
      alien.setPose("cheer");
      alien.kick(0.32);
      zoey.setPose("cheer");
      juice.cheer();
      stage.kick(0.45);
      const at = found ? { x: found.kx, z: found.kz } : { x, z };
      confetti(stage.fx, at.x, 2.2, at.z - 0.3, 34);
      confetti(stage.fx, x, 2.0, z - 0.6, 16);
      for (const spot of spots) if (spot.state === "out" && spot !== found && spot.who) {
        spot.who.setPose("cheer");
        spot.cheerT = 2;
      }
    },
    celebrateHold() {
      return 2.2;
    },
    update(rawDt, input, t) {
      clock += rawDt;
      const dt = slow > 0 ? rawDt * 0.35 : rawDt;
      slow = Math.max(0, slow - rawDt);
      forest.tick(clock, dt);
      const busy = host.busy();

      // Ambient leaves and pollen drifting through the light.
      leafAcc += dt * (stage.quality === "high" ? 7 : 3);
      while (leafAcc > 1) {
        leafAcc -= 1;
        stage.fx.emit({
          x: x + (Math.random() - 0.5) * 14,
          y: 4 + Math.random() * 3,
          z: z - 2 - Math.random() * 9,
          vx: 0.35 + Math.random() * 0.4,
          vy: -0.2,
          vz: 0.25,
          g: 0.22,
          drag: 0.25,
          life: 5,
          size: 0.22,
          color: LEAVES[Math.floor(Math.random() * LEAVES.length)],
        });
        if (Math.random() < 0.35)
          stage.fx.emit({ x: x + (Math.random() - 0.5) * 8, y: 0.6 + Math.random() * 2, z: z - 1 - Math.random() * 6, vy: 0.05, g: -0.04, drag: 0.6, life: 3, size: 0.12, color: 0xfff3b0 });
      }

      // Movement: arrows, the stick, click on ground, or click a hiding spot to run to it.
      const keyed = input.left || input.right || input.up || input.down || Math.hypot(input.stickX, input.stickZ) > 0.12;
      if (keyed) {
        goal = null;
        goalSpot = null;
      }
      if (input.move && !(input.pickId && input.pickId.startsWith("hide:"))) {
        goal = { ...input.move };
        goalSpot = null;
      }
      if (input.pickId && input.pickId.startsWith("hide:")) {
        const spot = spots[Number(input.pickId.slice(5))];
        if (spot && spot.state !== "out" && spot.state !== "flushed") {
          juice.tap();
          rustle(spot, 0.5);
          if (Math.hypot(spot.x - x, spot.z - z) - spot.spot.radius < 1.6) reveal(spot);
          else {
            goalSpot = spot;
            const dx = x - spot.x;
            const dz = z - spot.z;
            const d = Math.hypot(dx, dz) || 1;
            goal = { x: spot.x + (dx / d) * (spot.spot.radius + 0.4), z: spot.z + (dz / d) * (spot.spot.radius + 0.4) };
          }
        }
      }
      const blocked = [...solids, ...spotSolids];
      const stepped = celebrateT > 0 ? { goal, moving: false } : steer(body, dt, { ...input, move: null }, goal, chase.yaw, 6.8, 0.42, blocked, woods);
      goal = stepped.goal;
      x = body.x;
      z = body.z;
      const moving = stepped.moving;
      if (goalSpot && Math.hypot(x - goalSpot.x, z - goalSpot.z) < goalSpot.spot.radius + 0.55) {
        if (!busy && !revealing) reveal(goalSpot);
        goalSpot = null;
        goal = null;
      }
      // Bumping into a hiding spot opens it; otherwise you slide round it.
      for (const spot of spots) {
        const dx = x - spot.x;
        const dz = z - spot.z;
        const d = Math.hypot(dx, dz) || 0.001;
        const r = spot.spot.radius;
        if (d < r) {
          if (moving && !busy && !revealing && (spot.state === "hidden" || spot.state === "peek" || spot.state === "empty")) reveal(spot);
          x = spot.x + (dx / d) * r;
          z = spot.z + (dz / d) * r;
        }
      }
      const held = slide(x, z, 0.42, blocked, woods);
      const people = [
        ...watchers.map((w) => ({ x: w.x, z: w.z, r: 0.52 })),
        ...spots.filter((spot) => spot.who).map((spot) => ({ x: spot.kx, z: spot.kz, r: 0.52 })),
      ];
      const apart = separate(held.x, held.z, 0.46, people);
      const clear = slide(apart.x, apart.z, 0.42, blocked, woods);
      x = clear.x;
      z = clear.z;
      body.x = x;
      body.z = z;
      // Space: a hop, which also opens the nearest spot if one is close.
      if (input.actPressed) {
        const near = nearestSpot(1.3);
        if (near && !busy) reveal(near);
        else if (y <= 0) {
          vy = 5.4;
          host.effect("hop");
          host.effect("swoosh");
          alien.kick(0.25);
        }
      }
      if (y > 0 || vy > 0) {
        vy -= 16 * dt;
        y += vy * dt;
        if (y <= 0) {
          y = 0;
          vy = 0;
          alien.kick(-0.25);
          host.effect("hop");
        }
      }
      alien.root.position.set(x, y, z);
      if (celebrateT > 0) {
        celebrateT -= rawDt;
        alien.setPose("cheer");
      } else alien.setPose(y > 0.05 ? "jump" : moving ? "run" : "idle");
      alien.update(dt, stage.camera);

      trotZoey(zoey, x, z, dt, clock);
      const dog = separate(zoey.root.position.x, zoey.root.position.z, 0.42, [
        { x, z, r: 0.55 },
        ...watchers.map((w) => ({ x: w.x, z: w.z, r: 0.46 })),
        ...spots.filter((spot) => spot.who && spot.state === "out").map((spot) => ({ x: spot.kx, z: spot.kz, r: 0.46 })),
      ]);
      const beside = slide(dog.x, dog.z, 0.42, blocked, woods);
      const dogOff = easeFromCamera(beside.x, beside.z, stage.camera, 3.2, 0.7, {
        solids: [...solids, ...spotSolids],
        radius: 0.4,
        others: [{ x, z, r: 0.55 }, ...watchers.map((w) => ({ x: w.x, z: w.z, r: 0.46 }))],
      });
      // Nobody ends a frame inside a prop or another body (circle clamp, nearest clear point).
      const dogSpot = clearSpot(dogOff.x, dogOff.z, 0.36, [...solids, ...spotSolids], [
        { x, z, r: 0.44 },
        ...watchers.map((o) => ({ x: o.x, z: o.z, r: 0.38 })),
      ], woods);
      zoey.root.position.set(dogSpot.x, 0, dogSpot.z);
      if (celebrateT > 0) zoey.setPose("cheer");
      zoey.update(dt, stage.camera);
      for (const w of watchers) {
        const dx = w.tx - w.x;
        const dz = w.tz - w.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.08) {
          const step = Math.min(dist, 2.6 * dt, 0.7);
          const nx = w.x + (dx / dist) * step;
          const nz = w.z + (dz / dist) * step;
          const held = slide(nx, nz, 0.38, blocked, woods);
          // A slide that jumps the child across the clearing reads as a pop. Stop instead.
          if (Math.hypot(held.x - nx, held.z - nz) <= 0.28) {
            const off = easeFromCamera(held.x, held.z, stage.camera, 3.4, 0.6, {
              solids: [...solids, ...spotSolids],
              radius: 0.4,
              others: [{ x, z, r: 0.55 }, ...watchers.filter((other) => other !== w).map((other) => ({ x: other.x, z: other.z, r: 0.46 }))],
            });
            w.x = off.x;
            w.z = off.z;
          }
        }
        {
          const out = clearSpot(w.x, w.z, 0.38, [...solids, ...spotSolids], [
            { x, z, r: 0.44 },
            ...watchers.filter((o) => o !== w).map((o) => ({ x: o.x, z: o.z, r: 0.38 })),
          ], woods);
          w.x = out.x;
          w.z = out.z;
        }
        w.who.root.position.set(w.x, 0, w.z);
        w.who.setPose(celebrateT > 0 ? "cheer" : dist > 0.2 ? "run" : "idle");
        w.who.update(dt, stage.camera);
      }

      // Peeks: a rustle, then a kid sneaks a look so the letter shows.
      const heat = host.heat();
      peekTimer -= dt;
      if (peekTimer <= 0) {
        const hidden = spots.filter((s) => s.state === "hidden" && s.queued < 0 && s !== lastPeek);
        const pick = hidden[Math.floor(Math.random() * hidden.length)] || spots.find((s) => s.state === "hidden");
        if (pick) {
          rustle(pick, 0.9);
          pick.queued = 0.28;
          lastPeek = pick;
        }
        const empties = spots.filter((s) => s.state === "empty");
        if (empties.length && Math.random() < 0.4 + heat * 0.12) rustle(empties[Math.floor(Math.random() * empties.length)], 0.7);
        peekTimer = Math.max(0.9, 2.3 - heat * 0.35) * (0.8 + Math.random() * 0.4);
      }

      for (const spot of spots) {
        // Grow in when the round lays out.
        spot.grow = Math.min(1, spot.grow + dt * 2.6);
        const gk = Math.max(0, spot.grow);
        const g = gk <= 0 ? 0.01 : 1 + 2.70158 * Math.pow(gk - 1, 3) + 1.70158 * Math.pow(gk - 1, 2);
        // Springy pop on reveal.
        spot.popV += -spot.pop * 180 * dt;
        spot.popV *= Math.exp(-dt * 10);
        spot.pop += spot.popV * dt;
        const s = Math.max(0.01, g) * (spot.spot.kind === "ship" ? 0.9 : 1);
        spot.spot.group.scale.set(s * (1 - spot.pop * 0.04), s * (1 + spot.pop * 0.06), s * (1 - spot.pop * 0.04));
        // Sway: an idle breeze plus a shake when something moves inside.
        spot.shake = Math.max(0, spot.shake - dt * (1.6 + heat * 0.2));
        const breeze = spot.spot.kind === "bush" ? Math.sin(clock * 1.3 + spot.x) * 0.015 : 0;
        spot.spot.group.rotation.z = breeze + Math.sin(clock * (24 + heat * 3)) * spot.shake * 0.07;
        spot.spot.group.rotation.x = Math.cos(clock * 21) * spot.shake * 0.04;
        spot.spot.group.traverse((obj) => {
          const blink = obj.userData.blink as number | undefined;
          if (blink != null && obj instanceof THREE.Mesh) (obj.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.4 + 0.6 * Math.max(0, Math.sin(clock * 5 + blink));
        });

        const who = spot.who;
        if (!who) continue;
        if (spot.queued >= 0) {
          spot.queued -= dt;
          if (spot.queued < 0 && spot.state === "hidden") {
            spot.state = "peek";
            spot.peekT = 1.5;
          }
        }
        // Walking close makes the kid behind it peek.
        const near = Math.hypot(spot.x - x, spot.z - z) - spot.spot.radius < 1.5;
        if (spot.state === "hidden" && near && !busy) {
          spot.state = "peek";
          spot.peekT = 0.6;
          rustle(spot, 0.6);
        }
        if (spot.state === "peek") {
          if (near) spot.peekT = Math.max(spot.peekT, 0.3);
          if (!spot.featured) {
            spot.peekT -= dt;
            if (spot.peekT <= 0) spot.state = "hidden";
          }
        }
        let arrived = false;
        if (spot.arc) {
          const a = spot.arc;
          a.t += dt;
          const k = Math.min(1, a.t / a.dur);
          const rawX = a.fx + (a.tx - a.fx) * k;
          const rawZ = a.fz + (a.tz - a.fz) * k;
          const around = slide(rawX, rawZ, 0.36, [...solids, ...spotSolids], woods);
          spot.kx = around.x;
          spot.kz = around.z;
          const base = a.fy + (0 - a.fy) * Math.min(1, k * 1.6);
          spot.ky = base + Math.sin(k * Math.PI) * 1.1;
          if (k >= 1) {
            spot.arc = null;
            spot.ky = 0;
            a.then();
          }
        } else if (spot.state === "out") {
          spot.cheerT -= dt;
          spot.ky = 0;
          if (spot.cheerT > 0) who.setPose("cheer");
          else if (!busy) who.setPose("idle");
        } else {
          // Further from the camera than the cover, every frame. A fixed −z put kids on the
          // near side once the lens moved, so they drew in front of the bush, the tree and the ship.
          const own = spotSolids[spots.indexOf(spot)];
          const body = 0.42;
          const cam = stage.camera.position;
          const dx = spot.x - cam.x;
          const dz = spot.z - cam.z;
          const len = Math.hypot(dx, dz) || 1;
          const ax = dx / len;
          const az = dz / len;
          const along = Math.abs(ax) * own.hx + Math.abs(az) * own.hz;
          // Stay on the camera ray, just past the cover, so the mesh hides the chest.
          // A sideways search put kids beside the bush, where the ray missed the leaves.
          const back = along + 0.72;
          const others = [...solids, ...spotSolids.filter((solid) => solid !== own)];
          const blocked = (px: number, pz: number) => others.some((solid) => overlap(px, pz, body, solid) > 0);
          let placed = { x: spot.x + ax * back, z: spot.z + az * back };
          if (blocked(placed.x, placed.z)) {
            for (const extra of [0.45, 0.9, 1.4, 2]) {
              const cand = { x: spot.x + ax * (back + extra), z: spot.z + az * (back + extra) };
              if (!blocked(cand.x, cand.z)) {
                placed = cand;
                break;
              }
            }
            // Every spot on the ray is taken by another prop: slide out of all of them instead of
            // parking the kid inside a prop.
            if (blocked(placed.x, placed.z)) placed = slide(placed.x, placed.z, body, [...others, own], woods);
          }
          if (!spot.parked) {
            spot.kx = placed.x;
            spot.kz = placed.z;
            spot.parked = true;
          } else {
            const walked = capStep(spot.kx, spot.kz, placed.x, placed.z, 2.6, dt);
            spot.kx = walked.x;
            spot.kz = walked.z;
          }
          spot.ky = 0;
          arrived = Math.hypot(placed.x - spot.kx, placed.z - spot.kz) < 0.2;
          who.setPose(arrived ? (spot.state === "peek" ? "peek" : "hide") : "run");
        }
        who.root.userData.cover = { x: spot.x, z: spot.z };
        who.hiding = arrived && (spot.state === "hidden" || spot.state === "peek") && !spot.arc && stage.camera.position.y > 1.2;
        const showShirt = spot.state === "peek" || spot.state === "out";
        for (const badge of badgesOf(who)) badge.visible = showShirt;
        {
          const out = clearSpot(spot.kx, spot.kz, 0.38, [...solids, ...spotSolids], [{ x, z, r: 0.44 }], woods);
          spot.kx = out.x;
          spot.kz = out.z;
        }
        who.root.position.set(spot.kx, spot.ky, spot.kz);
        who.update(dt, stage.camera);
      }

      // Birds flushed out of empty spots.
      for (let i = flyers.length - 1; i >= 0; i--) {
        const f = flyers[i];
        f.t += dt;
        f.y += (2.5 + f.t * 2) * dt;
        f.px += f.vx * dt;
        f.pz += f.vz * dt;
        f.bird.root.position.set(f.px, f.y, f.pz);
        f.bird.root.rotation.y = Math.atan2(-f.vx, -f.vz);
        flapBird(f.bird, clock, 26);
        if (f.t > 3) {
          f.bird.root.removeFromParent();
          flyers.splice(i, 1);
        }
      }

      // Camera sits behind the alien. A find pulls it toward the kid for a moment.
      if (found && celebrateT > 0) {
        const mx2 = (found.kx + x) / 2;
        const mz2 = (found.kz + z) / 2;
        const spread = Math.hypot(found.kx - x, found.kz - z);
        const px = mx2 * 0.9;
        const py = 2.6;
        const pz = Math.max(found.kz, z) + 5.2 + spread * 0.45;
        stage.aim({ pos: new THREE.Vector3(px, py, pz), look: new THREE.Vector3(mx2, 1.1, mz2 - 0.4), fov: 42 });
        fadeBlockers(px, py, pz);
      } else {
        if (focus) {
          focus.t -= rawDt;
          if (focus.t <= 0) focus = null;
        }
        chase.follow(stage, body, dt, 42, blocked);
        fadeBlockers(stage.camera.position.x, stage.camera.position.y, stage.camera.position.z);
      }
      stage.setBlockers(blocked);
      publishMotion({
        solids: blocked,
        actors: [
          { x, z, r: 0.42 },
          { x: zoey.root.position.x, z: zoey.root.position.z, r: 0.34 },
          ...watchers.map((w) => ({ x: w.x, z: w.z, r: 0.36 })),
          ...spots.filter((spot) => spot.who).map((spot) => ({ x: spot.kx, z: spot.kz, r: 0.36 })),
        ],
      });
      void t;
    },
    probe(): Probe {
      return {
        kind: "hide",
        x,
        y,
        z,
        targets: spots
          .filter((spot) => spot.id && spot.state !== "out")
          .map((spot) => ({ id: spot.id as string, x: spot.x, y: 1, z: spot.z, ...screen(spot.x, 0.9, spot.z) })),
      };
    },
    destroy() {
      clearSpots();
      forest.group.removeFromParent();
      alien.root.removeFromParent();
      zoey.root.removeFromParent();
      for (const f of flyers) f.bird.root.removeFromParent();
    },
  };
}
