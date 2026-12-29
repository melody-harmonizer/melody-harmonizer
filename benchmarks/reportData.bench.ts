import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import { describe, it } from "vitest";
import { transcribeSamples } from "../src/audio/transcriber";
import { DEFAULT_CLEANUP, cleanupMonophonic } from "../src/core/cleanup";
import {
  DEFAULT_KEY_OPTIONS,
  detectKey,
  type KeyDetectionOptions,
} from "../src/core/keyDetection";
import type { ModeName } from "../src/core/modes";
import type { MelodyNote } from "../src/core/types";
import {
  type Track,
  collectionLabel,
  listSoloTracks,
  selectTracksRounds,
} from "./guitarSet";
import { readJamsNotes } from "./jams";
import { loadBasicPitchFromDisk } from "./model";
import { decodeWavToMono } from "./wav";

/**
 * The configuration before the tuning versus the configuration now in
 * DEFAULT_KEY_OPTIONS. Everything else is identical.
 */
const WEIGHTS: Record<"before" | "after", Partial<KeyDetectionOptions>> = {
  before: {
    endingWeight: 2,
    firstWeight: 0.8,
    durationWeight: 1.2,
    relativeMajorGuard: false,
    triadByDuration: false,
    triadWeight: 0.8,
  },
  after: {
    endingWeight: 1,
    firstWeight: 1,
    durationWeight: 0.6,
    relativeMajorGuard: true,
    triadByDuration: true,
    triadWeight: 0.5,
  },
};

const AUDIO_COUNT = Number(process.env.KEY_BENCH_AUDIO_COUNT ?? 24);
const AUDIO_CACHE = `benchmarks/audio-notes-${AUDIO_COUNT}.json`;
const MANIFEST = resolve("dataset/midi dataset/modal/manifest.json");

interface Detection {
  label: string;
  collectionRoot: number;
  tonic: number;
  mode: ModeName;
  collectionTop3: boolean;
}

interface Row {
  file: string;
  expectedKeyName: string;
  expectedModeName: string;
  expectedCollectionRoot: number;
  expectedTonic: number;
  expectedMode: ModeName;
  notes: Record<Source, number>;
  detections: Record<Source, Record<WeightKey, Detection | null>>;
}

type Source = "clean" | "raw" | "cleaned";
type WeightKey = "before" | "after";

interface Metrics {
  collectionTop1: number;
  collectionTop3: number;
  fullKey: number;
  tonic: number;
  mode: number;
}

function detectFor(notes: MelodyNote[], track: Track, weight: WeightKey): Detection | null {
  const candidates = detectKey(notes, WEIGHTS[weight]);
  const top = candidates[0];
  if (!top) return null;
  return {
    label: top.label,
    collectionRoot: top.collectionRoot,
    tonic: top.tonic,
    mode: top.mode,
    collectionTop3: candidates
      .slice(0, 3)
      .some((c) => c.collectionRoot === track.expectedCollectionRoot),
  };
}

function metrics(rows: Row[], source: Source, weight: WeightKey): Metrics {
  const out: Metrics = {
    collectionTop1: 0,
    collectionTop3: 0,
    fullKey: 0,
    tonic: 0,
    mode: 0,
  };
  for (const row of rows) {
    const det = row.detections[source][weight];
    if (!det) continue;
    if (det.collectionRoot === row.expectedCollectionRoot) out.collectionTop1++;
    if (det.collectionTop3) out.collectionTop3++;
    if (det.tonic === row.expectedTonic) out.tonic++;
    if (det.mode === row.expectedMode) out.mode++;
    if (det.tonic === row.expectedTonic && det.mode === row.expectedMode) out.fullKey++;
  }
  return out;
}

function allMetrics(rows: Row[]) {
  const out: Record<Source, Record<WeightKey, Metrics>> = {
    clean: { before: metrics(rows, "clean", "before"), after: metrics(rows, "clean", "after") },
    raw: { before: metrics(rows, "raw", "before"), after: metrics(rows, "raw", "after") },
    cleaned: { before: metrics(rows, "cleaned", "before"), after: metrics(rows, "cleaned", "after") },
  };
  return out;
}

