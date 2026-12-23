"""SOUND ENGINE: turns the notes of the melody and the chords into one sound.

This file is shared. Both versions of the engine use it:
- pyodide/  Python runs inside the browser
- server/   Python runs on a computer, and the browser talks to it

The steps, from top to bottom of this file:
  1. STYLES       the settings of every sound
  2. ONE NOTE     frequency -> wave -> volume over time
  3. DRUMS        kick, snare and hat
  4. THE TRACK    puts sounds in their place in time
  5. RENDER       makes the whole piece, using all the parts above

A sound is a list of numbers (samples) between -1 and 1.
We use numpy because it works on a whole list of numbers at once, which is fast.
"""
import numpy as np

# How many samples make one second of sound.
# TO CHANGE IT: change also ENGINE_SAMPLE_RATE in engine.ts. If the two numbers
# are different, the music plays at the wrong speed and pitch.
SR = 44100


# ===========================================================================
# 1. STYLES
#
# WHAT HAPPENS: nothing is played here. These are only settings, read by
# render() at the end of the file.
#
# TO CHANGE A SOUND: change a value and press "Listen with chords" again.
#   wave     the type of sound: sine, triangle, square, saw, epiano
#   volume   bigger = louder than the other parts
#   attack   seconds to reach full volume: small = sharp start, big = soft start
#   decay    seconds to fade: small = plucked, big = held
#   octave   1 = one octave higher, -1 = one octave lower
#   arpeggio False = chord notes together, True = one after the other
#   cutoff   smaller = darker sound, bigger = brighter sound (in Hz)
#   drums    x = hit, . = silence. Each symbol lasts half a beat, and the
#            pattern starts again when it ends
#
# TO ADD A STYLE: copy one block, give it a new name, and add an <option> with
# the same name to the "style" list in index.html.
# ===========================================================================
STYLES = {
    "pop": {
        "melody": {"wave": "triangle", "volume": 0.42, "attack": 0.01, "decay": 1.2, "octave": 0},
        "chords": {"wave": "saw", "volume": 0.13, "attack": 0.08, "decay": 4.0, "octave": 0},
        "bass": {"wave": "triangle", "volume": 0.30, "attack": 0.01, "decay": 1.5, "octave": -1},
        "arpeggio": False,
        "cutoff": 5000,
        "drums": {"kick": "x.......", "snare": "..x.", "hat": "xx"},
    },
    "lofi": {
        "melody": {"wave": "sine", "volume": 0.40, "attack": 0.03, "decay": 1.5, "octave": 0},
        "chords": {"wave": "epiano", "volume": 0.20, "attack": 0.01, "decay": 1.6, "octave": 0},
        "bass": {"wave": "sine", "volume": 0.34, "attack": 0.02, "decay": 1.2, "octave": -1},
        "arpeggio": False,
        "cutoff": 2200,
        "drums": {"kick": "x....x..", "snare": "..x.", "hat": ".x"},
    },
    "chiptune": {
        "melody": {"wave": "square", "volume": 0.20, "attack": 0.002, "decay": 3.0, "octave": 0},
        "chords": {"wave": "square", "volume": 0.18, "attack": 0.002, "decay": 0.15, "octave": 1},
        "bass": {"wave": "triangle", "volume": 0.32, "attack": 0.002, "decay": 3.0, "octave": -1},
        "arpeggio": True,
        "cutoff": 12000,
        "drums": {"kick": "x...", "snare": "..x.", "hat": "x"},
    },
}


# ===========================================================================
# 2. ONE NOTE
# ===========================================================================

def frequency(midi):
    """WHAT HAPPENS: turns a MIDI note number into a frequency in Hz.

    Note 69 is A4, which is 440 Hz. 12 notes higher (one octave) is double.
    TO CHANGE THE TUNING of everything: change 440, for example to 432.
    """
    return 440 * 2 ** ((midi - 69) / 12)


