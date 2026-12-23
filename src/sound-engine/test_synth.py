"""TESTS of synth.py. They check that a change did not break the sound.

HOW TO RUN THEM:  python -m pytest src/sound-engine
TO ADD A TEST: write a function whose name starts with test_.
"""
import numpy as np
import pytest

from synth import INSTRUMENTS, MIXER, PLAYING_MODES, SR, STYLES, chord_notes, frequency, note, render

# A very short piece, used by the tests below.
MELODY = [{"start": 0, "duration": 0.5, "midi": 60}, {"start": 0.5, "duration": 0.5, "midi": 67}]
CHORDS = [{"start": 0, "end": 2, "midis": [48, 52, 55]}]


def test_frequency():
    assert frequency(69) == 440
    assert frequency(81) == 880  # one octave higher is double


@pytest.mark.parametrize("style", STYLES)  # runs once for every style
def test_length_and_volume(style):
    sound = render(MELODY, CHORDS, style)
    assert len(sound) == round(2.3 * SR)  # 2 seconds of music + 0.3 at the end
    assert 0.5 < np.max(np.abs(sound)) <= 1  # loud enough, but never distorted


@pytest.mark.parametrize("wave", ["sine", "triangle", "square", "saw", "epiano"])
def test_pitch_and_no_clicks(wave):
    sound = note(69, 1, {"wave": wave, "volume": 1, "attack": 0.01, "decay": 5, "octave": 0})
    strongest = np.argmax(np.abs(np.fft.rfft(sound)))  # the strongest frequency, in Hz
    assert strongest == 440
    assert abs(sound[0]) < 0.01 and abs(sound[-1]) < 0.01  # starts and ends in silence


@pytest.mark.parametrize("name", INSTRUMENTS)
def test_instruments(name):
    sound = note(69, 1, {"wave": name, "volume": 1, "attack": 0.01, "decay": 5, "octave": 0})
    strongest = np.argmax(np.abs(np.fft.rfft(sound)))
    assert abs(strongest - 440) <= 3  # vibrato moves the pitch a little
    assert abs(sound[0]) < 0.01 and abs(sound[-1]) < 0.01

    piece = render(MELODY, CHORDS, melody_instrument=name, chord_instrument=name)
    assert not np.array_equal(piece, render(MELODY, CHORDS))  # it really changes the sound


def test_order_of_the_arpeggios():
    # A chord of 3 seconds with a beat of 1 second: 6 steps of half a second.
    up = chord_notes([48, 52, 55], 3, 1, "arpeggio_up")
    assert [midi for start, duration, midi in up] == [48, 52, 55, 48, 52, 55]
    up_down = chord_notes([48, 52, 55], 3, 1, "arpeggio_up_down")
    assert [midi for start, duration, midi in up_down] == [48, 52, 55, 52, 48, 52]


@pytest.mark.parametrize("mode", PLAYING_MODES)
def test_playing_modes(mode):
    for length in [2, 0.75, 0.25]:  # also chords that are not a whole number of beats
        for start, duration, midi in chord_notes([48, 52, 55], length, 0.5, mode):
            assert midi in [48, 52, 55]  # only the notes of the chord
            assert start >= 0 and duration > 0 and start + duration <= length + 0.001  # inside the chord
    sound = render(MELODY, CHORDS, playing_mode=mode)
    assert len(sound) == round(2.3 * SR)
    if mode != "together":
        assert not np.array_equal(sound, render(MELODY, CHORDS))  # it really changes the sound


def test_same_input_gives_the_same_sound():
    assert np.array_equal(render(MELODY, CHORDS), render(MELODY, CHORDS))


@pytest.mark.parametrize("part", ["melody", "chords", "bass", "drums"])
def test_mixer(part):
    only = {"melody": 0, "chords": 0, "bass": 0, "drums": 0, "reverb": 0}
    assert np.max(np.abs(render(MELODY, CHORDS, mixer=only))) == 0  # everything off = silence

    full = render(MELODY, CHORDS, mixer={**only, part: 1})  # {**only, ...} = a copy with one change
    half = render(MELODY, CHORDS, mixer={**only, part: 0.5})
    assert np.max(np.abs(full)) > 0.05  # this slider alone gives sound
    assert np.allclose(half, full / 2, atol=1e-6)  # half slider = half volume


def test_reverb():
    dry = render(MELODY, CHORDS)
    wet = render(MELODY, CHORDS, mixer={**MIXER, "reverb": 0.5})
    assert len(wet) > len(dry)  # the echo continues after the music
    assert np.max(np.abs(wet)) <= 0.901  # never distorted
    assert np.max(np.abs(wet[round(2.3 * SR):])) > 0.001  # there is sound after the end


def test_nothing_to_play():
    assert len(render([], [])) == 0
