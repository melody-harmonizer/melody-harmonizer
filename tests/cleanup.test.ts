import { describe, expect, it } from "vitest";
import { cleanupMonophonic } from "../src/core/cleanup";
import type { RawNote } from "../src/core/types";

// Small helper: build one raw note from Basic Pitch.
const raw = (midi: number, start: number, dur: number, amp: number): RawNote => ({
  pitchMidi: midi,
  startTimeSeconds: start,
  durationSeconds: dur,
  amplitude: amp,
});

describe("cleanupMonophonic (extra cases)", () => {
  it("returns an empty list for no input", () => {
    expect(cleanupMonophonic([])).toEqual([]);
  });

  it("sorts the notes by start time, whatever order they arrive in", () => {
    const out = cleanupMonophonic([raw(64, 2, 0.5, 0.8), raw(60, 0, 0.5, 0.8), raw(62, 1, 0.5, 0.8)]);
    expect(out.map((n) => n.midi)).toEqual([60, 62, 64]);
  });

  it("rounds the pitch to the nearest semitone", () => {
    const out = cleanupMonophonic([raw(60.4, 0, 0.5, 0.8)]);
    expect(out[0].midi).toBe(60);
  });

  it("custom options can keep a short note the defaults would drop", () => {
    const short = [raw(60, 0, 0.03, 0.8)];
    expect(cleanupMonophonic(short)).toHaveLength(0); // default minDuration is 0.08
    expect(cleanupMonophonic(short, { minDuration: 0.01 })).toHaveLength(1);
  });

  it("a quieter overlapping note is kept, but moved to start after the louder one", () => {
    // the louder note (60) covers 0..1; the quieter note (62) runs 0.5..1.5
    const out = cleanupMonophonic([raw(60, 0, 1, 0.9), raw(62, 0.5, 1, 0.3)]);
    expect(out.map((n) => n.midi)).toEqual([60, 62]);
    expect(out[1].start).toBeCloseTo(1); // pushed to the end of the louder note
    expect(out[1].duration).toBeCloseTo(0.5); // only the part after 1.0 survives
  });
});
