/**
 * SOUND ENGINE: the door between the page and Python.
 *
 * Python runs inside the browser with Pyodide. Pyodide is Python translated to
 * WebAssembly, a language that every browser can run. No server is needed, so
 * it also works on GitHub Pages.
 *
 * The steps:
 *   1. download Pyodide and numpy (only the first time)
 *   2. give our file synth.py to Python
 *   3. send the notes to Python and call render()
 *   4. copy the samples back to JavaScript
 *
 * main.ts calls renderScore() with the notes, and gets back the samples to play.
 */
import synthCode from "./synth.py?raw"; // "?raw": Vite gives us the file as text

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

// Where Pyodide is downloaded from. 314.0.6 is the version used in the course.
// TO CHANGE THE VERSION: change the number in this address.
const PYODIDE_URL = "https://cdn.jsdelivr.net/pyodide/v314.0.6/full/";

/** The parts of Pyodide that we use, so that TypeScript knows them. */
interface Pyodide {
  loadPackage(name: string): Promise<unknown>;
  runPython(code: string): unknown;
  globals: { set(name: string, value: unknown): void };
}

// Python, once it is loaded. We keep it, so it is downloaded only once.
let python: Pyodide | null = null;

/**
 * Steps 1 and 2.
 * TO USE ANOTHER PYTHON PACKAGE: add one more loadPackage() line, for example "scipy".
 */
async function loadPython(): Promise<Pyodide> {
  const { loadPyodide } = await import(/* @vite-ignore */ PYODIDE_URL + "pyodide.mjs");
  const py: Pyodide = await loadPyodide({ indexURL: PYODIDE_URL });
  await py.loadPackage("numpy");
  py.runPython(synthCode); // now Python knows render() and STYLES
  return py;
}

/** Steps 3 and 4: sends the notes to Python, and returns the samples. */
export async function renderScore(score: Score): Promise<Float32Array<ArrayBuffer>> {
  if (python === null) python = await loadPython();

  // The notes cross as a text (JSON), because a text is simple to pass between
  // the two languages. **json.loads(...) gives every value to the input of
  // render() that has the same name.
  python.globals.set("score_json", JSON.stringify(score));
  const result = python.runPython("import json; render(**json.loads(score_json))") as {
    toJs(): Float32Array<ArrayBuffer>;
    destroy(): void;
  };

  const samples = result.toJs(); // copies the samples from Python to JavaScript
  result.destroy(); // frees the memory used by Python
  return samples;
}
