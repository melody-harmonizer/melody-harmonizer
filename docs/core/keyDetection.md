# `src/core/keyDetection.ts`

**What it is:** the statistical key finder. It answers "which of the 24 keys does this melody most likely belong to?" and returns them all, ranked.

## What it manages

- **Profiles** — two published key profiles, `temperley` and `krumhansl` (Krumhansl–Kessler), each with a major and a minor row giving the expected weight of every scale degree.
- **`pitchClassHistogram(notes, endingBoost)`** — a 12-slot histogram weighted by note duration. The last element of the array is multiplied by `endingBoost` (default 1.5), because melodies usually end on the tonic.
- **`detectKey(notes, options)`** — for each mode and each of the 12 tonics, the profile is rotated so that degree 0 lands on the candidate tonic, then Pearson correlation with the histogram is computed. Result: 24 `KeyCandidate` objects sorted from best to worst. Empty input returns `[]`.
- **`PITCH_CLASS_NAMES`** — the note names used both in the key labels and in chord names.
- **`scalePitchClasses(key)`** — the 7 pitch classes of a key. Currently **unused** by the app (see gotchas).

## How it talks to the other files

- **Imports** `MelodyNote`, `KeyMode`, `KeyCandidate` from `core/types.ts`.
- **Called by** `src/main.ts` in `analyze()` with `DEFAULT_KEY_OPTIONS` (Temperley, `endingBoost` 1.5): the settings panel was removed, so the profile cannot be changed from the interface. The result drives the "Most likely keys" list, and the top candidate sets the default `tonic`/`mode` in the harmonisation controls.
- **Imported by** `core/harmony.ts`, which uses `PITCH_CLASS_NAMES` to name chords ("C", "Dm", "G7").
- It does **not** import or call any other core module: it is a leaf in the pipeline.

## Gotchas

- `endingBoost` applies to the *last element of the array*, not to the chronologically last note. That is safe only because `cleanup.ts` sorts by `start`.
- Pearson correlation ignores absolute counts, so a short melody and a long one with the same proportions score the same.
- Major/minor confusion (C major vs. A minor share the same pitch classes) is expected; the UI surfaces close candidates and invites the user to choose.

## Tests

`tests/core.test.ts` — histogram weighting, ranking order, empty input.
