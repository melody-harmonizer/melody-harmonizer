import type { KeyCandidate, KeyMode, MelodyNote } from "./types";

export type ProfileName = "temperley" | "krumhansl";

/** Key profiles (weight of each chromatic degree relative to the tonic). */
const PROFILES: Record<ProfileName, Record<KeyMode, number[]>> = {
  krumhansl: {
    major: [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88],
    minor: [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17],
  },
  temperley: {
    major: [5.0, 2.0, 3.5, 2.0, 4.5, 4.0, 2.0, 4.5, 2.0, 3.5, 1.5, 4.0],
    minor: [5.0, 2.0, 3.5, 4.5, 2.0, 4.0, 2.0, 4.5, 3.5, 2.0, 1.5, 4.0],
  },
};

export const PITCH_CLASS_NAMES = [
  "C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B",
];

const SCALES: Record<KeyMode, number[]> = {
  major: [0, 2, 4, 5, 7, 9, 11],
  minor: [0, 2, 3, 5, 7, 8, 10], // natural minor
};

export interface KeyDetectionOptions {
  profile: ProfileName;
  /** Weight multiplier for the last note (usually the tonic). */
  endingBoost: number;
}

export const DEFAULT_KEY_OPTIONS: KeyDetectionOptions = {
  profile: "temperley",
  endingBoost: 1.5,
};

/** Duration-weighted histogram of the 12 pitch classes. */
export function pitchClassHistogram(notes: MelodyNote[], endingBoost = 1): number[] {
  const hist = new Array<number>(12).fill(0);
  notes.forEach((n, i) => {
    const boost = i === notes.length - 1 ? endingBoost : 1;
    hist[((n.midi % 12) + 12) % 12] += n.duration * boost;
  });
  return hist;
}

function pearson(a: number[], b: number[]): number {
  const n = a.length;
  const ma = a.reduce((s, v) => s + v, 0) / n;
  const mb = b.reduce((s, v) => s + v, 0) / n;
  let num = 0, da = 0, db = 0;
  for (let i = 0; i < n; i++) {
    num += (a[i] - ma) * (b[i] - mb);
    da += (a[i] - ma) ** 2;
    db += (b[i] - mb) ** 2;
  }
  return da === 0 || db === 0 ? 0 : num / Math.sqrt(da * db);
}

/** Returns the 24 keys, from most to least likely. */
export function detectKey(
  notes: MelodyNote[],
  options: Partial<KeyDetectionOptions> = {},
): KeyCandidate[] {
  const o = { ...DEFAULT_KEY_OPTIONS, ...options };
  if (notes.length === 0) return [];

  const hist = pitchClassHistogram(notes, o.endingBoost);
  const result: KeyCandidate[] = [];

  for (const mode of ["major", "minor"] as KeyMode[]) {
    const profile = PROFILES[o.profile][mode];
    for (let tonic = 0; tonic < 12; tonic++) {
      // rotated profile: degree 0 lands on the candidate tonic
      const rotated = profile.map((_, pc) => profile[(pc - tonic + 12) % 12]);
      result.push({
        tonic,
        mode,
        score: pearson(hist, rotated),
        label: `${PITCH_CLASS_NAMES[tonic]} ${mode === "major" ? "major" : "minor"}`,
      });
    }
  }
  return result.sort((a, b) => b.score - a.score);
}

/** Pitch classes (0..11) of the diatonic scale of a key. */
export function scalePitchClasses(key: Pick<KeyCandidate, "tonic" | "mode">): number[] {
  return SCALES[key.mode].map((d) => (d + key.tonic) % 12);
}
