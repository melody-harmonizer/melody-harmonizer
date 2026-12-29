import { join, resolve } from "node:path";
import { describe, it } from "vitest";
import { PITCH_CLASS_NAMES, detectKey, type KeyDetectionOptions } from "../src/core/keyDetection";
import { listSoloTracks, pad } from "./guitarSet";
import { readJamsNotes } from "./jams";

const CURRENT: Partial<KeyDetectionOptions> = {
  endingWeight: 1,
  firstWeight: 0.8,
  durationWeight: 1.2,
  triadByDuration: false,
  triadWeight: 0.8,
};
const TUNED: Partial<KeyDetectionOptions> = {
  endingWeight: 1,
  firstWeight: 1,
  durationWeight: 0.6,
  relativeMajorGuard: true,
  triadByDuration: true,
  triadWeight: 0.5,
};

interface Metrics {
  collectionTop1: number;
  collectionTop3: number;
  fullKey: number;
  tonic: number;
  mode: number;
}

describe("final tuning metrics", () => {
  it("prints full metrics and confusion for current vs tuned", () => {
    const folder = resolve(
      process.env.KEY_BENCH_FOLDER ?? "dataset/guitar dataset/audio_mono-mic/solo",
    );
    const annotationDir = resolve(
      process.env.KEY_BENCH_ANNOTATION ?? join(folder, "..", "..", "annotation"),
    );
    const tracks = listSoloTracks(folder, annotationDir);

    const evaluate = (options: Partial<KeyDetectionOptions>) => {
      const m: Metrics = { collectionTop1: 0, collectionTop3: 0, fullKey: 0, tonic: 0, mode: 0 };
      const confusion = new Map<string, number>();
      for (const track of tracks) {
        const candidates = detectKey(readJamsNotes(track.jamsPath), options);
        const top = candidates[0];
        if (!top) continue;
        if (top.collectionRoot === track.expectedCollectionRoot) m.collectionTop1++;
        if (candidates.slice(0, 3).some((c) => c.collectionRoot === track.expectedCollectionRoot)) {
          m.collectionTop3++;
        }
        if (top.tonic === track.expectedTonic) m.tonic++;
        if (top.mode === track.expectedMode) m.mode++;
        if (top.tonic === track.expectedTonic && top.mode === track.expectedMode) m.fullKey++;
        else {
          const expected = `${PITCH_CLASS_NAMES[track.expectedTonic]} ${track.expectedModeName}`;
          const got = top.label;
          const key = `${expected} -> ${got}`;
          confusion.set(key, (confusion.get(key) ?? 0) + 1);
        }
      }
      return { m, confusion };
    };

    const total = tracks.length;
    const pct = (n: number) => `${((n / total) * 100).toFixed(1)}%`;

    console.log(`\n${total} clean tracks`);
    for (const [name, options] of Object.entries({ current: CURRENT, tuned: TUNED })) {
      const { m } = evaluate(options);
      console.log(
        `  ${pad(name, 8)} coll1 ${pct(m.collectionTop1)}  top3 ${pct(m.collectionTop3)}  ` +
          `key ${pct(m.fullKey)}  tonic ${pct(m.tonic)}  mode ${pct(m.mode)}`,
      );
    }

    const { confusion } = evaluate(TUNED);
    const top = [...confusion.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12);
    console.log("\nMost frequent tuned errors:");
    for (const [pair, count] of top) console.log(`  ${pad(count, 3)}  ${pair}`);
  }, 5 * 60 * 1000);
});
