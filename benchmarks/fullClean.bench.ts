import { readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, it } from "vitest";
import { detectKey, type KeyDetectionOptions } from "../src/core/keyDetection";
import { listSoloTracks } from "./guitarSet";
import { readJamsNotes } from "./jams";

const WEIGHTS: Record<string, Partial<KeyDetectionOptions>> = {
  before: { endingWeight: 2 },
  after: { endingWeight: 1 },
};

describe("full clean set metrics", () => {
  it("adds the 180-track clean metrics to report-data.json", () => {
    const folder = resolve(
      process.env.KEY_BENCH_FOLDER ?? "dataset/guitar dataset/audio_mono-mic/solo",
    );
    const annotationDir = resolve(
      process.env.KEY_BENCH_ANNOTATION ?? join(folder, "..", "..", "annotation"),
    );
    const tracks = listSoloTracks(folder, annotationDir);

    const metrics = Object.fromEntries(
      Object.entries(WEIGHTS).map(([weight, options]) => {
        let collectionTop1 = 0;
        let collectionTop3 = 0;
        let fullKey = 0;
        let tonic = 0;
        let mode = 0;
        for (const track of tracks) {
          const candidates = detectKey(readJamsNotes(track.jamsPath), options);
          const top = candidates[0];
          if (!top) continue;
          if (top.collectionRoot === track.expectedCollectionRoot) collectionTop1++;
          if (candidates.slice(0, 3).some((c) => c.collectionRoot === track.expectedCollectionRoot)) {
            collectionTop3++;
          }
          if (top.tonic === track.expectedTonic) tonic++;
          if (top.mode === track.expectedMode) mode++;
          if (top.tonic === track.expectedTonic && top.mode === track.expectedMode) fullKey++;
        }
        return [weight, { collectionTop1, collectionTop3, fullKey, tonic, mode }];
      }),
    );

    const path = "benchmarks/report-data.json";
    const data = JSON.parse(readFileSync(path, "utf8"));
    data.sets.full = { tracks: tracks.length, metrics: { clean: metrics } };
    writeFileSync(path, JSON.stringify(data, null, 2));
    console.log(`Full clean set (${tracks.length} tracks):`, JSON.stringify(metrics));
  }, 5 * 60 * 1000);
});
