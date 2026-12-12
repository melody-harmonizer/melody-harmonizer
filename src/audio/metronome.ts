/** Delay (s) between the call and the first click: gives the microphone time to start. */
export const METRO_LEAD = 0.15;

export interface MetroHandle {
  /** Seconds, from the start of the recording, at which the first downbeat falls after the count-in. */
  countInSeconds: number;
  stop(): void;
}

/** A one-bar count-in, then (optionally) the metronome keeps going while recording. */
export function startMetronome(bpm: number, beatsPerBar: number, continuous: boolean): MetroHandle {
  const ctx = new AudioContext();
  const beat = 60 / bpm;
  const t0 = ctx.currentTime + METRO_LEAD;

  const click = (t: number, accent: boolean) => {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.frequency.value = accent ? 1500 : 1000;
    gain.gain.setValueAtTime(0.4, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    osc.connect(gain).connect(ctx.destination);
    osc.start(t);
    osc.stop(t + 0.06);
  };

  for (let i = 0; i < beatsPerBar; i++) click(t0 + i * beat, i === 0);

  let next = beatsPerBar;
  const timer = continuous
    ? window.setInterval(() => {
        while (t0 + next * beat < ctx.currentTime + 0.2) {
          click(t0 + next * beat, next % beatsPerBar === 0);
          next++;
        }
      }, 25)
    : undefined;

  return {
    countInSeconds: METRO_LEAD + beatsPerBar * beat,
    stop() {
      window.clearInterval(timer);
      window.setTimeout(() => void ctx.close(), 300);
    },
  };
}
