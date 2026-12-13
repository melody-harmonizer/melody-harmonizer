import { describe, expect, it } from "vitest";
import { buildChords, chordMidi, scalePcs } from "../src/core/harmony";

describe("scalePcs", () => {
  it("gives the seven pitch classes of C ionian", () => {
    expect(scalePcs(0, "ionian")).toEqual([0, 2, 4, 5, 7, 9, 11]);
  });
  it("a dorian scale starts on its own tonic", () => {
    expect(scalePcs(2, "dorian")).toEqual([2, 4, 5, 7, 9, 11, 0]);
  });
});

describe("chordMidi", () => {
  it("voices a C major triad with the root in octave 3", () => {
    const cMajor = buildChords(0, "ionian", "triad")[0]; // the I chord
    expect(chordMidi(cMajor)).toEqual([48, 52, 55]); // C3, E3, G3
  });
  it("stacks a seventh chord in rising order", () => {
    const g7 = buildChords(0, "ionian", "seventh")[4]; // the V7 chord
    expect(chordMidi(g7)).toEqual([55, 59, 62, 65]); // G3, B3, D4, F4
  });
});

describe("buildChords in another mode", () => {
  it("names the triads of D dorian", () => {
    expect(buildChords(2, "dorian", "triad").map((c) => c.name)).toEqual(["Dm", "Em", "F", "G", "Am", "B°", "C"]);
  });
});
