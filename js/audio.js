// Tone.js 生成式輕音樂 + 介面音效
import * as Tone from 'tone';

export class Music {
  constructor() {
    this.ready = false;
    this.playing = false;
    this.fft = null;
    this.wave = null;
  }

  async init() {
    if (this.ready) return;
    await Tone.start();

    this.master = new Tone.Volume(-60).toDestination();
    this.fft = new Tone.Analyser('fft', 64);
    this.wave = new Tone.Analyser('waveform', 128);
    this.master.connect(this.fft);
    this.master.connect(this.wave);

    const reverb = new Tone.Reverb({ decay: 7, preDelay: 0.05, wet: 0.5 }).connect(this.master);
    await reverb.ready;
    const delay = new Tone.FeedbackDelay({ delayTime: '8n.', feedback: 0.32, wet: 0.28 }).connect(reverb);
    const chorus = new Tone.Chorus(0.6, 2.5, 0.4).connect(reverb).start();

    // 柔和和弦墊音
    this.pad = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'fatsine', count: 3, spread: 18 },
      envelope: { attack: 1.8, decay: 1.2, sustain: 0.7, release: 3.5 },
    }).connect(chorus);
    this.pad.volume.value = -17;

    // 晶瑩琶音
    this.bell = new Tone.PolySynth(Tone.FMSynth, {
      harmonicity: 3.01,
      modulationIndex: 1.2,
      oscillator: { type: 'sine' },
      envelope: { attack: 0.004, decay: 1.1, sustain: 0, release: 1.4 },
      modulation: { type: 'sine' },
      modulationEnvelope: { attack: 0.002, decay: 0.4, sustain: 0, release: 0.5 },
    }).connect(delay);
    this.bell.volume.value = -19;

    // 溫暖低音
    this.bass = new Tone.MonoSynth({
      oscillator: { type: 'sine' },
      envelope: { attack: 0.4, decay: 0.6, sustain: 0.8, release: 2.2 },
      filterEnvelope: { attack: 0.2, decay: 0.4, sustain: 0.5, baseFrequency: 120, octaves: 1.5 },
    }).connect(reverb);
    this.bass.volume.value = -15;

    // 輕柔沙鈴
    const hpf = new Tone.Filter(7000, 'highpass').connect(reverb);
    this.shaker = new Tone.NoiseSynth({ noise: { type: 'pink' }, envelope: { attack: 0.002, decay: 0.07, sustain: 0 } }).connect(hpf);
    this.shaker.volume.value = -34;

    // 介面音效（不經過殘響，清楚俐落）
    this.ui = new Tone.PolySynth(Tone.Synth, {
      oscillator: { type: 'triangle' },
      envelope: { attack: 0.003, decay: 0.18, sustain: 0, release: 0.25 },
    }).connect(delay);
    this.ui.volume.value = -14;

    const chords = [
      ['C4', 'E4', 'G4', 'B4'],
      ['A3', 'C4', 'E4', 'G4'],
      ['F3', 'A3', 'C4', 'E4'],
      ['G3', 'B3', 'D4', 'A4'],
      ['E3', 'G3', 'B3', 'D4'],
      ['A3', 'C4', 'E4', 'G4'],
      ['D4', 'F4', 'A4', 'C5'],
      ['G3', 'B3', 'D4', 'F4'],
    ];
    const bassNotes = ['C2', 'A1', 'F1', 'G1', 'E2', 'A1', 'D2', 'G1'];
    const scale = ['C5', 'D5', 'E5', 'G5', 'A5', 'C6', 'E6'];
    let bar = 0;

    Tone.Transport.bpm.value = 74;
    new Tone.Loop((time) => {
      const i = bar % chords.length;
      this.pad.triggerAttackRelease(chords[i], '1m', time, 0.5);
      this.bass.triggerAttackRelease(bassNotes[i], '2n.', time, 0.7);
      bar++;
    }, '1m').start(0);

    new Tone.Loop((time) => {
      if (Math.random() < 0.5) {
        const n = scale[Math.floor(Math.random() * scale.length)];
        this.bell.triggerAttackRelease(n, '8n', time, 0.25 + Math.random() * 0.35);
      }
    }, '8n').start('2m');

    new Tone.Loop((time) => {
      if (Math.random() < 0.7) this.shaker.triggerAttackRelease('16n', time, 0.3 + Math.random() * 0.4);
    }, '8n').start('4m');

    this.ready = true;
  }

  async play() {
    await this.init();
    if (Tone.Transport.state !== 'started') Tone.Transport.start('+0.1');
    this.master.volume.cancelScheduledValues(Tone.now());
    this.master.volume.rampTo(-8, 2.5);
    this.playing = true;
  }

  stop() {
    if (!this.ready) return;
    this.master.volume.rampTo(-60, 1.2);
    this.playing = false;
    setTimeout(() => { if (!this.playing) Tone.Transport.pause(); }, 1300);
  }

  async toggle() {
    if (this.playing) this.stop(); else await this.play();
    return this.playing;
  }

  sfx(type) {
    if (!this.ready || !this.playing) return;
    const t = Tone.now();
    try {
      if (type === 'click') this.ui.triggerAttackRelease(['E6', 'B6'], '32n', t, 0.5);
      else if (type === 'hover') this.ui.triggerAttackRelease('A6', '64n', t, 0.15);
      else if (type === 'whoosh') this.bell.triggerAttackRelease(['G5', 'D6'], '16n', t, 0.35);
      else if (type === 'chime') {
        this.ui.triggerAttackRelease('C6', '16n', t, 0.4);
        this.ui.triggerAttackRelease('E6', '16n', t + 0.09, 0.4);
        this.ui.triggerAttackRelease('G6', '16n', t + 0.18, 0.4);
      } else if (type === 'robot') {
        this.ui.triggerAttackRelease('G5', '32n', t, 0.4);
        this.ui.triggerAttackRelease('C6', '32n', t + 0.07, 0.4);
        this.ui.triggerAttackRelease('A5', '32n', t + 0.14, 0.4);
      }
    } catch (e) { /* 忽略同時觸發過多 */ }
  }

  // 取得 0..1 的頻譜陣列
  spectrum() {
    if (!this.fft || !this.playing) return null;
    const v = this.fft.getValue();
    return Array.from(v, (d) => Math.max(0, Math.min(1, (d + 100) / 70)));
  }
  waveform() {
    if (!this.wave || !this.playing) return null;
    return this.wave.getValue();
  }
}
