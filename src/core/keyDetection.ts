import { MODE_INTERVALS, MODE_ORDER, MODE_SHORT, type ModeName } from "./modes";
import type { KeyCandidate, MelodyNote } from "./types";

/** Pitch-class names used in key and chord labels. */
export const PITCH_CLASS_NAMES = [
  "C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B",
];

const MAJOR = MODE_INTERVALS.ionian;

/** Properly spelled notes of each major collection, indexed by root pitch class. */
const COLLECTION_NOTES: readonly (readonly string[])[] = [
  ["C", "D", "E", "F", "G", "A", "B"],
  ["C♯", "D♯", "E♯", "F♯", "G♯", "A♯", "B♯"],
  ["D", "E", "F♯", "G", "A", "B", "C♯"],
  ["E♭", "F", "G", "A♭", "B♭", "C", "D"],
  ["E", "F♯", "G♯", "A", "B", "C♯", "D♯"],
  ["F", "G", "A", "B♭", "C", "D", "E"],
  ["F♯", "G♯", "A♯", "B", "C♯", "D♯", "E♯"],
  ["G", "A", "B", "C", "D", "E", "F♯"],
  ["A♭", "B♭", "C", "D♭", "E♭", "F", "G"],
  ["A", "B", "C♯", "D", "E", "F♯", "G♯"],
  ["B♭", "C", "D", "E♭", "F", "G", "A"],
  ["B", "C♯", "D♯", "E", "F♯", "G♯", "A♯"],
];

const wrapPc = (pc: number) => ((pc % 12) + 12) % 12;

/** Human-readable name of the major collection with the given root, e.g. "C major collection". */
export const collectionLabel = (root: number): string =>
  `${PITCH_CLASS_NAMES[wrapPc(root)]} major collection`;

/** The seven notes of the major collection with the given root, in scale order. */
export const collectionNotes = (root: number): string[] => [
  ...COLLECTION_NOTES[wrapPc(root)],
];

/** Root of the major collection that contains `tonic` as a degree of `mode`. */
export function collectionRootOf(tonic: number, mode: ModeName): number {
  const degree = MODE_ORDER.indexOf(mode);
  return wrapPc(wrapPc(tonic) - MAJOR[degree]);
}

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
  /**
   * Weight of the triad cue: the diatonic triad of the candidate tonic is fully
   * present. With `triadByDuration` on, it is scaled by the share of the
   * melody's duration covered by the three triad notes.
   */
  triadWeight: number;
  /** Scale the triad bonus by the duration share of the triad (off = flat bonus). */
  triadByDuration: boolean;
  /**
   * Scale the ending/first-note cues by the note's duration relative to the
   * average note (shorter notes count less, up to full weight at the average).
   * Off by default: on GuitarSet it lowers full key from 45.0% to 39.4%.
   */
  durationScaledCues: boolean;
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
  /**
   * Candidates within this score distance from the winner are marked `tied`.
   * 0.15 flags the near-ties of the GuitarSet clean set (60% of the tracks
   * with the tuned defaults); exact zero-margin ties are always flagged.
   */
  tieThreshold: number;
}

export const DEFAULT_KEY_OPTIONS: KeyDetectionOptions = {
  endingWeight: 1,
  firstWeight: 1,
  relativeMajorGuard: true,
  durationWeight: 0.6,
  triadWeight: 0.5,
  triadByDuration: true,
  durationScaledCues: false,
  collectionWeight: 3,
  collectionGate: 0.15,
  tonalBonus: 0.1,
  maxCandidates: 6,
  tieThreshold: 0.15,
};

const pcOf = (midi: number) => wrapPc(midi);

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
  firstDuration: number;
  lastDuration: number;
  meanDuration: number;
}

function profileOf(notes: MelodyNote[]): Profile {
  const weight = new Array<number>(12).fill(0);
  for (const n of notes) weight[pcOf(n.midi)] += n.duration;
  const total = weight.reduce((s, v) => s + v, 0);
  return {
    weight,
    total,
    first: pcOf(notes[0].midi),
    last: pcOf(notes[notes.length - 1].midi),
    firstDuration: notes[0].duration,
    lastDuration: notes[notes.length - 1].duration,
    meanDuration: total / notes.length,
  };
}

/** Factor in (0, 1] for the first/last cue: short notes count less, long ones full. */
function cueDurationFactor(duration: number, meanDuration: number): number {
  return meanDuration > 0 ? Math.min(1, duration / meanDuration) : 1;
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
    const factor = o.durationScaledCues ? cueDurationFactor(p.lastDuration, p.meanDuration) : 1;
    score += o.endingWeight * factor;
    reasons.push(`ends on ${name}`);
  }
  if (p.first === tonic) {
    // A melody that starts on the relative major of its final note is
    // ambiguous: "C ... A" is usually A minor, not C major.
    const ambiguous = o.relativeMajorGuard && p.last === (tonic + 9) % 12;
    if (!ambiguous) {
      const factor = o.durationScaledCues ? cueDurationFactor(p.firstDuration, p.meanDuration) : 1;
      score += o.firstWeight * factor;
      reasons.push(`starts on ${name}`);
    }
  }

  const share = p.total > 0 ? p.weight[tonic] / p.total : 0;
  score += o.durationWeight * share;
  if (share >= 0.15) reasons.push(`${Math.round(share * 100)}% of the duration`);

  if (triad.every((pitchClass) => p.weight[pitchClass] > 0)) {
    if (o.triadByDuration) {
      const triadShare =
        p.total > 0
          ? triad.reduce((sum, pitchClass) => sum + p.weight[pitchClass], 0) / p.total
          : 0;
      score += o.triadWeight * triadShare;
      reasons.push(`${name} triad ${Math.round(triadShare * 100)}%`);
    } else {
      score += o.triadWeight;
      reasons.push(`${name} triad present`);
    }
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

  const scored: Omit<KeyCandidate, "label" | "tied" | "collectionLabel" | "collectionNotes">[] = [];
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
  if (scored.length === 0) return [];
  const best = scored[0].score;
  // A tie needs at least two candidates; the winner is marked as tied too, so
  // the winner's flag answers "is this result ambiguous?" and the other tied
  // candidates show what it is tied with.
  const hasTie = scored.length > 1 && best - scored[1].score <= o.tieThreshold;
  return scored
    .slice(0, o.maxCandidates)
    .map((c) => ({
      ...c,
      label: `${PITCH_CLASS_NAMES[c.tonic]} ${MODE_SHORT[c.mode]}`,
      collectionLabel: collectionLabel(c.collectionRoot),
      collectionNotes: collectionNotes(c.collectionRoot),
      tied: hasTie && best - c.score <= o.tieThreshold,
    }));
}

/**
 * The readings shown first in the interface: the highest-ranked candidate and,
 * when its mode is not Ionian, the Ionian reading of the same collection (same
 * seven notes, tonic moved to the collection root). The candidate pool must
 * include the collection's Ionian reading; pass a high `maxCandidates` when
 * calling `detectKey` for this purpose.
 */
export function primaryReadings(candidates: KeyCandidate[]): KeyCandidate[] {
  const best = candidates[0];
  if (!best) return [];
  if (best.mode === "ionian") return [best];
  const ionian = candidates.find(
    (c) => c.collectionRoot === best.collectionRoot && c.mode === "ionian",
  );
  return ionian ? [best, ionian] : [best];
}
