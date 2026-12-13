# `src/core/keyDetection.ts`

**What it is:** the key finder. It answers two different questions in two stages: **which seven notes** the melody uses (the collection), and **which of those notes is home** (the tonic). The mode is not estimated separately: it follows from the two.

## Why two stages

A key is a pair `(collection, tonic)`. The collection is one of the 12 major scales; the tonic is one of its 7 notes; the position of the tonic inside the collection gives the mode. C ionian and D dorian are *the same seven notes*, so no amount of pitch-class counting can tell them apart — only the emphasis can.

The previous implementation used one Pearson correlation against the Temperley/Krumhansl major and minor profiles. That number is dominated by the pitch-class set, so it found the collection and then reported it as if it were the key: a D dorian melody came out as "C major", a D natural minor melody as "F major". Both stages now have their own score.

## What it manages

- **`detectKey(notes, options)`**
  1. *Collection*: for each of the 12 major scales, `fit = (inside − outside) / total` on the duration-weighted histogram. Collections more than `collectionGate` (0.15) below the best are dropped — harmonising in a scale that does not contain the melody would put wrong notes under it.
  2. *Tonic*: for each of the 7 degrees of a surviving collection, a score from independent cues:
     - the melody **ends** on it (`endingWeight` 2) — the strongest cue in tonal melodies;
     - the melody **starts** on it (`firstWeight` 0.8);
     - **duration share** (`durationWeight` 1.2, the full share is worth 1.2);
     - its **diatonic triad** is fully present (`triadWeight` 0.8).
  3. `score = collectionWeight × fit + cues + tonalBonus` (0.1 for ionian and aeolian). Ties go to the tonal reading.
- **`CHARACTERISTIC_DEGREE`** — the note that tells a mode apart from its closest tonal reading: major 6th for dorian, flat 2nd for phrygian, augmented 4th for lydian, flat 7th for mixolydian, flat 5th for locrian. **If the melody never plays it, the mode is not returned at all.** Without this filter a melody that simply avoids its 7th degree would be "compatible" with ionian, mixolydian and dorian at once.
- **`PITCH_CLASS_NAMES`** — the note names used both in key labels and in chord names.
- **`DEFAULT_KEY_OPTIONS`** — the weights above; the settings panel was removed, so they are not exposed in the interface.

## How it talks to the other files

- **Imports** `MelodyNote`, `KeyCandidate` from `core/types.ts`, and the mode vocabulary from `core/modes.ts`.
- **Called by** `src/main.ts` in `analyze()`. The winner sets the default key; the shortlist fills the "Key" select and the "Most likely keys" list.
- **Imported by** `core/harmony.ts`, which uses `PITCH_CLASS_NAMES` to name chords ("C", "Dm", "G7").
- It does **not** import any other core module.

## Gotchas

- The result is a ranking, not a verdict. Within one collection the seven rotations share the same notes, so only emphasis separates them; a melody that ends on the dominant will pull the tonic towards it.
- `notes` must be sorted by start time: `profileOf` reads `notes[0]` and `notes[notes.length - 1]` as first and last note. `cleanup.ts` guarantees it.
- A melody in harmonic minor has one note outside every major collection. The gate tolerates it while it stays under 7.5% of the duration, which is the case for a single raised 7th.
- C major and A minor are not "the same answer": same notes, different home, and the chords differ. The interface offers both and lets the user decide.

## Tests

`tests/core.test.ts` — C major, the same notes ending on A (→ A minor), D dorian, D aeolian, G mixolydian, C lydian, an arpeggio of the tonic triad, the empty list, plus the invariant that every candidate's mode is the rotation of its tonic inside its collection. `tests/harmony.test.ts` has the end-to-end case: a D minor melody is detected as D minor and harmonised `Dm Gm C Dm`, not in the relative major.
