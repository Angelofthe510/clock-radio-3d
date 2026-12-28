/**
 * Authentic 1970s AM Clock Radio Web Audio Engine
 * - Built-in AM static, soft crackle, and subtle heterodyne tuning whistle
 * - 6 simulated AM stations work offline; KABL 960 opens a separate live player
 * - Band-limited through a warm mono tabletop speaker filter (320Hz - 3.4kHz)
 * - Classic AC buzzer / radio wake-up alarm
 */

import { clampFrequency } from './amDial.js';

export const AM_STATIONS = [
  { freq: 590, name: 'KTIM Time & Weather', genre: 'tone' },
  { freq: 710, name: 'KGLD Golden 70s', genre: 'rhodes' },
  { freq: 880, name: 'WCBM News & Traffic', genre: 'ticker' },
  { freq: 960, name: 'KABL Radio', genre: 'external', listenUrl: 'https://stationplaylist.com/playstream.asp?mount=listen.aac&port=7104&autoplay=1&title=KABL%20Radio' },
  { freq: 1040, name: 'WJAZ Midnight Lounge', genre: 'jazz' },
  { freq: 1230, name: 'KSPC Space Age Hi-Fi', genre: 'space' },
  { freq: 1460, name: 'KOLD Oldies Organ', genre: 'organ' },
];

export class RadioAudioEngine {
  constructor() {
    this.ctx = null;
    this.masterGain = null;
    this.speakerFilter = null;
    this.staticGain = null;
    this.whistleOsc = null;
    this.whistleGain = null;
    this.stationGain = null;
    this.alarmGain = null;
    this.alarmOsc = null;
    this.alarmLfo = null;

    this.mode = 'OFF'; // 'AUTO' | 'OFF' | 'ON'
    this.freq = 1000;
    this.volume = 0.55;
    this.isAlarming = false;
    this.initialized = false;

    this._seqTimer = null;
    this._step = 0;
    this._currentStation = null;
  }

  ensureStarted() {
    if (this.initialized) {
      if (this.ctx && this.ctx.state === 'suspended') {
        this.ctx.resume().catch(() => {});
      }
      return;
    }

    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return;

    const ctx = new AudioCtx();
    this.ctx = ctx;

    // Master speaker output
    this.masterGain = ctx.createGain();
    this.masterGain.gain.value = 0;

    // Warm 1970s mono clock-radio speaker bandpass
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 260;

    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 3400;
    lp.Q.value = 0.9;

    // Slight gentle peak around 1.1 kHz for vintage midrange presence
    const mid = ctx.createBiquadFilter();
    mid.type = 'peaking';
    mid.frequency.value = 1150;
    mid.gain.value = 3.5;
    mid.Q.value = 1.2;

    this.masterGain.connect(hp);
    hp.connect(mid);
    mid.connect(lp);
    lp.connect(ctx.destination);

    // Continuous AM static / pink-ish radio noise buffer
    const bufferSize = ctx.sampleRate * 2;
    const noiseBuffer = ctx.createBuffer(1, bufferSize, ctx.sampleRate);
    const data = noiseBuffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.997 * b0 + white * 0.029;
      b1 = 0.985 * b1 + white * 0.032;
      b2 = 0.950 * b2 + white * 0.048;
      // Occasional tiny AM pop/crackle
      const crackle = Math.random() > 0.9994 ? (Math.random() - 0.5) * 1.1 : 0;
      data[i] = (b0 + b1 + b2 + white * 0.14) * 0.65 + crackle;
    }

    const noiseSrc = ctx.createBufferSource();
    noiseSrc.buffer = noiseBuffer;
    noiseSrc.loop = true;

    this.staticGain = ctx.createGain();
    this.staticGain.gain.value = 0.08;
    noiseSrc.connect(this.staticGain);
    this.staticGain.connect(this.masterGain);
    noiseSrc.start();

    // Subtle AM heterodyne carrier whistle between/near stations
    this.whistleOsc = ctx.createOscillator();
    this.whistleOsc.type = 'sine';
    this.whistleOsc.frequency.value = 1800;
    this.whistleGain = ctx.createGain();
    this.whistleGain.gain.value = 0;
    this.whistleOsc.connect(this.whistleGain);
    this.whistleGain.connect(this.masterGain);
    this.whistleOsc.start();

    // Station music/broadcast bus
    this.stationGain = ctx.createGain();
    this.stationGain.gain.value = 0.0;
    this.stationGain.connect(this.masterGain);

