import { describe, expect, it } from "vitest";
import { cleanupMonophonic } from "../src/core/cleanup";
import { detectKey } from "../src/core/keyDetection";
import type { MelodyNote, RawNote } from "../src/core/types";

const seq = (midis: number[], dur = 0.5): MelodyNote[] =>
  midis.map((midi, i) => ({ midi, start: i * dur, duration: dur, amplitude: 0.8 }));

describe("detectKey", () => {
  it("Fra Martino → Do maggiore", () => {
    const m = [60, 62, 64, 60, 60, 62, 64, 60, 64, 65, 67, 64, 65, 67,
      67, 69, 67, 65, 64, 60, 67, 69, 67, 65, 64, 60, 60, 55, 60, 60, 55, 60];
    expect(detectKey(seq(m))[0].label).toBe("Do maggiore");
  });

  it("melodia che finisce su La → La minore", () => {
    const m = [69, 71, 72, 71, 69, 64, 65, 64, 62, 60, 62, 64, 69, 72, 71, 69, 67, 65, 64, 69];
    expect(detectKey(seq(m))[0].label).toBe("La minore");
  });

  it("trasposta di 2 semitoni → Re maggiore", () => {
    const m = [60, 62, 64, 60, 60, 62, 64, 60, 64, 65, 67, 64, 65, 67, 60].map((x) => x + 2);
    expect(detectKey(seq(m))[0].label).toBe("Re maggiore");
  });

  it("senza note restituisce una lista vuota", () => {
    expect(detectKey([])).toEqual([]);
  });
});

describe("cleanupMonophonic", () => {
  const raw = (midi: number, start: number, dur: number, amp: number): RawNote => ({
    pitchMidi: midi, startTimeSeconds: start, durationSeconds: dur, amplitude: amp,
  });

  it("scarta note troppo brevi o troppo deboli", () => {
    const out = cleanupMonophonic([raw(60, 0, 0.02, 0.9), raw(62, 1, 0.5, 0.05), raw(64, 2, 0.5, 0.9)]);
    expect(out.map((n) => n.midi)).toEqual([64]);
  });

  it("nelle sovrapposizioni vince la nota più forte", () => {
    const out = cleanupMonophonic([raw(60, 0, 1, 0.9), raw(72, 0.2, 0.5, 0.3)]);
    expect(out).toHaveLength(1);
    expect(out[0].midi).toBe(60);
  });

  it("accorcia la nota precedente se la successiva è più forte", () => {
    const out = cleanupMonophonic([raw(60, 0, 1, 0.4), raw(62, 0.5, 1, 0.9)]);
    expect(out.map((n) => n.midi)).toEqual([60, 62]);
    expect(out[0].duration).toBeCloseTo(0.5);
  });

  it("unisce note uguali quasi adiacenti", () => {
    const out = cleanupMonophonic([raw(60, 0, 0.5, 0.8), raw(60, 0.52, 0.5, 0.8)]);
    expect(out).toHaveLength(1);
    expect(out[0].duration).toBeCloseTo(1.02);
  });
});