def oscillator(wave, freq, n):
    """WHAT HAPPENS: makes n samples of a wave that repeats freq times a second.

    A sine is the purest sound. The other waves are many sines added together:
    the extra sines are called harmonics, and they make the sound richer.
    TO ADD A NEW WAVE: add one more `if` with its name, then use that name in STYLES.
    """
    time = np.arange(n) / SR              # the time of every sample, in seconds
    angle = 2 * np.pi * freq * time       # one full turn (2 pi) for every repetition

    if wave == "sine":
        return np.sin(angle)

    if wave == "epiano":
        # FM synthesis: one sine moves the angle of another sine.
        # TO CHANGE IT: a bigger 1.5 = more metallic, a bigger 0.4 = metallic for longer.
        amount = 1.5 * np.exp(-time / 0.4)
        return np.sin(angle + amount * np.sin(angle))

    # Saw, square and triangle: add up to 15 harmonics.
    # TO CHANGE IT: a smaller number than 16 gives a softer sound.
    result = np.zeros(n)
    for k in range(1, 16):
        if k * freq > SR / 2:             # a computer cannot play above half of SR (Nyquist)
            break
        odd = k % 2 == 1
        if wave == "saw":                 # all the harmonics: bright
            result += 0.6 * np.sin(k * angle) / k
        if wave == "square" and odd:      # only the odd ones: hollow, like an old video game
            result += np.sin(k * angle) / k
        if wave == "triangle" and odd:    # the odd ones, much weaker: soft
            result += 0.8 * np.cos(k * angle) / k**2
    return result


def envelope(n, attack, decay):
    """WHAT HAPPENS: makes the volume of a note over time, from 0 to 1.

    The volume goes up (rise), then slowly down (fade), and closes at the end.
    Without rise and close we would hear a click at the start and end of each note.
    TO CHANGE IT: use attack and decay in STYLES. 0.03 is the closing time in seconds.
    """
    time = np.arange(n) / SR
    time_left = (n - 1) / SR - time
    rise = np.minimum(1, time / attack)
    fade = np.exp(-time / decay)
    close = np.minimum(1, time_left / 0.03)
    return rise * fade * close


def note(midi, seconds, sound):
    """WHAT HAPPENS: makes one complete note = volume x wave x envelope.

    `sound` is one line of STYLES, for example STYLES["pop"]["melody"].
    TO CHANGE IT: change the values in STYLES, not here.
    """
    n = round(seconds * SR)
    freq = frequency(midi + 12 * sound["octave"])
    wave = oscillator(sound["wave"], freq, n)
    return sound["volume"] * wave * envelope(n, sound["attack"], sound["decay"])


# ===========================================================================
# 3. DRUMS
#
# WHAT HAPPENS: the kick is a sine that falls quickly from high to low. The
# snare and the hat are noise (random numbers) that fades very fast.
#
# TO CHANGE THE RHYTHM: change the x and . in STYLES.
# TO CHANGE THE SOUND: in each function, the first number after `return` is the
# volume, and the last number is the decay (smaller = shorter hit).
# TO ADD A DRUM: write a function, add it to DRUMS, and give it a pattern in STYLES.
# ===========================================================================

# One second of noise. The 0 is a fixed seed: the noise is the same every time,
# so the same melody always gives exactly the same sound.
NOISE = np.random.default_rng(0).uniform(-1, 1, SR)


def kick():
    n = round(0.25 * SR)
    time = np.arange(n) / SR
    freq = 50 + 100 * np.exp(-time / 0.03)          # from 150 Hz down to 50 Hz
    angle = 2 * np.pi * np.cumsum(freq) / SR        # cumsum: the angle grows by freq at every sample
    return 0.5 * np.sin(angle) * envelope(n, 0.002, 0.10)


def snare():
    n = round(0.18 * SR)
    return 0.20 * NOISE[:n] * envelope(n, 0.001, 0.05)


