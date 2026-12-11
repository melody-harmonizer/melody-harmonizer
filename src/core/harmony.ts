import { PITCH_CLASS_NAMES } from "./keyDetection";
import type { Window } from "./grid";
import { viterbi } from "./viterbi";

export type ModeName = "ionian" | "dorian" | "phrygian" | "lydian" | "mixolydian" | "aeolian";
export type ChordType = "triad" | "seventh";

export const MODE_INTERVALS: Record<ModeName, number[]> = {
  ionian: [0, 2, 4, 5, 7, 9, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  aeolian: [0, 2, 3, 5, 7, 8, 10],
};

export const MODE_LABELS: Record<ModeName, string> = {
  ionian: "ionico (maggiore)",
  dorian: "dorico",
  phrygian: "frigio",
  lydian: "lidio",
  mixolydian: "misolidio",
  aeolian: "eolio (minore naturale)",
};

export interface ChordChoice {
  degree: number; // 0..6
  root: number; // pitch class
  pcs: number[]; // pitch class delle note dell'accordo, dalla fondamentale in su
  name: string;
  numeral: string;
}

export interface HarmonizedWindow extends Window {
  /** choices[0] è l'accordo scelto da Viterbi; le altre sono le alternative migliori. */
  choices: ChordChoice[];
}

export interface HarmonyOptions {
  tonic: number;
  mode: ModeName;
  chordType: ChordType;
}

/* ---- Tabelle dei pesi (valori di partenza, da tarare all'ascolto) ---- */
const PRIOR_MAJOR = [1, 0.5, 0.25, 0.8, 0.9, 0.6, 0.1]; // peso di ogni grado (I..VII)
const PRIOR_MINOR = [1, 0.1, 0.5, 0.7, 0.4, 0.6, 0.5];
const MINOR_LIKE = new Set<ModeName>(["dorian", "phrygian", "aeolian"]);
const CHARACTERISTIC: Partial<Record<ModeName, number>> = { dorian: 3, phrygian: 1, lydian: 1, mixolydian: 6 };
// peso della transizione in base a quanti gradi si sale (0 = stesso accordo)
const TRANSITION = [0.2, 0.3, 0.2, 0.6, 0.5, 0.2, 0.5];
export const WEIGHTS = { fit: 4, characteristic: 0.3, start: 1, end: 1.5 };

const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII"];
const QUALITY: Record<string, string> = {
  "4,7": "", "3,7": "m", "3,6": "°", "4,8": "+",
  "4,7,11": "maj7", "4,7,10": "7", "3,7,10": "m7", "3,6,10": "m7♭5", "3,6,9": "°7", "3,7,11": "m(maj7)",
};

export const scalePcs = (tonic: number, mode: ModeName) => MODE_INTERVALS[mode].map((i) => (i + tonic) % 12);

export function buildChords(tonic: number, mode: ModeName, type: ChordType): ChordChoice[] {
  const s = scalePcs(tonic, mode);
  return s.map((root, d) => {
    const pcs = [s[d], s[(d + 2) % 7], s[(d + 4) % 7], s[(d + 6) % 7]].slice(0, type === "triad" ? 3 : 4);
    const rel = pcs.slice(1).map((p) => (p - root + 12) % 12);
    const third = rel[0], fifth = rel[1];
    const numeral = (third === 3 ? ROMAN[d].toLowerCase() : ROMAN[d]) + (fifth === 6 ? "°" : fifth === 8 ? "+" : "");
    return { degree: d, root, pcs, name: PITCH_CLASS_NAMES[root] + (QUALITY[rel.join(",")] ?? "?"), numeral };
  });
}

/** Note MIDI per la riproduzione: fondamentale nell'ottava 3, poi le altre note impilate. */
export function chordMidi(c: ChordChoice): number[] {
  const base = 48 + c.root;
  return c.pcs.map((p) => base + ((p - c.root + 12) % 12));
}

/** Quanto l'accordo si adatta alle note della finestra: da -0.5 a 1. Le note sul primo battito contano il doppio. */
function fit(w: Window, c: ChordChoice): number {
  let total = 0, inside = 0;
  for (const n of w.notes) {
    const weight = n.overlap * (Math.abs(n.start - w.start) < 0.12 ? 2 : 1);
    total += weight;
    if (c.pcs.includes(((n.midi % 12) + 12) % 12)) inside += weight;
  }
  return total === 0 ? 0 : (inside - 0.5 * (total - inside)) / total;
}

/** Sceglie un accordo diatonico per ogni finestra con Viterbi. La tonica e il modo cambiano solo i pesi funzionali. */
export function harmonize(windows: Window[], o: HarmonyOptions): HarmonizedWindow[] {
  if (windows.length === 0) return [];
  const chords = buildChords(o.tonic, o.mode, o.chordType);
  const prior = (MINOR_LIKE.has(o.mode) ? PRIOR_MINOR : PRIOR_MAJOR).map(
    (p, d) => p + (CHARACTERISTIC[o.mode] === d ? WEIGHTS.characteristic : 0),
  );
  const emit = windows.map((w) => chords.map((c, d) => WEIGHTS.fit * fit(w, c) + prior[d]));
  const start = chords.map((_, d) => (d === 0 ? WEIGHTS.start : 0));
  const end = chords.map((_, d) => (d === 0 ? WEIGHTS.end : 0));
  const { path, through } = viterbi(emit, (a, b) => TRANSITION[(b - a + 7) % 7], start, end);

  return windows.map((w, t) => {
    const others = chords
      .map((_, d) => d)
      .filter((d) => d !== path[t])
      .sort((a, b) => through[t][b] - through[t][a])
      .slice(0, 2);
    return { ...w, choices: [path[t], ...others].map((d) => chords[d]) };
  });
}
