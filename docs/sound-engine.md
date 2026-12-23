# The sound engine

It turns the melody and the chords into sound. It does not choose notes or chords: that is the job of `src/core/`.

```
src/sound-engine/
  synth.py          makes the sound (shared by the two versions)
  test_synth.py     tests of synth.py
  engine.ts         chooses one of the two versions
  pyodide/          version 1: Python inside the browser
    pyodideEngine.ts
  server/           version 2: Python on a computer
    server.py
    serverEngine.ts
    requirements.txt
```

## What happens when you press "Listen with chords"

1. `main.ts` collects the notes, the chords, the tempo and the choices of the Sound panel.
2. `engine.ts` sends them to the version chosen in the page.
3. `render()` in `synth.py` makes the sound.
4. `playback.ts` plays it. If Python is not available, it plays the simple sound instead.

## The two versions

| | Pyodide | Python server |
|---|---|---|
| Python runs | inside the page | on your computer |
| Notes are sent with | `py.globals` | a WebSocket |
| Works on GitHub Pages | yes | only if the server runs on the same computer |
| Weak point | the first time it downloads some MB | the server must be started |

## What to change, and where

| I want to change... | Where |
|---|---|
| a sound, a volume, a drum pattern | `STYLES` in `synth.py` |
| add a style | `STYLES`, and the `style` list in `index.html` |
| an instrument (piano, guitar, violin, cello, strings) | `INSTRUMENTS` in `synth.py` |
| add an instrument | `INSTRUMENTS`, and the two instrument lists in `index.html` |
| how the chords are played (together, strum, arpeggio...) | `chord_notes()` in `synth.py` |
| add a playing mode | `PLAYING_MODES` and `chord_notes()`, and the `playing-mode` list in `index.html` |
| where a mixer slider starts | `value` of the slider in `index.html` |
| the reverb (size of the room, number of echoes) | `ROOM_SECONDS` and `ECHOES` in `synth.py` |
| add a type of wave | `oscillator()` in `synth.py` |
| the version of Pyodide | `PYODIDE_URL` in `pyodideEngine.ts` |
| the port of the server | `PORT` in `server.py` and `SERVER_URL` in `serverEngine.ts` |

## Sound and playing mode

These are two separate choices:

- **Style and instruments** decide the sound (and the drum pattern).
- **Playing mode** decides when each note of a chord starts. The bass always plays the root once per chord.

## The mixer

`render()` makes four separate tracks, called channels: melody, chords, bass and drums. Every channel has a volume (0% = off, 100% = normal) and its own reverb. `mix()` multiplies each channel by its volume and sums them.

Reverb is the echo of a room: `reverb()` adds many quiet copies of the sound, each one a little later. There is one room, and the reverb slider of a channel says how much of that channel is sent to it. Bass and drums start at 0%, so the low sounds and the rhythm stay clear.

If the sum is too loud, the whole piece is made quieter, so it is never distorted.

## Limits

- The mixer works with the two Python versions, not with the "Simple" sound.
- The instruments are made with formulas, not with recordings, so they are similar to the real ones but not the same.
- The sound is made completely before it is played, so it is not real time.
- The drums follow the BPM of the page. If the BPM is wrong, they are out of time with the melody.
