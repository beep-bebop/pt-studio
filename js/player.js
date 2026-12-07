import { MODULES } from './data.js';
import { state, saveToday } from './store.js';
import { AudioEngine } from './audio.js';
import { buildExerciseSteps } from './compiler.js';

const RING_CIRCUMFERENCE = 590.62;

/**
 * 沉浸式跟练播放器控制器
 * - 抗漂移计时（限制单帧最大 dt，切后台自动暂停保护，防止锁屏后时间暴涨）
 * - Wake Lock 自动续期（visibilitychange 返回后重新申请常亮）
 * - 3-2-1 温和听觉倒数与触觉提示（垫上免盯屏）
 */
export class WorkoutPlayer {
  constructor({ onUpdateAudioUI, onToast, onRender, onAllComplete, onOpenRegression }) {
    this.onUpdateAudioUI = onUpdateAudioUI;
    this.onToast = onToast;
    this.onRender = onRender;
    this.onAllComplete = onAllComplete;
    this.onOpenRegression = onOpenRegression;

    this.active = false;
    this.paused = false;
    this.exerciseIndex = 0;
    this.steps = [];
    this.stepIndex = 0;
    this.remainingMs = 0;
    this.stepTotalMs = 0;
    this.lastTickTime = 0;
    this.lastDisplayedSec = -1;
    this.rafId = null;
    this.wakeLockSentinel = null;

    this._bindVisibilityGuard();
  }

  _bindVisibilityGuard() {
    document.addEventListener('visibilitychange', () => {
      if (!this.active) return;
      if (document.hidden) {
        if (!this.paused) {
          this.setPaused(true, false);
          this._persistSession();
        }
      } else {
        this.requestWakeLock();
      }
    });
  }

  async requestWakeLock() {
    try {
      if ('wakeLock' in navigator && !document.hidden) {
        this.wakeLockSentinel = await navigator.wakeLock.request('screen');
        document.getElementById('wakelock-badge')?.classList.remove('is-hidden');
      }
    } catch (_) {}
  }

  releaseWakeLock() {
    try {
      if (this.wakeLockSentinel) {
        this.wakeLockSentinel.release();
        this.wakeLockSentinel = null;
      }
      document.getElementById('wakelock-badge')?.classList.add('is-hidden');
    } catch (_) {}
  }

  start(exIndex, resumeStepIndex = 0, resumeRemainingMs = null) {
    this.exerciseIndex = Math.max(0, Math.min(exIndex, state.config.exercises.length - 1));
    const ex = state.config.exercises[this.exerciseIndex];
    this.steps = buildExerciseSteps(ex);
    this.stepIndex = Math.max(0, Math.min(resumeStepIndex, this.steps.length - 1));
    this.active = true;
    this.setPaused(false, false);

    const overlay = document.getElementById('player-overlay');
    overlay.classList.remove('is-hidden');
    this.onUpdateAudioUI();
    this.requestWakeLock();

    const mod = MODULES.find((m) => m.id === ex.moduleId);
    document.getElementById('player-module-badge').textContent = mod ? mod.title.split('·')[0].trim() : '';
    document.getElementById('player-ex-name').textContent = ex.name;
    document.getElementById('player-redline').textContent = ex.redline;
    document.getElementById('player-goal').textContent = ex.goal;
    document.getElementById('player-cues').textContent = ex.cues;

    this.loadStep(this.stepIndex, resumeRemainingMs);
    this.lastTickTime = performance.now();
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.loop();
  }

