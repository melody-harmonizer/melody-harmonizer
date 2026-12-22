import { existsSync, readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { PITCH_CLASS_NAMES } from "../src/core/keyDetection";
import { MODE_INTERVALS, type ModeName } from "../src/core/modes";
import { readWavDurationSeconds } from "./wav";

const PITCH_CLASS: Record<string, number> = {
  C: 0, "C#": 1, Db: 1, D: 2, "D#": 3, Eb: 3, E: 4, F: 5,
  "F#": 6, Gb: 6, G: 7, "G#": 8, Ab: 8, A: 9, "A#": 10, Bb: 10, B: 11,
};

const FILE_RE = /^(\d+)_(.+?)-(\d+)-([A-G][#b]?)_solo_mic\.wav$/;

export interface Track {
  file: string;
  path: string;
  jamsPath: string;
  expectedKeyName: string;
  expectedTonic: number;
  expectedMode: ModeName;
  expectedModeName: string;
  expectedCollectionRoot: number;
  duration: number;
  player: string;
}

interface KeyAnnotation {
  keyName: string;
  modeName: string;
  tonic: number;
  mode: ModeName;
  collectionRoot: number;
}

/** Read the `key_mode` annotation (e.g. "Eb:major", "Ab:minor") from a JAMS file. */
export function readKeyMode(jamsPath: string): KeyAnnotation {
  const doc = JSON.parse(readFileSync(jamsPath, "utf8")) as {
    annotations?: Array<{ namespace?: string; data?: Array<{ value?: string }> }>;
  };
  const annotation = doc.annotations?.find((a) => a.namespace === "key_mode");
  const value = annotation?.data?.[0]?.value;
  if (typeof value !== "string") {
    throw new Error(`No key_mode annotation in ${jamsPath}`);
  }

  const [keyName, modeName] = value.split(":");
  const tonic = PITCH_CLASS[keyName];
  if (tonic === undefined) throw new Error(`Unknown key "${keyName}" in ${jamsPath}`);

  let mode: ModeName;
  if (modeName === "major") mode = "ionian";
  else if (modeName === "minor") mode = "aeolian";
  else throw new Error(`Unsupported mode "${modeName}" in ${jamsPath}`);

  // detectKey always works with major collections: a minor key uses its
  // relative major collection (tonic + 3 semitones).
  const collectionRoot = mode === "aeolian" ? (tonic + 3) % 12 : tonic;
  return { keyName, modeName, tonic, mode, collectionRoot };
}

export function listSoloTracks(folder: string, annotationDir: string): Track[] {
  const tracks: Track[] = [];
  for (const file of readdirSync(folder).filter((f) => f.endsWith(".wav")).sort()) {
    const match = file.match(FILE_RE);
    if (!match) continue;
    const [, player] = match;
    const path = join(folder, file);
    const jamsPath = join(annotationDir, file.replace(/_mic\.wav$/, ".jams"));
    if (!existsSync(jamsPath)) {
      throw new Error(`Missing JAMS annotation for ${file}: ${jamsPath}`);
    }
    const annotation = readKeyMode(jamsPath);
    tracks.push({
      file,
      path,
      jamsPath,
      expectedKeyName: annotation.keyName,
      expectedTonic: annotation.tonic,
      expectedMode: annotation.mode,
      expectedModeName: annotation.modeName,
      expectedCollectionRoot: annotation.collectionRoot,
      duration: readWavDurationSeconds(path),
      player,
    });
  }
  return tracks;
}

/**
 * Deterministic subset: shortest progression for each (key, mode) pair,
 * rotated across players, then alternate major/minor shortest-first until the
 * audio-duration budget is reached. This keeps the benchmark under five
 * minutes and gives both modes a chance to appear.
 */
export function selectTracks(all: Track[], budgetSeconds: number, limit: number): Track[] {
  const byKeyMode = new Map<string, Track[]>();
  for (const track of all) {
    const groupKey = `${track.expectedTonic}:${track.expectedMode}`;
    const group = byKeyMode.get(groupKey) ?? [];
    group.push(track);
    byKeyMode.set(groupKey, group);
  }

  const groups = [...byKeyMode.values()]
    .map((group) => {
      const sorted = [...group].sort((a, b) => a.duration - b.duration || a.file.localeCompare(b.file));
      const minDuration = sorted[0].duration;
      // Same progression recorded by six players: rotate the player to get a varied subset.
      const shortest = sorted.filter((t) => t.duration <= minDuration + 0.05);
      return { shortest, minDuration, mode: sorted[0].expectedMode };
    })
    .sort((a, b) => a.minDuration - b.minDuration);

  const major = groups.filter((g) => g.mode === "ionian");
  const minor = groups.filter((g) => g.mode === "aeolian");
  const ordered: typeof groups = [];
  for (let i = 0; i < Math.max(major.length, minor.length); i++) {
    if (major[i]) ordered.push(major[i]);
    if (minor[i]) ordered.push(minor[i]);
  }

  const picked: Track[] = [];
  let totalAudio = 0;
  for (let i = 0; i < ordered.length; i++) {
    const { shortest } = ordered[i];
    const track = shortest[i % shortest.length];
    if (totalAudio + track.duration > budgetSeconds) continue;
    picked.push(track);
    totalAudio += track.duration;
  }

  return limit > 0 ? picked.slice(0, limit) : picked;
}

/**
 * Same deterministic ordering as `selectTracks`, but keeps adding tracks in
 * diagonal rounds instead of stopping at the audio budget. The first picks are
 * identical to `selectTracks`, so a larger subset is always a superset of the
 * smaller one. Used to evaluate the same benchmark on 3x the tracks.
 */
export function selectTracksRounds(all: Track[], count: number): Track[] {
  const byKeyMode = new Map<string, Track[]>();
  for (const track of all) {
    const groupKey = `${track.expectedTonic}:${track.expectedMode}`;
    const group = byKeyMode.get(groupKey) ?? [];
    group.push(track);
    byKeyMode.set(groupKey, group);
  }

  const groups = [...byKeyMode.values()]
    .map((group) => {
      const sorted = [...group].sort((a, b) => a.duration - b.duration || a.file.localeCompare(b.file));
      const minDuration = sorted[0].duration;
      const shortest = sorted.filter((t) => t.duration <= minDuration + 0.05);
      return { shortest, minDuration, mode: sorted[0].expectedMode };
    })
    .sort((a, b) => a.minDuration - b.minDuration);

  const major = groups.filter((g) => g.mode === "ionian");
  const minor = groups.filter((g) => g.mode === "aeolian");
  const ordered: typeof groups = [];
  for (let i = 0; i < Math.max(major.length, minor.length); i++) {
    if (major[i]) ordered.push(major[i]);
    if (minor[i]) ordered.push(minor[i]);
  }

  const picked: Track[] = [];
  for (let round = 0; picked.length < count; round++) {
    let added = false;
    for (let i = 0; i < ordered.length && picked.length < count; i++) {
      const { shortest } = ordered[i];
      if (round >= shortest.length) continue;
      picked.push(shortest[(i + round) % shortest.length]);
      added = true;
    }
    if (!added) break;
  }
  return picked;
}

export const COLLECTION_NAMES = [
  "C", "C♯/D♭", "D", "D♯/E♭", "E", "F",
  "F♯/G♭", "G", "G♯/A♭", "A", "A♯/B♭", "B",
];
export const collectionLabel = (root: number) => `${COLLECTION_NAMES[root]} major collection`;
export const pcOf = (midi: number) => ((midi % 12) + 12) % 12;
export const pad = (value: string | number, width: number) => String(value).padEnd(width);

/** Explicit breakdown of the cues used by detectKey to choose the mode. */
export function modeCues(
  melody: Array<{ midi: number; duration: number }>,
  top: { tonic: number; mode: ModeName; collectionRoot: number },
): string {
  const total = melody.reduce((sum, note) => sum + note.duration, 0);
  const tonicDuration = melody
    .filter((note) => pcOf(note.midi) === top.tonic)
    .reduce((sum, note) => sum + note.duration, 0);
  const share = total > 0 ? tonicDuration / total : 0;
  const first = melody.length > 0 ? pcOf(melody[0].midi) : null;
  const last = melody.length > 0 ? pcOf(melody[melody.length - 1].midi) : null;

  const scale = MODE_INTERVALS.ionian.map((i) => (i + top.collectionRoot) % 12);
  const degree = scale.indexOf(top.tonic);
  const triad = [scale[degree], scale[(degree + 2) % 7], scale[(degree + 4) % 7]];
  const triadPresent = triad.every((pc) => melody.some((note) => pcOf(note.midi) === pc));

  const bonus = top.mode === "ionian" || top.mode === "aeolian" ? "+0.1" : "no";
  const mark = (value: number | null, expected: number) => (value === expected ? "✓" : "✗");
  return (
    `last ${last === null ? "?" : PITCH_CLASS_NAMES[last]} ${mark(last, top.tonic)} · ` +
    `first ${first === null ? "?" : PITCH_CLASS_NAMES[first]} ${mark(first, top.tonic)} · ` +
    `duration ${Math.round(share * 100)}% · triad ${triadPresent ? "✓" : "✗"} · bonus ${bonus}`
  );
}
