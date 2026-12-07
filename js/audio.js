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
   * 谐波颂钵提示音（主频 + 温和泛音，避免刺耳蜂鸣）
   */
  playCue(type) {
    if (!state.config.audio.chimeOn) return;
    try {
      this.init();
      const now = this.ctx.currentTime;
      const presets = {
        inhale: { freq: 396, dur: 1.0, vol: 0.13 },
        exhale: { freq: 297, dur: 1.2, vol: 0.13 },
        hold: { freq: 528, dur: 0.9, vol: 0.14 },
        relax: { freq: 330, dur: 0.55, vol: 0.11 },
        rest: { freq: 264, dur: 1.1, vol: 0.13 },
        switch: { freq: 594, dur: 0.75, vol: 0.14 },
        complete: { freq: 528, dur: 1.9, vol: 0.16 },
        pip: { freq: 440, dur: 0.14, vol: 0.06 },
      };
      const cfg = presets[type] || presets.hold;

      // 主音
      const osc1 = this.ctx.createOscillator();
      const g1 = this.ctx.createGain();
      osc1.type = 'sine';
      osc1.frequency.setValueAtTime(cfg.freq, now);
      g1.gain.setValueAtTime(0.001, now);
      g1.gain.exponentialRampToValueAtTime(cfg.vol, now + 0.025);
      g1.gain.exponentialRampToValueAtTime(0.0001, now + cfg.dur);
      osc1.connect(g1);
      g1.connect(this.ctx.destination);
      osc1.start(now);
      osc1.stop(now + cfg.dur + 0.04);

      // 柔和泛音（非倒数滴声）
      if (type !== 'pip') {
        const osc2 = this.ctx.createOscillator();
        const g2 = this.ctx.createGain();
        osc2.type = 'sine';
        osc2.frequency.setValueAtTime(cfg.freq * 1.5, now);
        g2.gain.setValueAtTime(0.001, now);
        g2.gain.exponentialRampToValueAtTime(cfg.vol * 0.28, now + 0.03);
        g2.gain.exponentialRampToValueAtTime(0.0001, now + cfg.dur * 0.7);
        osc2.connect(g2);
        g2.connect(this.ctx.destination);
        osc2.start(now);
        osc2.stop(now + cfg.dur * 0.75);
      }
    } catch (_) {}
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
