import * as THREE from "three";

export type Who = "amy" | "ben" | "mia" | "sam" | "alien" | "zoey";
export type Pose = "idle" | "run" | "jump" | "catch" | "cheer" | "worry" | "talk" | "hide";

const INK = "#1b2830";

interface Paint {
  skin: string;
  hair: string;
  shirt: string;
  bottom: string;
  shoe: string;
  accent: string;
  eye: string;
  tall: number;
}

const PAINT: Record<Who, Paint> = {
  amy: { skin: "#f0c4a0", hair: "#1a1a1a", shirt: "#f5d20a", bottom: "#1aa6b8", shoe: "#fffdf8", accent: "#f2c14e", eye: "#6b3a22", tall: 1 },
  ben: { skin: "#f6c7a8", hair: "#d46a2c", shirt: "#e23b3b", bottom: "#3d6ea8", shoe: "#f47b20", accent: "#ffffff", eye: "#3d8f4a", tall: 1.08 },
  mia: { skin: "#6a3a28", hair: "#1a120f", shirt: "#ff8eb8", bottom: "#7a4bb8", shoe: "#ffc2d4", accent: "#ffffff", eye: "#2a140e", tall: 0.88 },
  sam: { skin: "#d09a62", hair: "#1c140f", shirt: "#3cbf6a", bottom: "#d5d8df", shoe: "#2f6bff", accent: "#1c140f", eye: "#3a2414", tall: 1 },
  alien: { skin: "#86d4a4", hair: "#14968a", shirt: "#e7eef4", bottom: "#2aa8b8", shoe: "#d5dde6", accent: "#f0d056", eye: "#6a35c9", tall: 1 },
  zoey: { skin: "#f7f1e6", hair: "#e7dcc8", shirt: "#f4efe4", bottom: "#efe6d6", shoe: "#2a2118", accent: "#cbbfa8", eye: "#3a2a22", tall: 1 },
};

const textures = new Map<string, THREE.CanvasTexture>();

function canvasTex(key: string, w: number, h: number, draw: (g: CanvasRenderingContext2D, w: number, h: number) => void): THREE.CanvasTexture {
  const hit = textures.get(key);
  if (hit) return hit;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const g = canvas.getContext("2d");
  if (!g) throw new Error("canvas");
  draw(g, w, h);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  textures.set(key, tex);
  return tex;
}

function paper(tex: THREE.Texture, w: number, h: number): THREE.Mesh {
  const mesh = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h),
    new THREE.MeshStandardMaterial({
      map: tex,
      transparent: true,
      alphaTest: 0.35,
      roughness: 0.78,
      metalness: 0.02,
      side: THREE.DoubleSide,
    }),
  );
  mesh.castShadow = false;
  mesh.frustumCulled = false;
  return mesh;
}

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function fillStroke(g: CanvasRenderingContext2D, color: string, line = 10): void {
  g.fillStyle = color;
  g.fill();
  g.lineWidth = line;
  g.strokeStyle = INK;
  g.stroke();
}

function part(who: Who, name: string, w: number, h: number, draw: (g: CanvasRenderingContext2D, p: Paint) => void): THREE.CanvasTexture {
  return canvasTex(`${who}:${name}`, w, h, (g, cw, ch) => {
    g.clearRect(0, 0, cw, ch);
    draw(g, PAINT[who]);
  });
}