def hat():
    n = round(0.06 * SR)
    bright = np.diff(NOISE[: n + 1])                # difference between neighbours: keeps the high sounds
    return 0.06 * bright * envelope(n, 0.001, 0.015)


DRUMS = {"kick": kick, "snare": snare, "hat": hat}


# ===========================================================================
# 4. THE TRACK: the empty tape where all the sounds are placed
# ===========================================================================

def add(track, sound, start):
    """WHAT HAPPENS: adds a sound to the track, at `start` seconds.

    Sounds at the same time are summed: this is what mixing means.
    If the sound is longer than the track, the extra part is cut.
    """
    first = round(start * SR)
    last = min(len(track), first + len(sound))
    if first < last:
        track[first:last] += sound[: last - first]


def soften(track, cutoff):
    """WHAT HAPPENS: a low-pass filter. It makes the sound less sharp.

    Each sample becomes the average of the samples around it, so the fast
    movements (high sounds) become smaller.
    TO CHANGE IT: use cutoff in STYLES. A smaller cutoff averages more samples.
    """
    width = max(1, round(0.44 * SR / cutoff))       # how many samples to average
    return np.convolve(track, np.ones(width) / width, mode="same")


# ===========================================================================
# 5. RENDER: the main function, the only one called from outside this file
# ===========================================================================

def render(melody, chords, style="pop", beat=0.5, drums=True):
    """WHAT HAPPENS: makes the whole piece and returns its samples.

    melody  list of notes, for example  {"start": 0, "duration": 0.5, "midi": 60}
    chords  list of chords, for example {"start": 0, "end": 2, "midis": [48, 52, 55]}
            the first number of midis is the root of the chord
    style   a name from STYLES
    beat    how long one beat lasts, in seconds
    drums   True or False
    All the times are in seconds, counted from the first bar.

    TO ADD A NEW INPUT: add it here, and add the same name to Score in engine.ts.
    """
    settings = STYLES[style]

    # Step 1: find where the music ends, and make an empty track of that length.
    ends = [m["start"] + m["duration"] for m in melody] + [c["end"] for c in chords]
    if not ends:
        return np.zeros(0, dtype=np.float32)        # nothing to play
    end = max(ends)
    track = np.zeros(round((end + 0.3) * SR))       # 0.3 seconds more, so the end is not cut

    # Step 2: the melody.
    for m in melody:
        add(track, note(m["midi"], m["duration"], settings["melody"]), m["start"])

    # Step 3: for every chord, the bass (its root) and then its notes.
    for c in chords:
        length = c["end"] - c["start"]
        add(track, note(c["midis"][0], length, settings["bass"]), c["start"])

        if settings["arpeggio"]:                    # one note after the other
            step = beat / 4                         # TO CHANGE THE SPEED: beat / 2 is slower
            for i in range(round(length / step)):
                midi = c["midis"][i % len(c["midis"])]    # % goes back to the first note
                add(track, note(midi, step, settings["chords"]), c["start"] + i * step)
        else:                                       # all the notes together
            for midi in c["midis"]:
                add(track, note(midi, length, settings["chords"]), c["start"])

    # Step 4: the drums. We read the pattern one symbol at a time, every half beat.
    if drums:
        step = beat / 2
        steps = int(end / step + 0.01)              # how many half beats fit in the music
        for name, pattern in settings["drums"].items():
            hit = DRUMS[name]()
            for i in range(steps):
                if pattern[i % len(pattern)] == "x":
                    add(track, hit, i * step)

    # Step 5: soften the sound, and set the final volume.
    # The loudest sample becomes 0.8. Above 1 the sound would be distorted.
    track = soften(track, settings["cutoff"])
    loudest = np.max(np.abs(track))
    if loudest > 0:
        track = 0.8 * track / loudest
    return track.astype(np.float32)                 # 32-bit numbers: the format used by the browser
