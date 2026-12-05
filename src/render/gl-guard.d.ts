export function makeRenderer(THREE: unknown, opts: object): RendererLike;
export function guardContext(
  renderer: RendererLike,
  host: HTMLElement,
  opts?: { onRestored?: (count: number) => void; onFallback?: () => void; waitMs?: number },
): { lost: boolean; count: number };
export function clearGlMsg(host: HTMLElement): void;
export function showGlFatal(app: HTMLElement, title: string, err: unknown): void;

export interface RendererLike {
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
  render(scene: unknown, camera: unknown): void;
  dispose(): void;
}
