import type { MelodyNote } from "./types";

export type TimeSig = "4/4" | "3/4" | "2/4" | "6/8";

/** Beats per bar. In 6/8 the beat is the dotted quarter (2 per bar). */
export const BEATS_PER_BAR: Record<TimeSig, number> = { "4/4": 4, "3/4": 3, "2/4": 2, "6/8": 2 };

export interface Grid {
  bpm: number;
  timeSig: TimeSig;
  /** Seconds, from the start of the audio, at which the first downbeat falls. */
  offset: number;
}

export interface WindowNote extends MelodyNote {
  /** Part of the note that falls inside the window. */
  overlap: number;
}

export interface Window {
  start: number;
  end: number;
  notes: WindowNote[];
}

export const beatSeconds = (g: Grid) => 60 / g.bpm;
export const barSeconds = (g: Grid) => BEATS_PER_BAR[g.timeSig] * beatSeconds(g);

/** Splits the melody into equal windows (one bar, or half a bar). A note on the boundary is shared. */
export function segment(notes: MelodyNote[], g: Grid, windowsPerBar = 1): Window[] {
  const usable = notes.filter((n) => n.start + n.duration > g.offset);
  if (usable.length === 0) return [];
  const win = barSeconds(g) / windowsPerBar;
  const end = Math.max(...usable.map((n) => n.start + n.duration));
  const count = Math.max(1, Math.ceil((end - g.offset) / win - 1e-6));

  return Array.from({ length: count }, (_, i) => {
    const a = g.offset + i * win;
    const b = a + win;
    const inside: WindowNote[] = [];
    for (const n of usable) {
      const overlap = Math.min(b, n.start + n.duration) - Math.max(a, n.start);
      if (overlap > 1e-6) inside.push({ ...n, overlap });
    }
    return { start: a, end: b, notes: inside };
  });
}
