import type { MelodyNote, RawNote } from "./types";

export interface CleanupOptions {
  /** Note più brevi (secondi) vengono scartate. */
  minDuration: number;
  /** Note con ampiezza inferiore vengono scartate (0..1). */
  minAmplitude: number;
  /** Note uguali separate da meno di questo intervallo (s) vengono unite. */
  mergeGap: number;
}

export const DEFAULT_CLEANUP: CleanupOptions = {
  minDuration: 0.08,
  minAmplitude: 0.15,
  mergeGap: 0.06,
};

/**
 * Trasforma l'output polifonico di Basic Pitch in una melodia monofonica:
 * dove due note si sovrappongono vince quella con ampiezza maggiore.
 */
export function cleanupMonophonic(
  raw: RawNote[],
  options: Partial<CleanupOptions> = {},
): MelodyNote[] {
  const o = { ...DEFAULT_CLEANUP, ...options };

  const candidates: MelodyNote[] = raw
    .filter((n) => n.durationSeconds >= o.minDuration && n.amplitude >= o.minAmplitude)
    .map((n) => ({
      midi: Math.round(n.pitchMidi),
      start: n.startTimeSeconds,
      duration: n.durationSeconds,
      amplitude: n.amplitude,
    }))
    .sort((a, b) => a.start - b.start || b.amplitude - a.amplitude);

  const out: MelodyNote[] = [];

  for (const note of candidates) {
    const last = out[out.length - 1];
    if (!last) {
      out.push({ ...note });
      continue;
    }
    const lastEnd = last.start + last.duration;
    if (note.start >= lastEnd) {
      out.push({ ...note });
      continue;
    }
    if (note.amplitude > last.amplitude) {
      // la nuova nota è più forte: accorcia la precedente
      last.duration = note.start - last.start;
      if (last.duration < o.minDuration) out.pop();
      out.push({ ...note });
    } else {
      // la precedente è più forte: la nuova parte dopo di lei, se avanza abbastanza
      const noteEnd = note.start + note.duration;
      const remaining = noteEnd - lastEnd;
      if (remaining >= o.minDuration) {
        out.push({ ...note, start: lastEnd, duration: remaining });
      }
    }
  }

  // unisce note identiche quasi adiacenti
  const merged: MelodyNote[] = [];
  for (const note of out) {
    const prev = merged[merged.length - 1];
    if (prev && prev.midi === note.midi && note.start - (prev.start + prev.duration) <= o.mergeGap) {
      prev.duration = note.start + note.duration - prev.start;
      prev.amplitude = Math.max(prev.amplitude, note.amplitude);
    } else {
      merged.push(note);
    }
  }
  return merged;
}
