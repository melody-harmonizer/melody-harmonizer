import { join, resolve } from "node:path";
import { describe, it } from "vitest";
import { transcribeSamples } from "../src/audio/transcriber";
import { DEFAULT_CLEANUP, cleanupMonophonic } from "../src/core/cleanup";
import { PITCH_CLASS_NAMES, detectKey, type KeyDetectionOptions } from "../src/core/keyDetection";
import type { MelodyNote } from "../src/core/types";
import { listSoloTracks, pcOf } from "./guitarSet";
import { readJamsNotes } from "./jams";
import { loadBasicPitchFromDisk } from "./model";
import { decodeWavToMono } from "./wav";

const FILE = "01_Funk2-119-G_solo_mic.wav";

const W: Record<"before" | "after", Partial<KeyDetectionOptions>> = {
  before: { endingWeight: 2 },
  after: { endingWeight: 1 },
};

function describeSource(label: string, notes: MelodyNote[], expectedTonic: number) {
  const total = notes.reduce((s, n) => s + n.duration, 0);
  const share = (pc: number) =>
    total > 0
      ? notes.filter((n) => pcOf(n.midi) === pc).reduce((s, n) => s + n.duration, 0) / total
      : 0;
  const first = notes.length ? pcOf(notes[0].midi) : -1;
  const last = notes.length ? pcOf(notes[notes.length - 1].midi) : -1;

  console.log(`\n--- ${label} (${notes.length} notes) ---`);
  console.log(
    `first ${PITCH_CLASS_NAMES[first]}, last ${PITCH_CLASS_NAMES[last]}, ` +
      `expected tonic ${PITCH_CLASS_NAMES[expectedTonic]}`,
  );
  console.log(
    `duration share: G ${(share(7) * 100).toFixed(0)}%, C ${(share(0) * 100).toFixed(0)}%, ` +
      `A ${(share(9) * 100).toFixed(0)}%, Bb ${(share(10) * 100).toFixed(0)}%`,
  );
  const has = (pc: number) => notes.some((n) => pcOf(n.midi) === pc);
  const triad = (root: number, third: number, fifth: number) =>
    has(root) && has(third) && has(fifth) ? "yes" : "no";
  console.log(
    `triads: G minor ${triad(7, 10, 2)}, C minor ${triad(0, 3, 7)}, ` +
      `Eb major ${triad(3, 7, 10)}, G major ${triad(7, 11, 2)}`,
  );

  for (const [weight, options] of Object.entries(W)) {
    const candidates = detectKey(notes, options).slice(0, 4);
    console.log(`${weight} (${JSON.stringify(options)}):`);
    for (const c of candidates) {
      console.log(
        `  ${c.score.toFixed(3)}  ${c.label} [collection ${PITCH_CLASS_NAMES[c.collectionRoot]}] ` +
          `· ${c.reasons.join(" · ")}`,
      );
    }
  }
}

describe("01_Funk2-119-G regression detail", () => {
  it("explains why G minor wins before and C minor wins after", async () => {
    const folder = resolve(
      process.env.KEY_BENCH_FOLDER ?? "dataset/guitar dataset/audio_mono-mic/solo",
    );
    const annotationDir = resolve(
      process.env.KEY_BENCH_ANNOTATION ?? join(folder, "..", "..", "annotation"),
    );
    const track = listSoloTracks(folder, annotationDir).find((t) => t.file === FILE);
    if (!track) throw new Error(`Track not found: ${FILE}`);

    describeSource("clean (JAMS)", readJamsNotes(track.jamsPath), track.expectedTonic);

    const model = await loadBasicPitchFromDisk();
    const wav = decodeWavToMono(track.path);
    const raw = await transcribeSamples(wav.samples, model);
    const cleaned = cleanupMonophonic(raw, DEFAULT_CLEANUP);
    describeSource("transcribed + cleanup", cleaned, track.expectedTonic);
  }, 10 * 60 * 1000);
});
