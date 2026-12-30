import { readFileSync } from "node:fs";
import type { MelodyNote } from "../src/core/types";

interface JamsNote {
  time?: number;
  duration?: number;
  value?: number;
}

interface JamsAnnotation {
  namespace?: string;
  data?: JamsNote[];
}

interface JamsDocument {
  annotations?: JamsAnnotation[];
}

/**
 * Read every `note_midi` annotation from a GuitarSet JAMS file and merge the
 * per-string notes into one melody, sorted by onset.
 *
 * GuitarSet stores one `note_midi` annotation per string (six in total). Solo
 * tracks are essentially monophonic, so the merged list is the "perfect
 * transcription" the audio pipeline would ideally produce. The MIDI values are
 * fractional (e.g. 63.07), so they are rounded to the nearest semitone.
 */
export function readJamsNotes(jamsPath: string): MelodyNote[] {
  const doc = JSON.parse(readFileSync(jamsPath, "utf8")) as JamsDocument;
  const annotations = (doc.annotations ?? []).filter((a) => a.namespace === "note_midi");
  if (annotations.length === 0) {
    throw new Error(`No note_midi annotation in ${jamsPath}`);
  }

  const notes: MelodyNote[] = [];
  for (const annotation of annotations) {
    for (const note of annotation.data ?? []) {
      if (typeof note.time !== "number" || typeof note.value !== "number") continue;
      const duration = note.duration ?? 0;
      if (duration <= 0) continue;
      notes.push({
        midi: Math.round(note.value),
        start: note.time,
        duration,
        amplitude: 1,
      });
    }
  }

  // Same onset on different strings: keep a stable order so the first/last
  // note cues are deterministic.
  notes.sort((a, b) => a.start - b.start || a.midi - b.midi);
  return notes;
}
