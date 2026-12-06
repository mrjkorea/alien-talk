import * as THREE from "three";
import { isCorrectChoice, type Question } from "../curriculum/questions";
import { createActor, KIDS, type Actor, type Who } from "../render/cast";
import { trotZoey } from "../render/companion";
import { confetti, dust } from "../render/fx";
import type { Juice } from "../render/juice";
import { buildGym, buildPlayground, buildStreet } from "../render/places";
import type { Stage } from "../render/stage";
import type { GameId } from "./world";
import { clearSpot, collectBlocks, createChase, createMover, easeFromCamera, holdDepth, publishMotion, separate, slide, steer, type Bounds, type Solid } from "./feel";
import { hideRound } from "./hide";
import { hopRound } from "./hop";

export interface FeelInput {
  left: boolean;
  right: boolean;
  up: boolean;
  down: boolean;
  act: boolean;
  actPressed: boolean;
  leftPressed: boolean;
  rightPressed: boolean;
  stickX: number;
  stickZ: number;
  move: { x: number; z: number } | null;
  pickId: string | null;
}

export interface Probe {
  kind: string;
  x: number;
  y: number;
  z: number;
  targets: { id: string; x: number; y: number; z: number; sx?: number; sy?: number }[];
  called?: string | null;
  row?: number;
  lane?: number;
}

export interface RoundHost {
  stage: Stage;
  juice: Juice;
  question: () => Question;
  busy: () => boolean;
  heat: () => number;
  correct: () => void;
  wrong: (id: string) => void;
  hear: (id: string) => void;
  effect: (name: "step" | "throw" | "catch" | "swoosh" | "hop" | "cheer") => void;
}

export interface Round {
  update(dt: number, input: FeelInput, t: number): void;
  retarget(): void;
  celebrate(): void;
  /**
   * Seconds to leave this round on screen after celebrate(), so a hop home
   * or a reveal can finish. Omit it and the director waits 0.62s, as before.
   */
  celebrateHold?(): number;
  /** True once the course is finished (hopscotch reached home). The director then ends the game. */
  done?(): boolean;
  probe(): Probe;
  destroy(): void;
}

function settle(root: THREE.Object3D, radius: number, solids: Solid[], bounds: Bounds): void {
  const next = slide(root.position.x, root.position.z, radius, solids, bounds);
  root.position.x = next.x;
  root.position.z = next.z;
}

export function createRound(game: GameId, host: RoundHost): Round {
  if (game === "dodgeball") return dodgeball(host);
  if (game === "tag") return tag(host);
  if (game === "simon") return simon(host);
  if (game === "hide") return hideRound(host);
  return hopRound(host);
}

