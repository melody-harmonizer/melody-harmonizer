# `src/core/viterbi.ts`

**What it is:** a generic, project-agnostic dynamic programming solver. It finds the best sequence of states across a series of steps, given how well each state fits each step and how expensive each transition is.

## What it manages

`viterbi(emit, trans, start, end)` returns:

| Field | Meaning |
|---|---|
| `path` | The best state for each step — the chosen progression. |
| `score` | Total score of that path. |
| `through[t][s]` | The score of the best complete path that passes through state `s` at step `t`. |

Internally it does a forward pass (best path reaching each state), a backward pass (best continuation from each state) and a traceback. `through` is what makes it possible to offer *alternatives* instead of only the winner: at step `t`, the states with the highest `through[t][s]` are the sensible second and third choices.

Complexity: `O(steps × states²)`, trivial for 7 degrees and a handful of bars.

## How it talks to the other files

- **Used only by** `core/harmony.ts`, which supplies:
  - `emit[t][d]` = fit of degree `d` in window `t` plus the functional prior,
  - `trans(from, to, t)` = the `TRANSITION` table indexed by how many degrees apart the two chords are,
  - `start` and `end` = bonuses for beginning and ending on the tonic.
- **No imports**: it knows nothing about chords, keys or bars. That is deliberate — it can be reused for any sequence problem.

## Gotchas

- `emit` must be non-empty; `emit[0].length` defines the number of states, and all rows must have the same length.
- `start` and `end` are per-state bonuses, not penalties, and negative values are allowed.

## Tests

`tests/harmony.test.ts` — the hand-worked example from `docs/viterbi-harmony.pdf` (C–G–C, score 20) and a check that `through` reproduces the best path passing through a given state.
