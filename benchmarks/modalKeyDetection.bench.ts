import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, it } from "vitest";
import { PITCH_CLASS_NAMES, detectKey } from "../src/core/keyDetection";
import type { KeyCandidate, MelodyNote } from "../src/core/types";

const MANIFEST = resolve("dataset/midi dataset/modal/manifest.json");

/** Semitones between the mode tonic and the root of its parent major scale. */
const MODE_OFFSET: Record<string, number> = {
  ionian: 0,
  dorian: 2,
  phrygian: 4,
  lydian: 5,
  mixolydian: 7,
  aeolian: 9,
  locrian: 11,
};

interface ManifestNote {
  midi: number;
  startBeat: number;
  durBeat: number;
  velocity: number;
}

interface ManifestMelody {
  file: string;
  tonic: number;
  tonicName: string;
  mode: string;
  variant: number;
  bpm: number;
  notes: ManifestNote[];
}

interface Row {
  melody: ManifestMelody;
  full: boolean;
  tonic: boolean;
  coll1: boolean;
  coll3: boolean;
  predicted: string;
  /** Score gap between the winner and the runner-up. */
  margin: number;
  /** True when the winner is within tieThreshold of the runner-up. */
  tied: boolean;
  /** How many shortlisted candidates share the correct collection. */
  sameCollection: number;
}

const pct = (n: number, total: number) => (total > 0 ? `${((n / total) * 100).toFixed(1)}%` : "—");
const pad = (value: string | number, width: number) => String(value).padEnd(width);

function toNotes(melody: ManifestMelody, notes: ManifestNote[]): MelodyNote[] {
  return notes.map((note) => ({
    midi: note.midi,
    start: (note.startBeat * 60) / melody.bpm,
    duration: (note.durBeat * 60) / melody.bpm,
    amplitude: 0.8,
  }));
}

function evaluate(melody: ManifestMelody, notes: MelodyNote[]): Row {
  const candidates: KeyCandidate[] = detectKey(notes);
  const top = candidates[0];
  const expectedCollectionRoot = ((melody.tonic - MODE_OFFSET[melody.mode]) % 12 + 12) % 12;
  return {
    melody,
    full: !!top && top.tonic === melody.tonic && top.mode === melody.mode,
    tonic: !!top && top.tonic === melody.tonic,
    coll1: !!top && top.collectionRoot === expectedCollectionRoot,
    coll3: candidates.slice(0, 3).some((c) => c.collectionRoot === expectedCollectionRoot),
    predicted: top?.label ?? "—",
    margin: candidates.length > 1 ? candidates[0].score - candidates[1].score : 0,
    tied: top?.tied ?? false,
    sameCollection: candidates.filter((c) => c.collectionRoot === expectedCollectionRoot).length,
  };
}

function printTable(rows: Row[], heading: string) {
  const modes = [...new Set(rows.map((row) => row.melody.mode))];
  const total = rows.length;

  console.log(`\n${heading} — ${total} melodies`);
  console.log("");
  console.log(
    `${pad("mode", 12)} ${pad("n", 4)} ${pad("full", 16)} ${pad("tonic", 8)} ${pad("coll1", 8)} ${pad("coll3", 8)}`,
  );
  console.log(
    `${"-".repeat(12)} ${"-".repeat(4)} ${"-".repeat(16)} ${"-".repeat(8)} ${"-".repeat(8)} ${"-".repeat(8)}`,
  );

  for (const mode of modes) {
    const subset = rows.filter((row) => row.melody.mode === mode);
    const n = subset.length;
    const ok = subset.filter((row) => row.full).length;
    console.log(
      `${pad(mode, 12)} ${pad(n, 4)} ` +
        `${pad(`${ok}/${n} (${pct(ok, n)})`, 16)} ` +
        `${pad(pct(subset.filter((row) => row.tonic).length, n), 8)} ` +
        `${pad(pct(subset.filter((row) => row.coll1).length, n), 8)} ` +
        `${pad(pct(subset.filter((row) => row.coll3).length, n), 8)}`,
    );
  }

  const ok = rows.filter((row) => row.full).length;
  const avgMargin = rows.reduce((s, row) => s + row.margin, 0) / (total || 1);
  console.log(
    `${pad("overall", 12)} ${pad(total, 4)} ` +
      `${pad(`${ok}/${total} (${pct(ok, total)})`, 16)} ` +
      `${pad(pct(rows.filter((row) => row.tonic).length, total), 8)} ` +
      `${pad(pct(rows.filter((row) => row.coll1).length, total), 8)} ` +
      `${pad(pct(rows.filter((row) => row.coll3).length, total), 8)}`,
  );
  console.log(`average score margin to the runner-up: ${avgMargin.toFixed(3)}`);
  const tied = rows.filter((row) => row.tied).length;
  console.log(`winner marked tied within tieThreshold: ${tied}/${total} (${pct(tied, total)})`);
}

describe("modal key detection", () => {
  it("evaluates the generated modal melodies", () => {
    if (!existsSync(MANIFEST)) {
      console.log(
        `\nNo modal dataset at ${MANIFEST}.\nGenerate it first with: npm run dataset:modal`,
      );
      return;
    }

    const manifest = JSON.parse(readFileSync(MANIFEST, "utf8")) as {
      melodies: ManifestMelody[];
    };

    const rows = manifest.melodies.map((melody) => evaluate(melody, toNotes(melody, melody.notes)));
    printTable(rows, "Modal key detection (default options)");

    console.log("");
    console.log(
      "By variant (first note): " +
        [1, 2, 3]
          .map((variant) => {
            const subset = rows.filter((row) => row.melody.variant === variant);
            const hits = subset.filter((row) => row.full).length;
            return `v${variant} ${hits}/${subset.length} (${pct(hits, subset.length)})`;
          })
          .join(" · "),
    );
    console.log(
      `candidates sharing the correct collection, average: ${(
        rows.reduce((s, row) => s + row.sameCollection, 0) / rows.length
      ).toFixed(1)}`,
    );

    // Stress test: drop the cadential tonic, so the "ends on" cue points elsewhere.
    const stress = manifest.melodies.map((melody) =>
      evaluate(melody, toNotes(melody, melody.notes.slice(0, -1))),
    );
    printTable(stress, "Same melodies with the final tonic removed");

    const confusion = new Map<string, number>();
    for (const row of stress) {
      if (row.full) continue;
      const key = `${row.melody.mode} -> ${row.predicted}`;
      confusion.set(key, (confusion.get(key) ?? 0) + 1);
    }
    console.log("");
    console.log("Most frequent confusions in the stress run (expected mode -> predicted label):");
    for (const [key, count] of [...confusion.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12)) {
      console.log(`  ${pad(count, 3)} ${key}`);
    }

    const examples = stress.filter((row) => !row.full).slice(0, 8);
    if (examples.length > 0) {
      console.log("");
      console.log("First misses in the stress run:");
      for (const row of examples) {
        const melody = row.melody;
        console.log(
          `  ${pad(melody.file, 24)} expected ${PITCH_CLASS_NAMES[melody.tonic]} ${melody.mode} -> ${row.predicted}`,
        );
      }
    }
  }, 5 * 60 * 1000);
});
