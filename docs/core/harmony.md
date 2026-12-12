# `src/core/harmony.ts`

**What it is:** the diatonic chord vocabulary and the scoring that decides which chord suits each window. It is where "music theory" meets the algorithm in `viterbi.ts`.

## What it manages

- **Modes** — `MODE_INTERVALS` and `MODE_LABELS` for ionian, dorian, phrygian, lydian, mixolydian, aeolian. `scalePcs(tonic, mode)` gives the 7 pitch classes of the chosen scale.
- **`buildChords(tonic, mode, type)`** — builds the 7 chords of the scale as triads or sevenths, with quality detection (m, dim, aug, maj7, m7, m7♭5…) and a Roman numeral.
- **`chordMidi(chord)`** — concrete MIDI notes for playback (root in octave 3, the rest stacked above).
- **`fit(window, chord)`** — how well a chord matches the notes in a window: every note is weighted by its overlap with the window, notes landing on the downbeat count double, notes inside the chord score +1 and notes outside score −0.5.
- **`harmonize(windows, options)`** — builds the emission matrix (`fit × WEIGHTS.fit` + a functional prior per degree), runs Viterbi with transition and start/end bonuses, and returns for each window the chosen chord plus the two next-best alternatives.
- **Tuning tables** — `PRIOR_MAJOR`, `PRIOR_MINOR`, `CHARACTERISTIC`, `TRANSITION`, `WEIGHTS`. These are starting values, meant to be adjusted by ear.

## How it talks to the other files

- **Imports** `Window` from `core/grid.ts` and `PITCH_CLASS_NAMES` from `core/keyDetection.ts` (only for names).
- **Calls** `viterbi()` from `core/viterbi.ts`; it is the only consumer of that module.
- **Called by** `src/main.ts` in `harmonizeNow()`: the tonic, mode, chord type and changes-per-bar come from the UI selects. Clicking a chord in the progression list cycles through `choices`, and the same list feeds `audio/playback.ts` through `chordMidi()`.
- **The piano roll** shows the current scale (`scalePcs`) and the chord labels, both computed here.

## Gotchas

- Key detection only *suggests* a tonic/mode; the progression is always computed from the values the user selects. Changing the key in the list re-harmonises everything.
- The functional prior is mode-dependent (minor-like modes use `PRIOR_MINOR`), so the same notes in C ionian and A aeolian give different progressions, as they should.

## Tests

`tests/harmony.test.ts` — C ionian yields I–ii–V–I, A aeolian opens and closes on the tonic, three choices per window, correct triad and seventh naming.
