import * as THREE from "three";
import type { GameId } from "../game/world";
import type { Pose, Who } from "./cast";
import { box, lit, tex } from "./places";

export interface PickCast {
  id: GameId;
  title: string;
  who: Who;
  pose: Pose;
  rim: string;
}

/** One big card per game. The cast member stands on the lip. */
export const PICK_CAST: PickCast[] = [
  { id: "dodgeball", title: "Ball", who: "amy", pose: "cheer", rim: "#f4a261" },
  { id: "tag", title: "Tag", who: "ben", pose: "cheer", rim: "#2a9d8f" },
  { id: "simon", title: "Step", who: "sam", pose: "talk", rim: "#e76f51" },
  { id: "hide", title: "Find", who: "mia", pose: "cheer", rim: "#2d6a4f" },
  { id: "hopscotch", title: "Hop", who: "alien", pose: "cheer", rim: "#4895ef" },
];

function roundRect(g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.moveTo(x + r, y);
  g.arcTo(x + w, y, x + w, y + h, r);
  g.arcTo(x + w, y + h, x, y + h, r);
  g.arcTo(x, y + h, x, y, r);
  g.arcTo(x, y, x + w, y, r);
  g.closePath();
}

function poster(id: GameId): THREE.CanvasTexture {
  return tex(`pick-poster-${id}`, 512, 640, (g) => {
    if (id === "dodgeball") {
      g.fillStyle = "#8ecae6";
      g.fillRect(0, 0, 512, 640);
      g.fillStyle = "#fff6d8";
      for (let i = 0; i < 4; i++) g.fillRect(36 + i * 120, 28, 70, 110);
      g.fillStyle = "#c47b3c";
      g.fillRect(0, 340, 512, 300);
      g.fillStyle = "#d08948";
      for (let y = 360; y < 640; y += 28) g.fillRect(0, y, 512, 14);
      g.strokeStyle = "#fffdf8";
      g.lineWidth = 8;
      g.strokeRect(70, 390, 372, 180);
      g.fillStyle = "#ffd166";
      g.beginPath();
      g.arc(256, 470, 46, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = "#1b2830";
      g.lineWidth = 6;
      g.stroke();
    } else if (id === "tag") {
      g.fillStyle = "#8ecae6";
      g.fillRect(0, 0, 512, 280);
      g.fillStyle = "#ffe08a";
      g.beginPath();
      g.arc(400, 70, 48, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "#7dce82";
      g.fillRect(0, 250, 512, 390);
      g.fillStyle = "#f4d35e";
      g.fillRect(40, 300, 432, 70);
      g.fillStyle = "#2d6a4f";
      g.beginPath();
      g.arc(90, 230, 70, 0, Math.PI * 2);
      g.arc(160, 200, 54, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "#6b3e22";
      g.fillRect(112, 240, 18, 80);
      g.fillStyle = "#e76f51";
      g.fillRect(300, 360, 18, 150);
      g.fillStyle = "#ffd166";
      g.fillRect(250, 360, 118, 16);
    } else if (id === "simon") {
      g.fillStyle = "#9ad7ff";
      g.fillRect(0, 0, 512, 640);
      const houses = ["#e76f51", "#ffd166", "#2a9d8f", "#c77dff"];
      houses.forEach((color, i) => {
        const x = 28 + i * 122;
        g.fillStyle = color;
        g.fillRect(x, 150, 100, 220);
        g.fillStyle = "#fffdf8";
        g.fillRect(x + 18, 190, 26, 34);
        g.fillRect(x + 56, 190, 26, 34);
        g.fillStyle = "#6b3e22";
        g.fillRect(x + 36, 290, 28, 80);
      });
      g.fillStyle = "#d8dee6";
      g.fillRect(0, 400, 512, 240);
      g.strokeStyle = "#fffdf8";
      g.lineWidth = 10;
      g.beginPath();
      g.moveTo(40, 520);
      g.lineTo(470, 520);
      g.stroke();
    } else if (id === "hide") {
      g.fillStyle = "#b7e4c7";
      g.fillRect(0, 0, 512, 640);
      g.fillStyle = "#1b4332";
      g.fillRect(0, 0, 512, 220);
      g.fillStyle = "#2d6a4f";
      for (let i = 0; i < 6; i++) {
        g.beginPath();
        g.arc(40 + i * 90, 180, 70, 0, Math.PI * 2);
        g.fill();
      }
      g.fillStyle = "#95d5b2";
      g.globalAlpha = 0.35;
      g.fillRect(180, 0, 70, 640);
      g.globalAlpha = 1;
      g.fillStyle = "#40916c";
      g.beginPath();
      g.ellipse(256, 430, 120, 70, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = "#74c69d";
      g.beginPath();
      g.ellipse(220, 400, 70, 48, 0, 0, Math.PI * 2);
      g.fill();
    } else {
      g.fillStyle = "#8ecae6";
      g.fillRect(0, 0, 512, 180);
      g.fillStyle = "#6e7a86";
      g.fillRect(0, 180, 512, 460);
      const chalk = ["#ff6b6b", "#ffd166", "#06d6a0", "#4cc9f0"];
      chalk.forEach((color, i) => {
        g.strokeStyle = color;
        g.lineWidth = 14;
        g.strokeRect(150, 220 + i * 90, 210, 70);
      });
      g.fillStyle = "#fffdf8";
      g.font = "700 72px Fredoka, Verdana, sans-serif";
      g.textAlign = "center";
      g.fillText("home", 256, 590);
    }
  });
}

function titleTex(title: string, rim: string): THREE.CanvasTexture {
  return tex(`pick-title-${title}`, 512, 160, (g) => {
    g.clearRect(0, 0, 512, 160);
    g.fillStyle = "#fffdf8";
    roundRect(g, 10, 12, 492, 136, 40);
    g.fill();
    g.lineWidth = 12;
    g.strokeStyle = rim;
    g.stroke();
    g.fillStyle = "#1b2830";
    g.font = "700 96px Fredoka, 'Trebuchet MS', Verdana, sans-serif";
    g.textAlign = "center";
    g.textBaseline = "middle";
    g.fillText(title, 256, 84);
  });
}

function tagPick(group: THREE.Object3D, id: string): void {
  group.traverse((obj) => {
    obj.userData.pick = id;
  });
}

function propFor(id: GameId): THREE.Object3D {
  if (id === "dodgeball") {
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.22, 16, 12), lit(0xffd166, { roughness: 0.4 }));
    ball.position.set(0.42, 0.38, 0.35);
    return ball;
  }
  if (id === "tag") {
    const tree = new THREE.Group();
    const trunk = box(0.1, 0.45, 0.1, 0x6b3e22);
    trunk.position.y = 0.28;
    const puff = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), lit(0x2d6a4f));
    puff.position.y = 0.62;
    tree.add(trunk, puff);
    tree.position.set(-0.48, 0.16, 0.2);
    return tree;
  }
  if (id === "simon") {
    const step = box(0.55, 0.12, 0.28, 0xfffdf8);
    step.position.set(0.4, 0.24, 0.32);
    return step;
  }
  if (id === "hide") {
    const bush = new THREE.Mesh(new THREE.SphereGeometry(0.28, 10, 8), lit(0x40916c));
    bush.scale.set(1.2, 0.8, 1);
    bush.position.set(-0.42, 0.38, 0.22);
    return bush;
  }
  const chalk = box(0.46, 0.04, 0.46, 0xffd166);
  chalk.position.set(0.36, 0.2, 0.28);
  return chalk;
}

