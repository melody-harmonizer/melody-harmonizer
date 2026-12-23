import { decodeToMono } from "./audio/decode";
import { MicRecorder } from "./audio/recorder";
import { startMetronome, type MetroHandle } from "./audio/metronome";
import { transcribe } from "./audio/transcriber";
import { ENGINE_SAMPLE_RATE, renderScore, type Score } from "./sound-engine/engine";
import { playMelody, playSamples, stopMelody, type PlaybackChord } from "./audio/playback";
import { DEFAULT_CLEANUP, cleanupMonophonic } from "./core/cleanup";
import { PITCH_CLASS_NAMES, detectKey } from "./core/keyDetection";
import { BEATS_PER_BAR, beatSeconds, segment, type Grid, type TimeSig } from "./core/grid";
import { MODE_SHORT, type ModeName } from "./core/modes";
import {
  chordMidi, harmonize, scalePcs,
  type ChordType, type HarmonizedWindow,
} from "./core/harmony";
import type { KeyCandidate, MelodyNote, RawNote } from "./core/types";
import { drawPianoRoll } from "./ui/pianoRoll";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const val = (id: string) => $<HTMLInputElement | HTMLSelectElement>(id).value;
const recBtn = $<HTMLButtonElement>("rec");
const cancelBtn = $<HTMLButtonElement>("cancel"); // cancels an ongoing recording
const playBtn = $<HTMLButtonElement>("play"); // listen with chords
const melodyBtn = $<HTMLButtonElement>("play-melody"); // listen without chords
const stopBtn = $<HTMLButtonElement>("stop"); // stops playback
const statusEl = $("status");
const keySelect = $<HTMLSelectElement>("key");

const recorder = new MicRecorder();
let metro: MetroHandle | null = null;
let recording = false;
let recOffset = 0; // seconds of count-in before the first downbeat (0 for loaded files)
let raw: RawNote[] = [];
let melody: MelodyNote[] = [];
let candidates: KeyCandidate[] = [];
let harmony: HarmonizedWindow[] = [];
let pick: number[] = []; // chosen alternative for each window
let key: { tonic: number; mode: ModeName } = { tonic: 0, mode: "ionian" };
let keySignature = ""; // last content of the key select, to rebuild it only when needed

const setStatus = (t: string) => (statusEl.textContent = t);

const tonic = () => key.tonic;
const mode = () => key.mode;
const keyValue = (t: number, m: ModeName) => `${t}:${m}`;
const keyLabel = (t: number, m: ModeName) => `${PITCH_CLASS_NAMES[t]} ${MODE_SHORT[m]}`;

function parseKey(value: string): { tonic: number; mode: ModeName } {
  const [t, m] = value.split(":");
  return { tonic: Number(t), mode: m as ModeName };
}

/**
 * The keys worth offering: the candidates within reach of the best one, plus
 * the relative key when the winner is a tonal reading (C major also offers
 * A minor and vice versa). Modal readings are already filtered inside
 * `detectKey`, which drops the ones whose characteristic note never appears.
 */
function suggested(): KeyCandidate[] {
  const best = candidates[0];
  if (!best) return [];
  const list = candidates.filter((c) => c.score >= best.score - 1.1).slice(0, 3);
  if (best.mode === "ionian" || best.mode === "aeolian") {
    const partnerMode: ModeName = best.mode === "ionian" ? "aeolian" : "ionian";
    const partner = candidates.find(
      (c) => c.collectionRoot === best.collectionRoot && c.mode === partnerMode,
    );
    if (partner && !list.includes(partner)) list.push(partner);
  }
  return list.sort((a, b) => b.score - a.score);
}

