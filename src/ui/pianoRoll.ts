import type { MelodyNote } from "../core/types";

const BLACK_KEYS = new Set([1, 3, 6, 8, 10]);
const NOTE_NAMES = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];

/** Name of a MIDI note, e.g. 60 -> "C4". */
const noteName = (m: number) => `${NOTE_NAMES[((m % 12) + 12) % 12]}${Math.floor(m / 12) - 1}`;

/** Width (px) of the left strip that holds the note names. */
const GUTTER = 34;

export interface RollView {
  t0: number;
  t1: number;
  /** How many windows make up one bar; used to draw the bar lines stronger than the inner splits. */
  windowsPerBar: number;
  windows: { start: number; end: number; label: string }[];
}

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** Draws the notes, the scale rows and (when a grid exists) the windows with the chosen chord. */
export function drawPianoRoll(
  canvas: HTMLCanvasElement,
  notes: MelodyNote[],
  scale: number[] | null,
  tonic: number | null,
  view?: RollView,
): void {
  const dpr = window.devicePixelRatio || 1;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  canvas.width = w * dpr;
  canvas.height = h * dpr;
  const g = canvas.getContext("2d")!;
  g.scale(dpr, dpr);
  g.clearRect(0, 0, w, h);

  const shown = view ? notes.filter((n) => n.start + n.duration > view.t0) : notes;
  if (shown.length === 0) {
    g.fillStyle = css("--muted");
    g.font = "15px system-ui";
    g.fillText("Record a melody or load an audio file.", 20, h / 2);
    return;
  }

  const band = view ? 28 : 0;
  const rowsH = h - band;
  const lo = Math.min(...shown.map((n) => n.midi)) - 2;
  const hi = Math.max(...shown.map((n) => n.midi)) + 2;
  const rowH = rowsH / (hi - lo + 1);
  const t0 = view ? view.t0 : shown[0].start;
  const t1 = view ? view.t1 : shown[shown.length - 1].start + shown[shown.length - 1].duration;
  const pad = 12;
  // Notes and grid lines start after the gutter, so the note names never overlap them.
  const xOf = (t: number) => GUTTER + pad + ((t - t0) / (t1 - t0 || 1)) * (w - GUTTER - pad * 2);

  for (let m = lo; m <= hi; m++) {
    const pc = ((m % 12) + 12) % 12;
    const y = rowsH - (m - lo + 1) * rowH;
    g.fillStyle = scale?.includes(pc) ? css("--row-scale") : BLACK_KEYS.has(pc) ? css("--row-black") : "transparent";
    g.fillRect(0, y, w, rowH);
    if (pc === tonic) {
      g.fillStyle = css("--accent");
      g.fillRect(GUTTER, y, 3, rowH);
    }
    // Note name in the gutter. When the rows are too thin to label them all, only the C's are named.
    if (rowH >= 9 || pc === 0) {
      g.fillStyle = css("--muted");
      g.font = "10px system-ui";
      g.textAlign = "left";
      g.fillText(noteName(m), 4, y + rowH / 2 + 3);
    }
  }

  const windows = view?.windows ?? [];
  const perBar = view?.windowsPerBar ?? 1;
  windows.forEach((win, i) => {
    const x = xOf(win.start);
    const isBarStart = i % perBar === 0;
    g.strokeStyle = css("--line");
    g.lineWidth = isBarStart ? 1.5 : 1;        // a bar line is solid and bold,
    g.setLineDash(isBarStart ? [] : [4, 4]);   // an inner split (half-bar) is a light dashed line.
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, rowsH);
    g.stroke();
    g.fillStyle = css("--ink");
    g.font = "500 13px system-ui";
    g.textAlign = "center";
    g.fillText(win.label, (x + xOf(win.end)) / 2, h - 9);
  });
  g.setLineDash([]);
  g.lineWidth = 1;
  g.textAlign = "left";

  for (const n of shown) {
    const x = xOf(Math.max(n.start, t0));
    const wN = Math.max(3, xOf(n.start + n.duration) - x - 1);
    g.globalAlpha = 0.45 + 0.55 * Math.min(1, n.amplitude);
    g.fillStyle = css("--note");
    g.beginPath();
    g.roundRect(x, rowsH - (n.midi - lo + 1) * rowH + 1, wN, rowH - 2, 3);
    g.fill();
  }
  g.globalAlpha = 1;
}
