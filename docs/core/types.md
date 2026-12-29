# `src/core/types.ts`

**What it is:** the shared vocabulary of the whole project. It contains no logic, only the data shapes that every other module agrees to pass around.

## What it defines

| Type | Meaning |
|---|---|
| `RawNote` | One note as it comes out of Basic Pitch: `startTimeSeconds`, `durationSeconds`, `pitchMidi`, `amplitude`. Still polyphonic and noisy. |
| `MelodyNote` | A cleaned note: `midi` (rounded), `start`, `duration`, `amplitude`. This is the contract between transcription and analysis. |
| `KeyCandidate` | A possible key: `tonic` (0..11, 0 = C), `mode` (a `ModeName`, see `core/modes.ts`), `collectionRoot` (the major scale the notes belong to), `collectionLabel` (e.g. `"C major collection"`), `collectionNotes` (the seven notes of the collection in scale order), `score` (ranking only), `label` (e.g. `"D dorian"`), `reasons` (why this tonic, for the interface), `tied` (true within `tieThreshold` of the winner; the winner's flag means the result is ambiguous). |

## How it talks to the other files

- **`src/audio/transcriber.ts`** produces `RawNote[]`: it maps Basic Pitch note events into this exact shape. It is the only place that knows Basic Pitch.
- **`src/core/cleanup.ts`** is the only producer of `MelodyNote[]`.
- **`src/core/keyDetection.ts`** reads `MelodyNote[]` and produces `KeyCandidate[]`.
- **`src/core/modes.ts`** defines `ModeName`, which `KeyCandidate.mode` uses; it imports nothing, so there is no cycle.
- **`src/core/grid.ts`** extends `MelodyNote` with an `overlap` field (`WindowNote`) to split notes that cross a bar boundary.
- **`src/audio/playback.ts`** and **`src/ui/pianoRoll.ts`** consume `MelodyNote[]` to draw and play the melody.
- **`src/main.ts`** keeps `raw`, `melody` and `candidates` as module state and passes them between the stages.

Because everything is defined here, changing a field name (for example adding `velocity` to `MelodyNote`) is a project-wide change, not a local one.

## Tests

Covered indirectly by `tests/core.test.ts` and `tests/harmony.test.ts`, which build `MelodyNote` objects literal by literal.
