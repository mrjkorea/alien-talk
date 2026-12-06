import * as THREE from "three";
import { isCorrectChoice } from "../curriculum/questions";
import { createActor, KIDS, type Actor, type Who } from "../render/cast";
import { trotZoey } from "../render/companion";
import { buildCourtSide, CHALK, chalkSquareTex, decal, homeTex, ringTex } from "../render/scenery";
import { collectBlocks, easeFromCamera, publishMotion, separate, slide } from "./feel";
import type { Probe, Round, RoundHost } from "./rounds";

type SqState = "fresh" | "tried" | "done" | "faded";

interface Sq {
  id: string;
  label: string;
  lane: number;
  x: number;
  z: number;
  size: number;
  group: THREE.Group;
  plane: THREE.Mesh;
  state: SqState;
  grow: number;
  shake: number;
  puffed: boolean;
}

interface Row {
  index: number;
  z: number;
  color: string;
  squares: Sq[];
}

interface Hop {
  fx: number;
  fz: number;
  tx: number;
  tz: number;
  t: number;
  dur: number;
  h: number;
  crouch: number;
  /** Seconds to hold the top of the arc so the jump frame stays readable. */
  hang: number;
  then: () => void;
}

const START_Z = 2.6;
const GAP = 2.05;
const FINAL = 4;

function rowZ(index: number): number {
  return START_Z - (index + 1) * GAP;
}

