import { join, resolve } from "node:path";
import { describe, it } from "vitest";
import { detectKey, type KeyDetectionOptions } from "../src/core/keyDetection";
import type { MelodyNote } from "../src/core/types";
import { type Track, listSoloTracks, pad, pcOf } from "./guitarSet";
import { readJamsNotes } from "./jams";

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
  group: "major-start" | "minor-rel" | "minor-start" | "other";
}

interface Metrics {
  collectionTop1: number;
  collectionTop3: number;
  fullKey: number;
  majorKey: number;
  majorTotal: number;
  minorKey: number;
  minorTotal: number;
  groupOk: Record<Sample["group"], number>;
  groupTotal: Record<Sample["group"], number>;
}

function measure(samples: Sample[], options: Partial<KeyDetectionOptions>): Metrics {
  const m: Metrics = {
    collectionTop1: 0,
    collectionTop3: 0,
    fullKey: 0,
    majorKey: 0,
    majorTotal: 0,
    minorKey: 0,
    minorTotal: 0,
    groupOk: { "major-start": 0, "minor-rel": 0, "minor-start": 0, other: 0 },
    groupTotal: { "major-start": 0, "minor-rel": 0, "minor-start": 0, other: 0 },
  };
  for (const { track, notes, group } of samples) {
    const candidates = detectKey(notes, options);
    const top = candidates[0];
    const isMajor = track.expectedMode === "ionian";
    if (isMajor) m.majorTotal++;
    else m.minorTotal++;
    m.groupTotal[group]++;
    if (!top) continue;
    const keyOk = top.tonic === track.expectedTonic && top.mode === track.expectedMode;
    if (top.collectionRoot === track.expectedCollectionRoot) m.collectionTop1++;
    if (candidates.slice(0, 3).some((c) => c.collectionRoot === track.expectedCollectionRoot)) {
      m.collectionTop3++;
    }
    if (keyOk) {
      m.fullKey++;
      m.groupOk[group]++;
      if (isMajor) m.majorKey++;
      else m.minorKey++;
    }
  }
  return m;
}

const pct = (n: number, total: number) => (total > 0 ? (n / total) * 100 : 0);

const CANDIDATES: Record<string, Partial<KeyDetectionOptions>> = {
  current: { endingWeight: 1, firstWeight: 0.8, durationWeight: 1.2 },
  first0_88: { endingWeight: 1, firstWeight: 0.88, durationWeight: 1.0 },
  first1_0_dur0_6: { endingWeight: 1, firstWeight: 1.0, durationWeight: 0.6 },
  "guard+first1.0-dur0.6": {
    endingWeight: 1,
    firstWeight: 1.0,
    durationWeight: 0.6,
    relativeMajorGuard: true,
  },
  "guard+first1.0-dur1.0": {
    endingWeight: 1,
    firstWeight: 1.0,
    durationWeight: 1.0,
    relativeMajorGuard: true,
  },
  "guard+first0.8-dur1.2": {
    endingWeight: 1,
    firstWeight: 0.8,
    durationWeight: 1.2,
    relativeMajorGuard: true,
  },
};

describe("tuning candidates", () => {
  it("compares candidates with folds and subgroups", () => {
    const folder = resolve(
      process.env.KEY_BENCH_FOLDER ?? "dataset/guitar dataset/audio_mono-mic/solo",
    );
    const annotationDir = resolve(
      process.env.KEY_BENCH_ANNOTATION ?? join(folder, "..", "..", "annotation"),
    );
    const samples: Sample[] = listSoloTracks(folder, annotationDir).map((track) => {
      const notes = readJamsNotes(track.jamsPath);
      const first = notes.length ? pcOf(notes[0].midi) : -1;
      const relativeMajor = (track.expectedTonic + 3) % 12;
      let group: Sample["group"] = "other";
      if (track.expectedMode === "ionian" && first === track.expectedTonic) group = "major-start";
      else if (track.expectedMode === "aeolian" && first === relativeMajor) group = "minor-rel";
      else if (first === track.expectedTonic) group = "minor-start";
      return { track, notes, player: track.player, group };
    });

    const folds = [
      samples.filter((s) => ["00", "01"].includes(s.player)),
      samples.filter((s) => ["02", "03"].includes(s.player)),
      samples.filter((s) => ["04", "05"].includes(s.player)),
    ];

    const lines: string[] = [
      "",
      `Candidates on ${samples.length} clean tracks`,
      "major-start = major track starting on its tonic; minor-rel = minor track starting on its relative major.",
      "",
      `${pad("candidate", 24)} ${pad("coll1", 6)} ${pad("key", 6)} ${pad("maj", 6)} ${pad("min", 6)} ` +
        `${pad("maj-start", 9)} ${pad("min-rel", 7)} ${pad("f1", 5)} ${pad("f2", 5)} ${pad("f3", 5)} test`,
      `${"-".repeat(24)} ${"-".repeat(6)} ${"-".repeat(6)} ${"-".repeat(6)} ${"-".repeat(6)} ` +
        `${"-".repeat(9)} ${"-".repeat(7)} ${"-".repeat(5)} ${"-".repeat(5)} ${"-".repeat(5)} ${"-".repeat(10)}`,
    ];

    for (const [name, options] of Object.entries(CANDIDATES)) {
      const all = measure(samples, options);
      const foldCells = folds.map((fold) => `${pct(measure(fold, options).fullKey, fold.length).toFixed(0)}%`);
      const test = detectKey(TEST_MELODY, options);
      const testOk = test[0]?.label === "A minor";
      const margin = (test[0]?.score ?? 0) - (test[1]?.score ?? 0);
      lines.push(
        `${pad(name, 24)} ` +
          `${pad(`${pct(all.collectionTop1, samples.length).toFixed(1)}%`, 6)} ` +
          `${pad(`${pct(all.fullKey, samples.length).toFixed(1)}%`, 6)} ` +
          `${pad(`${pct(all.majorKey, all.majorTotal).toFixed(1)}%`, 6)} ` +
          `${pad(`${pct(all.minorKey, all.minorTotal).toFixed(1)}%`, 6)} ` +
          `${pad(`${all.groupOk["major-start"]}/${all.groupTotal["major-start"]}`, 9)} ` +
          `${pad(`${all.groupOk["minor-rel"]}/${all.groupTotal["minor-rel"]}`, 7)} ` +
          `${pad(foldCells[0], 5)} ${pad(foldCells[1], 5)} ${pad(foldCells[2], 5)} ` +
          `${testOk ? "OK" : "FAIL"} (${margin >= 0 ? "+" : ""}${margin.toFixed(2)})`,
      );
    }

    console.log(lines.join("\n"));
  }, 5 * 60 * 1000);
});