/** How often each individual cue, on its own, points at the annotated tonic. */
function cueHitRates(tracks: Track[], cleanNotes: MelodyNote[][]) {
  const pc = (m: number) => ((m % 12) + 12) % 12;
  const argmax = (a: number[]) => a.reduce((best, v, i) => (v > a[best] ? i : best), 0);
  const MAJOR = [0, 2, 4, 5, 7, 9, 11];
  const out = { lastNote: 0, firstNote: 0, mostDuration: 0, mostNotes: 0, longestNote: 0, triadPresent: 0, top3HasKey: 0 };

  for (let i = 0; i < tracks.length; i++) {
    const track = tracks[i];
    const notes = cleanNotes[i];
    const weight = new Array(12).fill(0);
    const count = new Array(12).fill(0);
    const longest = new Array(12).fill(0);
    for (const n of notes) {
      const p = pc(n.midi);
      weight[p] += n.duration;
      count[p] += 1;
      longest[p] = Math.max(longest[p], n.duration);
    }
    if (pc(notes[notes.length - 1].midi) === track.expectedTonic) out.lastNote++;
    if (pc(notes[0].midi) === track.expectedTonic) out.firstNote++;
    if (argmax(weight) === track.expectedTonic) out.mostDuration++;
    if (argmax(count) === track.expectedTonic) out.mostNotes++;
    if (argmax(longest) === track.expectedTonic) out.longestNote++;

    const top = detectKey(notes, WEIGHTS.after)[0];
    if (!top) continue;
    const scale = MAJOR.map((iv) => (iv + top.collectionRoot) % 12);
    const degree = scale.indexOf(track.expectedTonic);
    if (
      degree >= 0 &&
      [scale[degree], scale[(degree + 2) % 7], scale[(degree + 4) % 7]].every((p) => weight[p] > 0)
    ) {
      out.triadPresent++;
    }
    if (detectKey(notes, WEIGHTS.after)
      .slice(0, 3)
      .some((c) => c.tonic === track.expectedTonic && c.mode === track.expectedMode)) {
      out.top3HasKey++;
    }
  }
  return out;
}

/** Full key / collection / tonic / mode breakdown of the misses. */
function errorAnatomy(tracks: Track[], cleanNotes: MelodyNote[][]) {
  const out = {
    fullKey: 0,
    rightCollectionWrongTonic: 0,
    modalRotation: 0,
    relativeMajorMinor: 0,
    rightTonicWrongCollection: 0,
    bothWrong: 0,
  };
  for (let i = 0; i < tracks.length; i++) {
    const track = tracks[i];
    const top = detectKey(cleanNotes[i], WEIGHTS.after)[0];
    if (!top) continue;
    const keyOk = top.tonic === track.expectedTonic && top.mode === track.expectedMode;
    if (keyOk) {
      out.fullKey++;
      continue;
    }
    if (top.collectionRoot === track.expectedCollectionRoot) {
      out.rightCollectionWrongTonic++;
      const distance = ((top.tonic - track.expectedTonic) % 12 + 12) % 12;
      if (distance === 3 || distance === 9) out.relativeMajorMinor++;
      else out.modalRotation++;
    } else if (top.tonic === track.expectedTonic) {
      out.rightTonicWrongCollection++;
    } else {
      out.bothWrong++;
    }
  }
  return out;
}

function runModalCorpus() {
  if (!existsSync(MANIFEST)) return null;
  const manifest = JSON.parse(readFileSync(MANIFEST, "utf8")) as {
    melodies: Array<{
      tonic: number;
      mode: ModeName;
      bpm: number;
      notes: Array<{ midi: number; startBeat: number; durBeat: number }>;
    }>;
  };
  const offset: Record<string, number> = {
    ionian: 0,
    dorian: 2,
    phrygian: 4,
    lydian: 5,
    mixolydian: 7,
    aeolian: 9,
    locrian: 11,
  };
  const summary: Record<string, { n: number; full: number }> = {};
  let stressFull = 0;
  let total = 0;

  for (const melody of manifest.melodies) {
    const notes: MelodyNote[] = melody.notes.map((n) => ({
      midi: n.midi,
      start: (n.startBeat * 60) / melody.bpm,
      duration: (n.durBeat * 60) / melody.bpm,
      amplitude: 1,
    }));
    const expectedRoot = ((melody.tonic - offset[melody.mode]) % 12 + 12) % 12;
    total++;
    const top = detectKey(notes, WEIGHTS.after)[0];
    const key = `${melody.mode}`;
    summary[key] = summary[key] ?? { n: 0, full: 0 };
    summary[key].n++;
    if (top && top.tonic === melody.tonic && top.mode === melody.mode) summary[key].full++;

    // Stress: remove the cadential tonic, the "ends on" cue points elsewhere.
    const stressTop = detectKey(notes.slice(0, -1), WEIGHTS.after)[0];
    const stressRoot = ((melody.tonic - offset[melody.mode]) % 12 + 12) % 12;
    if (
      stressTop &&
      stressTop.collectionRoot === stressRoot &&
      stressTop.tonic === melody.tonic &&
      stressTop.mode === melody.mode
    ) {
      stressFull++;
    }
  }

  return { melodies: total, byMode: summary, stressFull };
}

