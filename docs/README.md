# Melody Harmonizer

Sing or upload a melody → note cleanup → key detection → chord progression chosen with Viterbi Algorithm and customizable rules.

TypeScript + Vite + Basic Pitch. No backend.

## Run it
npm install        # postinstall copies the Basic Pitch model into public/model
npm run dev        # http://localhost:5173
npm test           # 30 unit tests
npm run build

## Benchmarks
Print-only: they never fail the build and are not part of CI.

| Command | What it measures |
|---|---|
| `npm run benchmark:key` | key detection on the GuitarSet solo tracks |
| `npm run benchmark:oracle` | upper bound when the notes come from JAMS instead of the transcriber |
| `npm run benchmark:tune` | weight sweep on the clean GuitarSet tracks |
| `npm run benchmark:diff` | per-track diff between two weight configurations |
| `npm run benchmark:final` | full metrics of the tuned defaults on the 180 clean tracks |
| `npm run benchmark:subset24` | clean notes vs transcribed notes on a 24-track subset |
| `npm run benchmark:audio` | key detection on notes coming from the transcriber |
| `npm run dataset:modal` | generates 180 synthetic modal melodies (local, not versioned) |
| `npm run benchmark:modal` | key detection on those melodies, all seven modes |
| `npm run benchmark:report` | collects the numbers used by the troubleshooting report |
| `npm run report:key` | rebuilds `docs/pdf/key-detection-troubleshooting.html` (print it to PDF with a browser) |

## Where to change what
| I want to change… | File|
|---|---|
| note filtering / merging | src/core/cleanup.ts |
| key detection (collection + tonic) | src/core/keyDetection.ts |
| the seven modes | src/core/modes.ts |
| bars, time signature, windowing | src/core/grid.ts |
| chord choices and weights | src/core/harmony.ts |
| Viterbi path search | src/core/viterbi.ts |
| metronome and count-in | src/audio/metronome.ts |
| playback of melody + chords | src/audio/playback.ts |
| piano roll drawing | src/ui/pianoRoll.ts |

## File guides
Each file in `src/core/` has a short guide in `docs/core/`:

| File | Guide |
|---|---|
| `src/core/types.ts` | [docs/core/types.md](core/types.md) |
| `src/core/cleanup.ts` | [docs/core/cleanup.md](core/cleanup.md) |
| `src/core/keyDetection.ts` | [docs/core/keyDetection.md](core/keyDetection.md) |
| `src/core/modes.ts` | [docs/core/modes.md](core/modes.md) |
| `src/core/grid.ts` | [docs/core/grid.md](core/grid.md) |
| `src/core/harmony.ts` | [docs/core/harmony.md](core/harmony.md) |
| `src/core/viterbi.ts` | [docs/core/viterbi.md](core/viterbi.md) |

## Known limits
- monophonic input works best
- metronome clicks picked up by the microphone may skew the key detection
- key detection is a ranking: within one collection the seven modes share the same notes, so only emphasis (first note, last note, duration) can tell them apart
- a modal reading is offered only if the melody plays the note that characterises it (B natural for D dorian, F natural for G mixolydian, …)
- when a modal key wins, the interface also offers the Ionian reading of the same collection (e.g. D dorian → C major), so the user can choose between modal and major harmonisation
- rules for harmonization have to be reviewed 
