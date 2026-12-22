import { writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, it } from "vitest";
import { transcribeSamples } from "../src/audio/transcriber";
import { DEFAULT_CLEANUP, cleanupMonophonic } from "../src/core/cleanup";
import { detectKey, type KeyDetectionOptions } from "../src/core/keyDetection";
import type { ModeName } from "../src/core/modes";
import type { MelodyNote } from "../src/core/types";
import {
  type Track,
  collectionLabel,
  listSoloTracks,
  selectTracks,
  selectTracksRounds,
} from "./guitarSet";
import { readJamsNotes } from "./jams";
import { loadBasicPitchFromDisk } from "./model";
import { decodeWavToMono } from "./wav";

const TARGETED = [
  "00_Jazz2-187-F#_solo_mic.wav",
  "01_BN3-119-G_solo_mic.wav",
  "02_BN2-166-Ab_solo_mic.wav",
  "02_Jazz3-137-Eb_solo_mic.wav",
  "03_BN3-119-G_solo_mic.wav",
  "04_SS1-100-C#_solo_mic.wav",
  "01_Funk2-119-G_solo_mic.wav",
];

type Source = "clean" | "raw" | "cleaned";
type WeightKey = "before" | "after";

const WEIGHTS: Record<WeightKey, Partial<KeyDetectionOptions>> = {
  before: { endingWeight: 2 },
  after: { endingWeight: 1 },
};

interface Detection {
  label: string;
  collectionRoot: number;
  tonic: number;
  mode: ModeName;
  collectionTop3: boolean;
}

interface FileResult {
  file: string;
  expectedKeyName: string;
  expectedModeName: string;
  expectedCollectionRoot: number;
  expectedTonic: number;
  expectedMode: ModeName;
  notes: Record<Source, number>;
  detections: Record<Source, Record<WeightKey, Detection | null>>;
}

function detect(notes: MelodyNote[], track: Track, weight: WeightKey): Detection | null {
  const candidates = detectKey(notes, WEIGHTS[weight]);
  const top = candidates[0];
  if (!top) return null;
  return {
    label: top.label,
    collectionRoot: top.collectionRoot,
    tonic: top.tonic,
    mode: top.mode,
    collectionTop3: candidates
      .slice(0, 3)
      .some((c) => c.collectionRoot === track.expectedCollectionRoot),
  };
}

interface Metrics {
  collectionTop1: number;
  collectionTop3: number;
  fullKey: number;
  tonic: number;
  mode: number;
}

function metrics(rows: FileResult[], source: Source, weight: WeightKey): Metrics {
  const out: Metrics = {
    collectionTop1: 0,
    collectionTop3: 0,
    fullKey: 0,
    tonic: 0,
    mode: 0,
  };
  for (const row of rows) {
    const det = row.detections[source][weight];
    if (!det) continue;
    if (det.collectionRoot === row.expectedCollectionRoot) out.collectionTop1++;
    if (det.collectionTop3) out.collectionTop3++;
    if (det.tonic === row.expectedTonic) out.tonic++;
    if (det.mode === row.expectedMode) out.mode++;
    if (det.tonic === row.expectedTonic && det.mode === row.expectedMode) out.fullKey++;
  }
  return out;
}

function allMetrics(rows: FileResult[]) {
  const out: Record<Source, Record<WeightKey, Metrics>> = {
    clean: { before: metrics(rows, "clean", "before"), after: metrics(rows, "clean", "after") },
    raw: { before: metrics(rows, "raw", "before"), after: metrics(rows, "raw", "after") },
    cleaned: {
      before: metrics(rows, "cleaned", "before"),
      after: metrics(rows, "cleaned", "after"),
    },
  };
  return out;
}

