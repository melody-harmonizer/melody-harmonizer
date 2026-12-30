import { join, resolve } from "node:path";
import { describe, it } from "vitest";
import { PITCH_CLASS_NAMES, detectKey, type KeyDetectionOptions } from "../src/core/keyDetection";
import type { MelodyNote } from "../src/core/types";
import { listSoloTracks, pcOf } from "./guitarSet";
import { readJamsNotes } from "./jams";

const FILES = (process.env.KEY_BENCH_FILES ?? "01_Funk2-119-G_solo_mic.wav,01_Jazz2-187-F#_solo_mic.wav")
  .split(",")
  .map((s) => s.trim())
  .filter(Boolean);

const CONFIGS: Record<string, Partial<KeyDetectionOptions>> = {
  "default-before": { endingWeight: 1, firstWeight: 0.8, durationWeight: 1.2 },
  "tuned-now": { endingWeight: 1, firstWeight: 1, durationWeight: 0.6, relativeMajorGuard: true },
};

function describeSource(
  label: string,
  notes: MelodyNote[],
  expectedTonic: number,
  expectedMode: string,
  expectedModeLabel: string,
) {
  const total = notes.reduce((s, n) => s + n.duration, 0);
  const share = (pc: number) =>
    total > 0
      ? notes.filter((n) => pcOf(n.midi) === pc).reduce((s, n) => s + n.duration, 0) / total
      : 0;
  const first = notes.length ? pcOf(notes[0].midi) : -1;
  const last = notes.length ? pcOf(notes[notes.length - 1].midi) : -1;

  console.log(`\n--- ${label} (${notes.length} notes) ---`);
  console.log(
    `expected ${PITCH_CLASS_NAMES[expectedTonic]} ${expectedModeLabel} | ` +
      `first ${PITCH_CLASS_NAMES[first]} | last ${PITCH_CLASS_NAMES[last]}`,
  );
  const order = [expectedTonic, first, last, (last + 3) % 12, (last + 8) % 12];
  const shown = [...new Set(order)];
  console.log(
    `duration share: ${shown
      .map((pc) => `${PITCH_CLASS_NAMES[pc]} ${(share(pc) * 100).toFixed(0)}%`)
      .join(", ")}`,
  );

  for (const [name, options] of Object.entries(CONFIGS)) {
    const candidates = detectKey(notes, options).slice(0, 4);
    console.log(`${name} ${JSON.stringify(options)}:`);
    for (const c of candidates) {
      const ok = c.tonic === expectedTonic && c.mode === expectedMode ? "OK" : "MISS";
      console.log(
        `  ${ok.padEnd(4)} ${c.score.toFixed(3)}  ${c.label} ` +
          `[collection ${PITCH_CLASS_NAMES[c.collectionRoot]}] · ${c.reasons.join(" · ")}`,
      );
    }
  }
}

describe("track detail", () => {
  it("prints candidates for selected tracks", () => {
    const folder = resolve(
      process.env.KEY_BENCH_FOLDER ?? "dataset/guitar dataset/audio_mono-mic/solo",
    );
    const annotationDir = resolve(
      process.env.KEY_BENCH_ANNOTATION ?? join(folder, "..", "..", "annotation"),
    );
    const all = listSoloTracks(folder, annotationDir);
    for (const file of FILES) {
      const track = all.find((t) => t.file === file);
      if (!track) {
        console.log(`missing: ${file}`);
        continue;
      }
      describeSource(
        track.file,
        readJamsNotes(track.jamsPath),
        track.expectedTonic,
        track.expectedMode,
        track.expectedModeName,
      );
    }
  }, 5 * 60 * 1000);
});
