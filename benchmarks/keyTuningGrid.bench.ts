import { join, resolve } from "node:path";
import { describe, it } from "vitest";
import { detectKey, type KeyDetectionOptions } from "../src/core/keyDetection";
import type { MelodyNote } from "../src/core/types";
import { type Track, listSoloTracks, pad } from "./guitarSet";
import { readJamsNotes } from "./jams";

const FIRST_WEIGHTS = (process.env.KEY_BENCH_FIRST_WEIGHTS ?? "0,0.2,0.4,0.6,0.8,1.0")
  .split(",")
  .map(Number)
  .filter((n) => Number.isFinite(n));
const DURATION_WEIGHTS = (process.env.KEY_BENCH_DURATION_WEIGHTS ?? "0.4,0.6,0.8,1.0,1.2,1.4")
  .split(",")
  .map(Number)
  .filter((n) => Number.isFinite(n));

// Unit-test melody: C major scale ending on A must stay "A minor".
const seq = (midis: number[], dur = 0.5): MelodyNote[] =>
  midis.map((midi, i) => ({ midi, start: i * dur, duration: dur, amplitude: 0.8 }));
const FRA_MARTINO = [
  60, 62, 64, 60, 60, 62, 64, 60, 64, 65, 67, 64, 65, 67,
  67, 69, 67, 65, 64, 60, 67, 69, 67, 65, 64, 60,
];
const TEST_MELODY = seq([...FRA_MARTINO, 69]);

interface Sample {
  track: Track;
  notes: MelodyNote[];
  player: string;
}

interface Metrics {
  collectionTop1: number;
  collectionTop3: number;
  fullKey: number;
  tonic: number;
  mode: number;
}

function measure(samples: Sample[], options: Partial<KeyDetectionOptions>): Metrics {
  const m: Metrics = { collectionTop1: 0, collectionTop3: 0, fullKey: 0, tonic: 0, mode: 0 };
  for (const { track, notes } of samples) {
    const candidates = detectKey(notes, options);
    const top = candidates[0];
    if (!top) continue;
    if (top.collectionRoot === track.expectedCollectionRoot) m.collectionTop1++;
    if (candidates.slice(0, 3).some((c) => c.collectionRoot === track.expectedCollectionRoot)) {
      m.collectionTop3++;
    }
    if (top.tonic === track.expectedTonic) m.tonic++;
    if (top.mode === track.expectedMode) m.mode++;
    if (top.tonic === track.expectedTonic && top.mode === track.expectedMode) m.fullKey++;
  }
  return m;
}

const pct = (n: number, total: number) => (total > 0 ? (n / total) * 100 : 0);

describe("firstWeight x durationWeight grid", () => {
  it("prints the grid on all clean tracks with a performer split", () => {
    const folder = resolve(
      process.env.KEY_BENCH_FOLDER ?? "dataset/guitar dataset/audio_mono-mic/solo",
    );
    const annotationDir = resolve(
      process.env.KEY_BENCH_ANNOTATION ?? join(folder, "..", "..", "annotation"),
    );
    const samples: Sample[] = listSoloTracks(folder, annotationDir).map((track) => ({
      track,
      notes: readJamsNotes(track.jamsPath),
      player: track.player,
    }));
    const train = samples.filter((s) => ["00", "01", "02"].includes(s.player));
    const validation = samples.filter((s) => ["03", "04", "05"].includes(s.player));

    const rows = [];
    for (const firstWeight of FIRST_WEIGHTS) {
      for (const durationWeight of DURATION_WEIGHTS) {
        const options: Partial<KeyDetectionOptions> = { endingWeight: 1, firstWeight, durationWeight };
        const all = measure(samples, options);
        const tr = measure(train, options);
        const va = measure(validation, options);
        const testCandidates = detectKey(TEST_MELODY, options);
        const testOk = testCandidates[0]?.label === "A minor";
        const testMargin =
          (testCandidates[0]?.score ?? 0) - (testCandidates[1]?.score ?? 0);
        rows.push({
          firstWeight,
          durationWeight,
          all,
          train: tr,
          validation: va,
          testOk,
          testMargin,
          objective: pct(va.fullKey, validation.length) + pct(tr.fullKey, train.length),
        });
      }
    }

    rows.sort(
      (a, b) =>
        b.objective - a.objective ||
        pct(b.all.collectionTop1, samples.length) - pct(a.all.collectionTop1, samples.length) ||
        a.firstWeight - b.firstWeight ||
        a.durationWeight - b.durationWeight,
    );

    const total = samples.length;
    const trainTotal = train.length;
    const valTotal = validation.length;
    const lines = [
      "",
      `Grid search: endingWeight=1, ${total} clean tracks (train ${trainTotal} / validation ${valTotal})`,
      `Sorted by train+validation full key. "test" = C scale ending on A must be A minor.`,
      "",
      `${pad("firstW", 6)}  ${pad("durW", 5)}  ${pad("all coll", 8)}  ${pad("all top3", 8)}  ` +
        `${pad("all key", 7)}  ${pad("train key", 9)}  ${pad("val key", 7)}  test (margin)`,
      `${"-".repeat(6)}  ${"-".repeat(5)}  ${"-".repeat(8)}  ${"-".repeat(8)}  ` +
        `${"-".repeat(7)}  ${"-".repeat(9)}  ${"-".repeat(7)}  ${"-".repeat(14)}`,
      ...rows.map(
        (r) =>
          `${pad(r.firstWeight, 6)}  ${pad(r.durationWeight, 5)}  ` +
          `${pad(`${pct(r.all.collectionTop1, total).toFixed(1)}%`, 8)}  ` +
          `${pad(`${pct(r.all.collectionTop3, total).toFixed(1)}%`, 8)}  ` +
          `${pad(`${pct(r.all.fullKey, total).toFixed(1)}%`, 7)}  ` +
          `${pad(`${pct(r.train.fullKey, trainTotal).toFixed(1)}%`, 9)}  ` +
          `${pad(`${pct(r.validation.fullKey, valTotal).toFixed(1)}%`, 7)}  ` +
          `${r.testOk ? "OK" : "FAIL"} (${r.testMargin >= 0 ? "+" : ""}${r.testMargin.toFixed(2)})`,
      ),
    ];
    console.log(lines.join("\n"));
  }, 5 * 60 * 1000);
});
