import {
  BasicPitch,
  addPitchBendsToNoteEvents,
  noteFramesToTime,
  outputToNotesPoly,
} from "@spotify/basic-pitch";
import type { RawNote } from "../core/types";

export interface TranscribeOptions {
  onsetThreshold: number;
  frameThreshold: number;
  minNoteFrames: number;
}

export const DEFAULT_TRANSCRIBE: TranscribeOptions = {
  onsetThreshold: 0.5,
  frameThreshold: 0.3,
  minNoteFrames: 5,
};

let model: BasicPitch | null = null;

/** The only place in the project that knows about Basic Pitch. */
export async function transcribe(
  audio: AudioBuffer,
  onProgress?: (fraction: number) => void,
  options: Partial<TranscribeOptions> = {},
): Promise<RawNote[]> {
  const o = { ...DEFAULT_TRANSCRIBE, ...options };
  model ??= new BasicPitch(`${import.meta.env.BASE_URL}model/model.json`);

  const frames: number[][] = [];
  const onsets: number[][] = [];
  const contours: number[][] = [];

  await model.evaluateModel(
    audio,
    (f, on, c) => {
      frames.push(...f);
      onsets.push(...on);
      contours.push(...c);
    },
    (p) => onProgress?.(p),
  );

  const events = noteFramesToTime(
    addPitchBendsToNoteEvents(
      contours,
      outputToNotesPoly(frames, onsets, o.onsetThreshold, o.frameThreshold, o.minNoteFrames),
    ),
  );

  return events.map((e) => ({
    startTimeSeconds: e.startTimeSeconds,
    durationSeconds: e.durationSeconds,
    pitchMidi: e.pitchMidi,
    amplitude: e.amplitude,
  }));
}
