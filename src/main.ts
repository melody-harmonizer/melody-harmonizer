import { decodeToMono } from "./audio/decode";
import { MicRecorder } from "./audio/recorder";
import { startMetronome, type MetroHandle } from "./audio/metronome";
import { transcribe } from "./audio/transcriber";
import { playMelody, stopMelody } from "./audio/playback";
import { cleanupMonophonic } from "./core/cleanup";
import { PITCH_CLASS_NAMES, detectKey, type ProfileName } from "./core/keyDetection";
import { BEATS_PER_BAR, segment, type Grid, type TimeSig } from "./core/grid";
import {
  MODE_LABELS, chordMidi, harmonize, scalePcs,
  type ChordType, type HarmonizedWindow, type ModeName,
} from "./core/harmony";
import type { KeyCandidate, MelodyNote, RawNote } from "./core/types";
import { drawPianoRoll } from "./ui/pianoRoll";

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
const val = (id: string) => $<HTMLInputElement | HTMLSelectElement>(id).value;
const recBtn = $<HTMLButtonElement>("rec");
const playBtn = $<HTMLButtonElement>("play");
const statusEl = $("status");

const recorder = new MicRecorder();
let metro: MetroHandle | null = null;
let recording = false;
let recOffset = 0; // secondi di conteggio prima del primo battere (0 per i file)
let raw: RawNote[] = [];
let melody: MelodyNote[] = [];
let candidates: KeyCandidate[] = [];
let harmony: HarmonizedWindow[] = [];
let pick: number[] = []; // alternativa scelta per ogni finestra

const setStatus = (t: string) => (statusEl.textContent = t);

$("tonic").append(...PITCH_CLASS_NAMES.map((n, i) => new Option(n, String(i))));
$("mode").append(...(Object.keys(MODE_LABELS) as ModeName[]).map((m) => new Option(MODE_LABELS[m], m)));

const tonic = () => Number(val("tonic"));
const mode = () => val("mode") as ModeName;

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
  playBtn.disabled = harmony.length === 0;
}

function analyze() {
  melody = cleanupMonophonic(raw, {
    minAmplitude: Number(val("amp")),
    minDuration: Number(val("dur")) / 1000,
  });
  candidates = detectKey(melody, { profile: val("profile") as ProfileName, endingBoost: Number(val("end")) });
  if (candidates[0]) selectKey(candidates[0], false);
  harmonizeNow();
  render();
}

function selectKey(c: KeyCandidate, redraw = true) {
  $<HTMLSelectElement>("tonic").value = String(c.tonic);
  $<HTMLSelectElement>("mode").value = c.mode === "major" ? "ionian" : "aeolian";
  if (redraw) { harmonizeNow(); render(); }
}

function render() {
  const g = grid();
  const view = harmony.length
    ? {
        t0: g.offset,
        t1: harmony[harmony.length - 1].end,
        windows: harmony.map((w, i) => ({ start: w.start, end: w.end, label: w.choices[pick[i]].name })),
      }
    : undefined;
  drawPianoRoll($<HTMLCanvasElement>("roll"), melody, scalePcs(tonic(), mode()), tonic(), view);

  $("keys").replaceChildren(
    ...candidates.slice(0, 5).map((c) => {
      const li = document.createElement("li");
      const b = document.createElement("button");
      const active = c.tonic === tonic() && (mode() === "ionian" ? c.mode === "major" : mode() === "aeolian" && c.mode === "minor");
      b.type = "button";
      b.setAttribute("aria-pressed", String(active));
      b.innerHTML = `<span>${c.label}</span><span class="bar"><i style="width:${Math.max(0, c.score) * 100}%"></i></span><span class="score">${c.score.toFixed(2)}</span>`;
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

  const rel = candidates.slice(1, 4).find((c) => c.score > candidates[0].score - 0.05);
  $("hint").textContent = candidates.length
    ? `${melody.length} note riconosciute, ${harmony.length} finestre.` +
      (rel ? ` ${candidates[0].label} e ${rel.label} sono molto vicine: scegli quella in cui la melodia suona "a casa".` : "")
    : "";
}

async function process(data: ArrayBuffer, offset: number) {
  try {
    setStatus("Decodifica audio…");
    const audio = await decodeToMono(data);
    setStatus("Trascrizione in corso… (il primo avvio carica il modello)");
    raw = await transcribe(audio, (p) => setStatus(`Trascrizione ${Math.round(p * 100)}%`));
    recOffset = offset;
    analyze();
    setStatus(raw.length ? "Fatto." : "Nessuna nota rilevata: prova a cantare più forte.");
  } catch (err) {
    console.error(err);
    setStatus(`Errore: ${err instanceof Error ? err.message : String(err)}`);
  }
}

recBtn.onclick = async () => {
  try {
    if (!recording) {
      stopMelody();
      const g = grid();
      await recorder.start();
      metro = startMetronome(g.bpm, BEATS_PER_BAR[g.timeSig], $<HTMLInputElement>("click").checked);
      recording = true;
      recBtn.textContent = "Ferma";
      recBtn.classList.add("on");
      setStatus("Conteggio… poi canta (il BPM resta quello scelto ora).");
    } else {
      recording = false;
      recBtn.textContent = "Registra";
      recBtn.classList.remove("on");
      const offset = metro?.countInSeconds ?? 0;
      metro?.stop();
      await process(await recorder.stop(), offset);
    }
  } catch (err) {
    recording = false;
    setStatus(`Microfono non disponibile: ${err instanceof Error ? err.message : String(err)}`);
  }
};

$<HTMLInputElement>("file").onchange = async (e) => {
  const input = e.target as HTMLInputElement;
  const f = input.files?.[0];
  if (f) await process(await f.arrayBuffer(), 0);
  input.value = "";
};

playBtn.onclick = () => {
  playBtn.disabled = true;
  const chords = harmony.map((w, i) => ({ start: w.start, end: w.end, midis: chordMidi(w.choices[pick[i]]) }));
  playMelody(melody, chords, grid().offset, () => (playBtn.disabled = harmony.length === 0));
};

for (const id of ["bpm", "sig", "shift", "wpb", "tonic", "mode", "ctype"]) {
  $(id).addEventListener("input", () => { harmonizeNow(); render(); });
}
for (const id of ["profile", "amp", "dur", "end"]) {
  $(id).addEventListener("input", () => {
    $("ampOut").textContent = val("amp");
    $("durOut").textContent = val("dur");
    $("endOut").textContent = val("end");
    if (raw.length) analyze();
  });
}

window.addEventListener("resize", render);
render();
