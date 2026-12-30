/**
 * Generates 180 deterministic modal melodies for local key-detection testing.
 *
 * Coverage: 7 modes x 12 tonics x 2 variants = 168, plus 12 extra phrases
 * (one per tonic, alternating ionian/aeolian) = 180.
 *
 * Each melody plays all seven degrees, so the characteristic note of the mode
 * is always present and `detectKey` is allowed to propose that mode. The tonic
 * is emphasised by the final note and by long durations; the first note varies
 * (tonic, third, fifth) to exercise the different cues.
 *
 * Output (not versioned):
 *   dataset/midi dataset/modal/<tonic>_<mode>_<variant>.mid
 *   dataset/midi dataset/modal/manifest.json
 */
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const OUT = "dataset/midi dataset/modal";

const TONICS = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const TONIC_ASCII = ["C", "Cs", "D", "Eb", "E", "F", "Fs", "G", "Ab", "A", "Bb", "B"];
const TONIC_NAMES = ["C", "C♯", "D", "E♭", "E", "F", "F♯", "G", "A♭", "A", "B♭", "B"];

const MODES = [
  { name: "ionian", intervals: [0, 2, 4, 5, 7, 9, 11] },
  { name: "dorian", intervals: [0, 2, 3, 5, 7, 9, 10] },
  { name: "phrygian", intervals: [0, 1, 3, 5, 7, 8, 10] },
  { name: "lydian", intervals: [0, 2, 4, 6, 7, 9, 11] },
  { name: "mixolydian", intervals: [0, 2, 4, 5, 7, 9, 10] },
  { name: "aeolian", intervals: [0, 2, 3, 5, 7, 8, 10] },
  { name: "locrian", intervals: [0, 1, 3, 5, 6, 8, 10] },
];

// Degree sequences: variant 1 starts on the tonic, 2 on the third, 3 on the fifth.
const SEQUENCES = {
  1: [0, 1, 2, 3, 4, 5, 6, 7, 6, 5, 4, 3, 2, 1, 0],
  2: [2, 4, 7, 4, 2, 0, 1, 2, 3, 4, 5, 6, 7, 6, 5, 4, 3, 2, 1, 0],
  3: [4, 2, 0, 4, 6, 4, 2, 0, 1, 2, 3, 4, 5, 6, 7, 6, 5, 4, 3, 2, 1, 0],
};

// The base is the tonic itself, so it must stay a multiple of 12: a different
// register would transpose the whole melody and invalidate the manifest.
const REGISTER = { 1: 60, 2: 60, 3: 60 };

function durationFor(degree, index, lastIndex) {
  if (index === lastIndex) return 1.5; // cadence on the tonic
  if (degree % 7 === 0) return 1.0; // tonic and octave tonic get long notes
  return 0.5;
}

function bpmFor(tonic, modeIndex, variant) {
  return 96 + ((tonic * 7 + modeIndex * 11 + variant * 13) % 48);
}

function makeMelody(tonic, mode, modeIndex, variant) {
  const sequence = SEQUENCES[variant];
  const base = REGISTER[variant] + tonic;
  const bpm = bpmFor(tonic, modeIndex, variant);
  const notes = [];
  let beat = 0;

  for (let i = 0; i < sequence.length; i++) {
    const degree = sequence[i];
    const octave = Math.floor(degree / 7);
    const midi = base + mode.intervals[degree % 7] + 12 * octave;
    const durBeat = durationFor(degree, i, sequence.length - 1);
    notes.push({ midi, startBeat: beat, durBeat, velocity: 90 });
    beat += durBeat;
    if ((i + 1) % 8 === 0) beat += 0.25; // breath between phrases
  }

  return { bpm, notes };
}

/** Variable-length quantity used by the MIDI file format. */
function vlq(value) {
  const bytes = [value & 0x7f];
  let rest = value >> 7;
  while (rest > 0) {
    bytes.unshift((rest & 0x7f) | 0x80);
    rest >>= 7;
  }
  return bytes;
}

