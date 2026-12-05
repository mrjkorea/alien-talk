/** Shapes of the curriculum JSON. The engine reads these at runtime. */

export interface LookalikeRule {
  pair: [string, string];
  newer: string;
  older: string;
}

export interface DistractorRules {
  pool?: string;
  exclude_heard_letters?: string;
  c_k_equivalent?: string;
  lookalikes?: LookalikeRule[];
  lookalike_rule?: string;
  beep?: string;
  suggested_choice_counts?: string;
  wrong_tap?: string;
}

export interface LetterCall {
  syl: string;
  available_from_index: number;
}

export interface LetterEntry {
  letter: string;
  index: number;
  group: number;
  stage?: number;
  position_in_group?: number;
  type?: string;
  taught_through?: string[];
  position?: string;
  sound?: { ipa?: string; plain?: string };
  sound_asset: string;
  game_call: string;
  game_call_ipa?: string;
  game_call_asset: string;
  calls?: LetterCall[];
  vc?: string[];
  cvc?: string[];
  choice_note?: string;
  also_correct_in_sound_mode?: string[];
}

export interface SyllablesFile {
  schema?: string;
  groups: string[][];
  order: string[];
  rules?: string[];
  distractor_rules: DistractorRules;
  lookalike_pairs?: string[][];
  letters: LetterEntry[];
}

export interface ManifestEntry {
  id: string;
  type: string;
  file?: string;
  letter?: string;
  group?: number;
  stage?: number | string;
  slide?: number;
  slot?: string;
  voice?: string;
  script?: string;
  ipa?: string;
  linked_line?: string;
  notes?: string;
  [key: string]: unknown;
}

export interface ManifestPartInfo {
  file: string;
  entries?: number;
  description?: string;
}

export interface ManifestFile {
  schema?: string;
  project?: string;
  naming?: Record<string, string>;
  /** Present on a part file. The index leaves this out and points at `parts`. */
  entries?: ManifestEntry[];
  parts?: Record<string, ManifestPartInfo>;
  total_entries?: number;
}

export type Mode = "sound" | "name";

export interface Choice {
  id: string;
  label: string;
  assetId: string;
}

/** Question set consumed by every game. */
export interface Question {
  mode: Mode;
  target: string;
  choices: Choice[];
  assetId: string;
  correct: string[];
  callText: string;
  /** True when this item recycles an earlier letter instead of the one being taught. */
  review?: boolean;
}

export interface NarrowState {
  misses: number;
  narrowed: boolean;
  hitsSinceNarrow: number;
}

export const BEEP_ID = "beep";
export const BEEP_ASSET = "at_line_alien_beep";
export const BEEP_ICON = "at_img_prop_beep_icon";
