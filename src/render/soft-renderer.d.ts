export class SoftRenderer {
  domElement: HTMLCanvasElement;
  isSoft: boolean;
  mrjWeak: boolean;
  mrjGpu: string;
  shadowMap: { enabled: boolean };
  outputColorSpace: string;
  toneMapping: number;
  toneMappingExposure: number;
  setClearColor(color: number): void;
  setPixelRatio(n: number): void;
  getPixelRatio(): number;
  setSize(w: number, h: number, updateStyle?: boolean): void;
  render(scene: unknown, camera: unknown): void;
  dispose(): void;
}