    // Classic vintage 60Hz-modulated electric buzzer alarm
    this.alarmGain = ctx.createGain();
    this.alarmGain.gain.value = 0;
    this.alarmOsc = ctx.createOscillator();
    this.alarmOsc.type = 'sawtooth';
    this.alarmOsc.frequency.value = 120;

    this.alarmLfo = ctx.createOscillator();
    this.alarmLfo.type = 'square';
    this.alarmLfo.frequency.value = 1.6;
    const lfoGain = ctx.createGain();
    lfoGain.gain.value = 0.45;
    this.alarmLfo.connect(lfoGain);

    const buzzerGate = ctx.createGain();
    buzzerGate.gain.value = 0.45;
    lfoGain.connect(buzzerGate.gain);

    this.alarmOsc.connect(buzzerGate);
    buzzerGate.connect(this.alarmGain);
    this.alarmGain.connect(ctx.destination);
    this.alarmOsc.start();
    this.alarmLfo.start();

    this.initialized = true;
    this._startSequencer();
    this._updateLevels();
  }

  setMode(mode) {
    this.mode = mode;
    if (mode === 'OFF') {
      this.isAlarming = false;
    }
    this._updateLevels();
  }

  setVolume(vol) {
    this.volume = Math.max(0, Math.min(1, vol));
    this._updateLevels();
  }

  setFrequency(freq) {
    this.freq = clampFrequency(freq);
    this._updateLevels();
  }

  setAlarming(active) {
    this.isAlarming = active;
    if (active) this.ensureStarted();
    this._updateLevels();
  }

  getStationInfo(freq = this.freq) {
    let closest = null;
    let bestDist = Infinity;
    for (const s of AM_STATIONS) {
      const d = Math.abs(freq - s.freq);
      if (d < bestDist) {
        bestDist = d;
        closest = s;
      }
    }
    // Reception strength 0..1 within ±38 kHz of station carrier
    const strength = Math.max(0, 1 - bestDist / 38);
    return { station: strength > 0.08 ? closest : null, closest, dist: bestDist, strength };
  }

  playClickSound(pitch = 900) {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(pitch, now);
    osc.frequency.exponentialRampToValueAtTime(pitch * 0.25, now + 0.035);
    g.gain.setValueAtTime(0.08, now);
    g.gain.exponentialRampToValueAtTime(0.0001, now + 0.04);
    osc.connect(g);
    g.connect(this.ctx.destination);
    osc.start(now);
    osc.stop(now + 0.045);
  }

  _updateLevels() {
    if (!this.initialized || !this.ctx) return;
    const now = this.ctx.currentTime;
    const radioAudible = this.mode === 'ON' || (this.isAlarming && this.mode === 'AUTO');
    const info = this.getStationInfo();
    this._currentStation = info.station;

    // This preset opens the station's own player. Do not synthesize or mix a programme at 960.
    const externalTuned = Boolean(info.station?.listenUrl && info.strength > 0.35);
    const targetMaster = radioAudible && !externalTuned ? this.volume * 0.65 : 0;
    this.masterGain.gain.setTargetAtTime(targetMaster, now, 0.06);

    // Static lowers cleanly as you lock onto a station carrier
    const staticAmt = 0.22 * (1 - info.strength * 0.88) + 0.015;
    this.staticGain.gain.setTargetAtTime(staticAmt, now, 0.05);

    // Classic AM heterodyne beat whistle peaking just off-center (±8..±28 kHz)
    const whistleAmt = info.dist > 5 && info.dist < 36
      ? Math.sin(((info.dist - 5) / 31) * Math.PI) * 0.035
      : 0;
    this.whistleOsc.frequency.setTargetAtTime(140 + info.dist * 110, now, 0.04);
    this.whistleGain.gain.setTargetAtTime(whistleAmt, now, 0.04);

    // Station program level
    const stationAmt = info.station?.listenUrl ? 0 : info.strength * info.strength * 0.85;
    this.stationGain.gain.setTargetAtTime(stationAmt, now, 0.06);

    // A live-player preset cannot wake the user from this tab; keep the buzzer fallback.
    const buzzerOn = this.isAlarming && (this.mode !== 'AUTO' || Boolean(info.station?.listenUrl));
    this.alarmGain.gain.setTargetAtTime(buzzerOn ? 0.14 : 0, now, 0.04);
  }

  _playNote(freq, dur, { type = 'sine', gain = 0.16, attack = 0.02, detune = 0 } = {}) {
    if (!this.ctx || !this.stationGain) return;
    const now = this.ctx.currentTime;
    const osc = this.ctx.createOscillator();
    const g = this.ctx.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    osc.detune.value = detune;
    g.gain.setValueAtTime(0.0001, now);
    g.gain.linearRampToValueAtTime(gain, now + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(g);
    g.connect(this.stationGain);
    osc.start(now);
    osc.stop(now + dur + 0.04);
  }

  _startSequencer() {
    if (this._seqTimer) return;
    const midi = (n) => 440 * Math.pow(2, (n - 69) / 12);

    this._seqTimer = window.setInterval(() => {
      if (!this.ctx || this.ctx.state !== 'running') return;
      const radioAudible = this.mode === 'ON' || (this.isAlarming && this.mode === 'AUTO');
      if (!radioAudible || !this._currentStation) return;

      const s = this._step++;
      const g = this._currentStation.genre;

      if (g === 'rhodes') {
        // Warm 70s soft-rock / electric piano chord groove
        const chords = [
          [53, 57, 60, 64], // Fmaj7
          [52, 55, 59, 62], // Em7
          [50, 53, 57, 60], // Dm7
          [48, 52, 55, 59], // Cmaj7
        ];
        if (s % 4 === 0) {
          const ch = chords[Math.floor(s / 4) % chords.length];
          ch.forEach((n, i) => this._playNote(midi(n), 1.45, { type: 'triangle', gain: 0.08, attack: 0.03 + i * 0.015 }));
        }
        const bass = [41, 41, 40, 40, 38, 38, 36, 36];
        if (s % 2 === 0) {
          this._playNote(midi(bass[Math.floor(s / 2) % bass.length]), 0.55, { type: 'sine', gain: 0.14 });
        }
      } else if (g === 'jazz') {
        // Walking bass + mellow late-night chords
        const walk = [38, 41, 43, 45, 43, 41, 40, 36];
        this._playNote(midi(walk[s % walk.length]), 0.38, { type: 'triangle', gain: 0.15, attack: 0.015 });
        const jazzChords = [
          [60, 64, 65, 69],
          [59, 62, 65, 67],
          [57, 60, 64, 67],
          [58, 62, 64, 69],
        ];
        if (s % 4 === 0 || s % 8 === 6) {
          jazzChords[Math.floor(s / 4) % jazzChords.length].forEach((n) =>
            this._playNote(midi(n), 0.72, { type: 'sine', gain: 0.055, attack: 0.04 })
          );
        }
      } else if (g === 'space') {
        // Early 70s space-age analog arpeggio
        const arp = [60, 64, 67, 71, 72, 71, 67, 64, 57, 60, 64, 69, 72, 69, 64, 60];
        this._playNote(midi(arp[s % arp.length]), 0.34, { type: 'triangle', gain: 0.09, attack: 0.02, detune: 4 });
        if (s % 8 === 0) {
          this._playNote(midi(48), 2.2, { type: 'sine', gain: 0.11, attack: 0.18 });
        }
      } else if (g === 'organ') {
        // Vintage home organ swells
        const prog = [
          [55, 59, 62],
          [52, 55, 59],
          [48, 52, 55],
          [50, 54, 57],
        ];
        if (s % 4 === 0) {
          prog[Math.floor(s / 4) % prog.length].forEach((n) => {
            this._playNote(midi(n), 1.5, { type: 'sine', gain: 0.09, attack: 0.09 });
            this._playNote(midi(n + 12), 1.35, { type: 'triangle', gain: 0.035, attack: 0.12 });
          });
        }
      } else if (g === 'tone') {
        // Vintage NOAA/time-signal station pips + steady calm hum
        if (s % 4 === 0) {
          this._playNote(1000, 0.12, { type: 'sine', gain: 0.12, attack: 0.005 });
        }
        if (s % 16 === 0) {
          this._playNote(1000, 0.52, { type: 'sine', gain: 0.16, attack: 0.005 });
        }
        if (s % 8 === 0) {
          this._playNote(440, 1.8, { type: 'sine', gain: 0.04, attack: 0.15 });
        }
      } else if (g === 'ticker') {
        // Vintage AM newsroom teleprinter clicks + mellow bed
        const pattern = [1, 0, 1, 1, 0, 1, 0, 1];
        if (pattern[s % pattern.length]) {
          this._playNote(1650 + (s % 3) * 180, 0.03, { type: 'square', gain: 0.03, attack: 0.002 });
        }
        if (s % 8 === 0) {
          this._playNote(midi(50), 1.6, { type: 'triangle', gain: 0.05, attack: 0.25 });
          this._playNote(midi(57), 1.6, { type: 'sine', gain: 0.045, attack: 0.25 });
        }
      }
    }, 340);
  }
}
