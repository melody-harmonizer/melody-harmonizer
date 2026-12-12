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

export type KeyMode = "major" | "minor";

export interface KeyCandidate {
  tonic: number; // pitch class 0..11 (0 = C)
  mode: KeyMode;
  score: number; // Pearson correlation, -1..1
  label: string; // e.g. "D minor"
}
