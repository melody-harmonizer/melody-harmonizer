import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, it } from "vitest";
import { detectKey } from "../src/core/keyDetection";
import type { ModeName } from "../src/core/modes";
import type { KeyCandidate, MelodyNote } from "../src/core/types";
import {
  type Track,
  collectionLabel,
  listSoloTracks,
  modeCues,
  pad,
  selectTracks,
} from "./guitarSet";
import { readJamsNotes } from "./jams";

interface Row {
  track: Track;
  notes: number;
  detectedLabel: string;
  detectedMode: ModeName | null;
  detectedCollectionRoot: number | null;
  collectionCorrect: boolean;
  collectionTop3: boolean;
  tonicCorrect: boolean;
  modeCorrect: boolean;
  keyCorrect: boolean;
  /** Right collection, wrong tonic/mode: the relative major/minor ambiguity. */
  relativeOnly: boolean;
  cues: string;
  candidates: string;
}

function evaluate(track: Track, melody: MelodyNote[]): Row {
  const candidates: KeyCandidate[] = detectKey(melody);
  const top = candidates[0];
  const collectionCorrect = top?.collectionRoot === track.expectedCollectionRoot;
  const keyCorrect = top?.tonic === track.expectedTonic && top?.mode === track.expectedMode;
  return {
    track,
    notes: melody.length,
    detectedLabel: top?.label ?? "(none)",
    detectedMode: top?.mode ?? null,
    detectedCollectionRoot: top?.collectionRoot ?? null,
    collectionCorrect,
    collectionTop3: candidates
      .slice(0, 3)
      .some((c) => c.collectionRoot === track.expectedCollectionRoot),
    tonicCorrect: top?.tonic === track.expectedTonic,
    modeCorrect: top?.mode === track.expectedMode,
    keyCorrect,
    relativeOnly: collectionCorrect && !keyCorrect,
    cues: top ? modeCues(melody, top) : "(no candidate)",
    candidates: candidates
      .slice(0, 3)
      .map((c) => `${c.label} [${collectionLabel(c.collectionRoot)}] (${c.score.toFixed(2)})`)
      .join(" > "),
  };
}

const pct = (n: number, total: number) => `${((n / total) * 100).toFixed(1)}%`;

function summary(rows: Row[]): string[] {
  const total = rows.length;
  const count = (predicate: (row: Row) => boolean) => rows.filter(predicate).length;
  const collectionCorrect = count((r) => r.collectionCorrect);
  const collectionTop3 = count((r) => r.collectionTop3);
  const keyCorrect = count((r) => r.keyCorrect);
  const tonicCorrect = count((r) => r.tonicCorrect);
  const modeCorrect = count((r) => r.modeCorrect);
  const relativeOnly = count((r) => r.relativeOnly);

  const modes = new Map<string, number>();
  for (const row of rows) {
    const mode = row.detectedMode ?? "(none)";
    modes.set(mode, (modes.get(mode) ?? 0) + 1);
  }

  return [
    `Tracks:                    ${total}`,
    `Collection correct (top-1): ${collectionCorrect}/${total} (${pct(collectionCorrect, total)})`,
    `Collection in top-3:        ${collectionTop3}/${total} (${pct(collectionTop3, total)})`,
    `Full key+mode correct:      ${keyCorrect}/${total} (${pct(keyCorrect, total)})`,
    `Tonic correct (top-1):      ${tonicCorrect}/${total} (${pct(tonicCorrect, total)})`,
    `Mode correct (top-1):       ${modeCorrect}/${total} (${pct(modeCorrect, total)})`,
    `Collection OK, key wrong:   ${relativeOnly}/${total} (relative major/minor ambiguity)`,
    `Detected modes:             ${[...modes.entries()].map(([mode, n]) => `${mode} ${n}`).join(", ")}`,
  ];
}

function groupByExpected(rows: Row[]): string[] {
  const groups = new Map<string, Row[]>();
  for (const row of rows) {
    const key = `${row.track.expectedKeyName} ${row.track.expectedModeName}`;
    groups.set(key, [...(groups.get(key) ?? []), row]);
  }
  const lines: string[] = [];
  for (const [key, group] of [...groups.entries()].sort((a, b) => a[0].localeCompare(b[0]))) {
    const collection = group.filter((r) => r.collectionCorrect).length;
    const full = group.filter((r) => r.keyCorrect).length;

    const detected = new Map<string, number>();
    for (const row of group) {
      detected.set(row.detectedLabel, (detected.get(row.detectedLabel) ?? 0) + 1);
    }
    const topDetected = [...detected.entries()]
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 2)
      .map(([label, n]) => `${label} ${n}`)
      .join(", ");

    lines.push(
      `  ${pad(key, 10)} ${pad(`${group.length} tracks`, 10)} ` +
        `collection ${pad(`${collection}/${group.length}`, 5)} full key ${pad(`${full}/${group.length}`, 5)} ` +
        `→ ${topDetected}`,
    );
  }
  return lines;
}

