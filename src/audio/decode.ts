/** Basic Pitch accetta solo audio a 22050 Hz, mono. */
export const TARGET_SAMPLE_RATE = 22050;

/** Decodifica (con ricampionamento automatico) e porta a un solo canale. */
export async function decodeToMono(data: ArrayBuffer): Promise<AudioBuffer> {
  const ctx = new AudioContext({ sampleRate: TARGET_SAMPLE_RATE });
  try {
    const decoded = await ctx.decodeAudioData(data);
    if (decoded.numberOfChannels === 1) return decoded;

    const mono = ctx.createBuffer(1, decoded.length, decoded.sampleRate);
    const out = mono.getChannelData(0);
    for (let c = 0; c < decoded.numberOfChannels; c++) {
      const ch = decoded.getChannelData(c);
      for (let i = 0; i < out.length; i++) out[i] += ch[i] / decoded.numberOfChannels;
    }
    return mono;
  } finally {
    void ctx.close();
  }
}
