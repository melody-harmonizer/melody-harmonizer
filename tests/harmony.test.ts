import { describe, expect, it } from "vitest";
import { segment, type Grid } from "../src/core/grid";
import { buildChords, harmonize } from "../src/core/harmony";
import { viterbi } from "../src/core/viterbi";
import type { MelodyNote } from "../src/core/types";

describe("viterbi", () => {
  // L'esempio del documento: stati Do=0, Rem=1, Sol=2
  const emit = [[5, 2, 1], [2, 4, 3], [3, 1, 4]];
  const T = [[0, 1, 1], [0, 0, 3], [3, 0, 0]]; // T[da][a]
  it("riproduce l'esempio a mano: Do - Sol - Do con punteggio 20", () => {
    const r = viterbi(emit, (a, b) => T[a][b], [2, 0, 0], [3, 0, 0]);
    expect(r.path).toEqual([0, 2, 0]);
    expect(r.score).toBe(20);
  });
  it("through[t][s] coincide con il punteggio del miglior percorso passante", () => {
    const r = viterbi(emit, (a, b) => T[a][b], [2, 0, 0], [3, 0, 0]);
    expect(Math.max(...r.through[1])).toBe(20);
    expect(r.through[1][1]).toBeLessThan(20); // passare da Rem alla battuta 2 costa punti
  });
});

describe("segment", () => {
  const g: Grid = { bpm: 120, timeSig: "4/4", offset: 0 }; // battuta = 2 s
  const note = (midi: number, start: number, duration: number): MelodyNote => ({ midi, start, duration, amplitude: 0.8 });

  it("divide una nota a cavallo tra due battute", () => {
    const w = segment([note(60, 0, 3)], g);
    expect(w).toHaveLength(2);
    expect(w[0].notes[0].overlap).toBeCloseTo(2);
    expect(w[1].notes[0].overlap).toBeCloseTo(1);
  });
  it("ignora le note del conteggio iniziale e rispetta l'offset", () => {
    const w = segment([note(60, 0.1, 0.2), note(64, 2, 1)], { ...g, offset: 2 });
    expect(w).toHaveLength(1);
    expect(w[0].notes.map((n) => n.midi)).toEqual([64]);
  });
  it("in 3/4 la battuta dura 3 battiti", () => {
    const w = segment([note(60, 0, 3.2)], { ...g, timeSig: "3/4" }); // 1.5 s a battuta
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

  it("in Do maggiore ottiene I - ii - V - I", () => {
    expect(run(0, "ionian")).toEqual(["Do", "Rem", "Sol", "Do"]);
  });
  it("in La minore apre e chiude sulla tonica, ed è diverso dal caso in Do", () => {
    const am = run(9, "aeolian");
    expect(am[0]).toBe("Lam");
    expect(am[3]).toBe("Lam");
    expect(am).not.toEqual(run(0, "ionian"));
  });
  it("fornisce 3 scelte per finestra, la prima è quella di Viterbi", () => {
    const h = harmonize(segment(notes, g), { tonic: 0, mode: "ionian", chordType: "triad" });
    expect(h.every((w) => w.choices.length === 3)).toBe(true);
  });
  it("nomina correttamente triadi e settime", () => {
    expect(buildChords(0, "ionian", "triad").map((c) => c.name)).toEqual(["Do", "Rem", "Mim", "Fa", "Sol", "Lam", "Si°"]);
    expect(buildChords(0, "ionian", "seventh").map((c) => c.name)).toEqual(["Domaj7", "Rem7", "Mim7", "Famaj7", "Sol7", "Lam7", "Sim7♭5"]);
  });
});
