import { decodeToMono } from "./audio/decode";
import { MicRecorder } from "./audio/recorder";
import { startMetronome, type MetroHandle } from "./audio/metronome";
import { transcribe } from "./audio/transcriber";
import { playMelody, stopMelody } from "./audio/playback";
import { DEFAULT_CLEANUP, cleanupMonophonic } from "./core/cleanup";
import {
  PITCH_CLASS_NAMES,
  collectionLabel,
  collectionRootOf,
  detectKey,
  primaryReadings,
} from "./core/keyDetection";
import { BEATS_PER_BAR, segment, type Grid, type TimeSig } from "./core/grid";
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
const playBtn = $<HTMLButtonElement>("play");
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
const optionLabel = (label: string, collection: string) => `${label} — ${collection}`;
const keyWithCollection = (t: number, m: ModeName) =>
  optionLabel(keyLabel(t, m), collectionLabel(collectionRootOf(t, m)));

function parseKey(value: string): { tonic: number; mode: ModeName } {
  const [t, m] = value.split(":");
  return { tonic: Number(t), mode: m as ModeName };
}

/**
 * The first choices shown for a result: the highest-ranked candidate and, when
 * it is modal (not Ionian), the Ionian reading of the same seven notes.
 */
function primary(): KeyCandidate[] {
  return primaryReadings(candidates);
}

/**
 * High-scoring alternatives beyond the primary readings: the candidates within
 * reach of the best one, plus the relative key when the winner is a tonal
 * reading (C major also offers A minor and vice versa). Modal readings are
 * already filtered inside `detectKey`, which drops the ones whose
 * characteristic note never appears.
 */
function alternatives(primaryList: KeyCandidate[]): KeyCandidate[] {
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
  for (const c of primaryList) if (!list.includes(c)) list.push(c);
  return list.filter((c) => !primaryList.includes(c)).sort((a, b) => b.score - a.score);
}

/** The keys offered by the Key select: primary readings first, then alternatives. */
function suggested(): KeyCandidate[] {
  const primaryList = primary();
  return [...primaryList, ...alternatives(primaryList)];
}

// Builds the Key dropdown. The old "Show all keys" option was removed, so only the
// suggested keys (plus the one currently selected) are offered, never out-of-context keys.
function buildKeySelect() {
  const groups: HTMLOptGroupElement[] = [];
  const list = suggested();
  if (list.length > 0) {
    const g = document.createElement("optgroup");
    g.label = "Suggested";
    g.append(
      ...list.map((c) => new Option(optionLabel(c.label, c.collectionLabel), keyValue(c.tonic, c.mode))),
    );
    groups.push(g);
  }

  const current = keyValue(key.tonic, key.mode);
  if (!groups.some((g) => [...g.children].some((o) => (o as HTMLOptionElement).value === current))) {
    const g = document.createElement("optgroup");
    g.label = list.length > 0 ? "Selected" : "Key";
    g.append(new Option(keyWithCollection(key.tonic, key.mode), current));
    groups.unshift(g);
  }

  keySelect.replaceChildren(...groups);
  keySelect.value = current;
}

function refreshKeySelect() {
  const signature = [
    suggested().map((c) => `${c.tonic}:${c.mode}`).join(","),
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
  playBtn.disabled = harmony.length === 0;
}

function analyze() {
  melody = cleanupMonophonic(raw, DEFAULT_CLEANUP);
  // Keep every candidate so the Ionian reading of the winning collection is
  // always available, even when it falls outside the default top-6 shortlist.
  candidates = detectKey(melody, { maxCandidates: 84 });
  if (candidates[0]) key = { tonic: candidates[0].tonic, mode: candidates[0].mode };
  const more = $<HTMLDetailsElement>("more");
  more.open = false;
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

  const primaryList = primary();
  const otherList = alternatives(primaryList);
  const bestScore = candidates[0]?.score ?? 1;

  const keyItem = (c: KeyCandidate, tag?: string) => {
    const li = document.createElement("li");
    const b = document.createElement("button");
    const active = c.tonic === tonic() && c.mode === mode();
    b.type = "button";
    b.setAttribute("aria-pressed", String(active));
    b.innerHTML =
      `<span class="keyname"><b>${c.label}</b>${tag ? ` <span class="tag">${tag}</span>` : ""}` +
      `<span class="collection">${c.collectionLabel}: ${c.collectionNotes.join(" ")}</span>` +
      `<small>${c.reasons.join(" · ")}</small></span>` +
      `<span class="bar"><i style="width:${Math.max(4, (c.score / bestScore) * 100)}%"></i></span>` +
      `<span class="score">${c.score.toFixed(1)}</span>`;
    b.onclick = () => selectKey(c);
    li.append(b);
    return li;
  };

  $("keys").replaceChildren(
    ...primaryList.map((c, i) =>
      keyItem(c, primaryList.length > 1 ? (i === 0 ? "Detected mode" : "Ionian reading") : undefined),
    ),
  );

  const more = $<HTMLDetailsElement>("more");
  if (otherList.length > 0) {
    more.hidden = false;
    $("moreSummary").textContent = `Other high-scoring keys (${otherList.length})`;
    $("otherKeys").replaceChildren(...otherList.map((c) => keyItem(c)));
  } else {
    more.hidden = true;
    more.open = false;
    $("otherKeys").replaceChildren();
  }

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

  const best = candidates[0];
  const rivals = best?.tied ? candidates.filter((c) => c.tied && c !== best) : [];
  let tieNote = "";
  if (best && rivals.length > 0) {
    const tied = [best, ...rivals];
    const sameNotes = rivals.every((c) => c.collectionRoot === best.collectionRoot);
    const labels = tied.map((c) =>
      sameNotes ? c.label : `${c.label} (${c.collectionLabel})`,
    );
    const shown =
      labels.length > 3
        ? `${labels.slice(0, 3).join(", ")}…`
        : labels.join(labels.length === 2 ? " and " : ", ");
    tieNote = sameNotes
      ? ` ${shown} are tied on the same seven notes: pick the one where the melody feels at home.`
      : ` ${shown} are tied: pick the one where the melody feels at home.`;
  }
  $("hint").textContent = best
    ? `${melody.length} notes detected, ${harmony.length} windows. ` +
      `Collection: ${best.collectionLabel} (${best.collectionNotes.join(" ")}).${tieNote}`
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
      stopMelody();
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

/** Called when playback finishes or is stopped: re-enable Listen, disable Stop. */
function playbackEnded() {
  playBtn.disabled = harmony.length === 0;
  stopBtn.disabled = true;
}

playBtn.onclick = () => {
  playBtn.disabled = true;
  stopBtn.disabled = false;
  const chords = harmony.map((w, i) => ({ start: w.start, end: w.end, midis: chordMidi(w.choices[pick[i]]) }));
  playMelody(melody, chords, grid().offset, playbackEnded);
};

stopBtn.onclick = () => {
  stopMelody();
  playbackEnded();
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
