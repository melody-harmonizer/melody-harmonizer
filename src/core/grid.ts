import type { MelodyNote } from "./types";

export type TimeSig = "4/4" | "3/4" | "2/4" | "6/8";

/** Battiti per battuta. In 6/8 il battito è il quarto puntato (2 per battuta). */
export const BEATS_PER_BAR: Record<TimeSig, number> = { "4/4": 4, "3/4": 3, "2/4": 2, "6/8": 2 };

export interface Grid {
  bpm: number;
  timeSig: TimeSig;
  /** Secondi, dall'inizio dell'audio, a cui cade il primo battere. */
  offset: number;
}

export interface WindowNote extends MelodyNote {
  /** Secondi della nota che cadono dentro la finestra. */
  overlap: number;
}

export interface Window {
  start: number;
  end: number;
  notes: WindowNote[];
}

export const beatSeconds = (g: Grid) => 60 / g.bpm;
export const barSeconds = (g: Grid) => BEATS_PER_BAR[g.timeSig] * beatSeconds(g);

/** Divide la melodia in finestre uguali (una battuta, o metà battuta). Una nota a cavallo viene ripartita. */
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
