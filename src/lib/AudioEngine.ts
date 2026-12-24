// Web Audio API engine for tlou-echoes
// Drives scroll-coupled lowpass filtering on All Gone, gentle procedural rain,
// silent break into Act II, and unbroken Beyond Desolation across Scene 09 & Coda.

const ALL_GONE_URL = "/audio/01-all-gone.mp3";
const BEYOND_DESOLATION_URL = "/audio/02-beyond-desolation.mp3";

// Measured via ffmpeg silencedetect (-42dB)
const ALL_GONE_START_OFFSET = 1.0;
const BEYOND_DESOLATION_START_OFFSET = 0.9;

const TUNNEL_TARGET_GAIN = 0.52;
const BEYOND_TARGET_GAIN = 0.52;
const MAX_RAIN_GAIN = 0.13;

class EchoAudioEngine {
  private ctx: AudioContext | null = null;
  private masterGain: GainNode | null = null;

  private allGoneBuffer: AudioBuffer | null = null;
  private beyondBuffer: AudioBuffer | null = null;
  private rainBuffer: AudioBuffer | null = null;

  private allGonePromise: Promise<AudioBuffer | null> | null = null;
  private beyondPromise: Promise<AudioBuffer | null> | null = null;

  private allGoneSource: AudioBufferSourceNode | null = null;
  private allGoneFilter: BiquadFilterNode | null = null;
  private allGoneGain: GainNode | null = null;

  private rainSource: AudioBufferSourceNode | null = null;
  private rainGain: GainNode | null = null;

  private beyondSource: AudioBufferSourceNode | null = null;
  private beyondGain: GainNode | null = null;

  private muted = false;
  private tunnelActive = false;
  private beyondActive = false;