describe("report data", () => {
  it("collects clean, raw and cleaned note results", async () => {
    const folder = resolve(
      process.env.KEY_BENCH_FOLDER ?? "dataset/guitar dataset/audio_mono-mic/solo",
    );
    const annotationDir = resolve(
      process.env.KEY_BENCH_ANNOTATION ?? join(folder, "..", "..", "annotation"),
    );

    const all = listSoloTracks(folder, annotationDir);
    const targeted = all.filter((t) => TARGETED.includes(t.file));
    const standard = selectTracks(all, 180, 0);
    const triple = selectTracksRounds(all, 24);

    const missing = TARGETED.filter((f) => !all.some((t) => t.file === f));
    if (missing.length > 0) throw new Error(`Missing targeted files: ${missing.join(", ")}`);

    // The larger subset must be a superset of the original one.
    const tripleFiles = new Set(triple.map((t) => t.file));
    const notInTriple = standard.filter((t) => !tripleFiles.has(t.file));
    if (notInTriple.length > 0) {
      throw new Error(`Larger subset is not a superset: ${notInTriple.map((t) => t.file).join(", ")}`);
    }

    const audioTracks = [...targeted, ...standard.filter((t) => !TARGETED.includes(t.file))];
    const model = await loadBasicPitchFromDisk();
    const results = new Map<string, FileResult>();

    for (const track of audioTracks) {
      const start = performance.now();
      const wav = decodeWavToMono(track.path);
      const raw = await transcribeSamples(wav.samples, model);
      const cleaned = cleanupMonophonic(raw, DEFAULT_CLEANUP);
      const clean = readJamsNotes(track.jamsPath);
      // Raw Basic Pitch notes, without cleanup, in the MelodyNote shape.
      const rawMelody: MelodyNote[] = raw.map((n) => ({
        midi: n.pitchMidi,
        start: n.startTimeSeconds,
        duration: n.durationSeconds,
        amplitude: n.amplitude,
      }));

      const notes: Record<Source, MelodyNote[]> = { clean, raw: rawMelody, cleaned };
      const detections = {} as FileResult["detections"];
      for (const source of ["clean", "raw", "cleaned"] as Source[]) {
        detections[source] = {
          before: detect(notes[source], track, "before"),
          after: detect(notes[source], track, "after"),
        };
      }

      results.set(track.file, {
        file: track.file,
        expectedKeyName: track.expectedKeyName,
        expectedModeName: track.expectedModeName,
        expectedCollectionRoot: track.expectedCollectionRoot,
        expectedTonic: track.expectedTonic,
        expectedMode: track.expectedMode,
        notes: { clean: clean.length, raw: raw.length, cleaned: cleaned.length },
        detections,
      });
      console.log(
        `  ${track.file}: clean ${clean.length}, raw ${raw.length}, cleaned ${cleaned.length} ` +
          `notes (${((performance.now() - start) / 1000).toFixed(1)} s)`,
      );
    }

    const targetedResults = targeted.map((t) => results.get(t.file)!);
    const standardResults = standard.map((t) => results.get(t.file)!);

    // The 3x subset is evaluated on clean notes only, no audio.
    const tripleResults: FileResult[] = triple.map((track) => {
      const clean = readJamsNotes(track.jamsPath);
      return {
        file: track.file,
        expectedKeyName: track.expectedKeyName,
        expectedModeName: track.expectedModeName,
        expectedCollectionRoot: track.expectedCollectionRoot,
        expectedTonic: track.expectedTonic,
        expectedMode: track.expectedMode,
        notes: { clean: clean.length, raw: 0, cleaned: 0 },
        detections: {
          clean: { before: detect(clean, track, "before"), after: detect(clean, track, "after") },
          raw: { before: null, after: null },
          cleaned: { before: null, after: null },
        },
      };
    });

    const payload = {
      generatedAt: new Date().toISOString(),
      weights: WEIGHTS,
      sets: {
        targeted: { files: targeted.map((t) => t.file), rows: targetedResults },
        standard: { files: standard.map((t) => t.file), rows: standardResults, metrics: allMetrics(standardResults) },
        triple: {
          files: triple.map((t) => t.file),
          rows: tripleResults,
          metrics: {
            clean: {
              before: metrics(tripleResults, "clean", "before"),
              after: metrics(tripleResults, "clean", "after"),
            },
          },
        },
      },
      targetedMetrics: allMetrics(targetedResults),
      collectionLabels: Object.fromEntries(
        Array.from({ length: 12 }, (_, i) => [i, collectionLabel(i)]),
      ),
    };

    writeFileSync("benchmarks/report-data.json", JSON.stringify(payload, null, 2));
    console.log("\nWrote benchmarks/report-data.json");
  }, 20 * 60 * 1000);
});
