# `src/core/grid.ts`

**What it is:** the time model. It turns a free-running melody into a sequence of equal windows (bars, or half bars) so that one chord can be assigned to each of them.

## What it manages


- **`TimeSig`** and **`BEATS_PER_BAR`** — 4/4, 3/4, 2/4, 6/8. In 6/8 the "beat" is the dotted quarter, so a bar contains 2 beats.
- **`Grid`** — `{ bpm, timeSig, offset }`, where `offset` is the number of seconds from the start of the audio at which the first downbeat falls.
- **`beatSeconds(g)` / `barSeconds(g)`** — the arithmetic derived from the grid.
- **`segment(notes, grid, windowsPerBar)`** — splits the melody into `Window` objects. A note that crosses a boundary is emitted in both windows, each copy carrying the `overlap` in seconds. Notes ending before `offset` are ignored; a melody shorter than one window still produces exactly one window.

## How it talks to the other files

- **Imports** `MelodyNote` from `core/types.ts` and extends it with `overlap` (`WindowNote`).
- **Called by** `src/main.ts`: `grid()` builds the `Grid` from the BPM field, the time-signature select, the offset coming from the metronome count-in (`recOffset`) and the manual "Grid offset" field. `segment()` is called inside `harmonizeNow()` with `windowsPerBar` taken from the "Chord changes per bar" select (1 or 2).
- **Output goes to** `core/harmony.ts`, which receives the `Window[]` and returns one chord choice per window, and — through `main.ts` — to `ui/pianoRoll.ts`, which draws the window boundaries and the chord labels.
- `audio/playback.ts` receives the same window boundaries (as chords with `start`/`end`) from `main.ts`, so grid and playback stay in sync.

## Gotchas

- For an uploaded file the offset is 0: the first bar is assumed to start at the beginning of the file. If it does not, the user corrects it with the "Grid offset" field.
- Changing BPM or time signature does **not** re-transcribe anything: it only re-segments and re-harmonises the already cleaned melody.

## Tests

`tests/harmony.test.ts` — the `segment` block: notes split across bars, offset handling, bar length in 3/4.
