import { join, resolve } from "node:path";
import { describe, it } from "vitest";
import { detectKey, type KeyDetectionOptions } from "../src/core/keyDetection";
import { type Track, listSoloTracks, pad, pcOf } from "./guitarSet";
import { readJamsNotes } from "./jams";

const CONFIGS: Record<string, Partial<KeyDetectionOptions>> = {
  current: { endingWeight: 1, firstWeight: 0.8, durationWeight: 1.2 },
  first0_88: { endingWeight: 1, firstWeight: 0.88, durationWeight: 1.0 },
  first1_0_dur0_6: { endingWeight: 1, firstWeight: 1.0, durationWeight: 0.6 },
};

interface Group {
  label: string;
  rows: { track: Track; ok: boolean }[];
}

describe("subgroup diagnostics", () => {
  it("checks minor tracks starting on the relative major", () => {
    const folder = resolve(
      process.env.KEY_BENCH_FOLDER ?? "dataset/guitar dataset/audio_mono-mic/solo",
    );
    const annotationDir = resolve(
      process.env.KEY_BENCH_ANNOTATION ?? join(folder, "..", "..", "annotation"),
    );
    const tracks = listSoloTracks(folder, annotationDir);

    const groups: Group[] = [
      { label: "major, starts on tonic", rows: [] },
      { label: "minor, starts on relative major", rows: [] },
      { label: "minor, starts on tonic", rows: [] },
      { label: "starts elsewhere", rows: [] },
    ];

    for (const track of tracks) {
      const notes = readJamsNotes(track.jamsPath);
      if (notes.length === 0) continue;
      const first = pcOf(notes[0].midi);
      const relativeMajor = (track.expectedTonic + 3) % 12;
      let group: Group;
      if (track.expectedMode === "ionian" && first === track.expectedTonic) group = groups[0];
      else if (track.expectedMode === "aeolian" && first === relativeMajor) group = groups[1];
      else if (first === track.expectedTonic) group = groups[2];
      else group = groups[3];

      const top = detectKey(notes, CONFIGS.current)[0];
      const ok = !!top && top.tonic === track.expectedTonic && top.mode === track.expectedMode;
      group.rows.push({ track, ok });
    }

    console.log("");
    console.log("Subgroup size and full-key accuracy (current options)");
    for (const g of groups) {
      const ok = g.rows.filter((r) => r.ok).length;
      console.log(`  ${pad(g.label, 34)} n=${pad(g.rows.length, 4)} ok=${ok}`);
    }

    console.log("");
    console.log("Per-config full key on the minor/relative-major group");
    const target = groups[1].rows;
    for (const [name, options] of Object.entries(CONFIGS)) {
      let ok = 0;
      for (const { track } of target) {
        const top = detectKey(readJamsNotes(track.jamsPath), options)[0];
        if (top && top.tonic === track.expectedTonic && top.mode === track.expectedMode) ok++;
      }
      console.log(`  ${pad(name, 18)} ${ok}/${target.length} = ${((ok / target.length) * 100).toFixed(0)}%`);
    }

    console.log("");
    console.log("Per-config full key on the major/tonic-start group");
    const majorStart = groups[0].rows;
    for (const [name, options] of Object.entries(CONFIGS)) {
      let ok = 0;
      for (const { track } of majorStart) {
        const top = detectKey(readJamsNotes(track.jamsPath), options)[0];
        if (top && top.tonic === track.expectedTonic && top.mode === track.expectedMode) ok++;
      }
      console.log(`  ${pad(name, 18)} ${ok}/${majorStart.length} = ${((ok / majorStart.length) * 100).toFixed(0)}%`);
    }
  }, 5 * 60 * 1000);
});
