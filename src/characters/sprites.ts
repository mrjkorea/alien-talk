import type { CastId, ViewId } from "./rig";

/** One cut-out part from data/at_rig_<who>.json (see docs/rig.md). */
export interface RigJsonPart {
  id: string;
  part: string;
  parent: string | null;
  z: number;
  origin: [number, number];
  pivot: [number, number];
  size: [number, number];
  swap_of?: string;
  overlay?: boolean;
}

export interface RigJsonView {
  alias_of?: ViewId;
  note?: string;
  height?: number;
  parts?: RigJsonPart[];
}

export type PoseTable = Record<string, Record<string, number | number[] | string[]>>;

export interface RigJson {
  character: CastId;
  views: Partial<Record<ViewId, RigJsonView>>;
  poses?: Partial<Record<ViewId, PoseTable>>;
}

const CAST: CastId[] = ["amy", "ben", "mia", "sam", "alien", "zoey"];
const RIGS = new Map<CastId, RigJson>();

export async function loadRigs(base: string): Promise<void> {
  await Promise.all(
    CAST.map(async (who) => {
      try {
        const res = await fetch(`${base}data/at_rig_${who}.json`);
        if (res.ok) RIGS.set(who, (await res.json()) as RigJson);
      } catch {
        /* the vector stand-in stays */
      }
    }),
  );
}

export function rigFor(who: CastId): RigJson | undefined {
  return RIGS.get(who);
}

/** Resolve a view (following alias_of) to its parts and the pose table for it. */
export function viewParts(who: CastId, view: ViewId): { parts: RigJsonPart[]; poses: PoseTable; real: ViewId } | null {
  const rig = RIGS.get(who);
  if (!rig) return null;
  let v: ViewId = view;
  for (let i = 0; i < 3; i++) {
    const entry = rig.views[v];
    if (!entry) return null;
    if (entry.alias_of) {
      v = entry.alias_of;
      continue;
    }
    if (!entry.parts?.length) return null;
    return { parts: entry.parts, poses: (rig.poses?.[v] || {}) as PoseTable, real: v };
  }
  return null;
}
