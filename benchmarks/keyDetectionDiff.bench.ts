import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, it } from "vitest";
import { detectKey, type KeyDetectionOptions } from "../src/core/keyDetection";
import type { MelodyNote } from "../src/core/types";
import { type Track, collectionLabel, listSoloTracks, pad } from "./guitarSet";
import { readJamsNotes } from "./jams";

type Metric = "key" | "collection" | "tonic" | "mode";

interface Sample {
  track: Track;
  notes: MelodyNote[];
}

interface Result {
  label: string;
  collectionRoot: number | null;
  tonic: number | null;
  mode: string | null;
  ok: boolean;
}

function run(sample: Sample, options: Partial<KeyDetectionOptions>, metric: Metric): Result {
  const candidates = detectKey(sample.notes, options);
  const top = candidates[0];
  if (!top) {
    return { label: "(none)", collectionRoot: null, tonic: null, mode: null, ok: false };
  }

  let ok: boolean;
  switch (metric) {
    case "collection":
      ok = top.collectionRoot === sample.track.expectedCollectionRoot;
      break;
    case "tonic":
      ok = top.tonic === sample.track.expectedTonic;
      break;
    case "mode":
      ok = top.mode === sample.track.expectedMode;
      break;
    default:
      ok = top.tonic === sample.track.expectedTonic && top.mode === sample.track.expectedMode;
  }

  return {
    label: top.label,
    collectionRoot: top.collectionRoot,
    tonic: top.tonic,
    mode: top.mode,
    ok,
  };
}

function parseOptions(value: string | undefined, fallback: Partial<KeyDetectionOptions>) {
  return value ? (JSON.parse(value) as Partial<KeyDetectionOptions>) : fallback;
}

describe("key detection diff — old vs new options on JAMS notes", () => {
  it("lists the tracks that changed outcome", () => {
    const folder = resolve(
      process.env.KEY_BENCH_FOLDER ?? "dataset/guitar dataset/audio_mono-mic/solo",
    );
    if (!existsSync(folder)) {
      throw new Error(`GuitarSet mono solo folder not found: ${folder}`);
    }
    const annotationDir = resolve(
      process.env.KEY_BENCH_ANNOTATION ?? join(folder, "..", "..", "annotation"),
    );

    const metric = (process.env.KEY_BENCH_METRIC ?? "key") as Metric;
    const oldOptions = parseOptions(process.env.KEY_BENCH_OLD_OPTIONS, { endingWeight: 2 });
    const newOptions = parseOptions(process.env.KEY_BENCH_NEW_OPTIONS, { endingWeight: 1 });

    const samples: Sample[] = listSoloTracks(folder, annotationDir).map((track) => ({
      track,
      notes: readJamsNotes(track.jamsPath),
    }));

    const rows = samples.map((sample) => ({
      sample,
      old: run(sample, oldOptions, metric),
      next: run(sample, newOptions, metric),
    }));

    const fixed = rows.filter((r) => !r.old.ok && r.next.ok);
    const broken = rows.filter((r) => r.old.ok && !r.next.ok);
    const oldOk = rows.filter((r) => r.old.ok).length;
    const newOk = rows.filter((r) => r.next.ok).length;

    const lines = [
      "",
      `GuitarSet oracle diff · metric: ${metric}`,
      `Tracks: ${rows.length}`,
      `Old: ${JSON.stringify(oldOptions)} → ${oldOk}/${rows.length}`,
      `New: ${JSON.stringify(newOptions)} → ${newOk}/${rows.length}`,
      `Fixed: ${fixed.length} · Broken: ${broken.length}`,
    ];

    if (fixed.length > 0) {
      lines.push("", "Prima fallivano, ora funzionano:");
      for (const { sample, old, next } of fixed) {
        lines.push(
          `  ${sample.track.file}`,
          `    attesa:  ${sample.track.expectedKeyName} ${sample.track.expectedModeName} ` +
            `(collezione ${collectionLabel(sample.track.expectedCollectionRoot)})`,
          `    prima:   ${old.label} (collezione ${collectionLabel(old.collectionRoot ?? 0)})`,
          `    ora:     ${next.label} (collezione ${collectionLabel(next.collectionRoot ?? 0)})`,
        );
      }
    }

    if (broken.length > 0) {
      lines.push("", "Regressions (prima OK, ora no):");
      for (const { sample, old, next } of broken) {
        lines.push(
          `  ${sample.track.file}`,
          `    attesa:  ${sample.track.expectedKeyName} ${sample.track.expectedModeName} ` +
            `(collezione ${collectionLabel(sample.track.expectedCollectionRoot)})`,
          `    prima:   ${old.label} (collezione ${collectionLabel(old.collectionRoot ?? 0)})`,
          `    ora:     ${next.label} (collezione ${collectionLabel(next.collectionRoot ?? 0)})`,
        );
      }
    }

    // Compact table of every changed track, handy for manual testing.
    const changed = rows.filter((r) => r.old.ok !== r.next.ok);
    if (changed.length > 0) {
      const fileWidth = Math.max(4, ...changed.map((r) => r.sample.track.file.length));
      lines.push(
        "",
        "Riepilogo cambiamenti:",
        `${pad("file", fileWidth)}  ${pad("esito", 12)}  ${pad("prima", 14)}  ora`,
        `${"-".repeat(fileWidth)}  ${"-".repeat(12)}  ${"-".repeat(14)}  ${"-".repeat(14)}`,
        ...changed.map(({ sample, old, next }) =>
          `${pad(sample.track.file, fileWidth)}  ` +
          `${pad(old.ok ? "OK → MISS" : "MISS → OK", 12)}  ` +
          `${pad(old.label, 14)}  ${next.label}`,
        ),
      );
    }

    console.log(lines.join("\n"));
  }, 5 * 60 * 1000);
});
