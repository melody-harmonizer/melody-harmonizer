import { join, resolve } from "node:path";
import { describe, it } from "vitest";
import { detectKey, type KeyDetectionOptions } from "../src/core/keyDetection";
import type { KeyCandidate, MelodyNote } from "../src/core/types";
import { type Track, listSoloTracks, pcOf, selectTracksRounds } from "./guitarSet";
import { readJamsNotes } from "./jams";

const W: Record<"before" | "after", Partial<KeyDetectionOptions>> = {
  before: { endingWeight: 2 },
  after: { endingWeight: 1 },
};

interface Info {
  track: Track;
  notes: MelodyNote[];
  before: KeyCandidate[];
  after: KeyCandidate[];
  start: number;
  end: number;
}

const okKey = (c: KeyCandidate | undefined, t: Track) =>
  !!c && c.tonic === t.expectedTonic && c.mode === t.expectedMode;

const cueKind = (c: KeyCandidate | undefined) => {
  if (!c) return "none";
  const hasEnd = c.reasons.some((r) => r.startsWith("ends on"));
  const hasStart = c.reasons.some((r) => r.startsWith("starts on"));
  if (hasEnd && hasStart) return "end+start";
  if (hasEnd) return "end";
  if (hasStart) return "start";
  return "duration/triad";
};

describe("endingWeight diff detail", () => {
  it("prints per-track changes and cue patterns", () => {
    const folder = resolve(
      process.env.KEY_BENCH_FOLDER ?? "dataset/guitar dataset/audio_mono-mic/solo",
    );
    const annotationDir = resolve(
      process.env.KEY_BENCH_ANNOTATION ?? join(folder, "..", "..", "annotation"),
    );
    const all = listSoloTracks(folder, annotationDir);
    const infos: Info[] = all.map((track) => {
      const notes = readJamsNotes(track.jamsPath);
      return {
        track,
        notes,
        before: detectKey(notes, W.before),
        after: detectKey(notes, W.after),
        start: notes.length ? pcOf(notes[0].midi) : -1,
        end: notes.length ? pcOf(notes[notes.length - 1].midi) : -1,
      };
    });

    const triple = selectTracksRounds(all, 24);
    const tripleSet = new Set(triple.map((t) => t.file));

    const report = (label: string, rows: Info[]) => {
      const fixed = rows.filter((r) => !okKey(r.before[0], r.track) && okKey(r.after[0], r.track));
      const broken = rows.filter((r) => okKey(r.before[0], r.track) && !okKey(r.after[0], r.track));
      const beforeOk = rows.filter((r) => okKey(r.before[0], r.track)).length;
      const afterOk = rows.filter((r) => okKey(r.after[0], r.track)).length;
      const startsTonic = rows.filter((r) => r.start === r.track.expectedTonic).length;
      const endsTonic = rows.filter((r) => r.end === r.track.expectedTonic).length;

      console.log(`\n=== ${label} (${rows.length} tracks) ===`);
      console.log(`full key: before ${beforeOk} -> after ${afterOk} | fixed ${fixed.length} broken ${broken.length}`);
      console.log(`starts on expected tonic: ${startsTonic}/${rows.length} | ends on expected tonic: ${endsTonic}/${rows.length}`);

      console.log("FIXED:");
      for (const r of fixed) {
        console.log(
          `  ${r.track.file} | exp ${r.track.expectedKeyName} ${r.track.expectedModeName} | ` +
            `${r.before[0]?.label} -> ${r.after[0]?.label} | ` +
            `start ${r.start === r.track.expectedTonic ? "TONIC" : "no"} end ${r.end === r.track.expectedTonic ? "TONIC" : "no"} | ` +
            `cue ${cueKind(r.after[0])} | ${r.after[0]?.reasons.join(" · ")}`,
        );
      }
      console.log("BROKEN:");
      for (const r of broken) {
        console.log(
          `  ${r.track.file} | exp ${r.track.expectedKeyName} ${r.track.expectedModeName} | ` +
            `${r.before[0]?.label} -> ${r.after[0]?.label} | ` +
            `start ${r.start === r.track.expectedTonic ? "TONIC" : "no"} end ${r.end === r.track.expectedTonic ? "TONIC" : "no"} | ` +
            `before cue ${cueKind(r.before[0])} | ${r.before[0]?.reasons.join(" · ")}`,
        );
      }

      const fixedStart = fixed.filter((r) => r.start === r.track.expectedTonic).length;
      const fixedEnd = fixed.filter((r) => r.end === r.track.expectedTonic).length;
      const brokenStart = broken.filter((r) => r.start === r.track.expectedTonic).length;
      const brokenEnd = broken.filter((r) => r.end === r.track.expectedTonic).length;
      console.log(
        `patterns: fixed start-tonic ${fixedStart}/${fixed.length}, end-tonic ${fixedEnd}/${fixed.length} | ` +
          `broken start-tonic ${brokenStart}/${broken.length}, end-tonic ${brokenEnd}/${broken.length}`,
      );
    };

    report("3x subset (24)", infos.filter((r) => tripleSet.has(r.track.file)));
    report("full clean set (180)", infos);

    console.log("\n=== 24-track list ===");
    for (const t of triple) console.log(`  ${t.file} (${t.expectedKeyName} ${t.expectedModeName})`);
  }, 5 * 60 * 1000);
});
