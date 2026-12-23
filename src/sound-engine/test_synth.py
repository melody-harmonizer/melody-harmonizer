"""TESTS of synth.py. They check that a change did not break the sound.

HOW TO RUN THEM:  python -m pytest src/sound-engine
TO ADD A TEST: write a function whose name starts with test_.
"""
import numpy as np
import pytest

from synth import INSTRUMENTS, SR, STYLES, frequency, note, render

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


def test_same_input_gives_the_same_sound():
    assert np.array_equal(render(MELODY, CHORDS), render(MELODY, CHORDS))


def test_drums_can_be_switched_off():
    assert not np.array_equal(render(MELODY, CHORDS), render(MELODY, CHORDS, drums=False))


def test_nothing_to_play():
    assert len(render([], [])) == 0