  private ensureContext(): AudioContext | null {
    if (typeof window === "undefined") return null;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return null;
      this.ctx = new AudioCtx();
      this.masterGain = this.ctx.createGain();
      this.masterGain.gain.value = this.muted ? 0.0001 : 1.0;
      this.masterGain.connect(this.ctx.destination);
    }
    return this.ctx;
  }

  private async loadBuffer(url: string): Promise<AudioBuffer | null> {
    const ctx = this.ensureContext();
    if (!ctx) return null;
    try {
      const res = await fetch(url);
      if (!res.ok) return null;
      const arr = await res.arrayBuffer();
      return await ctx.decodeAudioData(arr);
    } catch {
      return null;
    }
  }

  private buildRainBuffer(ctx: AudioContext): AudioBuffer {
    const length = ctx.sampleRate * 4;
    const buffer = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const data = buffer.getChannelData(ch);
      // Pink-ish noise for soft organic rain without harsh static
      let b0 = 0;
      let b1 = 0;
      let b2 = 0;
      let b3 = 0;
      let b4 = 0;
      let b5 = 0;
      let b6 = 0;
      for (let i = 0; i < length; i++) {
        const white = Math.random() * 2 - 1;
        b0 = 0.99886 * b0 + white * 0.0555179;
        b1 = 0.99332 * b1 + white * 0.0750759;
        b2 = 0.969 * b2 + white * 0.153852;
        b3 = 0.8665 * b3 + white * 0.3104856;
        b4 = 0.55 * b4 + white * 0.5329522;
        b5 = -0.7616 * b5 - white * 0.016898;
        data[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + white * 0.5362) * 0.045;
        b6 = white * 0.115926;
      }
    }
    return buffer;
  }

  preloadTunnel(): void {
    if (!this.allGonePromise) {
      this.allGonePromise = this.loadBuffer(ALL_GONE_URL).then((buf) => {
        this.allGoneBuffer = buf;
        return buf;
      });
    }
    // Load Beyond Desolation lazily in background without blocking Act I
    window.setTimeout(() => {
      if (!this.beyondPromise) {
        this.beyondPromise = this.loadBuffer(BEYOND_DESOLATION_URL).then(
          (buf) => {
            this.beyondBuffer = buf;
            return buf;
          }
        );
      }
    }, 1200);
  }

  unlockAndStartTunnel(): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;

    // Must run synchronously inside user gesture
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }

    this.stopBeyondDesolation(0.4);
    this.tunnelActive = true;

    const launch = (buf: AudioBuffer | null) => {
      if (!buf || !this.tunnelActive || !this.ctx || !this.masterGain) return;
      this.stopTunnelNodesImmediate();

      const now = this.ctx.currentTime;

      const source = this.ctx.createBufferSource();
      source.buffer = buf;
      source.loop = true;
      source.loopStart = ALL_GONE_START_OFFSET;
      source.loopEnd = buf.duration;

      const lowpass = this.ctx.createBiquadFilter();
      lowpass.type = "lowpass";
      lowpass.frequency.setValueAtTime(15000, now);
      lowpass.Q.setValueAtTime(0.6, now);

      const highshelf = this.ctx.createBiquadFilter();
      highshelf.type = "highshelf";
      highshelf.frequency.setValueAtTime(3200, now);
      highshelf.gain.setValueAtTime(-2.5, now);

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(TUNNEL_TARGET_GAIN, now + 1.2);

      source.connect(lowpass);
      lowpass.connect(highshelf);
      highshelf.connect(gain);
      gain.connect(this.masterGain);

      source.start(now, ALL_GONE_START_OFFSET);
      this.allGoneSource = source;
      this.allGoneFilter = lowpass;
      this.allGoneGain = gain;

      // Soft procedural rain (starts silent, fades in only past plane 04)
      if (!this.rainBuffer) {
        this.rainBuffer = this.buildRainBuffer(this.ctx);
      }
      const rainSrc = this.ctx.createBufferSource();
      rainSrc.buffer = this.rainBuffer;
      rainSrc.loop = true;

      const bandpass = this.ctx.createBiquadFilter();
      bandpass.type = "bandpass";
      bandpass.frequency.setValueAtTime(920, now);
      bandpass.Q.setValueAtTime(0.65, now);

      const rainLP = this.ctx.createBiquadFilter();
      rainLP.type = "lowpass";
      rainLP.frequency.setValueAtTime(2400, now);

      const rainGain = this.ctx.createGain();
      rainGain.gain.setValueAtTime(0.0001, now);

      rainSrc.connect(bandpass);
      bandpass.connect(rainLP);
      rainLP.connect(rainGain);
      rainGain.connect(this.masterGain);

      rainSrc.start(now);
      this.rainSource = rainSrc;
      this.rainGain = rainGain;
    };

    if (this.allGoneBuffer) {
      launch(this.allGoneBuffer);
    } else {
      if (!this.allGonePromise) {
        this.allGonePromise = this.loadBuffer(ALL_GONE_URL).then((buf) => {
          this.allGoneBuffer = buf;
          return buf;
        });
      }
      this.allGonePromise.then(launch);
    }
  }

  private stopTunnelNodesImmediate(): void {
    try {
      this.allGoneSource?.stop();
    } catch {}
    try {
      this.rainSource?.stop();
    } catch {}
    this.allGoneSource?.disconnect();
    this.allGoneFilter?.disconnect();
    this.allGoneGain?.disconnect();
    this.rainSource?.disconnect();
    this.rainGain?.disconnect();
    this.allGoneSource = null;
    this.allGoneFilter = null;
    this.allGoneGain = null;
    this.rainSource = null;
    this.rainGain = null;
  }

  setTunnelDepth(z: number): void {
    if (!this.ctx || !this.tunnelActive) return;
    const now = this.ctx.currentTime;

    // z = -76 -> warm/open (15000Hz, rain 0) — stays completely dry across Planes 01-04
    // z = -108 -> muffled/cold (680Hz, rain soft)
    const raw = (-76 - z) / (108 - 76);
    const t = Math.max(0, Math.min(1, raw));
    const eased = t * t * (3 - 2 * t);

    if (this.allGoneFilter) {
      const freq = 15000 * Math.pow(680 / 15000, eased);
      this.allGoneFilter.frequency.setTargetAtTime(freq, now, 0.14);
    }
    if (this.rainGain) {
      const targetRain = Math.max(0.0001, eased * MAX_RAIN_GAIN);
      this.rainGain.gain.setTargetAtTime(targetRain, now, 0.18);
    }
  }

  cutTunnelToSilence(fadeSeconds = 0.6): void {
    this.tunnelActive = false;
    if (!this.ctx) {
      this.stopTunnelNodesImmediate();
      return;
    }
    const now = this.ctx.currentTime;
    const agGain = this.allGoneGain;
    const rGain = this.rainGain;
    const agSrc = this.allGoneSource;
    const rSrc = this.rainSource;

    if (agGain) {
      agGain.gain.cancelScheduledValues(now);
      agGain.gain.setValueAtTime(Math.max(0.0001, agGain.gain.value), now);
      agGain.gain.exponentialRampToValueAtTime(0.0001, now + fadeSeconds);
    }
    if (rGain) {
      rGain.gain.cancelScheduledValues(now);
      rGain.gain.setValueAtTime(Math.max(0.0001, rGain.gain.value), now);
      rGain.gain.exponentialRampToValueAtTime(0.0001, now + fadeSeconds);
    }

    this.allGoneSource = null;
    this.allGoneFilter = null;
    this.allGoneGain = null;
    this.rainSource = null;
    this.rainGain = null;

    window.setTimeout(() => {
      try {
        agSrc?.stop();
      } catch {}
      try {
        rSrc?.stop();
      } catch {}
      agSrc?.disconnect();
      agGain?.disconnect();
      rSrc?.disconnect();
      rGain?.disconnect();
    }, fadeSeconds * 1000 + 80);
  }

  startBeyondDesolation(fadeSeconds = 3.5): void {
    const ctx = this.ensureContext();
    if (!ctx || !this.masterGain) return;
    if (ctx.state === "suspended") {
      ctx.resume().catch(() => {});
    }
    if (this.beyondActive && this.beyondSource) return;
    this.beyondActive = true;

    const launch = (buf: AudioBuffer | null) => {
      if (!buf || !this.beyondActive || !this.ctx || !this.masterGain) return;
      if (this.beyondSource) return;

      const now = this.ctx.currentTime;
      const src = this.ctx.createBufferSource();
      src.buffer = buf;
      src.loop = true;
      src.loopStart = BEYOND_DESOLATION_START_OFFSET;
      src.loopEnd = buf.duration;

      const gain = this.ctx.createGain();
      gain.gain.setValueAtTime(0.0001, now);
      gain.gain.linearRampToValueAtTime(BEYOND_TARGET_GAIN, now + fadeSeconds);

      src.connect(gain);
      gain.connect(this.masterGain);
      src.start(now, BEYOND_DESOLATION_START_OFFSET);

      this.beyondSource = src;
      this.beyondGain = gain;
    };

    if (this.beyondBuffer) {
      launch(this.beyondBuffer);
    } else {
      if (!this.beyondPromise) {
        this.beyondPromise = this.loadBuffer(BEYOND_DESOLATION_URL).then(
          (buf) => {
            this.beyondBuffer = buf;
            return buf;
          }
        );
      }
      this.beyondPromise.then(launch);
    }
  }

  stopBeyondDesolation(fadeSeconds = 0.6): void {
    this.beyondActive = false;
    const src = this.beyondSource;
    const gain = this.beyondGain;
    this.beyondSource = null;
    this.beyondGain = null;

    if (!this.ctx || !src || !gain) {
      try {
        src?.stop();
      } catch {}
      return;
    }

    const now = this.ctx.currentTime;
    gain.gain.cancelScheduledValues(now);
    gain.gain.setValueAtTime(Math.max(0.0001, gain.gain.value), now);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + fadeSeconds);

    window.setTimeout(() => {
      try {
        src.stop();
      } catch {}
      src.disconnect();
      gain.disconnect();
    }, fadeSeconds * 1000 + 80);
  }

  restartTunnel(): void {
    this.stopBeyondDesolation(0.45);
    this.unlockAndStartTunnel();
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (!this.ctx || !this.masterGain) return;
    const now = this.ctx.currentTime;
    this.masterGain.gain.cancelScheduledValues(now);
    this.masterGain.gain.setTargetAtTime(muted ? 0.0001 : 1.0, now, 0.08);
  }

  isMuted(): boolean {
    return this.muted;
  }
}

export const audioEngine = new EchoAudioEngine();
