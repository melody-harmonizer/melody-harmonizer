# `src/core/keyDetection.ts`

**What it is:** the key finder. It answers two different questions in two stages: **which seven notes** the melody uses (the collection), and **which of those notes is home** (the tonic). The mode is not estimated separately: it follows from the two.

## Why two stages

A key is a pair `(collection, tonic)`. The collection is one of the 12 major scales; the tonic is one of its 7 notes; the position of the tonic inside the collection gives the mode. C ionian and D dorian are *the same seven notes*, so no amount of pitch-class counting can tell them apart — only the emphasis can.

The previous implementation used one Pearson correlation against the Temperley/Krumhansl major and minor profiles. That number is dominated by the pitch-class set, so it found the collection and then reported it as if it were the key: a D dorian melody came out as "C major", a D natural minor melody as "F major". Both stages now have their own score.

## What it manages

- **`detectKey(notes, options)`**
  1. *Collection*: for each of the 12 major scales, `fit = (inside − outside) / total` on the duration-weighted histogram. Collections more than `collectionGate` (0.15) below the best are dropped — harmonising in a scale that does not contain the melody would put wrong notes under it.
  2. *Tonic*: for each of the 7 degrees of a surviving collection, a score from independent cues:
     - the melody **ends** on it (`endingWeight` 1);
     - the melody **starts** on it (`firstWeight` 1), unless the start is the relative major of the last note (`relativeMajorGuard`, see below);
     - **duration share** (`durationWeight` 0.6, the full share is worth 0.6);
     - its **diatonic triad** is fully present (`triadWeight` 0.8).
  3. `score = collectionWeight × fit + cues + tonalBonus` (0.1 for ionian and aeolian). Ties go to the tonal reading.
- **`CHARACTERISTIC_DEGREE`** — the note that tells a mode apart from its closest tonal reading: major 6th for dorian, flat 2nd for phrygian, augmented 4th for lydian, flat 7th for mixolydian, flat 5th for locrian. **If the melody never plays it, the mode is not returned at all.** Without this filter a melody that simply avoids its 7th degree would be "compatible" with ionian, mixolydian and dorian at once.
- **`PITCH_CLASS_NAMES`** — the note names used both in key labels and in chord names.
- **`DEFAULT_KEY_OPTIONS`** — the weights above, with `relativeMajorGuard` on by default; the settings panel was removed, so they are not exposed in the interface.

## The relative major guard

The relative major and the relative minor share the same seven notes. A melody that opens on the relative major of its final note (`C … A`) is therefore ambiguous: the opening note is not evidence for C major, while the final note is the stronger cue for A minor. With `firstWeight` equal to `endingWeight`, duration and triad can otherwise let C major win the tie.

`relativeMajorGuard` (default `true`) suppresses the "starts on" cue for a tonic `t` when the last note is the relative minor of `t`:

```ts
if (p.first === tonic) {
  const ambiguous = o.relativeMajorGuard && p.last === (tonic + 9) % 12;
  if (!ambiguous) {
    score += o.firstWeight;
    reasons.push(`starts on ${name}`);
  }
}
```

- `C … A`: for tonic C, `A == (0 + 9) % 12`, so C major loses the start bonus and A minor wins on the ending.
- `C … G`: the guard does not trigger, C major keeps the start bonus.
- `A … A`: the guard does not trigger, A minor keeps both cues.

Only the start cue is removed. Duration, triad and collection fit still count, so a genuine C major melody that ends on A can still win on the other cues.

## Tuning

Defaults were tuned on the 180 GuitarSet solo tracks with clean JAMS notes, then checked on a 24-track audio subset (transcriber + cleanup) and on a performer split (players 00–01 / 02–03 / 04–05).

| Metric (180 clean) | `endingWeight` 2 | `endingWeight` 1 | tuned defaults |
|---|---:|---:|---:|
| Full key | 32.2% | 35.0% | **45.0%** |
| Collection top-1 | 69.4% | 70.6% | 71.7% |
| Collection top-3 | 82.2% | 81.1% | 81.1% |
| Tonic | 40.0% | 44.4% | 52.8% |
| Mode | 38.3% | 41.1% | 51.7% |

On the 24-track audio subset (transcribed and cleaned notes) full key goes from 9/24 to 12/24. The remaining errors are mostly *right collection, wrong tonic*: of the 99 misses on the 180 clean tracks, 48 have the correct collection and a wrong tonic (40 modal rotations of the same seven notes, 8 relative major/minor), 14 have the right tonic but the wrong collection, and 37 have both wrong.

Measured against the annotation, each cue on its own is right about a third of the time: the melody ends on the tonic in 38% of the tracks, starts on it in 31%, and the tonic carries the largest duration share in 38%. The triad cue is nearly a constant — the triad of the annotated tonic is present in 99.4% of the tracks — so it almost never separates two candidates. The tonic decision is therefore a vote among weak cues, which is why the same seven notes can flip between rotations.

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
- **Dataset labels vs solo mode.** GuitarSet's `key_mode` labels the tune/progression, not the improvised solo. A solo over C major that insists on E phrygian is labelled C major; the detector may return E phrygian. On the 180 clean tracks this is the largest single error class (40 of 99 misses), so part of the strict full-key gap is a label mismatch rather than a wrong collection.
- **The solos are chromatic.** Only 19 of the 180 tracks have every note inside the labelled collection; on the misses an average 19.5% of the duration sits outside it. The extra notes are not noise: they cluster on the flattened 3rd (30% of the chromatic duration), the major 6th (26%), the 4th (13%) and the flattened 7th (11%) — blues colour and modal mixture. A melody with the flat 7th fits the subdominant major scale exactly, so the collection stage can be "wrong" while still describing the notes correctly.

## Tests

`tests/core.test.ts` — C major, the same notes ending on A (→ A minor, the relative-major guard case), D dorian, D aeolian, G mixolydian, C lydian, an arpeggio of the tonic triad, the empty list, plus the invariant that every candidate's mode is the rotation of its tonic inside its collection. `tests/harmony.test.ts` has the end-to-end case: a D minor melody is detected as D minor and harmonised `Dm Gm C Dm`, not in the relative major.

The GuitarSet benchmarks live in `benchmarks/` and are not part of `npm test`: they print their results and never fail the build.

`npm run dataset:modal` generates 180 synthetic melodies (7 modes × 12 tonics, plus variants that open on the third or the fifth) under `dataset/midi dataset/modal/`, with a manifest carrying the ground truth. `npm run benchmark:modal` scores them. All seven modes are recognised: 180/180 full key, average margin 1.30 over the runner-up. The benchmark then repeats the run with the cadential tonic removed — the collection is still correct 100% of the time, but the full key falls to 33%: the notes identify the scale, only emphasis identifies the home note.
