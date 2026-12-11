export interface ViterbiResult {
  path: number[];
  score: number;
  /** through[t][s]: punteggio del miglior percorso complessivo che passa per lo stato s al passo t. */
  through: number[][];
}

/**
 * Massimizza la somma di emissioni + transizioni + bonus iniziale/finale.
 * emit[t][s] = quanto lo stato s è adatto al passo t; trans(from, to, t) = costo del passaggio verso t.
 */
export function viterbi(
  emit: number[][],
  trans: (from: number, to: number, t: number) => number,
  start: number[],
  end: number[],
): ViterbiResult {
  const T = emit.length;
  const S = emit[0].length;
  const fwd = emit.map(() => new Array<number>(S).fill(-Infinity));
  const bwd = emit.map(() => new Array<number>(S).fill(0));
  const back = emit.map(() => new Array<number>(S).fill(0));

  for (let s = 0; s < S; s++) fwd[0][s] = emit[0][s] + start[s];
  for (let t = 1; t < T; t++) {
    for (let s = 0; s < S; s++) {
      let best = -Infinity, arg = 0;
      for (let p = 0; p < S; p++) {
        const v = fwd[t - 1][p] + trans(p, s, t);
        if (v > best) { best = v; arg = p; }
      }
      fwd[t][s] = best + emit[t][s];
      back[t][s] = arg;
    }
  }

  for (let s = 0; s < S; s++) bwd[T - 1][s] = end[s];
  for (let t = T - 2; t >= 0; t--) {
    for (let s = 0; s < S; s++) {
      let best = -Infinity;
      for (let n = 0; n < S; n++) best = Math.max(best, trans(s, n, t + 1) + emit[t + 1][n] + bwd[t + 1][n]);
      bwd[t][s] = best;
    }
  }

  const through = fwd.map((row, t) => row.map((v, s) => v + bwd[t][s]));
  let last = 0;
  for (let s = 1; s < S; s++) if (through[T - 1][s] > through[T - 1][last]) last = s;

  const path = new Array<number>(T);
  path[T - 1] = last;
  for (let t = T - 1; t > 0; t--) path[t - 1] = back[t][path[t]];
  return { path, score: through[T - 1][last], through };
}