// Builds the Key dropdown. The old "Show all keys" option was removed, so only the
// suggested keys (plus the one currently selected) are offered, never out-of-context keys.
function buildKeySelect() {
  const groups: HTMLOptGroupElement[] = [];
  const list = suggested();
  if (list.length > 0) {
    const g = document.createElement("optgroup");
    g.label = "Suggested";
    g.append(...list.map((c) => new Option(c.label, keyValue(c.tonic, c.mode))));
    groups.push(g);
  }

  const current = keyValue(key.tonic, key.mode);
  if (!groups.some((g) => [...g.children].some((o) => (o as HTMLOptionElement).value === current))) {
    const g = document.createElement("optgroup");
    g.label = list.length > 0 ? "Selected" : "Key";
    g.append(new Option(keyLabel(key.tonic, key.mode), current));
    groups.unshift(g);
  }

  keySelect.replaceChildren(...groups);
  keySelect.value = current;
}

function refreshKeySelect() {
  const signature = [
    candidates.map((c) => `${c.tonic}:${c.mode}`).join(","),
    keyValue(key.tonic, key.mode),
  ].join("|");
  if (signature === keySignature) return;
  keySignature = signature;
  buildKeySelect();
}

function grid(): Grid {
  const bpm = Math.min(300, Math.max(30, Number(val("bpm")) || 100));
  return { bpm, timeSig: val("sig") as TimeSig, offset: recOffset + Number(val("shift")) / 1000 };
}

function harmonizeNow() {
  harmony = melody.length
    ? harmonize(segment(melody, grid(), Number(val("wpb"))), {
        tonic: tonic(), mode: mode(), chordType: val("ctype") as ChordType,
      })
    : [];
  pick = harmony.map(() => 0);
  updateButtons();
}

function analyze() {
  melody = cleanupMonophonic(raw, DEFAULT_CLEANUP);
  candidates = detectKey(melody);
  if (candidates[0]) key = { tonic: candidates[0].tonic, mode: candidates[0].mode };
  harmonizeNow();
  render();
}

function selectKey(c: KeyCandidate) {
  key = { tonic: c.tonic, mode: c.mode };
  harmonizeNow();
  render();
}

function render() {
  refreshKeySelect();

  const g = grid();
  const view = harmony.length
    ? {
        t0: g.offset,
        t1: harmony[harmony.length - 1].end,
        windowsPerBar: Number(val("wpb")),
        windows: harmony.map((w, i) => ({ start: w.start, end: w.end, label: w.choices[pick[i]].name })),
      }
    : undefined;
  drawPianoRoll($<HTMLCanvasElement>("roll"), melody, scalePcs(tonic(), mode()), tonic(), view);

  const list = suggested();
  const bestScore = list[0]?.score ?? 1;

  $("keys").replaceChildren(
    ...list.map((c) => {
      const li = document.createElement("li");
      const b = document.createElement("button");
      const active = c.tonic === tonic() && c.mode === mode();
      b.type = "button";
      b.setAttribute("aria-pressed", String(active));
      b.innerHTML =
        `<span class="keyname"><b>${c.label}</b><small>${c.reasons.join(" · ")}</small></span>` +
        `<span class="bar"><i style="width:${Math.max(4, (c.score / bestScore) * 100)}%"></i></span>` +
        `<span class="score">${c.score.toFixed(1)}</span>`;
      b.onclick = () => selectKey(c);
      li.append(b);
      return li;
    }),
  );

  $("prog").replaceChildren(
    ...harmony.map((w, i) => {
      const c = w.choices[pick[i]];
      const b = document.createElement("button");
      b.type = "button";
      b.className = pick[i] ? "alt" : "";
      b.innerHTML = `<b>${c.name}</b><small>${c.numeral}</small>`;
      b.onclick = () => { pick[i] = (pick[i] + 1) % w.choices.length; render(); };
      const li = document.createElement("li");
      li.append(b);
      return li;
    }),
  );

  const second = list[1];
  const close = second && bestScore - second.score < 0.4;
  $("hint").textContent = candidates.length
    ? `${melody.length} notes detected, ${harmony.length} windows.` +
      (close ? ` ${list[0].label} and ${second.label} are very close: pick the one where the melody feels at home.` : "")
    : "";
}

