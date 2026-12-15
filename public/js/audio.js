/**
 * Procedural sound effects using the Web Audio API — no audio files to load,
 * works on desktop and mobile. AudioContext is created/resumed only after a
 * user gesture, which satisfies browser autoplay restrictions.
 */
export class SoundBoard {
  constructor() {
    this.enabled = localStorage.getItem('ip-sound') !== 'off';
    this.ctx = null;
    this.master = null;
  }

  unlock() {
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return false;
    if (!this.ctx) {
      try {
        this.ctx = new AudioCtx();
        this.master = this.ctx.createGain();
        this.master.gain.value = 0.5;
        this.master.connect(this.ctx.destination);
      } catch {
        return false;
      }
    }
    if (this.ctx.state === 'suspended') this.ctx.resume().catch(() => {});
    return true;
  }

  setEnabled(on) {
    this.enabled = Boolean(on);
    localStorage.setItem('ip-sound', this.enabled ? 'on' : 'off');
    if (this.enabled) this.unlock();
  }

  toggle() {
    this.setEnabled(!this.enabled);
    return this.enabled;
  }

  tone(freq, { to = freq, dur = 0.16, type = 'sine', gain = 0.2, delay = 0, attack = 0.01 } = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const osc = this.ctx.createOscillator();
    const amp = this.ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(Math.max(20, freq), t);
    if (to !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(Math.max(0.0002, gain), t + Math.min(attack, dur / 2));
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    osc.connect(amp);
    amp.connect(this.master);
    osc.start(t);
    osc.stop(t + dur + 0.03);
  }

  noise({ dur = 0.25, gain = 0.12, delay = 0, cutoff = 1400, type = 'lowpass' } = {}) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + delay;
    const length = Math.floor(this.ctx.sampleRate * dur);
    const buffer = this.ctx.createBuffer(1, length, this.ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i += 1) data[i] = Math.random() * 2 - 1;
    const source = this.ctx.createBufferSource();
    source.buffer = buffer;
    const filter = this.ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.value = cutoff;
    const amp = this.ctx.createGain();
    amp.gain.setValueAtTime(gain, t);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    source.connect(filter);
    filter.connect(amp);
    amp.connect(this.master);
    source.start(t);
    source.stop(t + dur);
  }

  play(name) {
    if (!this.enabled) return;
    if (!this.unlock()) return;

    switch (name) {
      case 'click':
        this.tone(660, { to: 880, dur: 0.07, type: 'triangle', gain: 0.14 });
        break;
      case 'join':
        this.tone(523, { dur: 0.12, type: 'triangle', gain: 0.13 });
        this.tone(659, { dur: 0.12, type: 'triangle', gain: 0.13, delay: 0.09 });
        this.tone(784, { dur: 0.18, type: 'triangle', gain: 0.15, delay: 0.18 });
        break;
      case 'leave':
        this.tone(420, { to: 220, dur: 0.24, type: 'sine', gain: 0.12 });
        break;
      case 'start':
        this.noise({ dur: 0.35, gain: 0.07, cutoff: 2200, type: 'highpass' });
        [392, 523, 659, 784].forEach((f, i) => this.tone(f, { dur: 0.26, type: 'triangle', gain: 0.12, delay: i * 0.07 }));
        break;
      case 'reveal':
        this.noise({ dur: 0.4, gain: 0.1, cutoff: 1800, type: 'bandpass' });
        this.tone(392, { to: 784, dur: 0.5, type: 'sine', gain: 0.17 });
        this.tone(587, { dur: 0.5, type: 'triangle', gain: 0.1, delay: 0.16 });
        break;
      case 'impostor':
        this.tone(120, { to: 62, dur: 0.75, type: 'sawtooth', gain: 0.16 });
        this.tone(196, { to: 98, dur: 0.6, type: 'square', gain: 0.07, delay: 0.08 });
        this.noise({ dur: 0.5, gain: 0.12, cutoff: 500 });
        break;
      case 'vote':
        this.tone(880, { to: 1180, dur: 0.08, type: 'square', gain: 0.11 });
        this.tone(1320, { dur: 0.06, type: 'sine', gain: 0.07, delay: 0.07 });
        break;
      case 'elimination':
        this.tone(720, { to: 110, dur: 0.6, type: 'sawtooth', gain: 0.16 });
        this.noise({ dur: 0.45, gain: 0.13, cutoff: 900, delay: 0.06 });
        break;
      case 'victory':
        [523, 659, 784, 1046, 1318].forEach((f, i) => {
          this.tone(f, { dur: 0.45, type: 'triangle', gain: 0.15, delay: i * 0.11 });
          this.tone(f / 2, { dur: 0.5, type: 'sine', gain: 0.07, delay: i * 0.11 });
        });
        break;
      case 'defeat':
        [440, 392, 330, 262].forEach((f, i) => this.tone(f, { to: f * 0.92, dur: 0.42, type: 'sawtooth', gain: 0.12, delay: i * 0.16 }));
        break;
      case 'chat':
        this.tone(1046, { dur: 0.07, type: 'sine', gain: 0.09 });
        this.tone(1318, { dur: 0.09, type: 'sine', gain: 0.08, delay: 0.07 });
        break;
      case 'error':
        this.tone(180, { to: 130, dur: 0.2, type: 'square', gain: 0.09 });
        break;
      default:
        break;
    }
  }
}
