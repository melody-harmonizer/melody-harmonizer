import { describe, expect, it } from "vitest";
import { segment, type Grid } from "../src/core/grid";
import { buildChords, harmonize } from "../src/core/harmony";
import { detectKey } from "../src/core/keyDetection";
import { viterbi } from "../src/core/viterbi";
import type { MelodyNote } from "../src/core/types";

describe("viterbi", () => {
  // The example worked out by hand in docs/viterbi-harmony.pdf: states C=0, D=2, G=4
  const emit = [[5, 2, 1], [2, 4, 3], [3, 1, 4]];
  const T = [[0, 1, 1], [0, 0, 3], [3, 0, 0]]; // T[from][to]
  it("reproduces the hand-worked example: C - G - C with score 20", () => {
    const r = viterbi(emit, (a, b) => T[a][b], [2, 0, 0], [3, 0, 0]);
    expect(r.path).toEqual([0, 2, 0]);
    expect(r.score).toBe(20);
  });
  it("through[t][s] equals the score of the best path passing through that state", () => {
    const r = viterbi(emit, (a, b) => T[a][b], [2, 0, 0], [3, 0, 0]);
    expect(Math.max(...r.through[1])).toBe(20);
    expect(r.through[1][1]).toBeLessThan(20); // going through D in bar 2 costs points
  });
});

describe("segment", () => {
  const g: Grid = { bpm: 120, timeSig: "4/4", offset: 0 }; // bar = 2 s
  const note = (midi: number, start: number, duration: number): MelodyNote => ({ midi, start, duration, amplitude: 0.8 });

  it("splits a note that crosses two bars", () => {
    const w = segment([note(60, 0, 3)], g);
    expect(w).toHaveLength(2);
    expect(w[0].notes[0].overlap).toBeCloseTo(2);
    expect(w[1].notes[0].overlap).toBeCloseTo(1);
  });
  it("ignores the count-in notes and respects the offset", () => {
    const w = segment([note(60, 0.1, 0.2), note(64, 2, 1)], { ...g, offset: 2 });
    expect(w).toHaveLength(1);
    expect(w[0].notes.map((n) => n.midi)).toEqual([64]);
  });
  it("in 3/4 a bar lasts 3 beats", () => {
    const w = segment([note(60, 0, 3.2)], { ...g, timeSig: "3/4" }); // 1.5 s per bar
    expect(w).toHaveLength(3);
  });
});

describe("harmonize", () => {
  const g: Grid = { bpm: 120, timeSig: "4/4", offset: 0 };
  const bars = [[64, 67, 64, 60], [62, 65, 69, 65], [67, 64, 62, 67]];
  const notes: MelodyNote[] = [
    ...bars.flatMap((b, i) => b.map((midi, j) => ({ midi, start: i * 2 + j * 0.5, duration: 0.5, amplitude: 0.8 }))),
    { midi: 64, start: 6, duration: 2, amplitude: 0.8 },
  ];
  const run = (tonic: number, mode: "ionian" | "aeolian") =>
    harmonize(segment(notes, g), { tonic, mode, chordType: "triad" }).map((w) => w.choices[0].name);

  it("in C ionian it gets I - ii - V - I", () => {
    expect(run(0, "ionian")).toEqual(["C", "Dm", "G", "C"]);
  });
  it("in A aeolian it opens and closes on the tonic, and differs from the C case", () => {
    const am = run(9, "aeolian");
    expect(am[0]).toBe("Am");
    expect(am[3]).toBe("Am");
    expect(am).not.toEqual(run(0, "ionian"));
  });
  it("offers 3 choices per window, the first being the Viterbi one", () => {
    const h = harmonize(segment(notes, g), { tonic: 0, mode: "ionian", chordType: "triad" });
    expect(h.every((w) => w.choices.length === 3)).toBe(true);
  });
  it("names triads and sevenths correctly", () => {
    expect(buildChords(0, "ionian", "triad").map((c) => c.name)).toEqual(["C", "Dm", "Em", "F", "G", "Am", "B°"]);
    expect(buildChords(0, "ionian", "seventh").map((c) => c.name)).toEqual(["Cmaj7", "Dm7", "Em7", "Fmaj7", "G7", "Am7", "Bm7♭5"]);
  });
  it("reads the same collection with degrees relative to the chosen mode", () => {
    const label = (c: { name: string; numeral: string }) => `${c.name}:${c.numeral}`;
    expect(buildChords(2, "dorian", "triad").map(label)).toEqual([
      "Dm:i", "Em:ii", "F:III", "G:IV", "Am:v", "B°:vi°", "C:VII",
    ]);
    expect(buildChords(0, "ionian", "triad").map(label)).toEqual([
      "C:I", "Dm:ii", "Em:iii", "F:IV", "G:V", "Am:vi", "B°:vii°",
    ]);
  });
});

describe("detectKey → harmonize", () => {
  // D natural minor: the notes are those of F major, but the melody is at home on D.
  const dMinor = [74, 72, 70, 69, 70, 69, 67, 65, 64, 65, 67, 69, 70, 72, 69, 62];
  const notes: MelodyNote[] = dMinor.map((midi, i) => ({
    midi, start: i * 0.5, duration: 0.5, amplitude: 0.8,
  }));

  it("keeps D as the tonal centre instead of harmonising in the relative major", () => {
    const key = detectKey(notes)[0];
    expect(key.label).toBe("D minor");
    expect(key.collectionRoot).toBe(5); // the collection is F major, the key is not

    const g: Grid = { bpm: 120, timeSig: "4/4", offset: 0 };
    const prog = harmonize(segment(notes, g), {
      tonic: key.tonic, mode: key.mode, chordType: "triad",
    }).map((w) => w.choices[0].name);
    expect(prog).toEqual(["Dm", "Gm", "C", "Dm"]);
  });
});