/** A standing preview of one place, with room on the lip for a cast member. */
export function buildGameCard(spec: PickCast, cleared: boolean): THREE.Group {
  const group = new THREE.Group();
  group.name = `pick-${spec.id}`;
  const frame = box(1.7, 2.15, 0.12, 0x6b3e22);
  frame.position.set(0, 1.28, -0.08);
  const rim = new THREE.Mesh(new THREE.BoxGeometry(1.58, 2.02, 0.08), lit(new THREE.Color(spec.rim).getHex()));
  rim.position.set(0, 1.28, -0.02);
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(1.42, 1.7),
    new THREE.MeshBasicMaterial({ map: poster(spec.id) }),
  );
  face.position.set(0, 1.42, 0.03);
  const lip = box(1.7, 0.16, 1.15, 0xe7d3b0);
  lip.position.set(0, 0.08, 0.42);
  const plaque = new THREE.Mesh(
    new THREE.PlaneGeometry(1.15, 0.36),
    new THREE.MeshBasicMaterial({ map: titleTex(spec.title, spec.rim), transparent: true }),
  );
  plaque.position.set(0, 2.12, 0.18);
  const flag = box(0.08, 0.36, 0.02, new THREE.Color(spec.rim).getHex());
  flag.position.set(0.7, 2.45, 0);
  flag.userData.swing = spec.title.length;
  group.add(frame, rim, face, lip, plaque, flag, propFor(spec.id));
  if (cleared) {
    const star = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), lit(0xffd166, { emissive: 0xffd166, emissiveIntensity: 0.4 }));
    star.position.set(0.62, 2.15, 0.12);
    group.add(star);
  }
  tagPick(group, `game:${spec.id}`);
  group.userData.bob = spec.title.length;
  group.userData.baseY = 0;
  return group;
}

/** The mini-test card. Only shown once the letter is ready. */
export function buildGoCard(): THREE.Group {
  const group = new THREE.Group();
  const slab = box(1.8, 0.22, 0.9, 0xffd166);
  slab.position.y = 0.11;
  const face = new THREE.Mesh(
    new THREE.PlaneGeometry(1.4, 0.46),
    new THREE.MeshBasicMaterial({ map: titleTex("Go", "#f4a261"), transparent: true }),
  );
  face.position.set(0, 0.55, 0.2);
  group.add(slab, face);
  tagPick(group, "mini");
  group.userData.bob = 1.2;
  group.userData.baseY = 0;
  return group;
}
