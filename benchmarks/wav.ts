import { closeSync, openSync, readFileSync, readSync, statSync } from "node:fs";

export interface DecodedWav {
  /** Mono samples resampled to `TARGET_SAMPLE_RATE` (22050 Hz), in [-1, 1]. */
  samples: Float32Array;
  sourceSampleRate: number;
  durationSeconds: number;
}

const TARGET_SAMPLE_RATE = 22050;

/** Read only the WAV header to get the duration, without loading the audio. */
export function readWavDurationSeconds(filePath: string): number {
  const fd = openSync(filePath, "r");
  try {
    const head = Buffer.alloc(262144);
    const bytesRead = readSync(fd, head, 0, head.length, 0);
    let off = 12;
    let byteRate = 0;
    while (off + 8 <= bytesRead) {
      const id = head.toString("ascii", off, off + 4);
      const size = head.readUInt32LE(off + 4);
      const body = off + 8;
      if (id === "fmt ") {
        byteRate = head.readUInt32LE(body + 8);
      } else if (id === "data") {
        if (byteRate <= 0) break;
        const dataSize = Math.min(size, statSync(filePath).size - body);
        return dataSize / byteRate;
      }
      off = body + size + (size % 2);
    }
  } finally {
    closeSync(fd);
  }
  // Fallback: decode the whole file and use its sample count.
  return decodeWavToMono(filePath).durationSeconds;
}

/**
 * Minimal mono WAV decoder for the benchmark: reads PCM (16/24/32 bit) or
 * 32-bit float WAV files and resamples to 22050 Hz. The browser app uses
 * Web Audio (`decodeToMono`) for this; Node has no AudioContext, so the
 * benchmark provides the equivalent step here.
 */
export function decodeWavToMono(filePath: string): DecodedWav {
  const buf = readFileSync(filePath);
  if (buf.toString("ascii", 0, 4) !== "RIFF" || buf.toString("ascii", 8, 12) !== "WAVE") {
    throw new Error(`Not a RIFF/WAVE file: ${filePath}`);
  }

  let audioFormat = 0;
  let channels = 0;
  let sampleRate = 0;
  let bitsPerSample = 0;
  let dataOffset = -1;
  let dataSize = 0;

  let off = 12;
  while (off + 8 <= buf.length) {
    const id = buf.toString("ascii", off, off + 4);
    const size = buf.readUInt32LE(off + 4);
    const body = off + 8;
    if (id === "fmt ") {
      audioFormat = buf.readUInt16LE(body);
      channels = buf.readUInt16LE(body + 2);
      sampleRate = buf.readUInt32LE(body + 4);
      bitsPerSample = buf.readUInt16LE(body + 14);
    } else if (id === "data") {
      dataOffset = body;
      dataSize = Math.min(size, buf.length - body);
      break;
    }
    off = body + size + (size % 2);
  }

  if (dataOffset < 0 || sampleRate <= 0) {
    throw new Error(`Unsupported WAV layout (missing fmt/data): ${filePath}`);
  }
  if (channels !== 1) {
    throw new Error(`Expected a mono WAV file, got ${channels} channels: ${filePath}`);
  }
  if (audioFormat !== 1 && audioFormat !== 3) {
    throw new Error(`Unsupported WAV format tag ${audioFormat}: ${filePath}`);
  }

  const bytesPerSample = bitsPerSample / 8;
  const frames = Math.floor(dataSize / bytesPerSample);
  const mono = new Float32Array(frames);

  for (let frame = 0; frame < frames; frame++) {
    const p = dataOffset + frame * bytesPerSample;
    if (audioFormat === 3 && bitsPerSample === 32) {
      mono[frame] = buf.readFloatLE(p);
    } else if (bitsPerSample === 16) {
      mono[frame] = buf.readInt16LE(p) / 32768;
    } else if (bitsPerSample === 24) {
      mono[frame] = buf.readIntLE(p, 3) / 8388608;
    } else if (bitsPerSample === 32) {
      mono[frame] = buf.readInt32LE(p) / 2147483648;
    } else {
      throw new Error(`Unsupported WAV bit depth ${bitsPerSample}: ${filePath}`);
    }
  }

  const samples = resampleToTarget(mono, sampleRate, TARGET_SAMPLE_RATE);
  return {
    samples,
    sourceSampleRate: sampleRate,
    durationSeconds: frames / sampleRate,
  };
}

/**
 * Area-averaging resampler. For the common 44100 -> 22050 case it averages
 * each pair of input samples, which also prevents high-frequency aliasing.
 */
export function resampleToTarget(
  input: Float32Array,
  sourceRate: number,
  targetRate = TARGET_SAMPLE_RATE,
): Float32Array {
  if (sourceRate === targetRate) return input;
  const ratio = sourceRate / targetRate;
  const outLength = Math.max(1, Math.round(input.length / ratio));
  const out = new Float32Array(outLength);

  for (let i = 0; i < outLength; i++) {
    const start = i * ratio;
    const end = Math.min(start + ratio, input.length);
    let sum = 0;
    let weight = 0;
    for (let j = Math.floor(start); j < end; j++) {
      const overlap = Math.min(j + 1, end) - Math.max(j, start);
      if (overlap > 0) {
        sum += input[j] * overlap;
        weight += overlap;
      }
    }
    out[i] = weight > 0 ? sum / weight : 0;
  }
  return out;
}