function kidHead(who: Who): THREE.CanvasTexture {
  return part(who, "head", 256, 280, (g, p) => {
    if (who === "alien") {
      g.fillStyle = p.hair;
      g.beginPath();
      g.ellipse(128, 100, 62, 42, 0, Math.PI, 0);
      g.fill();
    } else if (who !== "sam") {
      g.fillStyle = p.hair;
      g.beginPath();
      g.ellipse(128, 108, 86, 78, 0, Math.PI, 0);
      g.fill();
    }
    g.beginPath();
    g.ellipse(128, 150, 78, 86, 0, 0, Math.PI * 2);
    g.fillStyle = p.skin;
    g.fill();
    g.lineWidth = 10;
    g.strokeStyle = INK;
    g.stroke();
    if (who === "sam") {
      g.fillStyle = p.hair;
      g.beginPath();
      g.ellipse(128, 86, 74, 36, 0, Math.PI, 0);
      g.fill();
      g.beginPath();
      g.ellipse(168, 62, 16, 22, 0.4, 0, Math.PI * 2);
      g.fill();
    }
    g.fillStyle = "#fff";
    g.beginPath();
    g.ellipse(98, 150, 18, 22, 0, 0, Math.PI * 2);
    g.ellipse(158, 150, 18, 22, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = p.eye;
    g.beginPath();
    g.arc(100, 154, 9, 0, Math.PI * 2);
    g.arc(160, 154, 9, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = "#fff";
    g.beginPath();
    g.arc(96, 150, 3, 0, Math.PI * 2);
    g.arc(156, 150, 3, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 6;
    g.lineCap = "round";
    g.beginPath();
    g.arc(128, 188, 16, 0.15 * Math.PI, 0.85 * Math.PI);
    g.stroke();
  });
}

function kidTorso(who: Who): THREE.CanvasTexture {
  return part(who, "torso", 256, 280, (g, p) => {
    roundRect(g, 48, 24, 160, 220, 36);
    fillStroke(g, who === "alien" ? p.shirt : p.shirt, 10);
    if (who === "ben") {
      g.fillStyle = p.accent;
      g.fillRect(48, 118, 160, 22);
    } else if (who === "mia") {
      g.fillStyle = p.accent;
      star(g, 128, 120, 28);
    } else if (who === "alien") {
      g.fillStyle = p.bottom;
      g.fillRect(58, 150, 140, 18);
      g.fillStyle = p.accent;
      g.beginPath();
      g.arc(128, 108, 22, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = INK;
      g.lineWidth = 6;
      g.stroke();
    }
  });
}

function star(g: CanvasRenderingContext2D, x: number, y: number, r: number): void {
  g.beginPath();
  for (let i = 0; i < 5; i++) {
    const a = -Math.PI / 2 + (i * 2 * Math.PI) / 5;
    const b = a + Math.PI / 5;
    g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    g.lineTo(x + Math.cos(b) * r * 0.45, y + Math.sin(b) * r * 0.45);
  }
  g.closePath();
  g.fill();
}

function kidLeg(who: Who): THREE.CanvasTexture {
  return part(who, "leg", 128, 320, (g, p) => {
    roundRect(g, 28, 8, 72, 210, 24);
    fillStroke(g, p.bottom, 8);
    roundRect(g, 18, 200, 96, 78, 18);
    fillStroke(g, p.shoe, 8);
    if (who === "amy") {
      g.fillStyle = p.bottom;
      g.fillRect(22, 248, 88, 10);
    }
  });
}

function kidArm(who: Who): THREE.CanvasTexture {
  return part(who, "arm", 96, 280, (g, p) => {
    roundRect(g, 22, 8, 52, 180, 22);
    fillStroke(g, p.shirt, 8);
    g.fillStyle = p.skin;
    g.beginPath();
    g.arc(48, 214, 28, 0, Math.PI * 2);
    g.fill();
    g.lineWidth = 8;
    g.strokeStyle = INK;
    g.stroke();
  });
}

function hairBit(who: Who, side: number): THREE.CanvasTexture | null {
  if (who === "amy" && side > 0) {
    return canvasTex("amy:pony", 160, 200, (g) => {
      g.fillStyle = PAINT.amy.hair;
      g.beginPath();
      g.ellipse(80, 90, 48, 70, 0, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = INK;
      g.lineWidth = 8;
      g.stroke();
      g.fillStyle = PAINT.amy.accent;
      g.fillRect(58, 28, 44, 16);
    });
  }
  if (who === "mia") {
    return canvasTex(`mia:bun:${side}`, 120, 120, (g) => {
      g.fillStyle = PAINT.mia.hair;
      g.beginPath();
      g.arc(60, 64, 42, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = INK;
      g.lineWidth = 8;
      g.stroke();
      g.fillStyle = "#ff8eb8";
      g.beginPath();
      g.arc(60, 64, 12, 0, Math.PI * 2);
      g.fill();
    });
  }
  return null;
}

function zoeyBody(): THREE.CanvasTexture {
  return canvasTex("zoey:body", 420, 220, (g) => {
    g.fillStyle = PAINT.zoey.skin;
    g.beginPath();
    g.ellipse(210, 120, 150, 62, 0, 0, Math.PI * 2);
    g.fill();
    g.lineWidth = 10;
    g.strokeStyle = INK;
    g.stroke();
    g.fillStyle = PAINT.zoey.hair;
    g.beginPath();
    g.ellipse(210, 108, 120, 28, 0, 0, Math.PI * 2);
    g.fill();
    for (const x of [120, 168, 250, 300]) {
      roundRect(g, x, 150, 28, 52, 10);
      fillStroke(g, PAINT.zoey.skin, 6);
    }
  });
}

function zoeyHead(): THREE.CanvasTexture {
  return canvasTex("zoey:head", 220, 200, (g) => {
    g.fillStyle = PAINT.zoey.skin;
    g.beginPath();
    g.ellipse(110, 110, 78, 68, 0, 0, Math.PI * 2);
    g.fill();
    g.lineWidth = 10;
    g.strokeStyle = INK;
    g.stroke();
    g.fillStyle = "#fff";
    g.beginPath();
    g.ellipse(86, 100, 14, 16, 0, 0, Math.PI * 2);
    g.ellipse(132, 100, 14, 16, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = PAINT.zoey.eye;
    g.beginPath();
    g.arc(88, 102, 6, 0, Math.PI * 2);
    g.arc(134, 102, 6, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = PAINT.zoey.shoe;
    g.beginPath();
    g.ellipse(110, 138, 16, 12, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 5;
    g.beginPath();
    g.arc(110, 150, 10, 0.15 * Math.PI, 0.85 * Math.PI);
    g.stroke();
  });
}

function zoeyEar(): THREE.CanvasTexture {
  return canvasTex("zoey:ear", 80, 110, (g) => {
    g.fillStyle = PAINT.zoey.skin;
    g.beginPath();
    g.ellipse(40, 58, 26, 42, 0, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = INK;
    g.lineWidth = 7;
    g.stroke();
    g.fillStyle = "#f0c9b0";
    g.beginPath();
    g.ellipse(40, 64, 12, 22, 0, 0, Math.PI * 2);
    g.fill();
  });
}

function zoeyTail(): THREE.CanvasTexture {
  return canvasTex("zoey:tail", 80, 160, (g) => {
    g.strokeStyle = PAINT.zoey.skin;
    g.lineWidth = 28;
    g.lineCap = "round";
    g.beginPath();
    g.moveTo(40, 140);
    g.quadraticCurveTo(70, 80, 36, 24);
    g.stroke();
    g.strokeStyle = INK;
    g.lineWidth = 8;
    g.stroke();
  });
}

const badgeCache = new Map<string, THREE.CanvasTexture>();

export function badgeTexture(label: string): THREE.CanvasTexture {
  const key = label || "?";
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
    g.font = "700 132px Verdana, sans-serif";
    g.fillText(key.length > 2 ? key.slice(0, 1).toUpperCase() : key.toUpperCase(), 128, 136);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  badgeCache.set(key, tex);
  return tex;
}

export function makeBadge(label: string, size = 0.72): THREE.Mesh {
  const mesh = paper(badgeTexture(label), size, size);
  mesh.name = "badge";
  return mesh;
}

function shadowTex(): THREE.CanvasTexture {
  return canvasTex("shadow", 128, 64, (g) => {
    const gr = g.createRadialGradient(64, 32, 4, 64, 32, 32);
    gr.addColorStop(0, "rgba(20,30,40,0.38)");
    gr.addColorStop(1, "rgba(20,30,40,0)");
    g.fillStyle = gr;
    g.fillRect(0, 0, 128, 64);
  });
}

export interface Actor {
  who: Who;
  root: THREE.Group;
  setPose(pose: Pose): void;
  kick(amount: number): void;
  setBadge(label: string | null): void;
  face(x: number, z: number): void;
  update(dt: number, camera: THREE.Camera): void;
}

export function createActor(who: Who): Actor {
  const paint = PAINT[who];
  const root = new THREE.Group();
  const bob = new THREE.Group();
  root.add(bob);
  const shadow = paper(shadowTex(), who === "zoey" ? 1.5 : 0.95, who === "zoey" ? 0.7 : 0.42);
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  root.add(shadow);
  const joints: { legL?: THREE.Group; legR?: THREE.Group; armL?: THREE.Group; armR?: THREE.Group; tail?: THREE.Group; head?: THREE.Group } = {};

  if (who === "zoey") {
    const body = paper(zoeyBody(), 1.35, 0.7);
    body.position.set(0, 0.48, 0);
    bob.add(body);
    const head = new THREE.Group();
    head.position.set(0.42, 0.62, 0.02);
    joints.head = head;
    const face = paper(zoeyHead(), 0.62, 0.56);
    head.add(face);
    const ear = paper(zoeyEar(), 0.22, 0.3);
    ear.position.set(-0.12, 0.28, 0.02);
    ear.rotation.z = 0.4;
    head.add(ear);
    bob.add(head);
    const tail = new THREE.Group();
    tail.position.set(-0.62, 0.62, 0);
    const tailMesh = paper(zoeyTail(), 0.28, 0.5);
    tailMesh.position.y = 0.2;
    tail.add(tailMesh);
    joints.tail = tail;
    bob.add(tail);
  } else {
    const hip = new THREE.Group();
    hip.position.y = 0.72;
    bob.add(hip);
    const addLeg = (side: number) => {
      const pivot = new THREE.Group();
      pivot.position.set(0.14 * side, 0, 0);
      const mesh = paper(kidLeg(who), 0.26, 0.72);
      mesh.position.y = -0.22;
      pivot.add(mesh);
      hip.add(pivot);
      return pivot;
    };
    joints.legL = addLeg(-1);
    joints.legR = addLeg(1);
    const torso = paper(kidTorso(who), 0.64, 0.78);
    torso.position.y = 0.28;
    hip.add(torso);
    const addArm = (side: number) => {
      const pivot = new THREE.Group();
      pivot.position.set(0.34 * side, 0.52, 0.02);
      const mesh = paper(kidArm(who), 0.2, 0.58);
      mesh.position.y = -0.24;
      pivot.add(mesh);
      hip.add(pivot);
      return pivot;
    };
    joints.armL = addArm(-1);
    joints.armR = addArm(1);
    const head = new THREE.Group();
    head.position.y = 0.92;
    joints.head = head;
    const face = paper(kidHead(who), 0.58, 0.64);
    head.add(face);
    const pony = hairBit(who, 1);
    if (pony && who === "amy") {
      const bit = paper(pony, 0.28, 0.36);
      bit.position.set(0.28, -0.02, -0.02);
      head.add(bit);
    }
    if (who === "mia") {
      for (const side of [-1, 1]) {
        const tex = hairBit("mia", side);
        if (!tex) continue;
        const bit = paper(tex, 0.26, 0.26);
        bit.position.set(0.24 * side, 0.22, 0);
        head.add(bit);
      }
    }
    if (who === "alien") {
      for (const side of [-1, 1]) {
        const stick = new THREE.Mesh(
          new THREE.CapsuleGeometry(0.03, 0.22, 2, 6),
          new THREE.MeshStandardMaterial({ color: 0x14968a, roughness: 0.5 }),
        );
        stick.position.set(0.12 * side, 0.36, 0);
        const tip = new THREE.Mesh(
          new THREE.SphereGeometry(0.055, 8, 6),
          new THREE.MeshStandardMaterial({ color: 0xf0d056, emissive: 0xf0d056, emissiveIntensity: 0.35, roughness: 0.4 }),
        );
        tip.position.y = 0.16;
        stick.add(tip);
        head.add(stick);
      }
    }
    hip.add(head);
  }

  bob.scale.setScalar(paint.tall);
  let pose: Pose = "idle";
  let yawLock: number | null = null;
  let squash = 0;
  let squashV = 0;
  let badge: THREE.Mesh | null = null;
  let t = Math.random() * 4;

  function setBadge(label: string | null): void {
    if (badge) {
      badge.removeFromParent();
      badge = null;
    }
    if (!label) return;
    badge = makeBadge(label, who === "zoey" ? 0.42 : 0.58);
    badge.position.set(who === "zoey" ? 0.55 : 0.78, who === "zoey" ? 0.95 : 1.35 * paint.tall, 0.28);
    root.add(badge);
  }

  return {
    who,
    root,
    setPose(next) {
      pose = next;
    },
    kick(amount) {
      squashV += amount;
    },
    setBadge,
    face(x: number, z: number) {
      yawLock = Math.atan2(x - root.position.x, z - root.position.z);
    },
    update(dt, camera) {
      t += dt;
      const cam = camera.position;
      const dx = cam.x - root.position.x;
      const dz = cam.z - root.position.z;
      root.rotation.y = yawLock == null ? Math.atan2(dx, dz) : yawLock;
      squashV += -squash * 46 * dt;
      squashV *= Math.exp(-dt * 7);
      squash += squashV * dt;
      const sy = 1 + squash;
      const sx = 1 - squash * 0.45;
      bob.scale.set(sx * paint.tall, sy * paint.tall, paint.tall);
      const run = pose === "run" ? Math.sin(t * 11) : 0;
      const breathe = Math.sin(t * 2.2) * 0.03;
      if (joints.legL) joints.legL.rotation.x = run * 0.7;
      if (joints.legR) joints.legR.rotation.x = -run * 0.7;
      if (joints.armL) joints.armL.rotation.x = pose === "cheer" || pose === "jump" ? -2.4 : pose === "catch" ? -1.1 : -run * 0.6;
      if (joints.armR) joints.armR.rotation.x = pose === "cheer" || pose === "jump" ? -2.4 : pose === "catch" ? -1.1 : run * 0.6;
      if (joints.head) joints.head.rotation.z = pose === "talk" ? Math.sin(t * 8) * 0.08 : pose === "worry" ? 0.18 : 0;
      if (joints.tail) joints.tail.rotation.z = Math.sin(t * 7) * 0.45;
      const hop = pose === "jump" ? 0.18 : pose === "cheer" ? Math.abs(Math.sin(t * 8)) * 0.08 : 0;
      bob.position.y = hop + (pose === "run" ? Math.abs(run) * 0.05 : breathe) + (pose === "hide" ? -0.28 : 0);
      if (pose === "worry") bob.scale.y *= 0.94;
      if (badge) badge.scale.setScalar(1 + Math.sin(t * 4) * 0.04);
    },
  };
}

export const KIDS: Who[] = ["amy", "ben", "mia", "sam"];
