import { describe, expect, it } from "vitest";
import { barSeconds, beatSeconds, segment, type Grid } from "../src/core/grid";
import type { MelodyNote } from "../src/core/types";

const note = (midi: number, start: number, duration: number): MelodyNote => ({ midi, start, duration, amplitude: 0.8 });

describe("beatSeconds / barSeconds", () => {
  const g: Grid = { bpm: 120, timeSig: "4/4", offset: 0 };
  it("a beat at 120 bpm lasts half a second", () => {
    expect(beatSeconds(g)).toBeCloseTo(0.5);
  });
  it("a 4/4 bar is four beats long", () => {
    expect(barSeconds(g)).toBeCloseTo(2);
  });
  it("a 3/4 bar is three beats long", () => {
    expect(barSeconds({ ...g, timeSig: "3/4" })).toBeCloseTo(1.5);
  });
  it("in 6/8 the bar has two (dotted-quarter) beats", () => {
    expect(barSeconds({ ...g, timeSig: "6/8" })).toBeCloseTo(1);
  });
});

describe("segment (extra cases)", () => {
  const g: Grid = { bpm: 120, timeSig: "4/4", offset: 0 }; // bar = 2 s

  it("returns no windows for an empty melody", () => {
    expect(segment([], g)).toEqual([]);
  });

  it("with windowsPerBar = 2 each window is half a bar", () => {
    const w = segment([note(60, 0, 2)], g, 2); // 1 s windows
    expect(w).toHaveLength(2);
    expect(w[0].end - w[0].start).toBeCloseTo(1);
  });

  it("a note inside a single bar lands in just that window", () => {
    const w = segment([note(60, 2.2, 0.5)], g); // falls in the second bar (2..4 s)
    const withNote = w.filter((win) => win.notes.length > 0);
    expect(withNote).toHaveLength(1);
    expect(withNote[0].notes[0].midi).toBe(60);
  });
});
