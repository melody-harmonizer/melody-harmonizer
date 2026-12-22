import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, it } from "vitest";
import { detectKey, type KeyDetectionOptions } from "../src/core/keyDetection";
import type { MelodyNote } from "../src/core/types";
import { type Track, listSoloTracks, pad } from "./guitarSet";
import { readJamsNotes } from "./jams";

interface Sample {
  track: Track;
  notes: MelodyNote[];
}

interface Metrics {
  collectionTop1: number;
  collectionTop3: number;
  fullKey: number;
  tonic: number;
  mode: number;
}

function measure(samples: Sample[], options: Partial<KeyDetectionOptions>): Metrics {
  const metrics: Metrics = {
    collectionTop1: 0,
    collectionTop3: 0,
    fullKey: 0,
    tonic: 0,
    mode: 0,
  };

  for (const { track, notes } of samples) {
    const candidates = detectKey(notes, options);
    const top = candidates[0];
    if (!top) continue;
    if (top.collectionRoot === track.expectedCollectionRoot) metrics.collectionTop1++;
    if (candidates.slice(0, 3).some((c) => c.collectionRoot === track.expectedCollectionRoot)) {
      metrics.collectionTop3++;
    }
    if (top.tonic === track.expectedTonic) metrics.tonic++;
    if (top.mode === track.expectedMode) metrics.mode++;
    if (top.tonic === track.expectedTonic && top.mode === track.expectedMode) metrics.fullKey++;
  }
  return metrics;
}

const pct = (n: number, total: number) => `${((n / total) * 100).toFixed(1)}%`;

describe("key detection tuning — parameter sweep on JAMS notes", () => {
  it("prints the metrics for each value of the swept parameter", () => {
    const folder = resolve(
      process.env.KEY_BENCH_FOLDER ?? "dataset/guitar dataset/audio_mono-mic/solo",
    );
    if (!existsSync(folder)) {
      throw new Error(`GuitarSet mono solo folder not found: ${folder}`);
    }
    const annotationDir = resolve(
      process.env.KEY_BENCH_ANNOTATION ?? join(folder, "..", "..", "annotation"),
    );

    const param = (process.env.KEY_BENCH_SWEEP_PARAM ?? "endingWeight") as keyof KeyDetectionOptions;
    const base = JSON.parse(process.env.KEY_BENCH_BASE ?? "{}") as Partial<KeyDetectionOptions>;
    const values = (process.env.KEY_BENCH_SWEEP_VALUES ?? "0,0.25,0.5,0.75,1,1.25,1.5,1.75,2")
      .split(",")
      .map(Number)
      .filter((n) => Number.isFinite(n));
    if (values.length === 0) throw new Error("KEY_BENCH_SWEEP_VALUES produced no numbers");

    const samples: Sample[] = listSoloTracks(folder, annotationDir)
      .filter((track) => {
        const players = process.env.KEY_BENCH_PLAYERS;
        if (!players) return true;
        return players.split(",").map((p) => p.trim()).includes(track.player);
      })
      .map((track) => ({
        track,
        notes: readJamsNotes(track.jamsPath),
      }));

    const rows = values.map((value) => {
      const start = performance.now();
      const metrics = measure(samples, { ...base, [param]: value });
      return { value, metrics, elapsed: (performance.now() - start) / 1000 };
    });

    const total = samples.length;
    const valueWidth = Math.max(param.length, ...values.map((v) => String(v).length));
    const lines = [
      "",
      `GuitarSet oracle sweep: ${param}`,
      `Tracks: ${total} · values: ${values.join(", ")}` +
        (Object.keys(base).length > 0 ? ` · base: ${JSON.stringify(base)}` : ""),
      "",
      `${pad(param, valueWidth)}  ${pad("coll top-1", 11)}  ${pad("coll top-3", 11)}  ` +
        `${pad("full key", 9)}  ${pad("tonic", 7)}  ${pad("mode", 7)}  time`,
      `${"-".repeat(valueWidth)}  ${"-".repeat(11)}  ${"-".repeat(11)}  ` +
        `${"-".repeat(9)}  ${"-".repeat(7)}  ${"-".repeat(7)}  ${"-".repeat(5)}`,
      ...rows.map(({ value, metrics, elapsed }) =>
        `${pad(value, valueWidth)}  ` +
        `${pad(`${pct(metrics.collectionTop1, total)}`, 11)}  ` +
        `${pad(`${pct(metrics.collectionTop3, total)}`, 11)}  ` +
        `${pad(`${pct(metrics.fullKey, total)}`, 9)}  ` +
        `${pad(`${pct(metrics.tonic, total)}`, 7)}  ` +
        `${pad(`${pct(metrics.mode, total)}`, 7)}  ${elapsed.toFixed(2)}s`,
      ),
    ];

    console.log(lines.join("\n"));
  }, 5 * 60 * 1000);
});