describe("report data", () => {
  it("collects clean, raw and cleaned note results", async () => {
    const folder = resolve(process.env.KEY_BENCH_FOLDER ?? "dataset/guitar dataset/audio_mono-mic/solo");
    const annotationDir = resolve(process.env.KEY_BENCH_ANNOTATION ?? join(folder, "..", "..", "annotation"));

    const all = listSoloTracks(folder, annotationDir);
    const audioTracks = selectTracksRounds(all, AUDIO_COUNT);

    const cleanNotes = new Map<string, MelodyNote[]>();
    for (const track of all) cleanNotes.set(track.file, readJamsNotes(track.jamsPath));

    let audioCache: Array<{ file: string; raw: MelodyNote[]; cleaned: MelodyNote[] }> | null = null;
    if (existsSync(AUDIO_CACHE) && process.env.KEY_BENCH_FORCE !== "1") {
      audioCache = JSON.parse(readFileSync(AUDIO_CACHE, "utf8"));
      console.log(`Loaded ${audioCache.length} transcriptions from ${AUDIO_CACHE}`);
    } else {
      const model = await loadBasicPitchFromDisk();
      audioCache = [];
      for (const track of audioTracks) {
        const start = performance.now();
        const wav = decodeWavToMono(track.path);
        const raw = await transcribeSamples(wav.samples, model);
        const cleaned = cleanupMonophonic(raw, DEFAULT_CLEANUP);
        audioCache.push({
          file: track.file,
          raw: raw.map((n) => ({
            midi: n.pitchMidi,
            start: n.startTimeSeconds,
            duration: n.durationSeconds,
            amplitude: n.amplitude,
          })),
          cleaned,
        });
        console.log(`  ${track.file} (${((performance.now() - start) / 1000).toFixed(1)} s)`);
      }
      writeFileSync(AUDIO_CACHE, JSON.stringify(audioCache, null, 2));
      console.log(`Wrote ${AUDIO_CACHE}`);
    }

    const byFile = new Map(audioCache.map((a) => [a.file, a]));
    const audioRows: Row[] = audioTracks.map((track) => {
      const audio = byFile.get(track.file);
      const clean = cleanNotes.get(track.file) ?? [];
      const detections = {} as Row["detections"];
      for (const source of ["clean", "raw", "cleaned"] as Source[]) {
        const notes = source === "clean" ? clean : source === "raw" ? audio!.raw : audio!.cleaned;
        detections[source] = {
          before: detectFor(notes, track, "before"),
          after: detectFor(notes, track, "after"),
        };
      }
      return {
        file: track.file,
        expectedKeyName: track.expectedKeyName,
        expectedModeName: track.expectedModeName,
        expectedCollectionRoot: track.expectedCollectionRoot,
        expectedTonic: track.expectedTonic,
        expectedMode: track.expectedMode,
        notes: { clean: clean.length, raw: audio!.raw.length, cleaned: audio!.cleaned.length },
        detections,
      };
    });

    const cleanRows: Row[] = all.map((track) => {
      const clean = cleanNotes.get(track.file) ?? [];
      return {
        file: track.file,
        expectedKeyName: track.expectedKeyName,
        expectedModeName: track.expectedModeName,
        expectedCollectionRoot: track.expectedCollectionRoot,
        expectedTonic: track.expectedTonic,
        expectedMode: track.expectedMode,
        notes: { clean: clean.length, raw: 0, cleaned: 0 },
        detections: {
          clean: { before: detectFor(clean, track, "before"), after: detectFor(clean, track, "after") },
          raw: { before: null, after: null },
          cleaned: { before: null, after: null },
        },
      };
    });

    // Files where the tuning changes the answer, on notes we have both ways.
    const flipped = audioRows.filter((row) => {
      const b = row.detections.cleaned.before;
      const a = row.detections.cleaned.after;
      if (!b || !a) return false;
      const keyB = b.tonic === row.expectedTonic && b.mode === row.expectedMode;
      const keyA = a.tonic === row.expectedTonic && a.mode === row.expectedMode;
      return keyB !== keyA || b.collectionRoot !== a.collectionRoot;
    });

    const payload = {
      generatedAt: new Date().toISOString(),
      weights: WEIGHTS,
      defaults: DEFAULT_KEY_OPTIONS,
      sets: {
        full: {
          tracks: cleanRows.length,
          rows: cleanRows,
          metrics: { clean: allMetrics(cleanRows).clean },
        },
        audio: {
          files: audioRows.map((r) => r.file),
          rows: audioRows,
          metrics: allMetrics(audioRows),
        },
        targeted: { rows: flipped },
      },
      cues: cueHitRates(all, all.map((t) => cleanNotes.get(t.file) ?? [])),
      anatomy: errorAnatomy(all, all.map((t) => cleanNotes.get(t.file) ?? [])),
      modal: runModalCorpus(),
      collectionLabels: Object.fromEntries(Array.from({ length: 12 }, (_, i) => [i, collectionLabel(i)])),
    };

    writeFileSync("benchmarks/report-data.json", JSON.stringify(payload, null, 2));
    console.log("\nWrote benchmarks/report-data.json");
    console.log(
      `full clean set: full key ${payload.sets.full.metrics.clean.before.fullKey} -> ${payload.sets.full.metrics.clean.after.fullKey} of ${cleanRows.length}`
    );
    console.log(`flipped files on cleaned notes: ${flipped.length}`);
  }, 20 * 60 * 1000);
});