function dodgeball(host: RoundHost): Round {
  const { stage, juice } = host;
  const place = buildGym();
  stage.world.add(place);
  const line = new THREE.Mesh(
    new THREE.PlaneGeometry(12.2, 0.14),
    new THREE.MeshBasicMaterial({ color: 0xf7f7f2 }),
  );
  line.rotation.x = -Math.PI / 2;
  line.position.set(0, 0.025, -1.15);
  stage.world.add(line);
  stage.setSky(0x8ecae6, 0xfff1d0, 0xf6d7a8);
  stage.setFog(0xf6e2c4, 16, 32);
  const alien = createActor("alien");
  let x = 0;
  let y = 0;
  let z = 1.7;
  alien.root.position.set(x, 0, z);
  stage.world.add(alien.root);
  const zoey = createActor("zoey");
  zoey.root.position.set(-4.7, 0, 2.4);
  stage.world.add(zoey.root);
  let vy = 0;
  let goal: { x: number; z: number } | null = null;
  const solids = collectBlocks(place);
  solids.push({ x: 0, z: -1.15, hx: 6.4, hz: 0.16 });
  const body = createMover(0, 1.7);
  const chase = createChase(0, 1.7, 5.1, 2.55);
  const half: Bounds = { minX: -5.7, maxX: 5.7, minZ: -0.9, maxZ: 3.5 };
  const camLane: Bounds = { minX: -2.4, maxX: 2.4, minZ: 2.4, maxZ: 6.4 };
  const throwers: { id: string; who: Actor; x: number; z: number; wind: number; pose: number; follow: number }[] = [];
  const balls: {
    id: string;
    mesh: THREE.Group;
    shadow: THREE.Mesh;
    x: number;
    y: number;
    z: number;
    x0: number;
    y0: number;
    z0: number;
    x1: number;
    z1: number;
    t: number;
    dur: number;
    held: boolean;
    kid: (typeof throwers)[number] | null;
  }[] = [];
  let gap = 1.3;
  let cursor = 0;

  function layout(): void {
    for (const kid of throwers) kid.who.root.removeFromParent();
    throwers.length = 0;
    const q = host.question();
    // Always four throwers (Amy, Ben, Mia, Sam). With fewer choices, the letters repeat.
    const n = Math.max(4, q.choices.length);
    const lineup = Array.from({ length: n }, (_, i) => q.choices[i % q.choices.length]);
    lineup.forEach((choice, i) => {
      const who = createActor(KIDS[i % KIDS.length]);
      // Keep a gap at x=0 so the chase camera does not stack the middle thrower on the alien.
      const kx = n <= 1 ? 1.35 : -3.3 + (i * 4.7) / (n - 1);
      const kz = -2.7;
      who.setBadge(choice.label);
      who.root.position.set(kx, 0, kz);
      who.root.userData.pick = choice.id;
      stage.world.add(who.root);
      throwers.push({ id: choice.id, who, x: kx, z: kz, wind: 0, pose: 0, follow: 0 });
    });
  }

  const hand = new THREE.Vector3();

  const BALL_COLOR: Record<string, number> = {
    amy: 0xd32626,
    ben: 0x2f6fe0,
    mia: 0xf0c424,
    sam: 0xe07020,
    alien: 0x2f6fe0,
  };
  /** Ready, windup and stride paint the ball in the hand. Release is the painted ball leaving. */
  const THROW_SECS = 1.45;

  function holdBall(kid: (typeof throwers)[number]): void {
    if (balls.some((ball) => ball.kid === kid)) return;
    const group = new THREE.Group();
    group.visible = false;
    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.11, 20, 16),
      new THREE.MeshStandardMaterial({ color: BALL_COLOR[kid.who.who] || 0xd32626, roughness: 0.48 }),
    );
    const band = new THREE.Mesh(
      new THREE.TorusGeometry(0.112, 0.018, 8, 20),
      new THREE.MeshStandardMaterial({ color: 0xfff6ee, roughness: 0.4 }),
    );
    band.rotation.y = Math.PI / 2;
    group.add(sphere, band);
    group.userData.pick = kid.id;
    const shadow = new THREE.Mesh(
      new THREE.CircleGeometry(0.16, 16),
      new THREE.MeshBasicMaterial({ color: 0x1b2830, transparent: true, opacity: 0.28 }),
    );
    shadow.rotation.x = -Math.PI / 2;
    shadow.visible = false;
    stage.world.add(group, shadow);
    kid.who.hand(hand);
    balls.push({
      id: kid.id,
      mesh: group,
      shadow,
      x: hand.x,
      y: hand.y,
      z: hand.z,
      x0: hand.x,
      y0: hand.y,
      z0: hand.z,
      x1: hand.x,
      z1: hand.z,
      t: 0,
      dur: 1.12,
      held: true,
      kid,
    });
  }

  function releaseBall(ball: (typeof balls)[number]): void {
    const kid = ball.kid;
    const side = kid && kid.x >= 0 ? 1 : -1;
    ball.held = false;
    ball.t = 0;
    ball.x0 = ball.x;
    ball.y0 = ball.y;
    ball.z0 = ball.z;
    ball.x1 = THREE.MathUtils.clamp(x + side * 0.75, half.minX + 0.6, half.maxX - 0.6);
    ball.z1 = THREE.MathUtils.clamp(z + 0.35, half.minZ + 0.45, half.maxZ - 0.35);
    host.effect("throw");
    host.effect("swoosh");
  }

  function take(ball: (typeof balls)[number], caught: boolean): void {
    ball.mesh.removeFromParent();
    ball.shadow.removeFromParent();
    balls.splice(balls.indexOf(ball), 1);
      if (caught && isCorrectChoice(host.question(), ball.id)) {
      confetti(stage.fx, ball.x, ball.y, ball.z, 8);
      stage.kick(0.4);
      stage.punch();
      host.effect("catch");
      host.effect("cheer");
      alien.setPose("catch");
      alien.kick(-0.16);
      host.correct();
    } else {
      host.effect("catch");
      alien.kick(-0.12);
      host.wrong(ball.id);
    }
  }

  return {
    retarget() {
      for (const ball of balls) {
        ball.mesh.removeFromParent();
        ball.shadow.removeFromParent();
      }
      balls.length = 0;
      layout();
      gap = 0.35;
      cursor = 0;
    },
    celebrate() {
      alien.setPose("cheer");
      alien.kick(0.2);
      for (const kid of throwers) kid.who.setPose("cheer");
    },
    update(dt, input) {
      if (input.pickId) {
        const ball = balls.find((item) => item.id === input.pickId);
        if (ball) goal = { x: ball.x, z: Math.max(half.minZ + 0.15, Math.min(half.maxZ - 0.2, z)) };
      }
      const crowd = throwers.map((kid) => ({ x: kid.x, z: kid.z, hx: 0.42, hz: 0.36 }));
      const stepped = steer(body, dt, input, goal, chase.yaw, 6.6, 0.46, [...solids, ...crowd], half);
      goal = stepped.goal;
      x = body.x;
      z = body.z;
      const grounded = y <= 0.001;
      if (input.actPressed && grounded) {
        vy = 6.4;
        alien.setPose("jump");
        host.effect("hop");
        host.effect("swoosh");
      }
      vy -= 16 * dt;
      y += vy * dt;
      if (y <= 0) {
        if (!grounded) {
          juice.land();
          dust(stage.fx, x, 0.1, z, 8);
          alien.kick(-0.16);
        }
        y = 0;
        vy = 0;
      }
      if (y > 0.04) alien.setPose("jump");
      else if (stepped.moving) alien.setPose("run");
      else if (!host.busy()) alien.setPose("idle");
      alien.root.position.set(x, y, z);
      alien.update(dt, stage.camera);
      trotZoey(zoey, x, z, dt, performance.now() / 1000, -1, -0.55);
      const dog = separate(zoey.root.position.x, zoey.root.position.z, 0.4, [
        { x, z, r: 0.55 },
        ...throwers.map((kid) => ({ x: kid.x, z: kid.z, r: 0.46 })),
      ]);
      zoey.root.position.x = dog.x;
      zoey.root.position.z = dog.z;
      settle(zoey.root, 0.4, solids, { minX: -5.9, maxX: 5.9, minZ: -0.7, maxZ: 3.6 });
      const dogHeld = easeFromCamera(zoey.root.position.x, zoey.root.position.z, stage.camera, 3.2, 0.7, {
        solids,
        radius: 0.4,
        others: [{ x, z, r: 0.55 }, ...throwers.map((kid) => ({ x: kid.x, z: kid.z, r: 0.46 }))],
      });
      zoey.root.position.set(dogHeld.x, 0, dogHeld.z);
      zoey.update(dt, stage.camera);

      for (const kid of throwers) {
        const off = easeFromCamera(kid.x, kid.z, stage.camera, 3.6, 0.55, {
          solids,
          radius: 0.4,
          others: [{ x, z, r: 0.5 }, ...throwers.filter((other) => other !== kid).map((other) => ({ x: other.x, z: other.z, r: 0.46 }))],
        });
        kid.x = off.x;
        kid.z = off.z;
        kid.who.root.position.set(kid.x, 0, kid.z);
        kid.who.face(x, z);
        const mine = balls.some((ball) => ball.kid === kid && ball.held);
        if (kid.wind > 0 || mine || kid.follow > 0) {
          if (kid.wind > 0) {
            kid.wind -= dt;
            if (kid.wind <= 0) kid.follow = 0.62;
          } else if (kid.follow > 0) kid.follow -= dt;
          // Wind-up fills the first half. After the ball leaves, hold the follow-through.
          const phase = kid.wind > 0 ? 1 - Math.max(0, kid.wind) / THROW_SECS : 0.92;
          if (kid.wind > 0 || mine) holdBall(kid);
          kid.who.setThrow(Math.max(0, Math.min(1, phase)));
        } else kid.who.setPose("idle");
      }
      gap -= dt;
      if (gap <= 0 && balls.length < 2 && throwers.length) {
        const kid = throwers[cursor % throwers.length];
        cursor += 1;
        if (kid.wind <= 0 && kid.follow <= 0 && kid.pose <= 0) kid.wind = THROW_SECS;
        gap = 2.6;
      }
      for (const kid of throwers) kid.who.update(dt, stage.camera);

      for (let i = balls.length - 1; i >= 0; i--) {
        const ball = balls[i];
        if (ball.held && ball.kid) {
          ball.kid.who.hand(hand);
          ball.x = hand.x;
          ball.y = hand.y;
          ball.z = hand.z;
          ball.mesh.position.set(hand.x, hand.y, hand.z);
          ball.mesh.visible = true;
          if (ball.kid.who.anim === "throw_follow") {
            ball.shadow.visible = true;
            releaseBall(ball);
            continue;
          }
          ball.shadow.visible = false;
          continue;
        }
        ball.t += dt / ball.dur;
        if (ball.t >= 1) {
          ball.mesh.removeFromParent();
          ball.shadow.removeFromParent();
          balls.splice(i, 1);
          continue;
        }
        const u = ball.t;
        ball.x = ball.x0 + (ball.x1 - ball.x0) * u;
        ball.z = ball.z0 + (ball.z1 - ball.z0) * u;
        const peak = Math.max(ball.y0 + 0.35, 1.55);
        ball.y = ball.y0 + Math.sin(u * Math.PI) * (peak - ball.y0);
        ball.mesh.position.set(ball.x, ball.y, ball.z);
        ball.mesh.rotation.x += dt * 4;
        ball.shadow.position.set(ball.x, 0.03, ball.z);
        const lift = 1 - Math.min(1, ball.y / 3.2);
        ball.shadow.scale.setScalar(0.55 + lift * 0.7);
        (ball.shadow.material as THREE.MeshBasicMaterial).opacity = 0.12 + lift * 0.22;
        const close = u > 0.58 && Math.hypot(ball.x - x, ball.z - z) < 0.72 && ball.y < 1.9 && ball.y > 0.4;
        if (!host.busy() && close) {
          take(ball, true);
          break;
        }
      }
      chase.follow(stage, body, dt, 40, solids, camLane);
      stage.setBlockers(solids);
      publishMotion({
        solids,
        actors: [
          { x, z, r: 0.42 },
          { x: zoey.root.position.x, z: zoey.root.position.z, r: 0.34 },
          ...throwers.map((kid) => ({ x: kid.x, z: kid.z, r: 0.38 })),
        ],
      });
    },
    probe() {
      return { kind: "dodgeball", x, y, z, targets: balls.map((ball) => ({ id: ball.id, x: ball.x, y: ball.y, z: ball.z })) };
    },
    destroy() {
      place.removeFromParent();
      line.removeFromParent();
      alien.root.removeFromParent();
      zoey.root.removeFromParent();
      for (const kid of throwers) kid.who.root.removeFromParent();
      for (const ball of balls) {
        ball.mesh.removeFromParent();
        ball.shadow.removeFromParent();
      }
    },
  };
}

