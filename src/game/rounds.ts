import * as THREE from "three";
import { choiceLabel, isCorrectChoice, type Question } from "../curriculum/questions";
import { createActor, KIDS, makeBadge, type Actor, type Who } from "../render/cast";
import { trotZoey } from "../render/companion";
import { confetti, dust } from "../render/fx";
import type { Juice } from "../render/juice";
import { buildGym, buildPlayground, buildStreet } from "../render/places";
import type { Stage } from "../render/stage";
import type { GameId } from "./world";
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
  probe(): Probe;
  destroy(): void;
}

const aim = new THREE.Vector3();
const look = new THREE.Vector3();

function cam(stage: Stage, px: number, py: number, pz: number, lx: number, ly: number, lz: number, fov = 44): void {
  aim.set(px, py, pz);
  look.set(lx, ly, lz);
  stage.aim({ pos: aim, look, fov });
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
  stage.setSky(0x8ecae6, 0xfff1d0, 0xf6d7a8);
  stage.setFog(0xf6e2c4, 16, 32);
  const alien = createActor("alien");
  alien.root.position.set(0, 0, 0.4);
  stage.world.add(alien.root);
  const zoey = createActor("zoey");
  zoey.root.position.set(-2.15, 0, 0.2);
  stage.world.add(zoey.root);
  const fans = [
    createActor("amy"),
    createActor("mia"),
    createActor("ben"),
    createActor("sam"),
  ];
  fans[0].root.position.set(-3.45, 0.34, 0.12);
  fans[1].root.position.set(-3.2, 0.7, -1.15);
  fans[2].root.position.set(3.45, 0.34, 0.12);
  fans[3].root.position.set(3.2, 0.7, -1.15);
  for (const fan of fans) {
    fan.setPose("cheer");
    stage.world.add(fan.root);
  }
  let x = 0;
  let y = 0;
  let z = 0.4;
  let vy = 0;
  let vx = 0;
  let vz = 0;
  let goal: { x: number; z: number } | null = null;
  const balls: { id: string; mesh: THREE.Group; x: number; y: number; z: number; vy: number; speed: number }[] = [];
  let spawn = 0.2;
  let primed = false;

  function launch(id: string, high: boolean, atX?: number, atZ?: number): void {
    const group = new THREE.Group();
    const spin = new THREE.Group();
    const sphere = new THREE.Mesh(
      new THREE.SphereGeometry(0.34, 16, 12),
      new THREE.MeshStandardMaterial({ color: id === host.question().target ? 0xffd166 : 0xf07167, roughness: 0.45 }),
    );
    spin.add(sphere);
    group.add(spin);
    const badge = makeBadge(choiceLabel(host.question(), id), 1.05);
    badge.position.set(0, 0, 0.4);
    group.add(badge);
    group.userData.pick = id;
    const bx = atX ?? (Math.random() - 0.5) * 5.2;
    const bz = atZ ?? -8;
    const by = high ? 2.15 : 1.45;
    group.position.set(bx, by, bz);
    stage.world.add(group);
    balls.push({ id, mesh: group, x: bx, y: by, z: bz, vy: high ? 0.35 : 0.2, speed: 4.4 + host.heat() * 1.15 });
  }

  function catchBall(ball: (typeof balls)[number]): void {
    const q = host.question();
    confetti(stage.fx, ball.x, ball.y, ball.z, 26);
    stage.kick(0.55);
    stage.punch();
    juice.whoosh();
    alien.setPose("catch");
    alien.kick(-0.18);
    ball.mesh.removeFromParent();
    balls.splice(balls.indexOf(ball), 1);
    if (isCorrectChoice(q, ball.id)) host.correct();
    else host.wrong(ball.id);
  }

  return {
    retarget() {
      for (const ball of balls) ball.mesh.removeFromParent();
      balls.length = 0;
      primed = false;
      spawn = 0.15;
    },
    celebrate() {
      alien.setPose("cheer");
      alien.kick(0.2);
    },
    update(dt, input) {
      const speed = 7.2;
      let wishX = 0;
      let wishZ = 0;
      if (input.left) wishX -= 1;
      if (input.right) wishX += 1;
      if (input.up) wishZ -= 1;
      if (input.down) wishZ += 1;
      if (input.move) goal = { x: input.move.x, z: input.move.z };
      if (input.pickId) {
        const ball = balls.find((item) => item.id === input.pickId);
        if (ball && Math.hypot(ball.x - x, ball.z - z) > 1.6 && ball.z <= -3.2) goal = { x: ball.x, z: ball.z + 0.6 };
      }
      if (input.left || input.right || input.up || input.down) goal = null;
      if (goal) {
        wishX = goal.x - x;
        wishZ = goal.z - z;
        if (Math.hypot(wishX, wishZ) < 0.12) goal = null;
      }
      const mag = Math.hypot(wishX, wishZ);
      const tx = mag > 0.001 ? (wishX / mag) * speed : 0;
      const tz = mag > 0.001 ? (wishZ / mag) * speed : 0;
      const blend = Math.min(1, dt * 8);
      vx += (tx - vx) * blend;
      vz += (tz - vz) * blend;
      x = Math.max(-6.6, Math.min(6.6, x + vx * dt));
      z = Math.max(-6.8, Math.min(2.6, z + vz * dt));
      const grounded = y <= 0.001;
      if (input.actPressed && grounded) {
        vy = 7.2;
        alien.setPose("jump");
        juice.whoosh();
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
      const moving = Math.hypot(vx, vz) > 0.45;
      if (y > 0.15) alien.setPose("jump");
      else if (!host.busy()) alien.setPose(moving ? "run" : "idle");
      alien.root.position.set(x, y, z);
      alien.update(dt, stage.camera);
      trotZoey(zoey, x, z, dt, performance.now() / 1000);
      zoey.update(dt, stage.camera);
      for (const fan of fans) fan.update(dt, stage.camera);
      if (!primed && !host.busy()) {
        primed = true;
        const q = host.question();
        const n = q.choices.length;
        q.choices.forEach((choice, i) => {
          const bx = n <= 1 ? 0 : -2.55 + (i * 5.1) / (n - 1);
          const bz = -6.2 - (i % 2) * 1.4;
          launch(choice.id, i % 2 === 1, bx, bz);
        });
        spawn = 1.8;
      }
      spawn -= dt;
      if (!host.busy() && balls.length < 4 && spawn <= 0) {
        const q = host.question();
        const have = balls.some((ball) => isCorrectChoice(q, ball.id));
        const id = !have ? q.target : q.choices[Math.floor(Math.random() * q.choices.length)].id;
        launch(id, host.heat() > 0 && Math.random() < 0.45);
        spawn = Math.max(0.7, 1.45 - host.heat() * 0.18);
      }
      for (let i = balls.length - 1; i >= 0; i--) {
        const ball = balls[i];
        ball.z += ball.speed * dt;
        ball.vy -= 7 * dt;
        ball.y += ball.vy * dt;
        if (ball.y < 0.4) {
          ball.y = 0.4;
          ball.vy = Math.abs(ball.vy) * 0.55;
        }
        ball.mesh.position.set(ball.x, ball.y, ball.z);
        const spin = ball.mesh.children[0];
        if (spin) spin.rotation.x += dt * 3;
        const disc = ball.mesh.children.find((child) => child.name === "badge");
        if (disc) {
          disc.quaternion.copy(stage.camera.quaternion);
          const far = stage.camera.position.distanceTo(ball.mesh.position);
          disc.scale.setScalar(THREE.MathUtils.clamp(far * 0.13, 1.05, 1.4));
        }
        const close = Math.hypot(ball.x - x, ball.z - z) < 0.78 && Math.abs(ball.y - (1.05 + y)) < 0.75;
        const clicked = input.pickId === ball.id && ball.z > -7.2;
        if (!host.busy() && (close || clicked)) catchBall(ball);
        else if (ball.z > 3) {
          ball.mesh.removeFromParent();
          balls.splice(i, 1);
        }
      }
      cam(stage, x * 0.18, 2.35, 5.1 + z * 0.28, x * 0.22, 1.05, z - 2.4, 42);
    },
    probe() {
      return { kind: "dodgeball", x, y, z, targets: balls.map((ball) => ({ id: ball.id, x: ball.x, y: ball.y, z: ball.z })) };
    },
    destroy() {
      place.removeFromParent();
      alien.root.removeFromParent();
      zoey.root.removeFromParent();
      for (const fan of fans) fan.root.removeFromParent();
      for (const ball of balls) ball.mesh.removeFromParent();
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
  stage.world.add(alien.root);
  const zoey = createActor("zoey");
  zoey.root.position.set(-2.85, 0, 0.15);
  stage.world.add(zoey.root);
  const kids: { id: string; who: Actor; x: number; z: number; phase: number; dodge: number; bench: boolean }[] = [];

  function layout(): void {
    for (const kid of kids) kid.who.root.removeFromParent();
    kids.length = 0;
    const q = host.question();
    const choices = q.choices;
    const slots = [
      [-4.05, -0.25],
      [4.05, -0.25],
      [-2.45, -2.2],
      [2.45, -2.2],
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
      kids.push({ id: choice.id, who, x: kx, z: kz, phase: i * 1.7, dodge: 0, bench: false });
    });
    KIDS.slice(choices.length).forEach((name, i) => {
      const who = createActor(name);
      const side = i % 2 === 0 ? -1 : 1;
      const kx = side * 2.15;
      const kz = -2.35;
      who.setPose("cheer");
      who.root.position.set(kx, 0, kz);
      stage.world.add(who.root);
      kids.push({ id: "", who, x: kx, z: kz, phase: 0, dodge: 0, bench: true });
    });
  }

  function tagKid(kid: (typeof kids)[number]): void {
    if (!kid.id) return;
    confetti(stage.fx, kid.x, 1.2, kid.z, 24);
    stage.kick(0.45);
    stage.punch();
    juice.whoosh();
    alien.setPose("catch");
    if (isCorrectChoice(host.question(), kid.id)) host.correct();
    else host.wrong(kid.id);
  }

  return {
    retarget() {
      layout();
    },
    celebrate() {
      alien.setPose("cheer");
    },
    update(dt, input, t) {
      const q = host.question();
      for (const kid of kids) {
        if (kid.bench) {
          kid.who.setPose("cheer");
          kid.who.update(dt, stage.camera);
          continue;
        }
        const dx = kid.x - x;
        const dz = kid.z - z;
        const dist = Math.hypot(dx, dz) || 0.001;
        const target = kid.id !== "" && isCorrectChoice(q, kid.id);
        const flee = (target ? 3.3 : 2.15) + host.heat() * 0.18;
        const cx = Math.cos(t * 0.7 + kid.phase) * 3.1;
        const cz = -1.5 + Math.sin(t * 0.55 + kid.phase) * 1.7;
        let vx = cx - kid.x;
        let vz = cz - kid.z;
        const to = Math.hypot(vx, vz) || 1;
        const cruise = target ? 2.4 : 3.1;
        vx = (vx / to) * cruise;
        vz = (vz / to) * cruise;
        if (dist < 3.4) {
          vx += (dx / dist) * flee;
          vz += (dz / dist) * flee;
        }
        for (const other of kids) {
          if (other === kid) continue;
          const ox = kid.x - other.x;
          const oz = kid.z - other.z;
          const od = Math.hypot(ox, oz) || 0.001;
          if (other.bench) continue;
          if (od < 1.75) {
            vx += (ox / od) * 2.8;
            vz += (oz / od) * 2.8;
          }
        }
        if (dist < 1.7) {
          kid.dodge = 0.34;
          const juke = Math.sin(kid.phase * 3 + t * 2) >= 0 ? 1 : -1;
          vx += (-dz / dist) * 5.2 * juke;
          vz += (dx / dist) * 5.2 * juke;
        }
        // Stay out of the alien's and Zoey's silhouette so the shirt stays on the kid.
        for (const block of [
          { bx: x, bz: z, pad: 1.2 },
          { bx: zoey.root.position.x, bz: zoey.root.position.z, pad: 0.9 },
        ]) {
          const gap = kid.x - block.bx;
          if (kid.z < block.bz + 0.4 && Math.abs(gap) < block.pad) {
            const side = Math.abs(gap) > 0.06 ? Math.sign(gap) : Math.cos(kid.phase) >= 0 ? 1 : -1;
            vx += side * 8;
          }
        }
        kid.dodge = Math.max(0, kid.dodge - dt);
        kid.x = Math.max(-5.1, Math.min(5.1, kid.x + vx * dt));
        kid.z = Math.max(-4.2, Math.min(1.15, kid.z + vz * dt));
        kid.who.root.position.set(kid.x, 0, kid.z);
        kid.who.setPose(kid.dodge > 0 ? "dodge" : "run");
        kid.who.update(dt, stage.camera);
      }
      const speed = 6.4;
      if (input.left) x -= speed * dt;
      if (input.right) x += speed * dt;
      if (input.up) z -= speed * dt;
      if (input.down) z += speed * dt;
      if (input.move) goal = { ...input.move };
      if (input.left || input.right || input.up || input.down) goal = null;
      if (input.pickId) {
        const kid = kids.find((item) => item.id === input.pickId);
        if (kid) goal = { x: kid.x, z: kid.z };
      }
      if (goal) {
        const dx = goal.x - x;
        const dz = goal.z - z;
        const dist = Math.hypot(dx, dz) || 1;
        x += (dx / dist) * Math.min(dist, speed * dt);
        z += (dz / dist) * Math.min(dist, speed * dt);
        if (dist < 0.15) goal = null;
      }
      x = Math.max(-5.6, Math.min(5.6, x));
      z = Math.max(-4.55, Math.min(2.4, z));
      alien.root.position.set(x, Math.abs(Math.sin(t * 12)) * 0.05, z);
      alien.setPose(input.left || input.right || input.up || input.down || goal ? "run" : "idle");
      alien.update(dt, stage.camera);
      trotZoey(zoey, x, z, dt, t);
      zoey.update(dt, stage.camera);
      if (!host.busy()) {
        for (const kid of kids) {
          if (kid.id && Math.hypot(kid.x - x, kid.z - z) < 1.02) {
            tagKid(kid);
            break;
          }
        }
      }
      cam(stage, x * 0.3, 2.25, 5.4 + z * 0.22, x, 1.05, z - 1.6, 40);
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
  stage.setFog(0xffe1c4, 12, 34);
  const alien = createActor("alien");
  let x = 0;
  let z = 1.2;
  let goal: { x: number; z: number } | null = null;
  stage.world.add(alien.root);
  const zoey = createActor("zoey");
  zoey.root.position.set(-1.75, 0, 0.35);
  stage.world.add(zoey.root);
  const caller = createActor("sam");
  caller.root.position.set(2.4, 0, -1.6);
  stage.world.add(caller.root);
  const crowd = [createActor("amy"), createActor("ben"), createActor("mia")];
  crowd[0].root.position.set(-2.4, 0, -0.2);
  crowd[1].root.position.set(-2.7, 0, -2.3);
  crowd[2].root.position.set(2.8, 0, -3.4);
  for (const kid of crowd) stage.world.add(kid.root);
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
    if (match && stepped) {
      stage.punch();
      confetti(stage.fx, x, 1.4, z, 18);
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
      caller.setBadge(null);
    },
    celebrate() {
      alien.setPose("cheer");
    },
    update(dt, input) {
      const beforeX = x;
      const beforeZ = z;
      const speed = 5.4;
      if (input.left) x -= speed * dt;
      if (input.right) x += speed * dt;
      if (input.up) z -= speed * dt;
      if (input.down) z += speed * dt;
      if (input.left || input.right || input.up || input.down) goal = null;
      if (input.move) goal = { x: input.move.x, z: input.move.z };
      if (goal) {
        const dx = goal.x - x;
        const dz = goal.z - z;
        const dist = Math.hypot(dx, dz) || 1;
        x += (dx / dist) * Math.min(dist, speed * dt);
        z += (dz / dist) * Math.min(dist, speed * dt);
        if (dist < 0.12) goal = null;
      }
      x = Math.max(-4.6, Math.min(4.6, x));
      z = Math.max(-3.8, Math.min(3.2, z));
      const stepping = Math.hypot(x - beforeX, z - beforeZ) > 0.01;
      alien.root.position.set(x, 0, z);
      alien.setPose(stepping ? "run" : called ? "talk" : "idle");
      alien.update(dt, stage.camera);
      trotZoey(zoey, x, z, dt, performance.now() / 1000);
      zoey.update(dt, stage.camera);
      caller.root.position.x = 2.4 + Math.sin(performance.now() / 700) * 0.55;
      caller.update(dt, stage.camera);
      crowd.forEach((kid, i) => {
        kid.root.position.x += Math.sin(performance.now() / 900 + i) * 0.004;
        kid.update(dt, stage.camera);
      });
      if (stepping) juice.step();
      if (host.busy()) {
        cam(stage, x * 0.35, 1.9, 4.7 + z * 0.28, x, 1.05, z - 2.2, 40);
        return;
      }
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
          moved = false;
          ox = x;
          oz = z;
          windowLeft = Math.max(2.05, 2.7 - host.heat() * 0.12);
          host.hear(choice.assetId);
        }
      }
      cam(stage, x * 0.35, 1.9, 4.7 + z * 0.28, x, 1.05, z - 2.2, 40);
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
