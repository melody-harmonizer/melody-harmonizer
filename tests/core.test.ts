import { describe, expect, it } from "vitest";
import { cleanupMonophonic } from "../src/core/cleanup";
import {
  collectionLabel,
  collectionRootOf,
  detectKey,
  primaryReadings,
} from "../src/core/keyDetection";
import { MODE_INTERVALS, MODE_ORDER } from "../src/core/modes";
import type { MelodyNote, RawNote } from "../src/core/types";

const seq = (midis: number[], dur = 0.5): MelodyNote[] =>
  midis.map((midi, i) => ({ midi, start: i * dur, duration: dur, amplitude: 0.8 }));

// Fra Martino in C: the melody is diatonic to C major, but the same seven notes
// are D dorian, E phrygian, ... The ending note is what tells the tonics apart.
const FRA_MARTINO = [
  60, 62, 64, 60, 60, 62, 64, 60, 64, 65, 67, 64, 65, 67,
  67, 69, 67, 65, 64, 60, 67, 69, 67, 65, 64, 60,
];

describe("detectKey", () => {
  it("Fra Martino → C major", () => {
    expect(detectKey(seq([...FRA_MARTINO, 60]))[0].label).toBe("C major");
  });

  it("the same notes ending on A → A minor, not C major", () => {
    expect(detectKey(seq([...FRA_MARTINO, 69]))[0].label).toBe("A minor");
  });

  it("D dorian → D dorian, not C major", () => {
    // D E F G A B C, ending on D: the collection is C major, the tonic is D
    const m = [62, 64, 65, 67, 69, 71, 72, 74, 72, 71, 69, 67, 65, 64, 62];
    const top = detectKey(seq(m))[0];
    expect(top.label).toBe("D dorian");
    expect(top.collectionRoot).toBe(0); // the notes are those of C major
  });

  it("D aeolian → D minor, not F major", () => {
    // same as dorian but with B flat: the collection becomes F major
    const m = [62, 64, 65, 67, 69, 70, 72, 74, 72, 70, 69, 67, 65, 64, 62];
    const top = detectKey(seq(m))[0];
    expect(top.label).toBe("D minor");
    expect(top.collectionRoot).toBe(5); // F major
  });

  it("G mixolydian → G mixolydian, not C major", () => {
    // G A B C D E F natural
    const m = [67, 69, 71, 72, 74, 76, 77, 79, 77, 76, 74, 72, 71, 69, 67];
    expect(detectKey(seq(m))[0].label).toBe("G mixolydian");
  });

  it("C lydian → C lydian, not G major", () => {
    // C D E F sharp G A B
    const m = [60, 62, 64, 66, 67, 69, 71, 72, 71, 69, 67, 66, 64, 62, 60];
    expect(detectKey(seq(m))[0].label).toBe("C lydian");
  });

  it("an arpeggio of the tonic triad stays tonal: C E G → C major", () => {
    expect(detectKey(seq([60, 64, 67, 72, 67, 64, 60]))[0].label).toBe("C major");
  });

  it("no notes returns an empty list", () => {
    expect(detectKey([])).toEqual([]);
  });

  it("the mode is always the rotation of the tonic inside its collection", () => {
    const candidates = detectKey(seq([...FRA_MARTINO, 60]));
    expect(candidates.length).toBeGreaterThan(1);
    for (const c of candidates) {
      const scale = MODE_INTERVALS.ionian.map((i) => (i + c.collectionRoot) % 12);
      expect(MODE_ORDER[scale.indexOf(c.tonic)]).toBe(c.mode);
      expect(c.label).toBe(
        `${["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"][c.tonic]} ${c.mode === "ionian" ? "major" : c.mode === "aeolian" ? "minor" : c.mode}`,
      );
      expect(c.collectionLabel).toBe(collectionLabel(c.collectionRoot));
      expect(c.collectionNotes).toHaveLength(7);
    }
  });

  it("always exposes the collection label and its seven notes", () => {
    const dorian = detectKey(
      seq([62, 64, 65, 67, 69, 71, 72, 74, 72, 71, 69, 67, 65, 64, 62]),
    )[0];
    expect(dorian.label).toBe("D dorian");
    expect(dorian.collectionLabel).toBe("C major collection");
    expect(dorian.collectionNotes).toEqual(["C", "D", "E", "F", "G", "A", "B"]);

    const minor = detectKey(
      seq([62, 64, 65, 67, 69, 70, 72, 74, 72, 70, 69, 67, 65, 64, 62]),
    )[0];
    expect(minor.label).toBe("D minor");
    expect(minor.collectionLabel).toBe("F major collection");
    expect(minor.collectionNotes).toEqual(["F", "G", "A", "B♭", "C", "D", "E"]);

    expect(collectionRootOf(2, "dorian")).toBe(0);
    expect(collectionRootOf(2, "aeolian")).toBe(5);
    expect(collectionRootOf(0, "lydian")).toBe(7);
  });

  it("scores are sorted from best to worst", () => {
    const scores = detectKey(seq([...FRA_MARTINO, 60])).map((c) => c.score);
    expect([...scores].sort((a, b) => b - a)).toEqual(scores);
  });

  it("scales the triad bonus with the duration share of the triad", () => {
    const arpeggio = detectKey(seq([60, 64, 67, 72, 67, 64, 60]))[0];
    expect(arpeggio.reasons).toContain("C triad 100%");
    const flat = detectKey(seq([60, 64, 67, 72, 67, 64, 60]), {
      triadByDuration: false,
      triadWeight: 0.8,
    })[0];
    expect(flat.reasons).toContain("C triad present");
  });

  it("marks candidates within the tie threshold as tied", () => {
    // C major scale ending on F, held a little longer than the other notes:
    // C major and F lydian (same seven notes) end up 0.119 apart.
    const notes = seq([60, 62, 64, 67, 69, 71, 72, 65]).map((n, i, all) =>
      i === all.length - 1 ? { ...n, duration: 0.7 } : n,
    );
    const candidates = detectKey(notes);
    expect(candidates[0].label).toBe("C major");
    expect(candidates[0].tied).toBe(true);
    expect(candidates[1].label).toBe("F lydian");
    expect(candidates[1].tied).toBe(true);
    expect(candidates[2].tied).toBe(false);

    const decisive = detectKey(notes, { tieThreshold: 0.05 });
    expect(decisive[0].tied).toBe(false);
  });

  it("offers the Ionian reading of the modal winner's collection first", () => {
    const dorianNotes = seq([62, 64, 65, 67, 69, 71, 72, 74, 72, 71, 69, 67, 65, 64, 62]);
    const all = detectKey(dorianNotes, { maxCandidates: 84 });
    expect(all[0].label).toBe("D dorian");

    const primary = primaryReadings(all);
    expect(primary.map((c) => c.label)).toEqual(["D dorian", "C major"]);
    expect(primary[1].collectionRoot).toBe(primary[0].collectionRoot);
    expect(primary[1].mode).toBe("ionian");

    const cMajor = detectKey(seq([...FRA_MARTINO, 60]));
    expect(primaryReadings(cMajor).map((c) => c.label)).toEqual(["C major"]);
  });

  it("durationScaledCues discounts a short ending note (off by default)", () => {
    const notes = seq([60, 62, 64, 65, 67, 69, 71, 72]).map((n, i, all) =>
      i === all.length - 1 ? { ...n, duration: 0.1 } : n,
    );
    const plain = detectKey(notes)[0];
    expect(plain.label).toBe("C major");
    expect(plain.tied).toBe(false);

    const scaled = detectKey(notes, { durationScaledCues: true });
    const cMajor = scaled.find((c) => c.label === "C major")!;
    const meanDuration = (7 * 0.5 + 0.1) / 8;
    expect(plain.score - cMajor.score).toBeCloseTo(1 - 0.1 / meanDuration, 5);
  });
});

