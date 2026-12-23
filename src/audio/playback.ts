import type { MelodyNote } from "../core/types";

/** One chord to play: when it starts and ends (in seconds), and its notes as MIDI numbers. */
export interface PlaybackChord {
  start: number;
  end: number;
  midis: number[];
}

let ctx: AudioContext | null = null; // the sound system of the browser, open only while we play
let stopTimer: number | undefined; // the timer that says when the music is finished

/**
 * Plays one simple note, made by the browser without Python.
 * The volume goes up in 0.02 seconds and closes in 0.06, so there are no clicks.
 */
function tone(c: AudioContext, t: number, midi: number, dur: number, gainValue: number, type: OscillatorType) {
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = type;
  osc.frequency.value = 440 * 2 ** ((midi - 69) / 12);
  gain.gain.setValueAtTime(0, t);
  gain.gain.linearRampToValueAtTime(gainValue, t + 0.02);
  gain.gain.setValueAtTime(gainValue, t + Math.max(0.03, dur - 0.06));
  gain.gain.linearRampToValueAtTime(0, t + dur);
  osc.connect(gain).connect(c.destination);
  osc.start(t);
  osc.stop(t + dur + 0.02);
}

/**
 * The simple sound, used only when Python is not available.
 * Plays the melody and the chords starting from `origin` (the first downbeat).
 */
export function playMelody(notes: MelodyNote[], chords: PlaybackChord[], origin: number, onEnd: () => void): void {
  stopMelody();
  const audible = notes.filter((n) => n.start + n.duration > origin);
  if (audible.length === 0 && chords.length === 0) return onEnd();
  ctx = new AudioContext();
  const t0 = ctx.currentTime + 0.05;

  for (const n of audible) {
    const start = Math.max(n.start, origin);
    tone(ctx, t0 + start - origin, n.midi, n.start + n.duration - start, 0.22, "triangle");
  }
  for (const c of chords) {
    for (const m of c.midis) tone(ctx, t0 + c.start - origin, m, c.end - c.start, 0.06, "sine");
  }
  const end = Math.max(0, ...audible.map((n) => n.start + n.duration), ...chords.map((c) => c.end));
  stopTimer = window.setTimeout(onEnd, (end - origin) * 1000 + 200);
}

/**
 * Plays the samples made by the Python sound engine.
 * The samples go into a buffer (a piece of sound in memory), and the browser plays it.
 */
export function playSamples(samples: Float32Array<ArrayBuffer>, sampleRate: number, onEnd: () => void): void {
  stopMelody();
  if (samples.length === 0) return onEnd();
  ctx = new AudioContext();
  const buffer = ctx.createBuffer(1, samples.length, sampleRate); // 1 channel = mono
  buffer.copyToChannel(samples, 0);
  const source = ctx.createBufferSource();
  source.buffer = buffer;
  source.connect(ctx.destination); // the speakers
  source.start();
  stopTimer = window.setTimeout(onEnd, buffer.duration * 1000 + 200);
}

/** Stops everything that is playing, and closes the sound system. */
export function stopMelody(): void {
  window.clearTimeout(stopTimer);
  void ctx?.close();
  ctx = null;
}
