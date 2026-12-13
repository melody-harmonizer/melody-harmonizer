/**
 * The seven diatonic modes and their intervals above the tonic.
 *
 * A key is a pair (collection, tonic): the collection is one of the 12 major
 * scales, the tonic is one of its 7 notes, and the rotation of the tonic inside
 * the collection gives the mode. That is why `MODE_ORDER` is in scale-degree
 * order: `MODE_ORDER[i]` is the mode whose tonic is the i-th degree.
 */

export type ModeName =
  | "ionian"
  | "dorian"
  | "phrygian"
  | "lydian"
  | "mixolydian"
  | "aeolian"
  | "locrian";

/** Scale-degree order: index 0 is the collection root, index 6 its leading tone. */
export const MODE_ORDER: ModeName[] = [
  "ionian",
  "dorian",
  "phrygian",
  "lydian",
  "mixolydian",
  "aeolian",
  "locrian",
];

export const MODE_INTERVALS: Record<ModeName, number[]> = {
  ionian: [0, 2, 4, 5, 7, 9, 11],
  dorian: [0, 2, 3, 5, 7, 9, 10],
  phrygian: [0, 1, 3, 5, 7, 8, 10],
  lydian: [0, 2, 4, 6, 7, 9, 11],
  mixolydian: [0, 2, 4, 5, 7, 9, 10],
  aeolian: [0, 2, 3, 5, 7, 8, 10],
  locrian: [0, 1, 3, 5, 6, 8, 10],
};

/** Short names, used in key labels: "C major", "A minor", "D dorian". */
export const MODE_SHORT: Record<ModeName, string> = {
  ionian: "major",
  dorian: "dorian",
  phrygian: "phrygian",
  lydian: "lydian",
  mixolydian: "mixolydian",
  aeolian: "minor",
  locrian: "locrian",
};
