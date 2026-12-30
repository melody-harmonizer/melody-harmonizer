import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, it } from "vitest";
import { transcribeSamples } from "../src/audio/transcriber";
import { DEFAULT_CLEANUP, cleanupMonophonic } from "../src/core/cleanup";
import { detectKey } from "../src/core/keyDetection";
import type { ModeName } from "../src/core/modes";
import {
  type Track,
  collectionLabel,
  listSoloTracks,
  modeCues,
  pad,
  selectTracks,
} from "./guitarSet";
import { loadBasicPitchFromDisk } from "./model";
import { decodeWavToMono } from "./wav";

interface Row {
  track: Track;
  detectedLabel: string;
  detectedMode: ModeName | null;
  detectedCollectionRoot: number | null;
  collectionCorrect: boolean;
  collectionTop3: boolean;
  tonicCorrect: boolean;
  modeCorrect: boolean;
  keyCorrect: boolean;
  reasons: string;
  cues: string;
  candidates: string;
  notes: number;
  elapsedSeconds: number;
}

describe("key detection benchmark — GuitarSet mono solo", () => {
  it("prints the key detection results", async () => {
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
    const budget = Number(process.env.KEY_BENCH_BUDGET_SECONDS ?? 180);
    const limit = Number(process.env.KEY_BENCH_LIMIT ?? 0);
    const all = listSoloTracks(folder, annotationDir);
    // KEY_BENCH_FILES="a.wav,b.wav" runs exactly those tracks (no selection).
    const only = process.env.KEY_BENCH_FILES
      ?.split(",")
      .map((f) => f.trim())
      .filter(Boolean);
    const tracks = only ? all.filter((t) => only.includes(t.file)) : selectTracks(all, budget, limit);
    if (tracks.length === 0) throw new Error("No solo tracks selected");

    console.log(
      `\nGuitarSet mono solo benchmark: ${tracks.length} tracks selected ` +
        `(${tracks.reduce((sum, t) => sum + t.duration, 0).toFixed(1)} s of audio, budget ${budget} s)\n`,
    );

    const model = await loadBasicPitchFromDisk();
    const rows: Row[] = [];
    const benchmarkStart = performance.now();

    for (const track of tracks) {
      const start = performance.now();
      const wav = decodeWavToMono(track.path);
      const raw = await transcribeSamples(wav.samples, model);
      const melody = cleanupMonophonic(raw, DEFAULT_CLEANUP);
      const candidates = detectKey(melody);
      const top = candidates[0];
      const elapsedSeconds = (performance.now() - start) / 1000;

      const row: Row = {
        track,
        detectedLabel: top?.label ?? "(none)",
        detectedMode: top?.mode ?? null,
        detectedCollectionRoot: top?.collectionRoot ?? null,
        collectionCorrect: top?.collectionRoot === track.expectedCollectionRoot,
        collectionTop3: candidates
          .slice(0, 3)
          .some((c) => c.collectionRoot === track.expectedCollectionRoot),
        tonicCorrect: top?.tonic === track.expectedTonic,
        modeCorrect: top?.mode === track.expectedMode,
        keyCorrect: top?.tonic === track.expectedTonic && top?.mode === track.expectedMode,
        reasons: top?.reasons.length ? top.reasons.join(" · ") : "(no tonic cues)",
        cues: top ? modeCues(melody, top) : "(no candidate)",
        candidates: candidates
          .slice(0, 3)
          .map((c) => `${c.label} [${collectionLabel(c.collectionRoot)}] (${c.score.toFixed(2)})`)
          .join(" > "),
        notes: melody.length,
        elapsedSeconds,
      };
      rows.push(row);
      console.log(
        `  ${row.collectionCorrect ? "COLL OK  " : "COLL MISS"} ` +
          `${row.keyCorrect ? "KEY OK " : "KEY MISS"} ${track.file} ` +
          `expected ${track.expectedKeyName} ${track.expectedModeName} → ${row.detectedLabel} ` +
          `[${row.notes} notes, ${elapsedSeconds.toFixed(1)} s]`,
      );
    }

    const totalElapsed = (performance.now() - benchmarkStart) / 1000;
    const collectionCorrect = rows.filter((r) => r.collectionCorrect).length;
    const collectionTop3 = rows.filter((r) => r.collectionTop3).length;
    const keyCorrect = rows.filter((r) => r.keyCorrect).length;
    const tonicCorrect = rows.filter((r) => r.tonicCorrect).length;
    const totalAudio = rows.reduce((sum, r) => sum + r.track.duration, 0);
    const pct = (n: number) => `${((n / rows.length) * 100).toFixed(1)}%`;

    const modeCounts = new Map<string, number>();
    for (const row of rows) {
      const mode = row.detectedMode ?? "(none)";
      modeCounts.set(mode, (modeCounts.get(mode) ?? 0) + 1);
    }

    const fileWidth = Math.max(4, ...rows.map((r) => r.track.file.length));
    const expectedWidth = Math.max(8, ...rows.map((r) => `${r.track.expectedKeyName} ${r.track.expectedModeName}`.length));
    const detectedWidth = Math.max(8, ...rows.map((r) => r.detectedLabel.length));
    const collectionWidth = Math.max(10, ...rows.map((r) => collectionLabel(r.detectedCollectionRoot ?? 0).length));

    const lines: string[] = [
      "",
      `${pad("file", fileWidth)}  ${pad("expected", expectedWidth)}  ${pad("detected key", detectedWidth)}  ` +
        `${pad("detected collection", collectionWidth)}  ${pad("coll", 5)}  ${pad("coll3", 5)}  ` +
        `${pad("key", 4)}  ${pad("notes", 5)}  ${pad("audio", 6)}  ${pad("time", 6)}`,
      `${"-".repeat(fileWidth)}  ${"-".repeat(expectedWidth)}  ${"-".repeat(detectedWidth)}  ` +
        `${"-".repeat(collectionWidth)}  ${"-".repeat(5)}  ${"-".repeat(5)}  ` +
        `${"-".repeat(4)}  ${"-".repeat(5)}  ${"-".repeat(6)}  ${"-".repeat(6)}`,
      ...rows.map((r) =>
        `${pad(r.track.file, fileWidth)}  ` +
        `${pad(`${r.track.expectedKeyName} ${r.track.expectedModeName}`, expectedWidth)}  ` +
        `${pad(r.detectedLabel, detectedWidth)}  ` +
        `${pad(collectionLabel(r.detectedCollectionRoot ?? 0), collectionWidth)}  ` +
        `${pad(r.collectionCorrect ? "OK" : "MISS", 5)}  ${pad(r.collectionTop3 ? "OK" : "MISS", 5)}  ` +
        `${pad(r.keyCorrect ? "OK" : "MISS", 4)}  ${pad(r.notes, 5)}  ` +
        `${pad(`${r.track.duration.toFixed(1)}s`, 6)}  ${pad(`${r.elapsedSeconds.toFixed(1)}s`, 6)}`,
      ),
      "",
      `Tracks: ${rows.length}`,
      `Collection correct (top-1): ${collectionCorrect}/${rows.length} (${pct(collectionCorrect)})`,
      `Collection in top-3:       ${collectionTop3}/${rows.length} (${pct(collectionTop3)})`,
      `Full key+mode correct:     ${keyCorrect}/${rows.length} (${pct(keyCorrect)})`,
      `Tonic correct (top-1):     ${tonicCorrect}/${rows.length} (${pct(tonicCorrect)})`,
      `Detected modes:            ${[...modeCounts.entries()].map(([mode, n]) => `${mode} ${n}`).join(", ")}`,
      `Total audio analyzed:      ${totalAudio.toFixed(1)} s in ${totalElapsed.toFixed(1)} s`,
    ];

    lines.push("", "Dettaglio top-1 (modo proposto e motivazioni):");
    for (const row of rows) {
      lines.push(
        `  ${row.track.file}`,
        `    attesa:            ${row.track.expectedKeyName} ${row.track.expectedModeName} ` +
          `(collezione ${collectionLabel(row.track.expectedCollectionRoot)})`,
        `    top-1:             ${row.detectedLabel} ` +
          `(collezione ${collectionLabel(row.detectedCollectionRoot ?? 0)})`,
        `    collezione:        ${row.collectionCorrect ? "OK" : "MISS"} ` +
          `(top-3: ${row.collectionTop3 ? "OK" : "MISS"})`,
        `    modo:              ${row.detectedMode ?? "(none)"} ` +
          `(atteso ${row.track.expectedModeName}; ${row.modeCorrect ? "OK" : "MISS"})`,
        `    perché:            ${row.reasons}`,
        `    cues:              ${row.cues}`,
        `    top-3:             ${row.candidates}`,
      );
    }

    console.log(lines.join("\n"));
  }, 15 * 60 * 1000);
});