async function process(data: ArrayBuffer, offset: number) {
  try {
    setStatus("Decoding audio…");
    const audio = await decodeToMono(data);
    setStatus("Transcribing… (the first run loads the model)");
    raw = await transcribe(audio, (p) => setStatus(`Transcribing ${Math.round(p * 100)}%`));
    recOffset = offset;
    analyze();
    setStatus(raw.length ? "Done." : "No notes detected: try singing louder.");
  } catch (err) {
    console.error(err);
    setStatus(`Error: ${err instanceof Error ? err.message : String(err)}`);
  }
}

/** Resets the record button and hides Cancel after a recording ends or is cancelled. */
function resetRecordButton() {
  recording = false;
  recBtn.textContent = "Record";
  recBtn.classList.remove("on");
  cancelBtn.hidden = true;
}

recBtn.onclick = async () => {
  try {
    if (!recording) {
      stopPlayback();
      const g = grid();
      await recorder.start();
      metro = startMetronome(g.bpm, BEATS_PER_BAR[g.timeSig], $<HTMLInputElement>("click").checked);
      recording = true;
      recBtn.textContent = "Stop";
      recBtn.classList.add("on");
      cancelBtn.hidden = false;
      setStatus("Counting… then sing (the BPM stays as it is now).");
    } else {
      const offset = metro?.countInSeconds ?? 0;
      metro?.stop();
      resetRecordButton();
      await process(await recorder.stop(), offset);
    }
  } catch (err) {
    resetRecordButton();
    setStatus(`Microphone not available: ${err instanceof Error ? err.message : String(err)}`);
  }
};

/** Stops the microphone and throws the recording away, without transcribing it. */
cancelBtn.onclick = async () => {
  if (!recording) return;
  metro?.stop();
  resetRecordButton();
  await recorder.stop();
  setStatus("Recording cancelled.");
};

$<HTMLInputElement>("file").onchange = async (e) => {
  const input = e.target as HTMLInputElement;
  const f = input.files?.[0];
  if (f) await process(await f.arrayBuffer(), 0);
  input.value = "";
};

// ---------------------------------------------------------------------------
// PLAYBACK: sends the notes to the sound engine and plays the answer.
// TO CHANGE THE SOUND: see src/sound-engine/synth.py.
// ---------------------------------------------------------------------------

// Goes up at every play and stop. If it changed while Python was working, the
// user pressed Stop in the meantime, and the answer must not be played.
let playId = 0;

// What we hear now: the melody with the chords, only the melody, or nothing.
let nowPlaying: "chords" | "melody" | null = null;

/** Switches the buttons on and off. The Listen button that is playing is off, and Stop is on only during playback. */
function updateButtons() {
  playBtn.disabled = harmony.length === 0 || nowPlaying === "chords";
  melodyBtn.disabled = melody.length === 0 || nowPlaying === "melody";
  stopBtn.disabled = nowPlaying === null;
}

/** Called when playback finishes or is stopped. */
function playbackEnded() {
  nowPlaying = null;
  updateButtons();
}

/** Stops the sound. playId goes up, so a sound that Python is still making is not played later. */
function stopPlayback() {
  playId++;
  stopMelody();
  playbackEnded();
}

/** Reads the two sliders of a mixer channel. They go up to 150 and 100; Python wants 1 for 100%, so we divide by 100. */
function channel(name: string) {
  return { volume: Number(val(name + "-volume")) / 100, reverb: Number(val(name + "-reverb")) / 100 };
}

/**
 * Prepares what synth.py needs.
 * Python counts the time from the first bar, so the grid offset is subtracted.
 */
function makeScore(chords: PlaybackChord[], g: Grid): Score {
  const notes = [];
  for (const n of melody) {
    const start = Math.max(n.start, g.offset); // what comes before the first bar is cut
    const end = n.start + n.duration;
    if (end > start) notes.push({ start: start - g.offset, duration: end - start, midi: n.midi });
  }
  return {
    melody: notes,
    chords: chords.map((c) => ({ start: c.start - g.offset, end: c.end - g.offset, midis: c.midis })),
    style: val("style"),
    beat: beatSeconds(g),
    melody_instrument: val("melody-instrument"),
    chord_instrument: val("chord-instrument"),
    playing_mode: val("playing-mode"),
    mixer: { melody: channel("melody"), chords: channel("chords"), bass: channel("bass"), drums: channel("drums") },
  };
}

