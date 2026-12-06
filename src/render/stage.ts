import * as THREE from "three";
import { parkCamera, type Solid } from "../game/feel";
import { clearGlMsg, guardContext, makeRenderer } from "./gl-guard.js";
import { SoftRenderer } from "./soft-renderer.js";
import { createParticles, type Particles } from "./fx";

export type Quality = "high" | "low" | "ultra";

export interface Aim {
  pos: THREE.Vector3;
  look: THREE.Vector3;
  fov: number;
}

interface StageRenderer {
  domElement: HTMLCanvasElement;
  isSoft?: boolean;
  mrjWeak?: boolean;
  mrjGpu?: string;
  shadowMap: { enabled: boolean };
  outputColorSpace: string;
  toneMapping: number;
  toneMappingExposure: number;
  setClearColor(color: number): void;
  setPixelRatio(n: number): void;
  getPixelRatio(): number;
  setSize(w: number, h: number, updateStyle?: boolean): void;
  render(scene: THREE.Scene, camera: THREE.Camera): void;
  dispose(): void;
}

const SKY_VERT = "varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }";
const SKY_FRAG = `
uniform vec3 top; uniform vec3 mid; uniform vec3 bot; uniform vec3 sun; uniform float uTime; varying vec3 vP;
void main(){
  float h = vP.y;
  vec3 c = h > 0.08 ? mix(mid, top, smoothstep(0.08, 0.7, h)) : mix(bot, mid, smoothstep(-0.05, 0.08, h));
  float s = max(0.0, dot(normalize(vP), sun));
  c += vec3(1.0, 0.93, 0.75) * (pow(s, 420.0) * 1.2 + pow(s, 12.0) * 0.32 + pow(s, 3.0) * 0.08);
  if (h > 0.05) {
    vec2 uv = vP.xz / (h + 0.35) * 1.4 + vec2(uTime * 0.012, 0.0);
    float cl = sin(uv.x * 1.8 + sin(uv.y * 1.5)) * 0.5 + 0.5;
    cl *= sin(uv.y * 2.2 - uv.x) * 0.5 + 0.5;
    float band = smoothstep(0.06, 0.2, h) * (1.0 - smoothstep(0.42, 0.8, h));
    c = mix(c, vec3(1.0, 0.99, 0.97), smoothstep(0.55, 0.86, cl) * band * 0.4);
  }
  gl_FragColor = vec4(c, 1.0);
}`;

export interface Stage {
  scene: THREE.Scene;
  camera: THREE.PerspectiveCamera;
  world: THREE.Group;
  fx: Particles;
  quality: Quality;
  soft: boolean;
  aim(next: Aim): void;
  kick(amount: number): void;
  punch(): void;
  setSky(top: number, mid: number, bot: number): void;
  setFog(color: number, near: number, far: number): void;
  setBlockers(solids: Solid[]): void;
  update(realDt: number): void;
  render(): void;
}

