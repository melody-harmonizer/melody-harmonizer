import type { MelodyNote, RawNote } from "./types";

export interface CleanupOptions {
  /** Notes shorter than this (seconds) are discarded. */
  minDuration: number;
  /** Notes quieter than this are discarded (0..1). */
  minAmplitude: number;
  /** Identical notes separated by less than this gap (s) are joined. */
  mergeGap: number;
}

export const DEFAULT_CLEANUP: CleanupOptions = {
  minDuration: 0.08,
  minAmplitude: 0.15,
  mergeGap: 0.06,
};

/**
 * Turns the polyphonic output of Basic Pitch into a monophonic melody:
 * where two notes overlap, the one with the greater amplitude wins.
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
      // the new note is stronger: shorten the previous one
      last.duration = note.start - last.start;
      if (last.duration < o.minDuration) out.pop();
      out.push({ ...note });
    } else {
      // the previous one is stronger: the new note starts after it, if there is room
      const noteEnd = note.start + note.duration;
      const remaining = noteEnd - lastEnd;
      if (remaining >= o.minDuration) {
        out.push({ ...note, start: lastEnd, duration: remaining });
      }
    }
  }

  // join identical, nearly adjacent notes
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