export function hopRound(host: RoundHost): Round {
  const { stage, juice } = host;
  const court = buildCourtSide();
  stage.world.add(court.group);
  const solids = collectBlocks(court.group);
  stage.setSky(0x3d9cff, 0xbfe6ff, 0xfff4d6);
  stage.setFog(0xdff1ff, 22, 60);

  const alien = createActor("alien");
  stage.world.add(alien.root);
  const zoey = createActor("zoey");
  stage.world.add(zoey.root);
  const kids = KIDS.map((who, i) => {
    const actor = createActor(who as Who);
    stage.world.add(actor.root);
    const side = i < 2 ? 1 : -1;
    const ox = side * (3.1 + (i % 2) * 1.05);
    const oz = -0.4 - (i % 2) * 0.9;
    actor.root.position.set(ox, 0, START_Z + oz);
    return { actor, ox, oz, x: ox, z: START_Z + oz, cheer: 0 };
  });

  const home = decal(homeTex(), 4.2, 4.2);
  stage.world.add(home);
  const ring = decal(ringTex(), 1.6, 1.6);
  (ring.material as THREE.MeshStandardMaterial).emissive = new THREE.Color(0xffffff);
  (ring.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.9;
  stage.world.add(ring);
  const ghosts: THREE.Mesh[] = [];

  const rows: Row[] = [];
  let rowIndex = 0;
  let lane = 0;
  let base = { x: 0, z: START_Z };
  let ax = 0;
  let ay = 0;
  let az = START_Z;
  let hop: Hop | null = null;
  let wobble = 0;
  let back: (() => void) | null = null;
  let celebrateT = 0;
  let finale = false;
  let finaleT = -1;
  let landT = 0;
  let clock = 0;
  let upPrev = false;
  zoey.root.position.set(-1.3, 0, START_Z + 0.4);
  let homeZ = rowZ(FINAL) - 0.9;

  function laneX(i: number, n: number): number {
    const spacing = n > 3 ? 1.38 : 1.62;
    return (i - (n - 1) / 2) * spacing;
  }

  function dropRow(row: Row): void {
    for (const sq of row.squares) sq.group.removeFromParent();
    row.squares.length = 0;
  }

  function buildGhosts(n: number): void {
    for (const g of ghosts) g.removeFromParent();
    ghosts.length = 0;
    const last = Math.max(FINAL, rowIndex + 1);
    for (let r = rowIndex + 1; r < last; r++) {
      for (let i = 0; i < n; i++) {
        const g = decal(ringTex(), n > 3 ? 1.15 : 1.35, n > 3 ? 1.15 : 1.35);
        (g.material as THREE.MeshStandardMaterial).opacity = 0.32;
        g.position.set(laneX(i, n), 0.01, rowZ(r));
        stage.world.add(g);
        ghosts.push(g);
      }
    }
    homeZ = rowZ(last) + 0.2;
    home.position.set(0, 0.011, homeZ - 1.2);
  }

  function buildRow(): void {
    const q = host.question();
    // Squares carry one letter. The alien-beep distractor is a word, so it stays off the court.
    const letters = q.choices.filter((choice) => choice.id !== "beep" && choice.label.length === 1);
    const shown = letters.length ? letters : q.choices.filter((choice) => choice.id !== "beep" && !choice.label.includes(" "));
    const choices = shown.length ? shown : q.choices.filter((choice) => choice.label.length === 1);
    const use = choices.length ? choices : q.choices;
    const n = use.length;
    let row = rows[rowIndex];
    if (row) dropRow(row);
    else {
      row = { index: rowIndex, z: rowZ(rowIndex), color: CHALK[rowIndex % CHALK.length], squares: [] };
      rows[rowIndex] = row;
    }
    const size = n > 3 ? 1.2 : 1.42;
    use.forEach((choice, i) => {
      const group = new THREE.Group();
      const color = CHALK[(rowIndex + i) % CHALK.length];
      const plane = decal(chalkSquareTex(choice.label, color, "fresh"), size, size);
      plane.raycast = THREE.Mesh.prototype.raycast;
      plane.position.y = 0.012;
      group.add(plane);
      const sx = laneX(i, n);
      group.position.set(sx, 0, row.z);
      group.scale.setScalar(1);
      const tag = `hop:${rowIndex}:${i}`;
      group.traverse((obj) => {
        obj.userData.pick = tag;
      });
      stage.world.add(group);
      row.squares.push({ id: choice.id, label: choice.label, lane: i, x: sx, z: row.z, size, group, plane, state: "fresh", grow: 1, shake: 0, puffed: true });
    });
    lane = Math.max(0, Math.min(n - 1, row.squares.reduce((best, sq, i) => (Math.abs(sq.x - base.x) < Math.abs(row.squares[best].x - base.x) ? i : best), 0)));
    buildGhosts(n);
    alien.setBadge(null);
    juice.tap();
  }

  function startHop(tx: number, tz: number, h: number, dur: number, then: () => void): void {
    hop = { fx: ax, fz: az, tx, tz, t: 0, dur, h, crouch: 0.16, hang: 0.38, then };
    alien.kick(-0.28);
  }

  function chalkBurst(_px: number, _pz: number, _color: string, _n: number): void {
    /* Hopscotch stays free of the white and yellow bursts. */
  }

  function puff(_px: number, _pz: number, _n = 12): void {
    /* No dust orbs under the feet. The hop is the jump frame. */
  }

  function tryHop(index: number): void {
    const row = rows[rowIndex];
    if (!row || hop || back || wobble > 0 || finale || host.busy()) return;
    const sq = row.squares[index];
    if (!sq) return;
    lane = index;
    host.effect("hop");
    host.effect("swoosh");
    startHop(sq.x, sq.z, 1.25, 1.05, () => land(sq));
  }

  function land(sq: Sq): void {
    alien.kick(-0.75);
    landT = 0.22;
    puff(sq.x, sq.z, 14);
    juice.land();
    stage.kick(0.18);
    if (host.busy()) {
      back = () => {};
      return;
    }
    const row = rows[rowIndex];
    if (isCorrectChoice(host.question(), sq.id)) {
      sq.state = "done";
      (sq.plane.material as THREE.MeshStandardMaterial).map = chalkSquareTex(sq.label, row.color, "done");
      (sq.plane.material as THREE.MeshStandardMaterial).needsUpdate = true;
      sq.shake = 1;
      for (const other of row.squares) if (other !== sq) other.state = "faded";
      chalkBurst(sq.x, sq.z, row.color, 8);
      host.effect("cheer");
      juice.tap();
      stage.punch();
      base = { x: sq.x, z: sq.z };
      rowIndex += 1;
      host.correct();
    } else {
      sq.state = "tried";
      (sq.plane.material as THREE.MeshStandardMaterial).map = chalkSquareTex(sq.label, row.color, "tried");
      (sq.plane.material as THREE.MeshStandardMaterial).needsUpdate = true;
      sq.shake = 1.4;
      wobble = 0.7;
      host.wrong(sq.id);
      back = () => {
        startHop(base.x, base.z, 0.55, 0.42, () => {
          alien.kick(-0.25);
          puff(base.x, base.z, 8);
          juice.land();
          back = null;
        });
      };
    }
  }

  function screen(px: number, py: number, pz: number): { sx: number; sy: number } {
    const v = new THREE.Vector3(px, py, pz).project(stage.camera);
    return { sx: ((v.x + 1) / 2) * window.innerWidth, sy: ((1 - v.y) / 2) * window.innerHeight };
  }

  return {
    retarget() {
      buildRow();
    },
    celebrate() {
      celebrateT = 0.9;
      for (const kid of kids) kid.cheer = 1.2;
      alien.kick(0.3);
      if (rowIndex >= FINAL) {
        finale = true;
        finaleT = 0.05;
        juice.cheer();
        for (const kid of kids) kid.cheer = 3;
      }
    },
    celebrateHold() {
      return finale ? 2.6 : 1.15;
    },
    done() {
      return finale;
    },
    update(rawDt, input) {
      clock += rawDt;
      const dt = rawDt;
      court.tick(clock, dt);
      const row = rows[rowIndex];
      const busy = host.busy();

      // Choosing a square: arrows move the chalk ring, Space / Up hops, or click a square.
      if (row && !hop && !back && wobble <= 0 && !finale) {
        const n = row.squares.length;
        if (input.leftPressed) {
          lane = Math.max(0, lane - 1);
          juice.tap();
        }
        if (input.rightPressed) {
          lane = Math.min(n - 1, lane + 1);
          juice.tap();
        }
        const upEdge = input.up && !upPrev;
        if (input.pickId && input.pickId.startsWith("hop:")) {
          const [, r, l] = input.pickId.split(":");
          if (Number(r) === rowIndex) tryHop(Number(l));
        } else if (input.actPressed || upEdge) tryHop(lane);
      }
      upPrev = input.up;

      // The hop itself: crouch, launch with a stretch, arc, squash on landing.
      if (hop) {
        if (hop.crouch > 0) {
          hop.crouch -= dt;
          alien.setPose("hop");
          if (hop.crouch <= 0) {
            alien.kick(1.05);
            juice.whoosh();
            puff(ax, az, 5);
          }
        } else {
          const kNow = Math.min(1, hop.t / hop.dur);
          if (kNow > 0.42 && kNow < 0.62 && hop.hang > 0) hop.hang -= dt;
          else hop.t += dt;
          const k = Math.min(1, hop.t / hop.dur);
          const e = k < 0.5 ? 2 * k * k : 1 - Math.pow(-2 * k + 2, 2) / 2;
          ax = hop.fx + (hop.tx - hop.fx) * e;
          az = hop.fz + (hop.tz - hop.fz) * e;
          ay = Math.sin(k * Math.PI) * hop.h;
          alien.setPose("hop");
          if (k >= 1) {
            const done = hop.then;
            hop = null;
            ay = 0;
            done();
          }
        }
      } else if (wobble > 0) {
        wobble -= dt;
        ax += Math.sin(wobble * 30) * 0.035 * Math.min(1, wobble * 2);
        if (Math.random() < dt * 8) alien.kick(-0.06);
        alien.setPose("worry");
        if (wobble <= 0) {
          const go = back;
          if (go) go();
        }
      } else if (back && !hop) {
        back = null;
      }

      if (finale && finaleT >= 0) {
        finaleT -= dt;
        if (finaleT < 0) {
          host.effect("hop");
          host.effect("swoosh");
          startHop(0, homeZ - 1.1, 0.7, 0.48, () => {
            alien.kick(-0.5);
            landT = 0.2;
            juice.cheer();
            stage.kick(0.6);
            stage.punch();
            celebrateT = 2.4;
            for (const kid of kids) kid.cheer = 2.4;
            base = { x: 0, z: homeZ - 1.1 };
          });
        }
      }

      if (landT > 0) landT -= dt;
      if (!hop && wobble <= 0) {
        if (celebrateT > 0) {
          celebrateT -= dt;
          alien.setPose("cheer");
          ay = 0;
        } else if (landT > 0) {
          ay = 0;
          alien.setPose("hop");
        } else {
          ay = 0;
          alien.setPose(busy ? "talk" : "idle");
          // Lean toward the chosen square.
          const target = row?.squares[lane];
          const lean = target ? Math.max(-0.25, Math.min(0.25, (target.x - base.x) * 0.12)) : 0;
          ax += (base.x + lean - ax) * Math.min(1, dt * 8);
          az += (base.z - az) * Math.min(1, dt * 8);
        }
      }
      alien.root.position.set(ax, ay, az);
      alien.update(dt, stage.camera);

      trotZoey(zoey, ax, az, dt, clock);
      const dog = separate(zoey.root.position.x, zoey.root.position.z, 0.42, [
        { x: ax, z: az, r: 0.55 },
        ...kids.map((kid) => ({ x: kid.x, z: kid.z, r: 0.48 })),
      ]);
      const parked = slide(dog.x, dog.z, 0.42, solids, {
        minX: -8,
        maxX: 8,
        minZ: -16,
        maxZ: 6,
      });
      const dogOff = easeFromCamera(parked.x, parked.z, stage.camera, 3.2, 0.7, {
        solids,
        radius: 0.4,
        others: [{ x: ax, z: az, r: 0.55 }, ...kids.map((kid) => ({ x: kid.x, z: kid.z, r: 0.48 }))],
      });
      zoey.root.position.set(dogOff.x, 0, dogOff.z);
      if (celebrateT > 0) zoey.setPose("cheer");
      zoey.update(dt, stage.camera);

      // The other kids walk along the side of the path and cheer.
      for (const kid of kids) {
        const tx = finale ? Math.sign(kid.ox) * (1.9 + Math.abs(kid.oz) * 1.1) : kid.ox;
        const tz = finale ? homeZ - 1.4 - Math.abs(kid.oz) * 0.6 : base.z + kid.oz;
        const d = Math.hypot(tx - kid.x, tz - kid.z);
        const walking = d > 0.3;
        if (walking) {
          const step = Math.min(d, 3.2 * dt, 0.85);
          kid.x += ((tx - kid.x) / d) * step;
          kid.z += ((tz - kid.z) / d) * step;
        }
        const off = easeFromCamera(kid.x, kid.z, stage.camera, 3.4, 0.6, {
          solids,
          radius: 0.4,
          others: [{ x: ax, z: az, r: 0.5 }, ...kids.filter((other) => other !== kid).map((other) => ({ x: other.x, z: other.z, r: 0.48 }))],
        });
        kid.x = off.x;
        kid.z = off.z;
        kid.cheer -= dt;
        kid.actor.setPose(kid.cheer > 0 ? "cheer" : walking ? "run" : "idle");
        kid.actor.root.position.set(kid.x, 0, kid.z);
        kid.actor.update(dt, stage.camera);
      }

      // Squares: chalk draws in, tried squares shake, faded ones dim.
      for (const r of rows) {
        if (!r) continue;
        for (const sq of r.squares) {
          sq.grow = Math.min(1, sq.grow + dt * 2.8);
          const gk = Math.max(0, sq.grow);
          if (gk > 0 && !sq.puffed) {
            sq.puffed = true;
            puff(sq.x, sq.z, 4);
          }
          const s = gk <= 0 ? 0.01 : 1 + 2.70158 * Math.pow(gk - 1, 3) + 1.70158 * Math.pow(gk - 1, 2);
          sq.shake = Math.max(0, sq.shake - dt * 2);
          sq.group.scale.setScalar(Math.max(0.01, s) * (1 + Math.sin(clock * 30) * sq.shake * 0.05));
          sq.group.position.x = sq.x + Math.sin(clock * 40) * sq.shake * 0.05;
          const mat = sq.plane.material as THREE.MeshStandardMaterial;
          const targetOpacity = sq.state === "faded" ? 0.35 : 1;
          mat.opacity += (targetOpacity - mat.opacity) * Math.min(1, dt * 4);
        }
      }
      const sel = row?.squares[lane];
      ring.visible = !!sel && !hop && !finale;
      if (sel) {
        const pulse = 1 + Math.sin(clock * 6) * 0.05;
        ring.position.set(sel.x, 0.02, sel.z);
        ring.scale.setScalar(((sel.size + 0.22) / 1.6) * pulse);
      }
      if (finale && celebrateT > 0) {
        stage.aim({ pos: new THREE.Vector3(ax + 0.9, 2.5, az + 4.6), look: new THREE.Vector3(ax, 1.1, az - 0.8), fov: 46 });
      } else {
        stage.aim({ pos: new THREE.Vector3(ax * 0.35, 3.2, az + 6.6), look: new THREE.Vector3(ax * 0.35, 1.1, az - 1.1), fov: 42 });
      }
      stage.setBlockers(solids);
      publishMotion({
        solids,
        actors: [
          { x: ax, z: az, r: 0.42 },
          { x: zoey.root.position.x, z: zoey.root.position.z, r: 0.34 },
          ...kids.map((kid) => ({ x: kid.x, z: kid.z, r: 0.38 })),
        ],
      });
    },
    probe(): Probe {
      const row = rows[rowIndex];
      return {
        kind: "hopscotch",
        x: ax,
        y: ay,
        z: az,
        row: rowIndex,
        lane,
        targets: row ? row.squares.map((sq) => ({ id: sq.id, x: sq.x, y: 0, z: sq.z, ...screen(sq.x, 0.05, sq.z) })) : [],
      };
    },
    destroy() {
      for (const r of rows) if (r) dropRow(r);
      for (const g of ghosts) g.removeFromParent();
      court.group.removeFromParent();
      home.removeFromParent();
      ring.removeFromParent();
      alien.root.removeFromParent();
      zoey.root.removeFromParent();
      for (const kid of kids) kid.actor.root.removeFromParent();
    },
  };
}
