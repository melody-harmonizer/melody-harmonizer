/** Nota grezza prodotta da Basic Pitch (può essere polifonica e rumorosa). */
export interface RawNote {
  startTimeSeconds: number;
  durationSeconds: number;
  pitchMidi: number;
  amplitude: number;
}

/** Nota della melodia dopo la pulizia: è il "contratto" tra trascrizione e analisi. */
export interface MelodyNote {
  midi: number;
  start: number;
  duration: number;
  amplitude: number;
}

export type KeyMode = "major" | "minor";

export interface KeyCandidate {
  tonic: number; // pitch class 0..11 (0 = Do)
  mode: KeyMode;
  score: number; // correlazione di Pearson, -1..1
  label: string; // es. "Re minore"
}