describe("cleanupMonophonic", () => {
  const raw = (midi: number, start: number, dur: number, amp: number): RawNote => ({
    pitchMidi: midi, startTimeSeconds: start, durationSeconds: dur, amplitude: amp,
  });

  it("discards notes that are too short or too quiet", () => {
    const out = cleanupMonophonic([raw(60, 0, 0.02, 0.9), raw(62, 1, 0.5, 0.05), raw(64, 2, 0.5, 0.9)]);
    expect(out.map((n) => n.midi)).toEqual([64]);
  });

  it("in an overlap the louder note wins", () => {
    const out = cleanupMonophonic([raw(60, 0, 1, 0.9), raw(72, 0.2, 0.5, 0.3)]);
    expect(out).toHaveLength(1);
    expect(out[0].midi).toBe(60);
  });

  it("shortens the previous note when the next one is stronger", () => {
    const out = cleanupMonophonic([raw(60, 0, 1, 0.4), raw(62, 0.5, 1, 0.9)]);
    expect(out.map((n) => n.midi)).toEqual([60, 62]);
    expect(out[0].duration).toBeCloseTo(0.5);
  });

  it("joins identical, nearly adjacent notes", () => {
    const out = cleanupMonophonic([raw(60, 0, 0.5, 0.8), raw(60, 0.52, 0.5, 0.8)]);
    expect(out).toHaveLength(1);
    expect(out[0].duration).toBeCloseTo(1.02);
  });
});
