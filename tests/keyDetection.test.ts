import { describe, expect, it } from "vitest";
import { detectKey, pitchClassHistogram, scalePitchClasses } from "../src/core/keyDetection";
import type { MelodyNote } from "../src/core/types";

const note = (midi: number, duration = 0.5): MelodyNote => ({ midi, start: 0, duration, amplitude: 0.8 });

// "Fra Martino" (Frère Jacques): a textbook C major melody, used by the existing tests too.
const fraMartino = [60, 62, 64, 60, 60, 62, 64, 60, 64, 65, 67, 64, 65, 67,
  67, 69, 67, 65, 64, 60, 67, 69, 67, 65, 64, 60, 60, 55, 60, 60, 55, 60].map((m) => note(m));

describe("pitchClassHistogram", () => {
  it("adds up the note durations per pitch class", () => {
    const hist = pitchClassHistogram([note(60, 1), note(60, 0.5), note(64, 0.5)]);
    expect(hist[0]).toBeCloseTo(1.5); // two C's: 1 + 0.5
    expect(hist[4]).toBeCloseTo(0.5); // one E
    expect(hist[1]).toBe(0); // nothing on C#
  });

  it("boosts the last note (usually the tonic)", () => {
    const plain = pitchClassHistogram([note(62, 1), note(60, 1)]); // no boost
    const boosted = pitchClassHistogram([note(62, 1), note(60, 1)], 2); // last note counts double
    expect(plain[0]).toBeCloseTo(1);
    expect(boosted[0]).toBeCloseTo(2); // the final C is doubled
    expect(boosted[2]).toBeCloseTo(1); // the D is unchanged
  });

  it("folds every octave onto the same 12 pitch classes", () => {
    const hist = pitchClassHistogram([note(60, 1), note(72, 1)]); // C4 and C5
    expect(hist[0]).toBeCloseTo(2);
  });
});

describe("scalePitchClasses", () => {
  it("gives the seven notes of C major", () => {
    expect(scalePitchClasses({ tonic: 0, mode: "major" })).toEqual([0, 2, 4, 5, 7, 9, 11]);
  });
  it("gives the seven notes of A minor", () => {
    expect(scalePitchClasses({ tonic: 9, mode: "minor" })).toEqual([9, 11, 0, 2, 4, 5, 7]);
  });
});

describe("detectKey (extra cases)", () => {
  it("always ranks all 24 keys", () => {
    expect(detectKey(fraMartino)).toHaveLength(24);
  });
  it("the krumhansl profile also finds C major", () => {
    expect(detectKey(fraMartino, { profile: "krumhansl" })[0].label).toBe("C major");
  });
  it("the candidates come back sorted from best to worst", () => {
    const r = detectKey(fraMartino);
    expect(r[0].score).toBeGreaterThanOrEqual(r[r.length - 1].score);
  });
});
