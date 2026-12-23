"""SOUND ENGINE: turns the notes of the melody and the chords into one sound.

It runs inside the browser, with Pyodide. engine.ts loads this file and calls render().

The steps, from top to bottom of this file:
  1. STYLES and INSTRUMENTS   the settings of every sound
  2. ONE NOTE     frequency -> wave -> volume over time
  3. DRUMS        kick, snare and hat
  4. PLAYING MODES   how a chord is played: together, strum, arpeggio...
  5. THE TRACK    puts sounds in their place in time
  6. MIXER AND REVERB   how loud each part is, and the echo of the room
  7. RENDER       makes the whole piece, using all the parts above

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
# TO CHANGE A SOUND: change a value and press Listen again.
#   wave     the type of sound: sine, triangle, square, saw, epiano,
#            or the name of an instrument (see INSTRUMENTS below)
#   volume   bigger = louder than the other parts
#   attack   seconds to reach full volume: small = sharp start, big = soft start
#   decay    seconds to fade: small = plucked, big = held
#   octave   1 = one octave higher, -1 = one octave lower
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
        "cutoff": 5000,
        "drums": {"kick": "x.......", "snare": "..x.", "hat": "xx"},
    },
    "lofi": {
        "melody": {"wave": "sine", "volume": 0.40, "attack": 0.03, "decay": 1.5, "octave": 0},
        "chords": {"wave": "epiano", "volume": 0.20, "attack": 0.01, "decay": 1.6, "octave": 0},
        "bass": {"wave": "sine", "volume": 0.34, "attack": 0.02, "decay": 1.2, "octave": -1},
        "cutoff": 2200,
        "drums": {"kick": "x....x..", "snare": "..x.", "hat": ".x"},
    },
    "chiptune": {
        "melody": {"wave": "square", "volume": 0.20, "attack": 0.002, "decay": 3.0, "octave": 0},
        "chords": {"wave": "square", "volume": 0.10, "attack": 0.002, "decay": 1.0, "octave": 1},
        "bass": {"wave": "triangle", "volume": 0.32, "attack": 0.002, "decay": 3.0, "octave": -1},
        "cutoff": 12000,
        "drums": {"kick": "x...", "snare": "..x.", "hat": "x"},
    },
    "rock": {
        "melody": {"wave": "saw", "volume": 0.30, "attack": 0.005, "decay": 3.0, "octave": 0},
        "chords": {"wave": "square", "volume": 0.11, "attack": 0.005, "decay": 2.0, "octave": 0},
        "bass": {"wave": "saw", "volume": 0.28, "attack": 0.005, "decay": 2.0, "octave": -1},
        "cutoff": 6000,
        "drums": {"kick": "x...xx..", "snare": "..x.", "hat": "xx"},
    },
    "ballad": {                                     # slow and soft: {} means no drums
        "melody": {"wave": "piano", "volume": 0.38, "attack": 0.005, "decay": 1.5, "octave": 0},
        "chords": {"wave": "strings", "volume": 0.18, "attack": 0.30, "decay": 10, "octave": 0},
        "bass": {"wave": "sine", "volume": 0.28, "attack": 0.03, "decay": 3.0, "octave": -1},
        "cutoff": 4000,
        "drums": {},
    },
}


# ===========================================================================
# INSTRUMENTS
#
# WHAT HAPPENS: again only settings. A real instrument never plays one single
# sine: it plays many together. The first is the note we hear, the others are 2,
# 3, 4... times higher, and they are called harmonics. How strong each harmonic
# is, and how it changes over time, is what makes a piano different from a violin.
#
# TO CHANGE AN INSTRUMENT: change a value.
#   harmonics  how strong each harmonic is. More and stronger = brighter sound
#   damping    how fast the high harmonics disappear. A hit or plucked string
#              (piano, guitar) gets darker over time; with a bow it does not (0)
#   vibrato    how much the pitch moves up and down: 0 = none, 0.01 = a lot
#   players    one number for each player. 1.004 = a little too high. Many
#              players, never perfectly in tune, make the sound of an orchestra
#   attack, decay, octave   the same as in STYLES
#   volume     makes the instruments about equally loud
#
# TO ADD AN INSTRUMENT: copy one block, give it a new name, and add an <option>
# with the same name to the two instrument lists in index.html.
# ===========================================================================
INSTRUMENTS = {
    "piano": {
        "harmonics": [1, 0.6, 0.35, 0.25, 0.15, 0.10, 0.06],
        "damping": 1.5, "vibrato": 0, "players": [1],
        "attack": 0.005, "decay": 1.0, "octave": 0, "volume": 0.9,
    },
    "guitar": {
        "harmonics": [1, 0.8, 0.6, 0.4, 0.3, 0.2, 0.15, 0.10],
        "damping": 4, "vibrato": 0, "players": [1],
        "attack": 0.003, "decay": 0.6, "octave": 0, "volume": 1.0,
    },
    "violin": {
        "harmonics": [1, 0.7, 0.6, 0.45, 0.35, 0.25, 0.20, 0.15, 0.10],
        "damping": 0, "vibrato": 0.005, "players": [1],
        "attack": 0.08, "decay": 10, "octave": 0, "volume": 0.5,
    },
    "cello": {
        "harmonics": [1, 0.9, 0.6, 0.5, 0.3, 0.2, 0.10],
        "damping": 0, "vibrato": 0.004, "players": [1],
        "attack": 0.10, "decay": 10, "octave": -1, "volume": 0.5,
    },
    "strings": {
        "harmonics": [1, 0.6, 0.4, 0.3, 0.2, 0.15, 0.10],
        "damping": 0, "vibrato": 0.003, "players": [0.996, 1, 1.004],
        "attack": 0.20, "decay": 10, "octave": 0, "volume": 0.85,
    },
    "flute": {                                      # almost a pure sine, so it sounds soft
        "harmonics": [1, 0.25, 0.10, 0.03],
        "damping": 0, "vibrato": 0.004, "players": [1],
        "attack": 0.06, "decay": 10, "octave": 0, "volume": 0.75,
    },
    "organ": {                                      # 0 = this harmonic is missing
        "harmonics": [1, 0.8, 0.5, 0.5, 0, 0.3, 0, 0.3],
        "damping": 0, "vibrato": 0, "players": [1],
        "attack": 0.01, "decay": 10, "octave": 0, "volume": 0.5,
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
    if wave in INSTRUMENTS:
        return instrument_wave(INSTRUMENTS[wave], freq, n)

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


def instrument_wave(instrument, freq, n):
    """WHAT HAPPENS: makes n samples of a real instrument, by adding its harmonics.

    TO CHANGE IT: change the values in INSTRUMENTS, not here.
    """
    time = np.arange(n) / SR
    result = np.zeros(n)
    for tuning in instrument["players"]:
        # Vibrato: the frequency goes up and down 5.5 times a second.
        # cumsum: the angle grows by the frequency of that moment, at every sample.
        moving_freq = freq * tuning * (1 + instrument["vibrato"] * np.sin(2 * np.pi * 5.5 * time))
        angle = 2 * np.pi * np.cumsum(moving_freq) / SR

        for k, strength in enumerate(instrument["harmonics"], start=1):
            if k * freq * 1.01 > SR / 2:            # too high for a computer to play (Nyquist)
                break
            fade = np.exp(-instrument["damping"] * (k - 1) * time)   # high harmonics fade first
            result += strength * fade * np.sin(k * angle)
    return result / len(instrument["players"])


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
    attack = min(sound["attack"], seconds / 4)      # a short note must not end before it is loud
    return sound["volume"] * wave * envelope(n, attack, sound["decay"])


def choose_sound(sound, name, volume):
    """WHAT HAPPENS: replaces a sound of the style with an instrument.

    name "style" means: keep the sound of the style, with its own volume.
    """
    if name == "style":
        return sound
    instrument = INSTRUMENTS[name]
    return {
        "wave": name,
        "volume": volume * instrument["volume"],
        "attack": instrument["attack"],
        "decay": instrument["decay"],
        "octave": instrument["octave"],
    }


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
    """WHAT HAPPENS: makes the low drum. The frequency falls quickly from high to low: "boom"."""
    n = round(0.25 * SR)
    time = np.arange(n) / SR
    freq = 50 + 100 * np.exp(-time / 0.03)          # from 150 Hz down to 50 Hz
    angle = 2 * np.pi * np.cumsum(freq) / SR        # cumsum: the angle grows by freq at every sample
    return 0.5 * np.sin(angle) * envelope(n, 0.002, 0.10)


def snare():
    """WHAT HAPPENS: makes the snare drum, from noise that fades fast."""
    n = round(0.18 * SR)
    return 0.20 * NOISE[:n] * envelope(n, 0.001, 0.05)


def hat():
    """WHAT HAPPENS: makes the hi-hat, a very short and bright noise: "ts"."""
    n = round(0.06 * SR)
    bright = np.diff(NOISE[: n + 1])                # difference between neighbours: keeps the high sounds
    return 0.06 * bright * envelope(n, 0.001, 0.015)


DRUMS = {"kick": kick, "snare": snare, "hat": hat}


# ===========================================================================
# 4. PLAYING MODES: how the notes of a chord are played
#
# The style and the instrument decide the SOUND. The playing mode decides WHEN
# each note of the chord starts. The notes of the chord are always the same.
#
#   together          all the notes at the same time, held until the next chord
#   beats             all the notes together, again on every beat
#   strum             almost together, from low to high, like a hand on a guitar
#   arpeggio_up       one note after the other:  C E G  C E G ...
#   arpeggio_up_down  up and then down:          C E G E  C E G E ...
#
# TO ADD A MODE: add its name to PLAYING_MODES, write one more `if` in
# chord_notes(), and add an <option> to the "playing-mode" list in index.html.
# ===========================================================================
PLAYING_MODES = ["together", "beats", "strum", "arpeggio_up", "arpeggio_up_down"]


def how_many(length, step):
    """WHAT HAPPENS: counts how many steps start inside `length` seconds.

    ceil rounds up, so the last step is played also when it does not fit completely.
    The 0.01 protects us from tiny rounding errors of the computer.
    """
    return int(np.ceil(length / step - 0.01))


def chord_notes(midis, length, beat, mode):
    """WHAT HAPPENS: makes the list of notes to play for one chord.

    midis   the notes of the chord, from low to high
    length  how long the chord lasts, in seconds
    beat    how long one beat lasts, in seconds
    Each note of the list is (start, duration, midi). Start 0 is the start of the chord.
    """
    if mode == "together":
        return [(0, length, midi) for midi in midis]

    if mode == "strum":
        delay = 0.03                                # TO CHANGE IT: bigger = slower hand
        return [(i * delay, length - i * delay, midi) for i, midi in enumerate(midis)]

    if mode == "beats":
        notes = []
        for i in range(how_many(length, beat)):     # one time for every beat of the chord
            start = i * beat
            for midi in midis:
                notes.append((start, min(beat, length - start), midi))
        return notes

    # The two arpeggios are the same, only the order of the notes changes.
    order = midis
    if mode == "arpeggio_up_down":
        order = midis + midis[-2:0:-1]              # add the middle notes, from high to low
    step = beat / 2                                 # TO CHANGE THE SPEED: beat / 4 is faster
    notes = []
    for i in range(how_many(length, step)):
        start = i * step
        duration = min(2 * step, length - start)    # 2 steps: each note rings over the next one
        notes.append((start, duration, order[i % len(order)]))   # % goes back to the first note
    return notes


# ===========================================================================
# 5. THE TRACK: the empty tape where all the sounds are placed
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
# 6. MIXER AND REVERB
#
# WHAT HAPPENS: the melody, the chords, the bass and the drums are made on four
# separate tracks, called channels. Every channel has two controls:
#
#   volume   0 = silence,   1 = normal volume,  1.5 = louder
#   reverb   0 = dry sound, 1 = a lot of echo
#
# These are the values used when the page does not send any. The page sends the
# values of the sliders in the "Mixer" part of the Sound panel.
# TO CHANGE WHERE A SLIDER STARTS: change its `value` in index.html.
# ===========================================================================
MIXER = {
    "melody": {"volume": 1, "reverb": 0},
    "chords": {"volume": 1, "reverb": 0},
    "bass":   {"volume": 1, "reverb": 0},
    "drums":  {"volume": 1, "reverb": 0},
}

MASTER = 0.55           # the volume of everything together. TO CHANGE IT: bigger = louder

ROOM_SECONDS = 1.2      # how long the echo lasts. TO CHANGE IT: 0.5 = small room, 3 = church
ECHOES = 150            # how many copies of the sound come back. Fewer = we hear them one by one


def reverb(track):
    """WHAT HAPPENS: returns only the echo of a track, without the track itself.

    In a room the sound hits the walls and comes back many times: every copy
    arrives a little later, and the later it arrives the quieter it is.
    So we add many quiet copies of the track, each one moved forward in time.
    """
    random = np.random.default_rng(0)               # fixed seed: always the same room
    delays = random.uniform(0.02, ROOM_SECONDS, ECHOES)              # when each copy arrives
    volumes = np.exp(-4 * delays / ROOM_SECONDS)                     # later = quieter
    volumes = volumes * random.choice([-1, 1], ECHOES)               # some copies upside down: more natural
    volumes = volumes / np.sqrt(np.sum(volumes ** 2))                # the echo is about as loud as the track

    echo = np.zeros(len(track))
    for delay, volume in zip(delays, volumes):
        add(echo, volume * track, delay)
    return echo


def mix(tracks, mixer):
    """WHAT HAPPENS: joins the four channels into one track.

    dry  the sum of all the channels, each one multiplied by its volume
    wet  what we send to the reverb: a channel with reverb 0 sends nothing
    There is only one room, but every channel decides how much of it to use.
    So we compute the echo one time, not four times.
    """
    dry = 0
    wet = 0
    for name, channel in mixer.items():
        sound = channel["volume"] * tracks[name]
        dry = dry + sound
        wet = wet + channel["reverb"] * sound
    return dry + reverb(wet)


# ===========================================================================
# 7. RENDER: the main function, the only one called from outside this file
# ===========================================================================

def render(melody, chords, style="pop", beat=0.5,
           melody_instrument="style", chord_instrument="style", playing_mode="together", mixer=MIXER):
    """WHAT HAPPENS: makes the whole piece and returns its samples.

    melody  list of notes, for example  {"start": 0, "duration": 0.5, "midi": 60}
    chords  list of chords, for example {"start": 0, "end": 2, "midis": [48, 52, 55]}
            the first number of midis is the root of the chord
    style   a name from STYLES
    beat    how long one beat lasts, in seconds
    melody_instrument, chord_instrument
            a name from INSTRUMENTS, or "style" for the sound of the style
    playing_mode
            a name from PLAYING_MODES: how the chords are played
    mixer   the volume and the reverb of each channel, like MIXER above
    All the times are in seconds, counted from the first bar.

    TO ADD A NEW INPUT: add it here, and add the same name to Score in engine.ts.
    """
    settings = STYLES[style]
    # TO MAKE THE CHORDS LOUDER when they are played by an instrument: raise 0.22.
    melody_sound = choose_sound(settings["melody"], melody_instrument, volume=0.42)
    chord_sound = choose_sound(settings["chords"], chord_instrument, volume=0.22)

    # Step 1: find where the music ends, and make four empty tracks of that length.
    ends = [m["start"] + m["duration"] for m in melody] + [c["end"] for c in chords]
    if not ends:
        return np.zeros(0, dtype=np.float32)        # nothing to play
    end = max(ends)
    seconds = end + ROOM_SECONDS                    # more time at the end, to hear the last echo
    tracks = {}
    for name in mixer:                              # melody, chords, bass, drums
        tracks[name] = np.zeros(round(seconds * SR))

    # Step 2: the melody.
    for m in melody:
        add(tracks["melody"], note(m["midi"], m["duration"], melody_sound), m["start"])

    # Step 3: for every chord, the bass (its root) and then its notes.
    for c in chords:
        length = c["end"] - c["start"]
        add(tracks["bass"], note(c["midis"][0], length, settings["bass"]), c["start"])

        for start, duration, midi in chord_notes(c["midis"], length, beat, playing_mode):
            add(tracks["chords"], note(midi, duration, chord_sound), c["start"] + start)

    # Step 4: the drums. We read the pattern one symbol at a time, every half beat.
    step = beat / 2
    steps = int(end / step + 0.01)                  # how many half beats fit in the music
    for name, pattern in settings["drums"].items():
        hit = DRUMS[name]()
        for i in range(steps):
            if pattern[i % len(pattern)] == "x":
                add(tracks["drums"], hit, i * step)

    # Step 5: join the four tracks, soften the sound, and check the final volume.
    # Above 1 the sound would be distorted. So, only if the loudest sample is more
    # than 0.9, we make everything quieter by the same amount.
    track = MASTER * soften(mix(tracks, mixer), settings["cutoff"])
    loudest = np.max(np.abs(track))
    if loudest > 0.9:
        track = 0.9 * track / loudest
    return track.astype(np.float32)                 # 32-bit numbers: the format used by the browser
