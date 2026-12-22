import { join, resolve } from "node:path";
import { describe, it } from "vitest";
import { detectKey, type KeyDetectionOptions } from "../src/core/keyDetection";
import { listSoloTracks, pad, selectTracksRounds } from "./guitarSet";
import { readJamsNotes } from "./jams";

const CONFIGS: Record<string, Partial<KeyDetectionOptions>> = {
  "endingWeight=2 (old)": { endingWeight: 2, firstWeight: 0.8, durationWeight: 1.2 },
  "endingWeight=1 only": { endingWeight: 1, firstWeight: 0.8, durationWeight: 1.2 },
  "full tuning (now)": {
    endingWeight: 1,
    firstWeight: 1,
    durationWeight: 0.6,
    relativeMajorGuard: true,
  },
};

describe("24-track subset", () => {
  it("compares the three configurations on the 3x subset", () => {
    const folder = resolve(
      process.env.KEY_BENCH_FOLDER ?? "dataset/guitar dataset/audio_mono-mic/solo",
    );
    const annotationDir = resolve(
      process.env.KEY_BENCH_ANNOTATION ?? join(folder, "..", "..", "annotation"),
    );
    const all = listSoloTracks(folder, annotationDir);
    const subset = selectTracksRounds(all, 24);

    const results = new Map<string, { key: boolean; collection: boolean; label: string }[]>();

    for (const [name, options] of Object.entries(CONFIGS)) {
      let key = 0;
      let collection = 0;
      const perTrack: { key: boolean; collection: boolean; label: string }[] = [];
      for (const track of subset) {
        const candidates = detectKey(readJamsNotes(track.jamsPath), options);
        const top = candidates[0];
        const keyOk = !!top && top.tonic === track.expectedTonic && top.mode === track.expectedMode;
        const collOk = !!top && top.collectionRoot === track.expectedCollectionRoot;
        if (keyOk) key++;
        if (collOk) collection++;
        perTrack.push({ key: keyOk, collection: collOk, label: top?.label ?? "-" });
      }
      results.set(name, perTrack);
      console.log(
        `${pad(name, 22)} full key ${pad(`${key}/${subset.length}`, 6)} collection top-1 ${pad(`${collection}/${subset.length}`, 6)}`,
      );
    }

    const names = Object.keys(CONFIGS);
    const first = results.get(names[0])!;
    const last = results.get(names[names.length - 1])!;
    console.log("\nTracks that change between old and now:");
    subset.forEach((track, i) => {
      if (first[i].key !== last[i].key) {
        console.log(
          `  ${pad(track.file, 34)} ${track.expectedKeyName} ${track.expectedModeName} | ` +
            `${pad(first[i].label, 14)} -> ${last[i].label}`,
        );
      }
    });
  }, 5 * 60 * 1000);
});