function tag(host: RoundHost): Round {
  const { stage, juice } = host;
  const place = buildPlayground();
  stage.world.add(place);
  stage.setSky(0x3aa0ff, 0xb7e4ff, 0xfff6d8);
  stage.setFog(0xd4f0ff, 18, 36);
  const alien = createActor("alien");
  let x = 0;
  let z = 2.2;
  let goal: { x: number; z: number } | null = null;
  const solids = collectBlocks(place);
  const body = createMover(0, 2.2);
  const chase = createChase(0, 2.2, 8.2, 3.85);
  const yard: Bounds = { minX: -6.2, maxX: 6.9, minZ: -8.0, maxZ: 1.8 };
  // Pocket is on the camera ray through the bush, just past the leaves. flank is the way around.
  const covers = [
    { x: -4.9, z: -3.7, bushX: -4.5, bushZ: -1.7 },
    { x: 3.7, z: -6.6, bushX: 3.3, bushZ: -4.6 },
    { x: -5.5, z: -7.4, bushX: -5.1, bushZ: -5.5 },
    { x: 5.6, z: -2.5, bushX: 5.2, bushZ: -0.4 },
  ];
  stage.world.add(alien.root);
  const zoey = createActor("zoey");
  zoey.root.position.set(-2.85, 0, 0.15);
  stage.world.add(zoey.root);
  const kids: {
    id: string;
    who: Actor;
    x: number;
    z: number;
    phase: number;
    dodge: number;
    bench: boolean;
    mode: "roam" | "flee" | "hide" | "peek";
    tx: number;
    tz: number;
    wait: number;
    vx: number;
    vz: number;
    hop: number;
    around: boolean;
  }[] = [];

  function layout(): void {
    for (const kid of kids) kid.who.root.removeFromParent();
    kids.length = 0;
    const q = host.question();
    const choices = q.choices;
    const slots = [
      [-1.3, 0.55],
      [1.45, 0.25],
      [-2.5, -0.35],
      [2.35, -0.55],
    ];
    choices.forEach((choice, i) => {
      const who = createActor(KIDS[i % KIDS.length]);
      who.setBadge(choice.label);
      who.root.userData.pick = choice.id;
      const slot = slots[i % slots.length];
      const kx = slot[0];
      const kz = slot[1];
      who.root.position.set(kx, 0, kz);
      stage.world.add(who.root);
      kids.push({
        id: choice.id,
        who,
        x: kx,
        z: kz,
        phase: i * 1.7,
        dodge: 0,
        bench: false,
        mode: "roam",
        tx: kx,
        tz: kz - 1.5,
        wait: 0.4 + i * 0.2,
        vx: 0,
        vz: 0,
        hop: 0,
        around: false,
      });
    });
    KIDS.slice(choices.length).forEach((name, i) => {
      const who = createActor(name);
      const side = i % 2 === 0 ? -1 : 1;
      const kx = side * 2.15;
      const kz = -2.35;
      who.setPose("idle");
      who.root.position.set(kx, 0, kz);
      stage.world.add(who.root);
      kids.push({ id: "", who, x: kx, z: kz, phase: 0, dodge: 0, bench: true, mode: "roam", tx: kx, tz: kz, wait: 0, vx: 0, vz: 0, hop: 0, around: false });
    });
  }

  function tagKid(kid: (typeof kids)[number]): void {
    if (!kid.id) return;
    kid.who.setPose("cheer");
    kid.who.kick(0.2);
    kid.hop = 0.22;
    dust(stage.fx, kid.x, 0.2, kid.z, 6);
    stage.kick(0.35);
    stage.punch();
    host.effect("cheer");
    alien.setPose("catch");
    if (isCorrectChoice(host.question(), kid.id)) host.correct();
    else host.wrong(kid.id);
  }

  function pickRoam(kid: (typeof kids)[number]): void {
    kid.mode = "roam";
    kid.around = false;
    kid.tx = (Math.random() * 2 - 1) * 4.4;
    kid.tz = -0.6 - Math.random() * 6.4;
    kid.wait = 0.5 + Math.random() * 1.2;
  }

  return {
    retarget() {
      layout();
    },
    celebrate() {
      alien.setPose("cheer");
    },
    update(dt, input, t) {
      for (const kid of kids) {
        const home = covers[kids.indexOf(kid) % covers.length];
        const dx = kid.x - x;
        const dz = kid.z - z;
        const dist = Math.hypot(dx, dz) || 0.001;
        if ((kid.mode === "hide" || kid.mode === "peek") && dist < 1.7) kid.mode = "flee";
        else if (kid.mode !== "hide" && kid.mode !== "peek" && dist < 8) kid.mode = "flee";
        if (kid.mode === "flee") {
          kid.tx = home.x;
          kid.tz = home.z;
          if (Math.hypot(kid.x - home.x, kid.z - home.z) < 0.55 && dist > 1.8) {
            kid.mode = "hide";
            kid.wait = 3.2;
          }
        }
        if (kid.mode === "roam" && Math.hypot(kid.tx - kid.x, kid.tz - kid.z) < 0.45) {
          kid.wait -= dt;
          if (kid.wait <= 0) {
            if (Math.random() < 0.45) {
              const cover = covers[Math.floor(Math.random() * covers.length)];
              kid.mode = "hide";
              kid.tx = cover.x;
              kid.tz = cover.z;
              kid.wait = 0.8 + Math.random() * 1.1;
            } else pickRoam(kid);
          }
        }
        if (kid.mode === "hide" && Math.hypot(kid.tx - kid.x, kid.tz - kid.z) < 0.7) {
          kid.wait -= dt;
          if (kid.wait <= 0) {
            kid.mode = "peek";
            kid.wait = 0.7;
            kid.tx = kid.x + (kid.x >= x ? 0.7 : -0.7);
            kid.tz = kid.z + 0.35;
          }
        }
        if (kid.mode === "peek") {
          kid.wait -= dt;
          if (kid.wait <= 0) pickRoam(kid);
        }
        let wx = 0;
        let wz = 0;
        const pace = dist < 1.6 ? 4.6 : kid.mode === "flee" || kid.mode === "hide" ? 4.4 : 3.2;
        if (kid.mode === "flee" || kid.mode === "hide") {
          const lane = ((kids.indexOf(kid) % 3) - 1) * 0.65;
          const side = Math.sign(kid.x - home.bushX) || (home.bushX < 0 ? -1 : 1);
          const flankX = home.bushX + side * 2.55 + lane * 0.35;
          const beside = Math.hypot(kid.x - flankX, kid.z - home.bushZ) < 0.9;
          if (beside || kid.z < home.bushZ - 1.5) kid.around = true;
          const goalX = kid.around ? home.x + lane : flankX;
          const goalZ = kid.around ? home.z : home.bushZ;
          const tx = goalX - kid.x;
          const tz = goalZ - kid.z;
          const td = Math.hypot(tx, tz) || 1;
          const homeD = Math.hypot(kid.x - home.x, kid.z - home.z);
          if (kid.mode === "hide" && homeD < 0.42) {
            wx = 0;
            wz = 0;
          } else {
            wx = tx / td + (dx / dist) * 0.25;
            wz = tz / td + (dz / dist) * 0.25;
          }
        } else {
          const tx = kid.tx - kid.x;
          const tz = kid.tz - kid.z;
          const td = Math.hypot(tx, tz) || 1;
          if (td > 0.3) {
            wx = tx / td;
            wz = tz / td;
          }
        }
        for (const other of kids) {
          if (other === kid) continue;
          const ox = kid.x - other.x;
          const oz = kid.z - other.z;
          const od = Math.hypot(ox, oz) || 0.001;
          if (od < 0.85) {
            wx += (ox / od) * 0.8;
            wz += (oz / od) * 0.8;
          }
        }
        const wish = Math.hypot(wx, wz);
        const rate = 1 - Math.exp(-dt * 6);
        kid.vx += ((wish > 0.05 ? (wx / wish) * pace : 0) - kid.vx) * rate;
        kid.vz += ((wish > 0.05 ? (wz / wish) * pace : 0) - kid.vz) * rate;
        const pushed = separate(kid.x + kid.vx * dt, kid.z + kid.vz * dt, 0.46, [
          { x, z, r: 0.62 },
          { x: zoey.root.position.x, z: zoey.root.position.z, r: 0.5 },
          ...kids.filter((other) => other !== kid).map((other) => ({ x: other.x, z: other.z, r: 0.52 })),
        ]);
        const slid = slide(pushed.x, pushed.z, 0.38, solids, yard);
        const heldOff = easeFromCamera(slid.x, slid.z, stage.camera, 3.4, 0.7, {
          solids,
          radius: 0.4,
          others: [
            { x, z, r: 0.62 },
            { x: zoey.root.position.x, z: zoey.root.position.z, r: 0.5 },
            ...kids.filter((other) => other !== kid).map((other) => ({ x: other.x, z: other.z, r: 0.52 })),
          ],
        });
        const kidSpot = clearSpot(heldOff.x, heldOff.z, 0.38, solids, [
          { x, z, r: 0.44 },
          { x: zoey.root.position.x, z: zoey.root.position.z, r: 0.38 },
          ...kids.filter((other) => other !== kid).map((other) => ({ x: other.x, z: other.z, r: 0.4 })),
        ], yard);
        kid.x = kidSpot.x;
        kid.z = kidSpot.z;
        kid.dodge = Math.max(0, kid.dodge - dt);
        kid.hop = Math.max(0, kid.hop - dt);
        kid.who.root.position.set(kid.x, 0, kid.z);
        const tucked = kid.mode === "hide" && Math.hypot(kid.x - home.x, kid.z - home.z) < 0.55 && kid.z < home.bushZ - 0.9;
        kid.who.hiding = tucked;
        kid.who.root.userData.cover = { x: home.bushX, z: home.bushZ };
        kid.who.setPose(kid.hop > 0.05 ? "cheer" : tucked ? "hide" : wish > 0.15 ? "run" : "idle");
        kid.who.update(dt, stage.camera);
      }
      if (input.pickId) {
        const kid = kids.find((item) => item.id === input.pickId);
        if (kid) goal = { x: kid.x, z: kid.z };
      }
      const crowd = kids.map((kid) => ({ x: kid.x, z: kid.z, hx: 0.48, hz: 0.48 }));
      const stepped = steer(body, dt, input, goal, chase.yaw, 6.6, 0.48, [...solids, ...crowd], yard);
      goal = stepped.goal;
      const apart = separate(body.x, body.z, 0.5, kids.map((kid) => ({ x: kid.x, z: kid.z, r: 0.55 })));
      const held = slide(apart.x, apart.z, 0.42, [...solids, ...crowd], yard);
      body.x = held.x;
      body.z = held.z;
      x = body.x;
      z = body.z;
      alien.root.position.set(x, 0, z);
      alien.setPose(stepped.moving ? "run" : "idle");
      alien.update(dt, stage.camera);
      trotZoey(zoey, x, z, dt, t, x < -2.2 ? 1 : -1);
      const dog = separate(zoey.root.position.x, zoey.root.position.z, 0.42, [
        { x, z, r: 0.72 },
        ...kids.map((kid) => ({ x: kid.x, z: kid.z, r: 0.5 })),
      ]);
      zoey.root.position.x = dog.x;
      zoey.root.position.z = dog.z;
      settle(zoey.root, 0.4, solids, yard);
      const room = separate(zoey.root.position.x, zoey.root.position.z, 0.42, [{ x, z, r: 0.72 }]);
      const parked = slide(room.x, room.z, 0.4, solids, yard);
      const dogOff = easeFromCamera(parked.x, parked.z, stage.camera, 3.2, 0.7, {
        solids,
        radius: 0.4,
        others: [{ x, z, r: 0.72 }, ...kids.map((kid) => ({ x: kid.x, z: kid.z, r: 0.5 }))],
      });
      const dogClear = separate(dogOff.x, dogOff.z, 0.42, [
        { x, z, r: 0.72 },
        ...kids.map((kid) => ({ x: kid.x, z: kid.z, r: 0.48 })),
      ]);
      // Last word goes to the props: pushing Zoey off people must never leave her inside a prop.
      const dogFinal = clearSpot(dogClear.x, dogClear.z, 0.36, solids, [
        { x, z, r: 0.44 },
        ...kids.map((kid) => ({ x: kid.x, z: kid.z, r: 0.4 })),
      ], yard);
      zoey.root.position.set(dogFinal.x, 0, dogFinal.z);
      zoey.update(dt, stage.camera);
      if (!host.busy()) {
        for (const kid of kids) {
          if (kid.id && Math.hypot(kid.x - x, kid.z - z) < 1.05) {
            tagKid(kid);
            break;
          }
        }
      }
      chase.follow(stage, body, dt, 40, solids);
      stage.setBlockers(solids);
      publishMotion({
        solids,
        actors: [
          { x, z, r: 0.42 },
          { x: zoey.root.position.x, z: zoey.root.position.z, r: 0.34 },
          ...kids.map((kid) => ({ x: kid.x, z: kid.z, r: 0.38 })),
        ],
      });
    },
    probe() {
      return { kind: "tag", x, y: 0, z, targets: kids.map((kid) => ({ id: kid.id, x: kid.x, y: 1, z: kid.z })) };
    },
    destroy() {
      place.removeFromParent();
      alien.root.removeFromParent();
      zoey.root.removeFromParent();
      for (const kid of kids) kid.who.root.removeFromParent();
    },
  };
}