describe("key detection oracle — GuitarSet JAMS notes", () => {
  it("runs detectKey on the annotated notes, without the audio pipeline", () => {
    const folder = resolve(
      process.env.KEY_BENCH_FOLDER ?? "dataset/guitar dataset/audio_mono-mic/solo",
    );
    if (!existsSync(folder)) {
      throw new Error(
        `GuitarSet mono solo folder not found: ${folder}\n` +
          "Expected dataset/guitar dataset/audio_mono-mic/solo/*_solo_mic.wav",
      );
    }

    const annotationDir = resolve(
      process.env.KEY_BENCH_ANNOTATION ?? join(folder, "..", "..", "annotation"),
    );
    const limit = Number(process.env.KEY_BENCH_LIMIT ?? 0);
    const verbose = process.env.KEY_BENCH_ORACLE_VERBOSE === "1";
    const all = listSoloTracks(folder, annotationDir);
    // The oracle is pure JavaScript, so the whole solo set runs in seconds:
    // no audio budget is needed. KEY_BENCH_LIMIT still allows a quick check.
    const tracks = limit > 0 ? selectTracks(all, Number.POSITIVE_INFINITY, limit) : all;
    if (tracks.length === 0) throw new Error("No solo tracks selected");

    const start = performance.now();
    const rows = tracks.map((track) => evaluate(track, readJamsNotes(track.jamsPath)));
    const elapsed = (performance.now() - start) / 1000;

    const misses = rows.filter((r) => !r.collectionCorrect || !r.keyCorrect);
    const lines: string[] = [
      "",
      `GuitarSet oracle: detectKey on the JAMS note_midi annotations`,
      `Tracks: ${rows.length} (audio not used)`,
      "",
      ...summary(rows),
      `Elapsed:                    ${elapsed.toFixed(2)} s`,
    ];

    if (misses.length > 0) {
      lines.push("", "Mismatches (collection or full key):");
      for (const row of misses) {
        lines.push(
          `  ${row.track.file}`,
          `    attesa:      ${row.track.expectedKeyName} ${row.track.expectedModeName} ` +
            `(collezione ${collectionLabel(row.track.expectedCollectionRoot)})`,
          `    top-1:       ${row.detectedLabel} ` +
            `(collezione ${collectionLabel(row.detectedCollectionRoot ?? 0)})`,
          `    collezione:  ${row.collectionCorrect ? "OK" : "MISS"} ` +
            `(top-3: ${row.collectionTop3 ? "OK" : "MISS"}) · ` +
            `chiave: ${row.keyCorrect ? "OK" : "MISS"} · ` +
            `tonica: ${row.tonicCorrect ? "OK" : "MISS"} · ` +
            `modo: ${row.modeCorrect ? "OK" : "MISS"}`,
          `    cues:        ${row.cues}`,
          `    top-3:       ${row.candidates}`,
        );
      }
    }

    lines.push("", "Per chiave attesa:", ...groupByExpected(rows));

    if (verbose) {
      const fileWidth = Math.max(4, ...rows.map((r) => r.track.file.length));
      lines.push(
        "",
        `${pad("file", fileWidth)}  ${pad("expected", 10)}  ${pad("detected key", 14)}  ` +
          `${pad("collection", 22)}  coll   coll3  key    notes`,
        `${"-".repeat(fileWidth)}  ${"-".repeat(10)}  ${"-".repeat(14)}  ` +
          `${"-".repeat(22)}  ${"-".repeat(5)}  ${"-".repeat(5)}  ${"-".repeat(5)}  ${"-".repeat(5)}`,
        ...rows.map((r) =>
          `${pad(r.track.file, fileWidth)}  ` +
          `${pad(`${r.track.expectedKeyName} ${r.track.expectedModeName}`, 10)}  ` +
          `${pad(r.detectedLabel, 14)}  ` +
          `${pad(collectionLabel(r.detectedCollectionRoot ?? 0), 22)}  ` +
          `${pad(r.collectionCorrect ? "OK" : "MISS", 5)}  ` +
          `${pad(r.collectionTop3 ? "OK" : "MISS", 5)}  ` +
          `${pad(r.keyCorrect ? "OK" : "MISS", 5)}  ${r.notes}`,
        ),
      );
    }

    console.log(lines.join("\n"));
  }, 5 * 60 * 1000);
});
