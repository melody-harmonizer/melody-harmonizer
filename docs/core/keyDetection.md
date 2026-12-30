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
     - its **diatonic triad** is fully present: with `triadByDuration` on (default), the bonus is `triadWeight` 0.5 × the share of the total duration covered by the three triad notes; with it off, `triadWeight` is a flat bonus (`triadWeight` 0.8 reproduces the old behaviour). The reason string reports the coverage, e.g. `C triad 70%`.
  3. `score = collectionWeight × fit + cues + tonalBonus` (0.1 for ionian and aeolian). Ties go to the tonal reading.
  4. Candidates within `tieThreshold` (0.15) of the winner are marked `tied`; the winner is marked too, so `candidates[0].tied` is the ambiguity flag and the other `tied` entries are its near-ties.
- **`CHARACTERISTIC_DEGREE`** — the note that tells a mode apart from its closest tonal reading: major 6th for dorian, flat 2nd for phrygian, augmented 4th for lydian, flat 7th for mixolydian, flat 5th for locrian. **If the melody never plays it, the mode is not returned at all.** Without this filter a melody that simply avoids its 7th degree would be "compatible" with ionian, mixolydian and dorian at once.
- **`PITCH_CLASS_NAMES`** — the note names used both in key labels and in chord names.
- **`collectionLabel(root)`**, **`collectionNotes(root)`**, **`collectionRootOf(tonic, mode)`** — the explicit collection of a key: `"C major collection"`, its seven notes in scale order (`["C", "D", "E", "F", "G", "A", "B"]`, with proper sharp/flat spelling), and the inverse mapping from a key to its collection root. Every `KeyCandidate` carries `collectionLabel` and `collectionNotes`, so the collection is always explicit alongside the key label in the interface (candidate list, Key select and hint).
- **`primaryReadings(candidates)`** — the first choices shown for a result: the winner, plus the Ionian reading of the same collection when the winner is not Ionian (e.g. `D dorian` next to `C major`). The UI calls `detectKey` with a high `maxCandidates` so the Ionian reading is available even when its score falls below the default top-6 shortlist; the other high-scoring keys stay behind a disclosure in "Most likely keys" and in the Key select.
- **`DEFAULT_KEY_OPTIONS`** — the weights above, with `relativeMajorGuard` on and `triadByDuration` on by default; the settings panel was removed, so they are not exposed in the interface. `durationScaledCues` (off by default) scales the start/end cues by the note's duration relative to the average note; it is kept for experiments and measured worse (see Tuning).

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

## Ties and the `tied` flag

