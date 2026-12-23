/**
 * SOUND ENGINE: the door between the page and Python.
 *
 * WHAT HAPPENS: main.ts calls renderScore() with the notes, and gets back the
 * samples to play. This file only chooses which version of the engine does it:
 *   - pyodide/  Python runs inside the browser
 *   - server/   Python runs on this computer
 * Both run the same synth.py, so the sound is the same.
 *
 * TO REMOVE ONE VERSION: delete its folder, its import and its line in
 * renderScore() here, and its <option> in the "engine" list of index.html.
 */
import { renderWithPyodide } from "./pyodide/pyodideEngine";
import { renderWithServer } from "./server/serverEngine";

/** Samples in one second. TO CHANGE IT: it must be the same number as SR in synth.py. */
export const ENGINE_SAMPLE_RATE = 44100;

/** One channel of the mixer. For the volume 1 is normal; the reverb goes from 0 to 1. */
export interface Channel {
  volume: number;
  reverb: number;
}

/**
 * What we send to Python.
 * The names must be the same as the inputs of render() in synth.py.
 * TO ADD A NEW INPUT: add it here, in render(), and in main.ts where the score is made.
 */
export interface Score {
  melody: { start: number; duration: number; midi: number }[];
  chords: { start: number; end: number; midis: number[] }[];
  style: string;
  beat: number;
  melody_instrument: string; // a name from INSTRUMENTS in synth.py, or "style"
  chord_instrument: string;
  playing_mode: string; // a name from PLAYING_MODES in synth.py
  mixer: { melody: Channel; chords: Channel; bass: Channel; drums: Channel };
}

/** The names of the two versions. They are the values of the "engine" list in index.html. */
export type EngineName = "pyodide" | "server";

/** Sends the score to the chosen version, and returns the samples when they are ready. */
export function renderScore(engine: EngineName, score: Score): Promise<Float32Array<ArrayBuffer>> {
  if (engine === "server") return renderWithServer(score);
  return renderWithPyodide(score);
}