  loadStep(idx, overrideRemainingMs = null) {
    this.stepIndex = idx;
    const step = this.steps[idx];
    this.stepTotalMs = step.duration * 1000;
    this.remainingMs =
      overrideRemainingMs && overrideRemainingMs > 500 && overrideRemainingMs <= this.stepTotalMs
        ? overrideRemainingMs
        : this.stepTotalMs;
    this.lastDisplayedSec = Math.ceil(this.remainingMs / 1000);

    this._persistSession();

    const sideBadge = document.getElementById('player-side-badge');
    if (step.side) {
      const label = step.sideLabel || (step.side === 'left' ? '左侧' : '右侧');
      sideBadge.classList.remove('is-hidden');
      sideBadge.textContent = step.side === 'left' ? `◀ ${label}` : `${label} ▶`;
    } else {
      sideBadge.classList.add('is-hidden');
    }

    document.getElementById('player-progress-text').textContent = `${step.setInfo} · ${step.repInfo}`;
    const pct = ((idx + 1) / this.steps.length) * 100;
    document.getElementById('player-step-bar').style.width = `${pct}%`;

    const phaseLabel = document.getElementById('player-phase-label');
    phaseLabel.textContent = step.label;
    document.getElementById('player-phase-sub').textContent = step.sub;

    const nextStep = this.steps[idx + 1];
    const nextEl = document.getElementById('player-next-preview');
    nextEl.textContent = nextStep ? `接下来：${nextStep.label} (${nextStep.duration}秒)` : '本动作最后一步';

    const overlay = document.getElementById('player-overlay');
    phaseLabel.className = 'player-phase-label';
    if (step.phase === 'rest' || step.phase === 'rep_relax') {
      phaseLabel.classList.add('tone-muted');
      overlay.dataset.phaseTone = 'rest';
    } else if (step.phase === 'inhale' || step.phase === 'exhale') {
      phaseLabel.classList.add('tone-mist');
      overlay.dataset.phaseTone = 'breath';
    } else if (step.phase === 'switch_side') {
      phaseLabel.classList.add('tone-amber');
      overlay.dataset.phaseTone = 'switch';
    } else {
      overlay.dataset.phaseTone = 'work';
    }

    const breathEl = document.getElementById('visual-breath');
    const ringEl = document.getElementById('visual-ring');
    if (step.isBreath) {
      breathEl.classList.remove('is-hidden');
      ringEl.classList.add('is-hidden');
      this._animateBreathOrb(step.phase, this.remainingMs / 1000);
    } else {
      breathEl.classList.add('is-hidden');
      ringEl.classList.remove('is-hidden');
      const circle = document.getElementById('ring-circle');
      circle.style.stroke =
        step.phase === 'rest' || step.phase === 'rep_relax'
          ? 'var(--color-rest-ring)'
          : step.phase === 'switch_side'
            ? 'var(--color-amber)'
            : 'var(--color-sage)';
    }

    const ratio = this.stepTotalMs > 0 ? this.remainingMs / this.stepTotalMs : 1;
    this._updateTimerDisplay(this.lastDisplayedSec, ratio);

    if (step.sound) AudioEngine.playCue(step.sound);
    if (step.phase === 'hold' || step.phase === 'switch_side') AudioEngine.haptic(25);
    if (step.voice) AudioEngine.speak(step.voice);
  }

  _animateBreathOrb(phase, durationSec) {
    const outer = document.getElementById('breath-outer');
    const mid = document.getElementById('breath-mid');
    const inner = document.getElementById('breath-inner');
    const dur = `${Math.max(0.5, durationSec)}s`;

    [outer, mid, inner].forEach((el) => {
      el.style.transitionDuration = dur;
    });

    if (phase === 'inhale') {
      outer.style.transform = 'scale(1.18)';
      mid.style.transform = 'scale(1.14)';
      inner.style.transform = 'scale(1.12)';
      inner.style.backgroundColor = 'var(--color-mist)';
    } else {
      outer.style.transform = 'scale(0.82)';
      mid.style.transform = 'scale(0.85)';
      inner.style.transform = 'scale(0.88)';
      inner.style.backgroundColor = 'var(--color-sage)';
    }
  }

  _updateTimerDisplay(sec, ratio) {
    const step = this.steps[this.stepIndex];
    if (!step) return;
    if (step.isBreath) {
      document.getElementById('breath-timer').textContent = sec;
    } else {
      document.getElementById('ring-timer').textContent = sec;
      const offset = RING_CIRCUMFERENCE * (1 - Math.max(0, Math.min(1, ratio)));
      document.getElementById('ring-circle').style.strokeDashoffset = offset;
    }
  }

