# Melody Harmonizer

Sing or upload a melody → note cleanup → key detection → chord progression chosen with Viterbi.
TypeScript + Vite + Basic Pitch. No backend.

## Run it
npm install        # postinstall copies the Basic Pitch model into public/model
npm run dev        # http://localhost:5173
npm test           # 17 unit tests
npm run build

## Where to change what
| I want to change… | File|
|---|---|
| note filtering / merging | src/core/cleanup.ts |
| key detection profiles | src/core/keyDetection.ts |
| bars, time signature, windowing | src/core/grid.ts |
| chord choices and weights | src/core/harmony.ts |
| Viterbi path search | src/core/viterbi.ts |
| metronome and count-in | src/audio/metronome.ts |
| playback of melody + chords | src/audio/playback.ts |
| piano roll drawing | src/ui/pianoRoll.ts |

## Known limits
- monophonic input works best
- metronome clicks picked up by the microphone may skew the key detection