export function createStage(host: HTMLElement): Stage {
  const params = new URLSearchParams(location.search);
  const forced = params.get("quality");
  let renderer = makeRenderer(THREE, {
    antialias: (window.devicePixelRatio || 1) < 1.5,
    powerPreference: "high-performance",
    alpha: false,
  }) as StageRenderer;
  const weak = !!renderer.mrjWeak;
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.08;
  renderer.setClearColor(0xc8ecff);
  renderer.domElement.className = "stage";
  host.appendChild(renderer.domElement);

  const scene = new THREE.Scene();
  scene.userData.softSky = ["#3aa0ff", "#9ad7ff", "#fff1d6"];
  const camera = new THREE.PerspectiveCamera(44, 1, 0.08, 240);
  let blockers: Solid[] = [];
  const world = new THREE.Group();
  scene.add(world);

  const skyMat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      top: { value: new THREE.Color(0x3aa0ff) },
      mid: { value: new THREE.Color(0x9ad7ff) },
      bot: { value: new THREE.Color(0xfff1d6) },
      sun: { value: new THREE.Vector3(0.45, 0.55, -0.7).normalize() },
      uTime: { value: 0 },
    },
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(180, 20, 12), skyMat);
  scene.add(sky);

  scene.add(new THREE.HemisphereLight(0xfff4e0, 0x7d9a6a, 1.25));
  const sun = new THREE.DirectionalLight(0xfff1d2, 1.7);
  sun.position.set(8, 14, 6);
  scene.add(sun);
  if (!renderer.isSoft) {
    const gl = renderer as unknown as THREE.WebGLRenderer;
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = THREE.PCFSoftShadowMap;
    sun.castShadow = true;
    sun.shadow.mapSize.set(1024, 1024);
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 48;
    sun.shadow.camera.left = -18;
    sun.shadow.camera.right = 18;
    sun.shadow.camera.top = 18;
    sun.shadow.camera.bottom = -18;
    sun.shadow.bias = -0.0008;
    sun.shadow.normalBias = 0.04;
  }
  const rim = new THREE.DirectionalLight(0x9ecfff, 0.45);
  rim.position.set(-8, 6, -10);
  scene.add(rim);

  const fx = createParticles(480);
  scene.add(fx.points);

  const desired: Aim = {
    pos: new THREE.Vector3(0, 2.2, 7),
    look: new THREE.Vector3(0, 1.1, 0),
    fov: 44,
  };
  const camPos = desired.pos.clone();
  const camLook = desired.look.clone();
  let trauma = 0;
  let fovKick = 0;
  let quality: Quality = forced === "low" || forced === "ultra" || forced === "high" ? forced : weak ? "ultra" : "high";
  let lowLocked = !!forced || weak;
  let fpsAcc = 0;
  let fpsN = 0;
  let fpsWin = 0;
  const dpr = window.devicePixelRatio || 1;

  function applyQuality(): void {
    const cap = quality === "high" ? 1.6 : quality === "low" ? 1 : 0.7;
    renderer.setPixelRatio(Math.min(dpr, renderer.isSoft ? 0.75 : cap));
    fx.setBudget(quality === "high" ? 1 : quality === "low" ? 0.55 : 0.3);
    resize();
  }

  function resize(): void {
    const w = host.clientWidth || window.innerWidth;
    const h = host.clientHeight || window.innerHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1, h);
    camera.updateProjectionMatrix();
    const pr = renderer.getPixelRatio();
    fx.setScale((h * pr) / (2 * Math.tan((camera.fov * Math.PI) / 360)));
  }

  function useSoft(): void {
    const next = new SoftRenderer() as unknown as StageRenderer;
    next.domElement.className = "stage";
    next.setClearColor(0xc8ecff);
    renderer.domElement.replaceWith(next.domElement);
    try {
      renderer.dispose();
    } catch {
      /* the context is already gone */
    }
    renderer = next;
    lowLocked = true;
    quality = "ultra";
    clearGlMsg(host);
    applyQuality();
  }

  window.addEventListener("resize", resize);
  applyQuality();
  guardContext(renderer, host, {
    onRestored: () => {
      if (quality === "high") quality = "low";
      applyQuality();
    },
    onFallback: useSoft,
  });

  let clock = 0;
  return {
    scene,
    camera,
    world,
    fx,
    get quality() {
      return quality;
    },
    get soft() {
      return !!renderer.isSoft;
    },
    aim(next) {
      desired.pos.copy(next.pos);
      desired.look.copy(next.look);
      desired.fov = next.fov;
    },
    kick(amount) {
      trauma = Math.min(1, trauma + amount);
    },
    punch() {
      fovKick = Math.min(1.4, fovKick + 0.7);
    },
    setSky(top, mid, bot) {
      skyMat.uniforms.top.value.set(top);
      skyMat.uniforms.mid.value.set(mid);
      skyMat.uniforms.bot.value.set(bot);
      const hex = (n: number) => "#" + n.toString(16).padStart(6, "0");
      scene.userData.softSky = [hex(top), hex(mid), hex(bot)];
    },
    setFog(color, near, far) {
      scene.fog = new THREE.Fog(color, near, far);
    },
    setBlockers(solids) {
      blockers = solids;
    },
    update(realDt) {
      clock += realDt;
      skyMat.uniforms.uTime.value = clock;
      const k = 1 - Math.exp(-realDt * 5);
      camPos.lerp(desired.pos, k);
      camLook.lerp(desired.look, k);
      camera.position.copy(camPos);
      if (trauma > 0) {
        const s = trauma * trauma * 0.28;
        const wobble = clock * 40;
        camera.position.x += Math.sin(wobble * 1.3) * s;
        camera.position.y += Math.sin(wobble * 1.7 + 1) * s;
        camera.position.z += Math.sin(wobble * 1.1 + 2) * s * 0.4;
        trauma = Math.max(0, trauma - realDt * 1.5);
      }
      if (blockers.length) {
        const held = parkCamera(camera.position.x, camera.position.z, blockers, 1.05);
        camera.position.x = held.x;
        camera.position.z = held.z;
      }
      camera.lookAt(camLook);
      fovKick = Math.max(0, fovKick - realDt * 1.4);
      const fov = desired.fov + fovKick * 5;
      if (Math.abs(camera.fov - fov) > 0.04) {
        camera.fov += (fov - camera.fov) * Math.min(1, realDt * 5);
        camera.updateProjectionMatrix();
        resize();
      }
      sky.position.copy(camera.position);
      fx.update(realDt);
      if (!lowLocked) {
        fpsAcc += realDt;
        fpsN += 1;
        fpsWin += realDt;
        if (fpsWin >= 2) {
          const fps = fpsN / Math.max(0.001, fpsAcc);
          fpsAcc = 0;
          fpsN = 0;
          fpsWin = 0;
          if (fps < 42 && quality === "high") {
            quality = "low";
            applyQuality();
          } else if (fps < 28 && quality === "low") {
            quality = "ultra";
            lowLocked = true;
            applyQuality();
          }
        }
      }
    },
    render() {
      world.traverse((obj) => {
        const mesh = obj as THREE.Mesh;
        if (!mesh.isMesh || mesh.userData.shaded) return;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.userData.shaded = 1;
      });
      renderer.render(scene, camera);
    },
  };
}