  loop() {
    if (!this.active) return;
    const now = performance.now();
    const dt = Math.min(250, Math.max(0, now - this.lastTickTime));
    this.lastTickTime = now;

    if (!this.paused) {
      this.remainingMs -= dt;
      state.today.totalSecToday += dt / 1000;

      const displaySec = Math.max(0, Math.ceil(this.remainingMs / 1000));
      const ratio = this.stepTotalMs > 0 ? this.remainingMs / this.stepTotalMs : 0;
      this._updateTimerDisplay(displaySec, ratio);

      const currentStep = this.steps[this.stepIndex];
      if (
        currentStep &&
        displaySec !== this.lastDisplayedSec &&
        displaySec >= 1 &&
        displaySec <= 3 &&
        this.stepTotalMs >= 5000 &&
        state.config.audio.countdownBeepOn
      ) {
        AudioEngine.playCountdownPip(currentStep.phase, displaySec);
      }
      this.lastDisplayedSec = displaySec;

      if (this.remainingMs <= 0) {
        if (this.stepIndex < this.steps.length - 1) {
          this.loadStep(this.stepIndex + 1);
        } else {
          this.onExerciseComplete();
          return;
        }
      }
    }

    this.rafId = requestAnimationFrame(() => this.loop());
  }

  onExerciseComplete() {
    const ex = state.config.exercises[this.exerciseIndex];
    if (!state.today.completedIds.includes(ex.id)) {
      state.today.completedIds.push(ex.id);
    }
    AudioEngine.playCue('complete');
    AudioEngine.haptic([35, 60, 35]);
    saveToday();

    if (this.exerciseIndex < state.config.exercises.length - 1) {
      AudioEngine.speak(`${ex.name}已完成，即将进入下一个动作`);
      this.onToast(`已完成：${ex.name}`);
      this.start(this.exerciseIndex + 1, 0);
    } else {
      AudioEngine.speak('恭喜您完成今日全部物理治疗训练');
      state.today.activeSession = null;
      saveToday();
      this.close();
      this.onRender();
      this.onAllComplete();
    }
  }

  setPaused(val, resetTick = true) {
    this.paused = val;
    const icon = document.getElementById('play-pause-icon');
    const text = document.getElementById('play-pause-text');
    const btn = document.getElementById('btn-play-pause');
    if (this.paused) {
      icon.textContent = '▶';
      text.textContent = '继续训练';
      btn.classList.add('is-paused');
    } else {
      icon.textContent = '⏸';
      text.textContent = '暂停';
      btn.classList.remove('is-paused');
      if (resetTick) this.lastTickTime = performance.now();
    }
  }

  togglePause() {
    this.setPaused(!this.paused, true);
    if (this.paused) this._persistSession();
  }

  skipStep() {
    if (this.stepIndex < this.steps.length - 1) {
      this.loadStep(this.stepIndex + 1);
    } else {
      this.onExerciseComplete();
    }
  }

  prevExercise() {
    if (this.exerciseIndex > 0) {
      this.start(this.exerciseIndex - 1, 0);
    } else {
      this.onToast('已经是第一个动作');
    }
  }

  nextExercise() {
    if (this.exerciseIndex < state.config.exercises.length - 1) {
      this.start(this.exerciseIndex + 1, 0);
    } else {
      this.onToast('已经是最后一个动作');
    }
  }

  openRegressionGuide() {
    if (!this.active) return;
    this.setPaused(true, false);
    this._persistSession();
    const ex = state.config.exercises[this.exerciseIndex];
    this.onOpenRegression(ex);
  }

  exitSafe() {
    this._persistSession();
    this.close();
    this.onToast('已保存当前断点，随时可无缝继续');
    this.onRender();
  }

  _persistSession() {
    const ex = state.config.exercises[this.exerciseIndex];
    if (!ex) return;
    state.today.activeSession = {
      exerciseId: ex.id,
      exerciseIndex: this.exerciseIndex,
      stepIndex: this.stepIndex,
      remainingMs: Math.max(0, Math.round(this.remainingMs)),
    };
    saveToday();
  }

  close() {
    this.active = false;
    if (this.rafId) cancelAnimationFrame(this.rafId);
    this.rafId = null;
    this.releaseWakeLock();
    AudioEngine.cancelSpeech();
    document.getElementById('player-overlay').classList.add('is-hidden');
  }
}