/** Minimal Standard MIDI File, format 0, one track. */
function smf(notes, bpm, name) {
  const division = 480;
  const usPerQuarter = Math.round(60_000_000 / bpm);
  const events = [];

  events.push({
    tick: 0,
    order: 0,
    bytes: [
      0xff, 0x51, 0x03,
      (usPerQuarter >> 16) & 0xff,
      (usPerQuarter >> 8) & 0xff,
      usPerQuarter & 0xff,
    ],
  });
  events.push({ tick: 0, order: 0, bytes: [0xff, 0x58, 0x04, 4, 2, 24, 8] });

  const nameBytes = [...Buffer.from(name, "ascii")];
  events.push({ tick: 0, order: 0, bytes: [0xff, 0x03, nameBytes.length, ...nameBytes] });

  for (const note of notes) {
    const startTick = Math.round(note.startBeat * division);
    const endTick = Math.round((note.startBeat + note.durBeat) * division);
    events.push({ tick: startTick, order: 1, bytes: [0x90, note.midi, note.velocity] });
    events.push({ tick: endTick, order: 0, bytes: [0x80, note.midi, 0] });
  }

  events.sort((a, b) => a.tick - b.tick || a.order - b.order);

  const track = [];
  let previous = 0;
  for (const event of events) {
    track.push(...vlq(event.tick - previous), ...event.bytes);
    previous = event.tick;
  }
  track.push(0x00, 0xff, 0x2f, 0x00);

  const header = [
    0x4d, 0x54, 0x68, 0x64,
    0, 0, 0, 6,
    0, 0,
    0, 1,
    (division >> 8) & 0xff, division & 0xff,
  ];
  const trackHeader = [
    0x4d, 0x54, 0x72, 0x6b,
    (track.length >> 24) & 0xff,
    (track.length >> 16) & 0xff,
    (track.length >> 8) & 0xff,
    track.length & 0xff,
  ];

  return Buffer.from([...header, ...trackHeader, ...track]);
}

mkdirSync(OUT, { recursive: true });

const melodies = [];

for (const tonic of TONICS) {
  for (const [modeIndex, mode] of MODES.entries()) {
    for (const variant of [1, 2]) {
      const { bpm, notes } = makeMelody(tonic, mode, modeIndex, variant);
      const file = `${TONIC_ASCII[tonic]}_${mode.name}_${variant}.mid`;
      writeFileSync(join(OUT, file), smf(notes, bpm, `${TONIC_NAMES[tonic]} ${mode.name}`));
      melodies.push({
        file,
        tonic,
        tonicName: TONIC_NAMES[tonic],
        mode: mode.name,
        variant,
        bpm,
        notes,
      });
    }
  }

  // One extra phrase per tonic, alternating the two tonal modes.
  const mode = tonic % 2 === 0 ? MODES[0] : MODES[5];
  const modeIndex = tonic % 2 === 0 ? 0 : 5;
  const variant = 3;
  const { bpm, notes } = makeMelody(tonic, mode, modeIndex, variant);
  const file = `${TONIC_ASCII[tonic]}_${mode.name}_${variant}.mid`;
  writeFileSync(join(OUT, file), smf(notes, bpm, `${TONIC_NAMES[tonic]} ${mode.name}`));
  melodies.push({
    file,
    tonic,
    tonicName: TONIC_NAMES[tonic],
    mode: mode.name,
    variant,
    bpm,
    notes,
  });
}

writeFileSync(
  join(OUT, "manifest.json"),
  JSON.stringify(
    {
      generatedAt: new Date().toISOString(),
      count: melodies.length,
      modes: MODES.map((m) => m.name),
      melodies,
    },
    null,
    2,
  ),
);

const byMode = new Map();
for (const melody of melodies) byMode.set(melody.mode, (byMode.get(melody.mode) ?? 0) + 1);

console.log(`Wrote ${melodies.length} melodies to ${OUT}`);
console.log("By mode:", Object.fromEntries(byMode));
console.log("By variant:", melodies.reduce((acc, m) => ({ ...acc, [m.variant]: (acc[m.variant] ?? 0) + 1 }), {}));
