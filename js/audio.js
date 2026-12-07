import { state, saveConfig } from './store.js';

/**
 * Web Audio API 正念冥想音景 + 谐波颂钵提示音 + 语音与触觉引导引擎
 * 零外部音频文件依赖，支持离线 PWA 运行。
 */
export const AudioEngine = {
  ctx: null,
  ambientGain: null,
  ambientNodes: [],
  isPlayingAmbient: false,

  init() {
    if (!this.ctx) {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AudioCtx();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  },

  startAmbient(soundscape = state.config.audio.soundscape) {
    this.init();
    if (this.isPlayingAmbient) {
      this.stopAmbient(true);
    }

    const now = this.ctx.currentTime;
    const master = this.ctx.createGain();
    const targetGain = Math.max(0.01, state.config.audio.ambientVolume * 0.45);
    master.gain.setValueAtTime(0.001, now);
    master.gain.exponentialRampToValueAtTime(targetGain, now + 1.8);
    master.connect(this.ctx.destination);
    this.ambientGain = master;

    const nodes = [master];

    if (soundscape === 'bowl') {
      const filter = this.ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.setValueAtTime(420, now);
      filter.connect(master);
      nodes.push(filter);

      // 五声音阶温暖和弦 (C3, G3, D4, E4)
      const freqs = [130.81, 196.0, 293.66, 329.63];
      freqs.forEach((f, i) => {
        const osc = this.ctx.createOscillator();
        const oscGain = this.ctx.createGain();
        osc.type = i % 2 === 0 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(f, now);

        const lfo = this.ctx.createOscillator();
        const lfoGain = this.ctx.createGain();
        lfo.frequency.setValueAtTime(0.07 + i * 0.022, now);
        lfoGain.gain.setValueAtTime(0.045, now);
        lfo.connect(lfoGain);
        lfoGain.connect(oscGain.gain);

        oscGain.gain.setValueAtTime(0.11 - i * 0.015, now);
        osc.connect(oscGain);
        oscGain.connect(filter);

        osc.start(now);
        lfo.start(now);
        nodes.push(osc, oscGain, lfo, lfoGain);
      });
    }

    if (soundscape === 'ocean' || soundscape === 'bowl') {
      const noiseNodes = this._createFilteredNoise(now, soundscape === 'ocean' ? 280 : 320, soundscape === 'ocean' ? 0.36 : 0.14, true);
      noiseNodes.out.connect(master);
      nodes.push(...noiseNodes.all);
    } else if (soundscape === 'rain') {
      const rainNodes = this._createFilteredNoise(now, 880, 0.22, false);
      rainNodes.out.connect(master);
      nodes.push(...rainNodes.all);
    }

    this.ambientNodes = nodes;
    this.isPlayingAmbient = true;
    state.config.audio.ambientOn = true;
  },

  _createFilteredNoise(now, centerFreq, level, waveModulation) {
    const bufferSize = this.ctx.sampleRate * 3;
    const buffer = this.ctx.createBuffer(1, bufferSize, this.ctx.sampleRate);
    const output = buffer.getChannelData(0);
    let b0 = 0, b1 = 0, b2 = 0;
    for (let i = 0; i < bufferSize; i++) {
      const white = Math.random() * 2 - 1;
      b0 = 0.99765 * b0 + white * 0.099046;
      b1 = 0.963 * b1 + white * 0.2965164;
      b2 = 0.57 * b2 + white * 1.0526913;
      output[i] = (b0 + b1 + b2 + white * 0.1848) * 0.045;
    }

    const noise = this.ctx.createBufferSource();
    noise.buffer = buffer;
    noise.loop = true;

    const filter = this.ctx.createBiquadFilter();
    filter.type = waveModulation ? 'bandpass' : 'lowpass';
    filter.frequency.setValueAtTime(centerFreq, now);
    if (waveModulation) filter.Q.setValueAtTime(0.75, now);

    const gain = this.ctx.createGain();
    gain.gain.setValueAtTime(level, now);

    const all = [noise, filter, gain];
    if (waveModulation) {
      const lfo = this.ctx.createOscillator();
      const lfoGain = this.ctx.createGain();
      lfo.frequency.setValueAtTime(0.1, now); // 约 10 秒一次海浪起伏
      lfoGain.gain.setValueAtTime(level * 0.45, now);
      lfo.connect(lfoGain);
      lfoGain.connect(gain.gain);
      lfo.start(now);
      all.push(lfo, lfoGain);
    }

    noise.connect(filter);
    filter.connect(gain);
    noise.start(now);

    return { out: gain, all };
  },

  stopAmbient(immediate = false) {
    if (!this.isPlayingAmbient || !this.ctx) return;
    const now = this.ctx.currentTime;
    const nodesToStop = this.ambientNodes;

    if (this.ambientGain && !immediate) {
      this.ambientGain.gain.cancelScheduledValues(now);
      this.ambientGain.gain.setValueAtTime(Math.max(0.001, this.ambientGain.gain.value), now);
      this.ambientGain.gain.exponentialRampToValueAtTime(0.0001, now + 0.7);
    }

    const delay = immediate ? 0 : 750;
    setTimeout(() => {
      nodesToStop.forEach((n) => {
        try {
          if (n.stop) n.stop();
          if (n.disconnect) n.disconnect();
        } catch (_) {}
      });
    }, delay);

    this.ambientNodes = [];
    this.isPlayingAmbient = false;
    state.config.audio.ambientOn = false;
  },

  setVolume(val) {
    state.config.audio.ambientVolume = val;
    saveConfig();
    if (this.ambientGain && this.ctx && this.isPlayingAmbient) {
      this.ambientGain.gain.setTargetAtTime(Math.max(0.005, val * 0.45), this.ctx.currentTime, 0.1);
    }
  },

  setSoundscape(id) {
    state.config.audio.soundscape = id;
    saveConfig();
    if (this.isPlayingAmbient) {
      this.startAmbient(id);
    }
  },

  /**
   * 区分不同阶段的谐波颂钵提示音与音乐动机（免盯屏即可听声辨阶段）
   * - hold: 上行双音（开始发力保持）
   * - relax: 下行双音（次间放松回气）
   * - rest: 深沉下行三音（组间彻底休息）
   * - switch: 清脆高音双响（准备换边/换腿）
   * - complete: 温暖大三和弦琶音（动作完成）
   * - inhale / exhale: 柔和呼吸钵音
   */
  playCue(type) {
    if (!state.config.audio.chimeOn) return;
    try {
      this.init();
      const now = this.ctx.currentTime;

      const motifs = {
        inhale: [{ freq: 396, delay: 0, dur: 1.0, vol: 0.12, harmonic: true }],
        exhale: [{ freq: 297, delay: 0, dur: 1.25, vol: 0.12, harmonic: true }],
        hold: [
          { freq: 396, delay: 0, dur: 0.35, vol: 0.12, harmonic: true },
          { freq: 528, delay: 0.13, dur: 0.85, vol: 0.15, harmonic: true },
        ],
        relax: [
          { freq: 440, delay: 0, dur: 0.32, vol: 0.11, harmonic: false },
          { freq: 330, delay: 0.14, dur: 0.55, vol: 0.11, harmonic: true },
        ],
        rest: [
          { freq: 396, delay: 0, dur: 0.35, vol: 0.11, harmonic: false },
          { freq: 330, delay: 0.16, dur: 0.4, vol: 0.11, harmonic: false },
          { freq: 264, delay: 0.32, dur: 1.1, vol: 0.14, harmonic: true },
        ],
        switch: [
          { freq: 528, delay: 0, dur: 0.25, vol: 0.13, harmonic: false },
          { freq: 660, delay: 0.15, dur: 0.65, vol: 0.14, harmonic: true },
        ],
        complete: [
          { freq: 396, delay: 0, dur: 0.5, vol: 0.12, harmonic: false },
          { freq: 495, delay: 0.14, dur: 0.6, vol: 0.13, harmonic: false },
          { freq: 594, delay: 0.28, dur: 0.7, vol: 0.14, harmonic: false },
          { freq: 792, delay: 0.42, dur: 1.4, vol: 0.15, harmonic: true },
        ],
      };

      const notes = motifs[type] || motifs.hold;
      notes.forEach((n) => this._playTone(now + n.delay, n.freq, n.dur, n.vol, n.harmonic));
    } catch (_) {}
  },

  /**
   * 阶段结束前 3-2-1 倒数音（按阶段类型区分音高走向，免盯屏即可分辨）
   * - 发力保持即将结束 (hold / move_hold): 下行音阶 528 -> 440 -> 396Hz，暗示即将放松
   * - 休息/准备/换边即将结束 (rest / prep / switch_side): 上行音阶 330 -> 396 -> 495Hz，暗示准备发力
   * - 呼吸阶段 (inhale / exhale): 不插播滴声，保持正念呼吸沉浸感
   */
  playCountdownPip(phase, secLeft) {
    if (!state.config.audio.chimeOn) return;
    if (phase === 'inhale' || phase === 'exhale') return;
    try {
      this.init();
      const now = this.ctx.currentTime;
      const isWorkEnding = phase === 'hold' || phase === 'move_hold';
      const workScale = { 3: 528, 2: 440, 1: 396 };
      const readyScale = { 3: 330, 2: 396, 1: 495 };
      const freq = isWorkEnding ? workScale[secLeft] : readyScale[secLeft];
      if (!freq) return;
      this._playTone(now, freq, secLeft === 1 ? 0.24 : 0.14, secLeft === 1 ? 0.095 : 0.065, false);
    } catch (_) {}
  },

  _playTone(startTime, freq, dur, vol, withHarmonic) {
    const osc1 = this.ctx.createOscillator();
    const g1 = this.ctx.createGain();
    osc1.type = 'sine';
    osc1.frequency.setValueAtTime(freq, startTime);
    g1.gain.setValueAtTime(0.001, startTime);
    g1.gain.exponentialRampToValueAtTime(vol, startTime + 0.02);
    g1.gain.exponentialRampToValueAtTime(0.0001, startTime + dur);
    osc1.connect(g1);
    g1.connect(this.ctx.destination);
    osc1.start(startTime);
    osc1.stop(startTime + dur + 0.03);

    if (withHarmonic) {
      const osc2 = this.ctx.createOscillator();
      const g2 = this.ctx.createGain();
      osc2.type = 'sine';
      osc2.frequency.setValueAtTime(freq * 1.5, startTime);
      g2.gain.setValueAtTime(0.001, startTime);
      g2.gain.exponentialRampToValueAtTime(vol * 0.26, startTime + 0.025);
      g2.gain.exponentialRampToValueAtTime(0.0001, startTime + dur * 0.7);
      osc2.connect(g2);
      g2.connect(this.ctx.destination);
      osc2.start(startTime);
      osc2.stop(startTime + dur * 0.75);
    }
  },

  haptic(pattern = 25) {
    if (!state.config.audio.hapticOn) return;
    try {
      if (navigator.vibrate) navigator.vibrate(pattern);
    } catch (_) {}
  },

  speak(text) {
    if (!state.config.audio.voiceOn || !('speechSynthesis' in window) || !text) return;
    try {
      window.speechSynthesis.cancel();
      const u = new SpeechSynthesisUtterance(text);
      u.lang = 'zh-CN';
      u.rate = 0.95;
      u.pitch = 1.0;
      u.volume = 0.85;
      window.speechSynthesis.speak(u);
    } catch (_) {}
  },

  cancelSpeech() {
    try {
      if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    } catch (_) {}
  },
};