/**
 * Used by the two Listen buttons:
 *   1. collects the chords that the user chose (or no chords)
 *   2. asks Python to make the sound, and waits for it (await)
 *   3. plays the sound
 * Without chords there is no bass either, because the bass plays the root of the chord.
 */
async function listen(withChords: boolean) {
  stopPlayback(); // if something is playing, it stops first
  const id = playId;
  nowPlaying = withChords ? "chords" : "melody";
  updateButtons();
  const g = grid();
  let chords: PlaybackChord[] = [];
  if (withChords) {
    chords = harmony.map((w, i) => ({ start: w.start, end: w.end, midis: chordMidi(w.choices[pick[i]]) }));
  }

  try {
    setStatus("Making the sound… (the first time Python has to load)");
    const samples = await renderScore(makeScore(chords, g));
    if (id !== playId) return; // Stop was pressed while Python was working
    setStatus("Playing.");
    playSamples(samples, ENGINE_SAMPLE_RATE, () => {
      playbackEnded();
      setStatus("Ready.");
    });
  } catch (err) {
    // Python is not available (for example, no internet): say why, and play the simple sound,
    // made by the browser without Python.
    if (id !== playId) return;
    console.error(err);
    setStatus(`${err instanceof Error ? err.message : String(err)}. Playing the simple sound instead.`);
    playMelody(melody, chords, g.offset, playbackEnded);
  }
}

playBtn.onclick = () => listen(true);
melodyBtn.onclick = () => listen(false);

// ---------------------------------------------------------------------------
// KEYBOARD: Space = listen with chords, Enter = listen without chords.
// The same key again stops the sound. The other key changes to the other version.
// TO CHANGE A KEY: change " " (Space) or "Enter" below, and the text in index.html.
// ---------------------------------------------------------------------------

// These controls already use Space and Enter by themselves, so there we do nothing.
const USES_KEYS = "button, select, summary, input[type=checkbox], input[type=file]";
let usedMouse = false; // was the last action made with the mouse?

document.addEventListener("keydown", (e) => {
  usedMouse = false;
  if (e.key !== " " && e.key !== "Enter") return;
  if (document.activeElement?.matches(USES_KEYS)) return;
  e.preventDefault(); // without this, Space also scrolls the page
  if (e.repeat || recording) return; // the key is held down, or the microphone is on

  const button = e.key === " " ? playBtn : melodyBtn;
  const same = e.key === " " ? "chords" : "melody";
  if (nowPlaying === same) stopBtn.click();
  else button.click(); // does nothing if the button is off
});

// After a click with the mouse, a control stays selected, and Space would press it
// again (for example Record). So we leave the control when the mouse has finished.
document.addEventListener("pointerdown", () => { usedMouse = true; });
function leaveControl() {
  const control = document.activeElement as HTMLElement | null;
  if (usedMouse && control?.matches(USES_KEYS)) control.blur();
}
document.addEventListener("change", leaveControl);
document.addEventListener("click", (e) => {
  if (!(e.target as HTMLElement).matches("select, option")) leaveControl(); // an open list must stay open
});

/** Mixer: writes the number of a slider while it moves. The <output> is right after its slider. */
for (const slider of document.querySelectorAll<HTMLInputElement>(".mixer input")) {
  slider.addEventListener("input", () => { slider.nextElementSibling!.textContent = slider.value + "%"; });
}

stopBtn.onclick = () => {
  stopPlayback();
  setStatus("Stopped.");
};

for (const id of ["bpm", "sig", "shift", "wpb", "ctype"]) {
  $(id).addEventListener("input", () => { harmonizeNow(); render(); });
}

keySelect.addEventListener("change", () => {
  key = parseKey(keySelect.value);
  harmonizeNow();
  render();
});

window.addEventListener("resize", render);
render();
