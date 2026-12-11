import type { MelodyNote } from "../core/types";

const BLACK_KEYS = new Set([1, 3, 6, 8, 10]);

export interface RollView {
  t0: number;
  t1: number;
  windows: { start: number; end: number; label: string }[];
}

const css = (name: string) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

/** Disegna note, righe della scala e (se c'è la griglia) le finestre con l'accordo scelto. */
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
    g.fillText("Registra una melodia o carica un file audio.", 20, h / 2);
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
  const xOf = (t: number) => pad + ((t - t0) / (t1 - t0 || 1)) * (w - pad * 2);

  for (let m = lo; m <= hi; m++) {
    const pc = ((m % 12) + 12) % 12;
    const y = rowsH - (m - lo + 1) * rowH;
    g.fillStyle = scale?.includes(pc) ? css("--row-scale") : BLACK_KEYS.has(pc) ? css("--row-black") : "transparent";
    g.fillRect(0, y, w, rowH);
    if (pc === tonic) {
      g.fillStyle = css("--accent");
      g.fillRect(0, y, 3, rowH);
    }
  }

  for (const win of view?.windows ?? []) {
    const x = xOf(win.start);
    g.strokeStyle = css("--line");
    g.beginPath();
    g.moveTo(x, 0);
    g.lineTo(x, h);
    g.stroke();
    g.fillStyle = css("--ink");
    g.font = "500 13px system-ui";
    g.textAlign = "center";
    g.fillText(win.label, (x + xOf(win.end)) / 2, h - 9);
  }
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