function simon(host: RoundHost): Round {
  const { stage, juice } = host;
  const place = buildStreet();
  stage.world.add(place);
  stage.setSky(0xffb38a, 0xffe1b5, 0x8ecae6);
  stage.setFog(0xffe1c4, 28, 72);
  const alien = createActor("alien");
  let x = 0;
  let z = 1.2;
  let goal: { x: number; z: number } | null = null;
  const solids = collectBlocks(place);
  const body = createMover(0, 1.2);
  const chase = createChase(0, 1.2, 6.4, 3.15);
  const street: Bounds = { minX: -3.35, maxX: 3.35, minZ: -20, maxZ: 2.6 };
  const camLane: Bounds = { minX: -1.15, maxX: 1.15, minZ: -12, maxZ: 4.2 };
  stage.world.add(alien.root);
  const zoey = createActor("zoey");
  zoey.root.position.set(-1.75, 0, 0.35);
  stage.world.add(zoey.root);
  const caller = createActor("sam");
  caller.root.position.set(2.15, 0, -1.0);
  stage.world.add(caller.root);
  const crowd = [createActor("amy"), createActor("ben"), createActor("mia")];
  // Kept ahead of the alien. The chase camera used to drive past kids who stood still.
  const posts = [
    { kid: caller, ox: 2.15, oz: -2.2 },
    { kid: crowd[0], ox: -2.15, oz: -1.3 },
    { kid: crowd[1], ox: -2.25, oz: -3.0 },
    { kid: crowd[2], ox: 2.25, oz: -4.1 },
  ];
  crowd[0].root.position.set(-2.15, 0, -0.1);
  crowd[1].root.position.set(-2.25, 0, -1.8);
  crowd[2].root.position.set(2.25, 0, -2.9);
  for (const kid of crowd) stage.world.add(kid.root);
  const shirts = [caller, ...crowd];
  let wait = 0.7;
  let windowLeft = 0;
  let called: string | null = null;
  let moved = false;
  let ox = x;
  let oz = z;

  function resolve(): void {
    const q = host.question();
    const id = called || q.target;
    const match = isCorrectChoice(q, id);
    const stepped = moved || Math.hypot(x - ox, z - oz) > 0.35;
    called = null;
    windowLeft = 0;
    wait = Math.max(0.7, 1.15 - host.heat() * 0.08);
    caller.setPose("idle");
    caller.setBadge(null);
    if (match && stepped) {
      stage.punch();
      host.correct();
    } else if (!match && !stepped) {
      juice.tap();
      alien.setPose("cheer");
      host.correct();
    } else host.wrong(id);
  }

  return {
    retarget() {
      wait = 0.55;
      windowLeft = 0;
      called = null;
      // Simon: only the caller shows a letter, and only the one just called.
      shirts.forEach((kid) => kid.setBadge(null));
    },
    celebrate() {
      alien.setPose("cheer");
    },
    update(dt, input) {
      const beforeX = x;
      const beforeZ = z;
      const people = [caller, ...crowd].map((kid) => ({ x: kid.root.position.x, z: kid.root.position.z, hx: 0.62, hz: 0.52 }));
      const stepped = steer(body, dt, input, goal, chase.yaw, 5.6, 0.5, [...solids, ...people], street);
      goal = stepped.goal;
      const apart = separate(body.x, body.z, 0.55, [caller, ...crowd].map((kid) => ({ x: kid.root.position.x, z: kid.root.position.z, r: 0.62 })));
      const held = slide(apart.x, apart.z, 0.5, [...solids, ...people], street);
      body.x = held.x;
      body.z = held.z;
      x = body.x;
      z = body.z;
      const stepping = stepped.moving || Math.hypot(x - beforeX, z - beforeZ) > 0.01;
      alien.root.position.set(x, 0, z);
      alien.setPose(stepping ? "run" : called ? "talk" : "idle");
      alien.update(dt, stage.camera);
      trotZoey(zoey, x, z, dt, performance.now() / 1000, x < -1.4 ? 1 : -1, -0.75);
      const dog = separate(zoey.root.position.x, zoey.root.position.z, 0.42, [
        { x, z, r: 0.62 },
        ...[caller, ...crowd].map((kid) => ({ x: kid.root.position.x, z: kid.root.position.z, r: 0.58 })),
      ]);
      zoey.root.position.x = dog.x;
      zoey.root.position.z = dog.z;
      settle(zoey.root, 0.42, [...solids, ...people], street);
      const clear = separate(zoey.root.position.x, zoey.root.position.z, 0.42, [{ x, z, r: 0.62 }]);
      const dogOff = easeFromCamera(clear.x, clear.z, stage.camera, 3.2, 0.7, {
        solids,
        radius: 0.4,
        others: [{ x, z, r: 0.62 }, ...posts.map((post) => ({ x: post.kid.root.position.x, z: post.kid.root.position.z, r: 0.5 }))],
      });
      const dogDepth = holdDepth(dogOff.x, dogOff.z, x, z, stage.camera, 0.35);
      zoey.root.position.set(dogDepth.x, 0, dogDepth.z);
      zoey.update(dt, stage.camera);
      for (const post of posts) {
        const tx = Math.max(-2.7, Math.min(2.7, x + post.ox));
        const tz = Math.max(-18, Math.min(2.2, z + post.oz));
        const dx = tx - post.kid.root.position.x;
        const dz = tz - post.kid.root.position.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 0.08) {
          const pace = dist > 1.4 ? 3.4 : 2.2;
          // A step bigger than a shoulder used to swap two kids in a single frame.
          const step = Math.min(dist, pace * dt, 0.22);
          post.kid.root.position.x += (dx / dist) * step;
          post.kid.root.position.z += (dz / dist) * step;
          post.kid.setPose("run");
        } else {
          const shown = (["hands_up", "touch_head", "clap", "wave"] as const)[Math.floor(performance.now() / 1100) % 4];
          post.kid.setPose(post.kid === caller && called ? shown : "idle");
        }
        const apart = separate(
          post.kid.root.position.x,
          post.kid.root.position.z,
          0.46,
          posts.filter((other) => other !== post).map((other) => ({ x: other.kid.root.position.x, z: other.kid.root.position.z, r: 0.5 })),
        );
        const heldOff = easeFromCamera(apart.x, apart.z, stage.camera, 3.4, 0.7, {
          solids,
          radius: 0.4,
          others: [
            { x, z, r: 0.55 },
            { x: zoey.root.position.x, z: zoey.root.position.z, r: 0.42 },
            ...posts.filter((other) => other !== post).map((other) => ({ x: other.kid.root.position.x, z: other.kid.root.position.z, r: 0.5 })),
          ],
        });
        const depth = holdDepth(heldOff.x, heldOff.z, x, z, stage.camera, 0.35);
        const parked = slide(depth.x, depth.z, 0.4, solids, street);
        post.kid.root.position.set(parked.x, 0, parked.z);
        post.kid.update(dt, stage.camera);
      }
      chase.follow(stage, body, dt, 42, solids, camLane);
      stage.setBlockers(solids);
      publishMotion({
        solids,
        actors: [
          { x, z, r: 0.42 },
          { x: zoey.root.position.x, z: zoey.root.position.z, r: 0.34 },
          ...[caller, ...crowd].map((kid) => ({ x: kid.root.position.x, z: kid.root.position.z, r: 0.36 })),
        ],
      });
      if (host.busy()) return;
      if (windowLeft > 0) {
        if (Math.hypot(x - ox, z - oz) > 0.35) moved = true;
        windowLeft -= dt;
        if (windowLeft <= 0) resolve();
      } else {
        wait -= dt;
        if (wait <= 0) {
          const q = host.question();
          const roll = Math.random();
          const choice = roll < 0.62 ? q.choices.find((item) => isCorrectChoice(q, item.id)) || q.choices[0] : q.choices[Math.floor(Math.random() * q.choices.length)];
          called = choice.id;
          caller.setPose("talk");
          // The caller holds up the letter just called, so the child can see what was said.
          caller.setBadge(choice.label);
          moved = false;
          ox = x;
          oz = z;
          windowLeft = Math.max(2.05, 2.7 - host.heat() * 0.12);
          host.hear(choice.assetId);
        }
      }
    },
    probe() {
      return { kind: "simon", x, y: 0, z, called, targets: called ? [{ id: called, x, y: 1, z }] : [] };
    },
    destroy() {
      place.removeFromParent();
      alien.root.removeFromParent();
      zoey.root.removeFromParent();
      caller.root.removeFromParent();
      for (const kid of crowd) kid.root.removeFromParent();
    },
  };
}
