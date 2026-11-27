import type { LullabyTrack } from '../types';

let alarmAudioCtx: AudioContext | null = null;

export function playAlertChime(severity: 'info' | 'warning' | 'critical' = 'warning') {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!alarmAudioCtx) {
      alarmAudioCtx = new AudioCtx();
    }
    if (alarmAudioCtx.state === 'suspended') {
      void alarmAudioCtx.resume();
    }

    const now = alarmAudioCtx.currentTime;
    const freqs = severity === 'critical' ? [880, 1174.66, 880] : [659.25, 880];

    freqs.forEach((freq, idx) => {
      if (!alarmAudioCtx) return;
      const osc = alarmAudioCtx.createOscillator();
      const gain = alarmAudioCtx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, now + idx * 0.16);

      gain.gain.setValueAtTime(0.001, now + idx * 0.16);
      gain.gain.exponentialRampToValueAtTime(0.24, now + idx * 0.16 + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.001, now + idx * 0.16 + 0.28);

      osc.connect(gain);
      gain.connect(alarmAudioCtx.destination);
      osc.start(now + idx * 0.16);
      osc.stop(now + idx * 0.16 + 0.3);
    });

    if (typeof navigator !== 'undefined' && 'vibrate' in navigator) {
      navigator.vibrate(severity === 'critical' ? [220, 80, 220, 80, 220] : [180, 80, 180]);
    }
  } catch {
    // Ignore autoplay blocks before first user gesture
  }
}

export class LullabySynthesizer {
  private ctx: AudioContext | null = null;
  private sourceNode: AudioBufferSourceNode | null = null;
  private lfoNode: OscillatorNode | null = null;
  private masterGain: GainNode | null = null;
  private currentTrack: LullabyTrack = 'off';

  public setTrack(track: LullabyTrack) {
    if (track === this.currentTrack) return;
    this.stop();
    this.currentTrack = track;
    if (track === 'off') return;

    try {
      const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      this.ctx = new AudioCtx();
      if (this.ctx.state === 'suspended') {
        void this.ctx.resume();
      }

      const bufferSize = this.ctx.sampleRate * 4;
      const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
      const output = buffer.getChannelData(0);

      // Generate warm pink noise buffer
      let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0;
      for (let i = 0; i < bufferSize; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.96900 * b2 + white * 0.1538520;
        b3 = 0.86650 * b3 + white * 0.3104856;
        b4 = 0.55000 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.0168980;
        output[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.04;
        b6 = white * 0.115926;
      }

      const source = this.ctx.createBufferSource();
      source.buffer = buffer;
      source.loop = true;

      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = track === 'rain' ? 1100 : track === 'shush' ? 850 : 620;

      const gain = this.ctx.createGain();
      gain.gain.value = 0.35;

      if (track === 'shush') {
        // Gentle rhythmic shush modulation (~0.45 Hz)
        const lfo = this.ctx.createOscillator();
        const lfoGain = this.ctx.createGain();
        lfo.frequency.value = 0.45;
        lfoGain.gain.value = 0.22;
        lfo.connect(lfoGain);
        lfoGain.connect(gain.gain);
        lfo.start();
        this.lfoNode = lfo;
      }

      source.connect(filter);
      filter.connect(gain);
      gain.connect(this.ctx.destination);
      source.start();

      this.sourceNode = source;
      this.masterGain = gain;
    } catch {
      this.stop();
    }
  }

  public stop() {
    try {
      this.sourceNode?.stop();
      this.lfoNode?.stop();
      this.masterGain?.disconnect();
      void this.ctx?.close();
    } catch {
      // Ignore cleanup errors
    }
    this.sourceNode = null;
    this.lfoNode = null;
    this.masterGain = null;
    this.ctx = null;
    this.currentTrack = 'off';
  }
}
