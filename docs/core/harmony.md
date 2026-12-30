# `src/core/harmony.ts`

**What it is:** the diatonic chord vocabulary and the scoring that decides which chord suits each window. It is where "music theory" meets the algorithm in `viterbi.ts`.

## What it manages

- **Modes** — `MODE_INTERVALS` and `MODE_SHORT` now live in `core/modes.ts` (seven modes, locrian included). `scalePcs(tonic, mode)` gives the 7 pitch classes of the chosen scale.
- **`buildChords(tonic, mode, type)`** — builds the 7 chords of the scale as triads or sevenths, with quality detection (m, dim, aug, maj7, m7, m7♭5…) and a Roman numeral.
- **`chordMidi(chord)`** — concrete MIDI notes for playback (root in octave 3, the rest stacked above).
- **`fit(window, chord)`** — how well a chord matches the notes in a window: every note is weighted by its overlap with the window, notes landing on the downbeat count double, notes inside the chord score +1 and notes outside score −0.5.
- **`harmonize(windows, options)`** — builds the emission matrix (`fit × WEIGHTS.fit` + a functional prior per degree), runs Viterbi with transition and start/end bonuses, and returns for each window the chosen chord plus the two next-best alternatives.
- **Tuning tables** — `PRIOR_MAJOR`, `PRIOR_MINOR`, `CHARACTERISTIC`, `TRANSITION`, `WEIGHTS`. These are starting values, meant to be adjusted by ear.

## How it talks to the other files

- **Imports** `Window` from `core/grid.ts`, `PITCH_CLASS_NAMES` from `core/keyDetection.ts` (only for names) and the mode vocabulary from `core/modes.ts`.
- **Calls** `viterbi()` from `core/viterbi.ts`; it is the only consumer of that module.
- **Called by** `src/main.ts` in `harmonizeNow()`: the key (tonic + mode together), chord type and changes-per-bar come from the UI. Clicking a chord in the progression list cycles through `choices`, and the same list feeds `audio/playback.ts` through `chordMidi()`.
- **The piano roll** shows the current scale (`scalePcs`) and the chord labels, both computed here.

## Gotchas

- Key detection only *suggests* a key; the progression is always computed from the pair the user selects. Changing the key re-harmonises everything.
- The mode is no longer chosen in its own control: it is the rotation of the tonic inside the detected collection, so selecting a different key is the only way to change it.
- When detection returns a modal key, the interface shows it next to the Ionian reading of the same collection (e.g. `D dorian` and `C major`). The seven notes and the chord set are the same, but degrees, Roman numerals and functional weights rotate: `Dm` is `i` and starts/ends the progression in D dorian, while it is `ii` in C ionian, and minor-like modes use `PRIOR_MINOR`.
- The functional prior is mode-dependent (minor-like modes use `PRIOR_MINOR`), so the same notes in C ionian and A aeolian give different progressions, as they should.
- The priors were tuned on ionian and aeolian. Modal keys are now proposed by detection, so dorian, mixolydian and lydian progressions are judged by those same tables and may sound less idiomatic until the weights are tuned.

## Tests

`tests/harmony.test.ts` — C ionian yields I–ii–V–I, A aeolian opens and closes on the tonic, three choices per window, correct triad and seventh naming, and the same collection read with the degrees of D dorian versus C ionian.
