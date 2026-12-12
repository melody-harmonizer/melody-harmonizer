# `src/core/cleanup.ts`

**What it is:** the bridge between the messy, polyphonic transcription and a single-voice melody. Everything downstream assumes the notes it receives came out of this function.

## What it manages

`cleanupMonophonic(raw, options)` runs four phases:

1. **Filter** — drop notes shorter than `minDuration` or quieter than `minAmplitude`.
2. **Convert** — turn `RawNote` into `MelodyNote`, rounding fractional pitch to the nearest semitone.
3. **Sort** — by `start` ascending, then `amplitude` descending. This creates the invariant the next phase depends on.
4. **Resolve overlaps** — a single pass that compares each note only with the last accepted one. If they overlap, the louder one wins: the previous note is shortened, and if the shortening makes it shorter than `minDuration` it is removed. Otherwise the weaker note is trimmed to start where the previous one ends.
5. **Merge** — adjacent notes with the same MIDI number and a gap of at most `mergeGap` are joined into one longer note (amplitude = max of the two).

Defaults: `minDuration` 0.08 s, `minAmplitude` 0.15, `mergeGap` 0.06 s.

## How it talks to the other files

- **Imports** `RawNote` and `MelodyNote` from `core/types.ts`.
- **Called by** `src/main.ts` inside `analyze()` with `DEFAULT_CLEANUP`. None of these three options is exposed in the interface any more: the analysis settings panel was removed.
- **Feeds** `core/keyDetection.ts` (the histogram is built from the output), `core/grid.ts` (windows are built from the same array), `audio/playback.ts` and `ui/pianoRoll.ts`.
- **Does not know about the time grid**: notes that fall inside the count-in are not removed here. That filtering happens in `grid.ts` (`offset`). If a metronome click is recorded, it becomes a note here and is still counted by key detection — one of the known limits.

## Gotchas

- Sorting is not cosmetic. Basic Pitch does not guarantee chronological order (its onset extraction is reversed and the "melody trick" notes are appended in energy order), so the overlap pass would compute negative durations without it.
- The merge phase mutates the objects it puts into `merged`; the input array is never modified.

## Tests

`tests/core.test.ts` — filters, overlap resolution and merging.
