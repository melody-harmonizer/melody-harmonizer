import type { ModeName } from "./modes";

/** Raw note produced by Basic Pitch (may be polyphonic and noisy). */
export interface RawNote {
  startTimeSeconds: number;
  durationSeconds: number;
  pitchMidi: number;
  amplitude: number;
}

/** Melody note after cleanup: the contract between transcription and analysis. */
export interface MelodyNote {
  midi: number;
  start: number;
  duration: number;
  amplitude: number;
}

export interface KeyCandidate {
  tonic: number; // pitch class 0..11 (0 = C)
  mode: ModeName; // rotation of the tonic inside the collection
  collectionRoot: number; // root of the major scale that contains the notes
  collectionLabel: string; // e.g. "C major collection"
  collectionNotes: string[]; // the seven notes of the collection, e.g. ["C", "D", ...]
  score: number; // higher is better; only meaningful as a ranking
  label: string; // e.g. "D dorian"
  reasons: string[]; // why this tonic was proposed, for the interface
  /** True when this candidate is within tieThreshold of the winner (winner included). */
  tied: boolean;
}
