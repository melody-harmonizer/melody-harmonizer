# `src/core/modes.ts`

**What it is:** the mode vocabulary. Seven names, the intervals above the tonic, and the label used in the interface. No logic.

## What it manages

| Export | Meaning |
|---|---|
| `ModeName` | `"ionian" \| "dorian" \| "phrygian" \| "lydian" \| "mixolydian" \| "aeolian" \| "locrian"` |
| `MODE_ORDER` | The modes in **scale-degree order**: index 0 is the collection root, index 6 its leading tone. |
| `MODE_INTERVALS` | Seven semitone offsets above the tonic, e.g. dorian `[0, 2, 3, 5, 7, 9, 10]`. |
| `MODE_SHORT` | `"major"`, `"minor"`, `"dorian"`, … used to build labels like `"D dorian"`. |

`MODE_ORDER` is the bridge between the two ways of naming the same thing: a mode is the rotation of a major scale. Given a collection root and a tonic you get the degree index; the mode at that index is the answer.

## How it talks to the other files

- **`core/keyDetection.ts`** uses `MODE_ORDER` to turn a degree into a mode, `MODE_INTERVALS.ionian` to build the 12 collections, and `MODE_SHORT` for the label.
- **`core/harmony.ts`** uses `MODE_INTERVALS` to build the seven diatonic chords of the key, and re-exports `ModeName` so callers keep importing it from one place.
- **`src/main.ts`** uses `MODE_ORDER` and `MODE_INTERVALS` to build the full 12 × 7 list behind "Show all keys".
- It imports nothing: it is the bottom of the graph.

## Gotchas

- Locrian is included for completeness (it is the seventh rotation), but its tonic chord is diminished; a progression built on it sounds odd by design.
- The intervals are those of the *natural* modes. Harmonic and melodic minor are not represented: they are chromatic alterations inside a major collection, handled by the tolerance in `keyDetection.ts`.
- The tonic is not part of a mode. `"dorian"` alone is not a key: it needs a collection or a tonic to mean anything.

## Tests

No direct test: the vocabulary is exercised by `tests/core.test.ts` (labels and rotation invariant) and `tests/harmony.test.ts` (chord names in ionian and aeolian).
