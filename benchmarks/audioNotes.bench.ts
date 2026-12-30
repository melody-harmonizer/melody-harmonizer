import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, it } from "vitest";
import { transcribeSamples } from "../src/audio/transcriber";
import { DEFAULT_CLEANUP, cleanupMonophonic } from "../src/core/cleanup";
import { PITCH_CLASS_NAMES, detectKey, type KeyDetectionOptions } from "../src/core/keyDetection";
import type { MelodyNote } from "../src/core/types";
import { listSoloTracks, pad, selectTracks, selectTracksRounds } from "./guitarSet";
import { loadBasicPitchFromDisk } from "./model";
import { decodeWavToMono } from "./wav";

const COUNT = Number(process.env.KEY_BENCH_AUDIO_COUNT ?? 8);
const CACHE = `benchmarks/audio-notes-${COUNT}.json`;

interface CachedTrack {
  file: string;
  expectedTonic: number;
  expectedMode: string;
  expectedModeName: string;
  expectedCollectionRoot: number;
  raw: MelodyNote[];
  cleaned: MelodyNote[];
}

const CONFIGS: Record<string, Partial<KeyDetectionOptions>> = {
  "old (end2)": { endingWeight: 2, firstWeight: 0.8, durationWeight: 1.2 },
  "end1 only": { endingWeight: 1, firstWeight: 0.8, durationWeight: 1.2 },
  "tuned (now)": { endingWeight: 1, firstWeight: 1, durationWeight: 0.6, relativeMajorGuard: true },
};

const toMelody = (raw: { pitchMidi: number; startTimeSeconds: number; durationSeconds: number; amplitude: number }[]): MelodyNote[] =>
  raw.map((n) => ({
    midi: n.pitchMidi,
    start: n.startTimeSeconds,
    duration: n.durationSeconds,
    amplitude: n.amplitude,
  }));

describe("audio note cache", () => {
  it("transcribes the standard subset once and compares configs", async () => {
    const folder = resolve(
      process.env.KEY_BENCH_FOLDER ?? "dataset/guitar dataset/audio_mono-mic/solo",
    );
    const annotationDir = resolve(
      process.env.KEY_BENCH_ANNOTATION ?? join(folder, "..", "..", "annotation"),
    );
    const all = listSoloTracks(folder, annotationDir);
    const tracks = COUNT > 0 ? selectTracksRounds(all, COUNT) : selectTracks(all, 180, 0);

    let cache: CachedTrack[];
    if (existsSync(CACHE) && process.env.KEY_BENCH_FORCE !== "1") {
      cache = JSON.parse(readFileSync(CACHE, "utf8"));
      console.log(`Loaded ${cache.length} tracks from ${CACHE}`);
    } else {
      const model = await loadBasicPitchFromDisk();
      cache = [];
      for (const track of tracks) {
        const start = performance.now();
        const wav = decodeWavToMono(track.path);
        const raw = await transcribeSamples(wav.samples, model);
        const cleaned = cleanupMonophonic(raw, DEFAULT_CLEANUP);
        cache.push({
          file: track.file,
          expectedTonic: track.expectedTonic,
          expectedMode: track.expectedMode,
          expectedModeName: track.expectedModeName,
          expectedCollectionRoot: track.expectedCollectionRoot,
          raw: toMelody(raw),
          cleaned,
        });
        console.log(`  ${track.file} (${((performance.now() - start) / 1000).toFixed(1)} s)`);
      }
      writeFileSync(CACHE, JSON.stringify(cache, null, 2));
      console.log(`Wrote ${CACHE}`);
    }

    const total = cache.length;
    const pct = (n: number) => `${((n / total) * 100).toFixed(0)}%`;

    for (const source of ["cleaned", "raw"] as const) {
      console.log(`\n${source === "cleaned" ? "Cleaned notes (transcriber + cleanup)" : "Raw Basic Pitch notes"} — ${total} tracks`);
      for (const [name, options] of Object.entries(CONFIGS)) {
        let coll1 = 0;
        let top3 = 0;
        let key = 0;
        let tonic = 0;
        const misses: string[] = [];
        for (const track of cache) {
          const candidates = detectKey(track[source], options);
          const top = candidates[0];
          if (!top) continue;
          if (top.collectionRoot === track.expectedCollectionRoot) coll1++;
          if (candidates.slice(0, 3).some((c) => c.collectionRoot === track.expectedCollectionRoot)) {
            top3++;
          }
          if (top.tonic === track.expectedTonic) tonic++;
          if (top.tonic === track.expectedTonic && top.mode === track.expectedMode) key++;
          else {
            misses.push(
              `${track.file}: ${PITCH_CLASS_NAMES[track.expectedTonic]} ${track.expectedModeName} -> ${top.label}`,
            );
          }
        }
        console.log(
          `  ${pad(name, 14)} coll1 ${pad(`${coll1}/${total}`, 4)} top3 ${pad(`${top3}/${total}`, 4)} ` +
            `key ${pad(`${key}/${total}`, 4)} (${pct(key)}) tonic ${pad(`${tonic}/${total}`, 4)}`,
        );
        for (const miss of misses) console.log(`      ${miss}`);
      }
    }
  }, 20 * 60 * 1000);
});
