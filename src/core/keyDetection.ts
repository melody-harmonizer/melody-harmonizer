import { MODE_INTERVALS, MODE_ORDER, MODE_SHORT, type ModeName } from "./modes";
import type { KeyCandidate, MelodyNote } from "./types";

/** Pitch-class names used in key and chord labels. */
export const PITCH_CLASS_NAMES = [
  "C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B",
];

const MAJOR = MODE_INTERVALS.ionian;

/**
 * The note (in semitones above the tonic) that tells a mode apart from its
 * closest tonal reading: the major 6th for dorian, the flat 2nd for phrygian,
 * the augmented 4th for lydian, the flat 7th for mixolydian.
 *
 * If the melody never uses it, the mode is not supported by the notes and is
 * not proposed at all. Without this check a melody that simply avoids its 7th
 * degree would be "compatible" with ionian, mixolydian and dorian at once.
 */
const CHARACTERISTIC_DEGREE: Partial<Record<ModeName, number>> = {
  dorian: 9,
  phrygian: 1,
  lydian: 6,
  mixolydian: 10,
  locrian: 6,
};

export interface KeyDetectionOptions {
  /** Weight of the cue "the melody ends on this note". */
  endingWeight: number;
  /** Weight of the cue "the melody starts on this note". */
  firstWeight: number;
  /**
   * When the melody starts on the relative major of its final note, the first
   * note is ambiguous: C ... A reads as A minor, not C major. With this on, the
   * "starts on" cue is ignored for that tonic.
   */
  relativeMajorGuard: boolean;
  /** Weight of the cue "this note carries a large share of the duration". */
  durationWeight: number;
  /** Weight of the cue "the diatonic triad of this note is fully present". */
  triadWeight: number;
  /** How much the collection fit counts compared with the tonic cues. */
  collectionWeight: number;
  /**
   * How much worse than the best collection a collection may be and still be
   * considered. 0.15 means "up to 7.5% of the duration outside the scale".
   */
  collectionGate: number;
  /** Bonus for the two tonal readings (ionian, aeolian), the default in tonal music. */
  tonalBonus: number;
  /** How many candidates are returned. */
  maxCandidates: number;
}

export const DEFAULT_KEY_OPTIONS: KeyDetectionOptions = {
  endingWeight: 1,
  firstWeight: 1,
  relativeMajorGuard: true,
  durationWeight: 0.6,
  triadWeight: 0.8,
  collectionWeight: 3,
  collectionGate: 0.15,
  tonalBonus: 0.1,
  maxCandidates: 6,
};

const pcOf = (midi: number) => ((midi % 12) + 12) % 12;

/** One of the 12 major scales, as 7 pitch classes in scale-degree order. */
function majorScale(root: number): number[] {
  return MAJOR.map((i) => (i + root) % 12);
}

/** Duration-weighted pitch-class histogram plus the first and last note. */
interface Profile {
  weight: number[]; // 12 slots
  total: number;
  first: number;
  last: number;
}

function profileOf(notes: MelodyNote[]): Profile {
  const weight = new Array<number>(12).fill(0);
  for (const n of notes) weight[pcOf(n.midi)] += n.duration;
  return {
    weight,
    total: weight.reduce((s, v) => s + v, 0),
    first: pcOf(notes[0].midi),
    last: pcOf(notes[notes.length - 1].midi),
  };
}

/**
 * How well a collection explains the melody: 1 when every note is inside it,
 * 0 when the weight is split evenly, negative when most of it is outside.
 */
function collectionFit(p: Profile, scale: number[]): number {
  if (p.total === 0) return 0;
  const set = new Set(scale);
  let inside = 0;
  for (let i = 0; i < 12; i++) if (set.has(i)) inside += p.weight[i];
  return (inside - (p.total - inside)) / p.total;
}

/** Evidence that the given degree of the collection is the tonic. */
function tonicEvidence(
  p: Profile,
  scale: number[],
  degree: number,
  o: KeyDetectionOptions,
): { score: number; reasons: string[] } {
  const tonic = scale[degree];
  const triad = [scale[degree], scale[(degree + 2) % 7], scale[(degree + 4) % 7]];
  const name = PITCH_CLASS_NAMES[tonic];
  const reasons: string[] = [];
  let score = 0;

  if (p.last === tonic) {
    score += o.endingWeight;
    reasons.push(`ends on ${name}`);
  }
  if (p.first === tonic) {
    // A melody that starts on the relative major of its final note is
    // ambiguous: "C ... A" is usually A minor, not C major.
    const ambiguous = o.relativeMajorGuard && p.last === (tonic + 9) % 12;
    if (!ambiguous) {
      score += o.firstWeight;
      reasons.push(`starts on ${name}`);
    }
  }

  const share = p.total > 0 ? p.weight[tonic] / p.total : 0;
  score += o.durationWeight * share;
  if (share >= 0.15) reasons.push(`${Math.round(share * 100)}% of the duration`);

  if (triad.every((pitchClass) => p.weight[pitchClass] > 0)) {
    score += o.triadWeight;
    reasons.push(`${name} triad present`);
  }

  return { score, reasons };
}

/**
 * Ranks (collection, tonic) pairs, from most to least likely.
 *
 * The two stages answer two different questions: the collection comes from the
 * whole duration histogram (which 7 notes), the tonic from the emphasis (first
 * note, last note, duration share, tonic triad). The mode is not estimated: it
 * is the rotation of the tonic inside the collection, so a melody using
 * D E F G A B C with D as its home comes out as "D dorian", not "C major".
 */
export function detectKey(
  notes: MelodyNote[],
  options: Partial<KeyDetectionOptions> = {},
): KeyCandidate[] {
  if (notes.length === 0) return [];
  const o = { ...DEFAULT_KEY_OPTIONS, ...options };
  const p = profileOf(notes);

  const scored: Omit<KeyCandidate, "label">[] = [];
  const scales = Array.from({ length: 12 }, (_, root) => majorScale(root));
  const fits = scales.map((scale) => collectionFit(p, scale));
  const bestFit = Math.max(...fits);

  for (let root = 0; root < 12; root++) {
    // A collection with notes outside it is not a candidate: the harmoniser
    // would build chords on notes the melody does not play.
    if (fits[root] < bestFit - o.collectionGate) continue;
    const scale = scales[root];
    const fit = fits[root];
    for (let degree = 0; degree < 7; degree++) {
      const mode = MODE_ORDER[degree];
      const tonic = scale[degree];
      const characteristic = CHARACTERISTIC_DEGREE[mode];
      if (characteristic !== undefined && p.weight[(tonic + characteristic) % 12] === 0) continue;
      const evidence = tonicEvidence(p, scale, degree, o);
      const tonal = mode === "ionian" || mode === "aeolian" ? o.tonalBonus : 0;
      scored.push({
        tonic,
        mode,
        collectionRoot: root,
        score: o.collectionWeight * fit + evidence.score + tonal,
        reasons: evidence.reasons,
      });
    }
  }

  scored.sort((a, b) => b.score - a.score || a.tonic - b.tonic);
  return scored
    .slice(0, o.maxCandidates)
    .map((c) => ({ ...c, label: `${PITCH_CLASS_NAMES[c.tonic]} ${MODE_SHORT[c.mode]}` }));
}