The score is a sum of continuous cues, so the runner-up is often a few hundredths behind. `detectKey` does not hide that: after sorting, every candidate whose score is at most `tieThreshold` (default 0.15) below the winner gets `tied: true`, and the winner gets it as well when it has at least one such rival. `candidates[0].tied` is therefore the "ambiguous" flag, and `candidates.filter(c => c.tied)` is the tied group (2–4 candidates on GuitarSet; the runner-up shares the winner's collection in 66 of the 108 tied tracks). The interface uses it in the hint: instead of a generic "very close" message, it names the tied keys and says when they share the same seven notes. Every candidate, the Key select and the hint always show the collection label and its seven notes, whether or not there is a tie; tied keys from different collections show their collection next to each key.

On the 180 GuitarSet clean tracks, 108/180 (60.0%) winners are marked tied; the top key is right in 33.3% of those versus 63.9% of the 72 decisive ones (`tied: false`). On the modal stress corpus, 120/180 winners are tied, while the normal modal corpus has no tied winners.

## Tuning

Defaults were tuned on the 180 GuitarSet solo tracks with clean JAMS notes, then checked on a 24-track audio subset (transcriber + cleanup), on a performer split (players 00–01 / 02–03 / 04–05) and on the synthetic modal corpus.

| Metric (180 clean) | `endingWeight` 2 (old) | `endingWeight` 1 (after guard) | tuned defaults |
|---|---:|---:|---:|
| Full key | 32.2% | 35.0% | **45.6%** |
| Collection top-1 | 69.4% | 70.6% | **72.2%** |
| Collection top-3 | 82.2% | 81.1% | 81.1% |
| Tonic | 40.0% | 44.4% | **56.7%** |
| Mode | 38.3% | 41.1% | 51.7% |

The last step was weighting the triad bonus by its duration coverage (`triadByDuration`, `triadWeight` 0.5): it changed full key 45.0 → 45.6%, tonic 52.8 → 56.7%, collection 71.7 → 72.2%, and left the 24-track audio subset at 12/24. Per-performer folds for full key went from 41.7 / 40.0 / 53.3% to 45.0 / 40.0 / 51.7% (net +1 track, so the gain is small and not uniform across folds). On the modal corpus the stress run went from 33.3% to 46.7% and the average margin from 1.30 to 1.39.

The other two hypotheses were measured and rejected: scaling the first/end cues by note duration (21 factor shapes, including clamps, step functions and bonuses) never beat the baseline — the best was 42.8% vs 45.0% clean and 45.8% vs 50.0% on the audio subset; that is why `durationScaledCues` is off by default. Duration modulation is still available for experiments through that option.

On the 24-track audio subset (transcribed and cleaned notes) full key goes from 9/24 to 12/24. The remaining errors are mostly *right collection, wrong tonic*: of the 98 misses on the 180 clean tracks, 48 have the correct collection and a wrong tonic (41 modal rotations of the same seven notes, 7 relative major/minor), 20 have the right tonic but the wrong collection, and 30 have both wrong.

Measured against the annotation, each cue on its own is right about a third of the time: the melody ends on the tonic in 38% of the tracks, starts on it in 31%, and the tonic carries the largest duration share in 38%. The triad cue is nearly a constant — the triad of the annotated tonic is present in 99.4% of the tracks — so it almost never separates two candidates; weighting it by coverage makes its strength vary with the melody instead of being flat. The tonic decision is therefore a vote among weak cues, which is why the same seven notes can flip between rotations.

## How it talks to the other files

- **Imports** `MelodyNote`, `KeyCandidate` from `core/types.ts`, and the mode vocabulary from `core/modes.ts`.
- **Called by** `src/main.ts` in `analyze()`. The winner sets the default key; `primaryReadings` chooses the detected key and its Ionian reading shown first, the remaining high-scoring candidates fill the "Other high-scoring keys" disclosure and the "Key" select, and candidate `collectionLabel` / `collectionNotes` / `tied` drive the always-visible collection and the tie hint.
- **Imported by** `core/harmony.ts`, which uses `PITCH_CLASS_NAMES` to name chords ("C", "Dm", "G7").
- It does **not** import any other core module.

## Gotchas

- The result is a ranking, not a verdict. Within one collection the seven rotations share the same notes, so only emphasis separates them; a melody that ends on the dominant will pull the tonic towards it. The `tied` flag exposes the near-ties instead of hiding them.
- `notes` must be sorted by start time: `profileOf` reads `notes[0]` and `notes[notes.length - 1]` as first and last note. `cleanup.ts` guarantees it.
- A melody in harmonic minor has one note outside every major collection. The gate tolerates it while it stays under 7.5% of the duration, which is the case for a single raised 7th.
- C major and A minor are not "the same answer": same notes, different home, and the chords differ. The interface offers both and lets the user decide. The same applies to any modal winner: its collection's Ionian reading is always offered as the second primary choice, so the user can harmonise the tune as a modal melody or as its major reading.
- **Dataset labels vs solo mode.** GuitarSet's `key_mode` labels the tune/progression, not the improvised solo. A solo over C major that insists on E phrygian is labelled C major; the detector may return E phrygian. On the 180 clean tracks this is the largest single error class (41 of 98 misses), so part of the strict full-key gap is a label mismatch rather than a wrong collection.
- **The solos are chromatic.** Only 19 of the 180 tracks have every note inside the labelled collection; on the misses an average 19.5% of the duration sits outside it. The extra notes are not noise: they cluster on the flattened 3rd (30% of the chromatic duration), the major 6th (26%), the 4th (13%) and the flattened 7th (11%) — blues colour and modal mixture. A melody with the flat 7th fits the subdominant major scale exactly, so the collection stage can be "wrong" while still describing the notes correctly.

## Tests

`tests/core.test.ts` — C major, the same notes ending on A (→ A minor, the relative-major guard case), D dorian, D aeolian, G mixolydian, C lydian, an arpeggio of the tonic triad, the empty list, the invariant that every candidate's mode is the rotation of its tonic inside its collection, the explicit collection label/notes and `collectionRootOf` mapping, the triad duration-scaled reason, the `tied` flags on a near-tie melody (`C major` / `F lydian` 0.119 apart), the `primaryReadings` pair for a modal winner (`D dorian` + `C major`), and the `durationScaledCues` discount. `tests/harmony.test.ts` has the end-to-end case: a D minor melody is detected as D minor and harmonised `Dm Gm C Dm`, not in the relative major, plus the degree rotation between D dorian and C ionian.

The GuitarSet benchmarks live in `benchmarks/` and are not part of `npm test`: they print their results and never fail the build.

`npm run dataset:modal` generates 180 synthetic melodies (7 modes × 12 tonics, plus variants that open on the third or the fifth) under `dataset/midi dataset/modal/`, with a manifest carrying the ground truth. `npm run benchmark:modal` scores them. All seven modes are recognised: 180/180 full key, average margin 1.39 over the runner-up, no winner marked tied. The benchmark then repeats the run with the cadential tonic removed — the collection is still correct 100% of the time, the full key falls to 46.7% (84/180) and 120/180 winners are marked tied: the notes identify the scale, only emphasis identifies the home note.
