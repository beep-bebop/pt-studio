import {
  state,
  loadState,
  ensureDailyReset,
  formatDisplayDate,
  getTodayDateStr,
  saveConfig,
  saveToday,
  saveHistory,
  resetTodayState,
  resetConfigDefaults,
  exportBackupJSON,
  importBackupJSON,
} from './store.js';
import { AudioEngine } from './audio.js';
import { WorkoutPlayer } from './player.js';
import {
  renderTodayView,
  renderHistoryView,
  renderSettingsView,
  renderFeedbackModalHtml,
  renderRegressionModalHtml,
} from './views.js';

let toastTimer = null;
let feedbackDraft = { rating: 5, tags: [] };

function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-visible'), 2200);
}

function openModal(html) {
  document.getElementById('modal-content').innerHTML = html;
  document.getElementById('modal-backdrop').classList.remove('is-hidden');
}

function closeModal() {
  document.getElementById('modal-backdrop').classList.add('is-hidden');
}

function updateAudioUI() {
  const btn = document.getElementById('btn-toggle-music');
  const label = document.getElementById('music-label');
  const pMusic = document.getElementById('player-music-btn');
  const pVoice = document.getElementById('player-voice-btn');

  if (AudioEngine.isPlayingAmbient) {
    btn.classList.add('is-playing');
    label.textContent = '播放中';
    pMusic?.classList.add('is-active');
  } else {
    btn.classList.remove('is-playing');
    label.textContent = '冥想音';
    pMusic?.classList.remove('is-active');
  }

  if (pVoice) {
    pVoice.classList.toggle('is-active', state.config.audio.voiceOn);
    pVoice.classList.toggle('is-muted', !state.config.audio.voiceOn);
  }
}

function render() {
  document.getElementById('header-date').textContent = formatDisplayDate();
  const container = document.getElementById('main-content');
  if (state.currentTab === 'today') container.innerHTML = renderTodayView();
  else if (state.currentTab === 'history') container.innerHTML = renderHistoryView();
  else if (state.currentTab === 'settings') container.innerHTML = renderSettingsView();
}

function switchTab(tab) {
  state.currentTab = tab;
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.tab === tab);
  });
  render();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

function openFeedback(isAllComplete = false) {
  const defaultTags = state.today.discomfortFlags?.length ? ['触发降阶'] : [];
  feedbackDraft = { rating: 5, tags: [...defaultTags] };
  openModal(renderFeedbackModalHtml(isAllComplete, feedbackDraft.tags, feedbackDraft.rating));
}

const player = new WorkoutPlayer({
  onUpdateAudioUI: updateAudioUI,
  onToast: showToast,
  onRender: render,
  onAllComplete: () => openFeedback(true),
  onOpenRegression: (ex) => openModal(renderRegressionModalHtml(ex)),
});

/* ==========================================================================
   统一事件委托（无全局 onclick 污染）
   ========================================================================== */
document.addEventListener('click', (e) => {
  const target = e.target.closest('[data-action]');
  if (!target) {
    if (e.target.id === 'modal-backdrop') closeModal();
    return;
  }

  const action = target.dataset.action;

  switch (action) {
    case 'switch-tab':
      switchTab(target.dataset.tab);
      break;

    case 'toggle-music':
      if (AudioEngine.isPlayingAmbient) {
        AudioEngine.stopAmbient();
        showToast('已关闭正念冥想音乐');
      } else {
        AudioEngine.startAmbient();
        showToast('已开启正念冥想音乐');
      }
      updateAudioUI();
      break;

    case 'toggle-voice':
      state.config.audio.voiceOn = !state.config.audio.voiceOn;
      saveConfig();
      updateAudioUI();
      showToast(state.config.audio.voiceOn ? '已开启语音引导' : '已关闭语音引导');
      break;

    case 'start-exercise':
      player.start(parseInt(target.dataset.index, 10), 0);
      break;

    case 'resume-session': {
      const s = state.today.activeSession;
      if (s) player.start(s.exerciseIndex, s.stepIndex, s.remainingMs);
      break;
    }

    case 'start-next': {
      const nextIdx = state.config.exercises.findIndex(
        (ex) => !state.today.completedIds.includes(ex.id)
      );
      player.start(nextIdx >= 0 ? nextIdx : 0, 0);
      break;
    }

    case 'toggle-done': {
      const id = target.dataset.id;
      const idx = state.today.completedIds.indexOf(id);
      if (idx >= 0) state.today.completedIds.splice(idx, 1);
      else state.today.completedIds.push(id);
      saveToday();
      render();
      break;
    }

    case 'player-exit':
      player.exitSafe();
      break;

    case 'player-toggle-pause':
      player.togglePause();
      break;

    case 'player-skip':
      player.skipStep();
      break;

    case 'player-prev':
      player.prevExercise();
      break;

    case 'player-next':
      player.nextExercise();
      break;

    case 'player-regression':
      player.openRegressionGuide();
      break;

    case 'resume-after-regression':
      closeModal();
      player.setPaused(false, true);
      break;

    case 'flag-discomfort-skip': {
      const id = target.dataset.id;
      const name = target.dataset.name;
      if (!state.today.discomfortFlags.some((f) => f.exerciseId === id)) {
        state.today.discomfortFlags.push({ exerciseId: id, name, time: new Date().toISOString() });
        saveToday();
      }
      closeModal();
      showToast('已标记不适提示，跳过本动作');
      if (player.exerciseIndex < state.config.exercises.length - 1) {
        player.start(player.exerciseIndex + 1, 0);
      } else {
        player.exitSafe();
      }
      break;
    }

    case 'open-feedback':
      openFeedback(false);
      break;

    case 'set-rating': {
      const n = parseInt(target.dataset.star, 10);
      feedbackDraft.rating = n;
      document.querySelectorAll('#star-group button').forEach((btn) => {
        const star = parseInt(btn.dataset.star, 10);
        btn.style.color = star <= n ? '#E5A024' : 'var(--color-oat-dark)';
      });
      break;
    }

    case 'toggle-feedback-tag': {
      const tag = target.dataset.tag;
      const idx = feedbackDraft.tags.indexOf(tag);
      if (idx >= 0) {
        feedbackDraft.tags.splice(idx, 1);
        target.classList.remove('is-selected');
      } else {
        feedbackDraft.tags.push(tag);
        target.classList.add('is-selected');
      }
      break;
    }

    case 'save-feedback': {
      const note = document.getElementById('feedback-note')?.value.trim() || '';
      state.history.push({
        id: Date.now(),
        date: getTodayDateStr(),
        timestamp: new Date().toISOString(),
        durationSec: Math.max(60, Math.round(state.today.totalSecToday)),
        completedCount: state.today.completedIds.length,
        totalCount: state.config.exercises.length,
        rating: feedbackDraft.rating,
        tags: [...feedbackDraft.tags],
        note,
      });
      saveHistory();
      closeModal();
      showToast('已保存今日理疗打卡记录');
      switchTab('history');
      break;
    }

    case 'delete-log': {
      const id = Number(target.dataset.id);
      state.history = state.history.filter((h) => h.id !== id);
      saveHistory();
      showToast('已删除该条记录');
      render();
      break;
    }

    case 'confirm-reset-today':
      openModal(`
        <h3 style="margin:0; font-size:16px; font-weight:800;">重置今日进度？</h3>
        <p style="margin:8px 0 0; font-size:12px; color:var(--color-ink-muted); line-height:1.5;">
          将清空今日的动作勾选与中途断点，不会影响历史打卡记录和自定义处方参数。
        </p>
        <div class="modal-actions">
          <button class="btn-secondary" data-action="close-modal">取消</button>
          <button class="btn-danger" data-action="do-reset-today">确认重置</button>
        </div>
      `);
      break;

    case 'do-reset-today':
      resetTodayState();
      closeModal();
      showToast('已重置今日进度');
      render();
      break;

    case 'select-soundscape':
      AudioEngine.setSoundscape(target.dataset.soundscape);
      render();
      break;

    case 'step-param': {
      const exIdx = parseInt(target.dataset.index, 10);
      const key = target.dataset.key;
      const delta = parseInt(target.dataset.delta, 10);
      const min = parseInt(target.dataset.min, 10);
      const max = parseInt(target.dataset.max, 10);
      const ex = state.config.exercises[exIdx];
      const nextVal = Math.max(min, Math.min(max, (ex.params[key] || 0) + delta));
      ex.params[key] = nextVal;
      if (state.today.activeSession?.exerciseIndex === exIdx) {
        state.today.activeSession = null;
        saveToday();
      }
      saveConfig();
      const valEl = target.parentElement.querySelector('.stepper-val');
      if (valEl) valEl.textContent = nextVal;
      showToast('参数已即时保存');
      break;
    }

    case 'confirm-reset-defaults':
      openModal(`
        <h3 style="margin:0; font-size:16px; font-weight:800;">恢复默认 PT 处方？</h3>
        <p style="margin:8px 0 0; font-size:12px; color:var(--color-ink-muted); line-height:1.5;">
          所有动作的金字塔次数、保持秒数与休息秒数将恢复为物理治疗师初始设定。
        </p>
        <div class="modal-actions">
          <button class="btn-secondary" data-action="close-modal">取消</button>
          <button class="btn-primary" data-action="do-reset-defaults">恢复默认</button>
        </div>
      `);
      break;

    case 'do-reset-defaults':
      resetConfigDefaults();
      closeModal();
      showToast('已恢复默认 PT 处方');
      render();
      break;

    case 'export-backup': {
      const blob = new Blob([exportBackupJSON()], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `pt-studio-backup-${getTodayDateStr()}.json`;
      a.click();
      URL.revokeObjectURL(url);
      showToast('已导出备份文件');
      break;
    }

    case 'trigger-import':
      document.getElementById('import-file-input').click();
      break;

    case 'close-modal':
      closeModal();
      break;
  }
});

document.addEventListener('change', (e) => {
  const target = e.target;
  const action = target.dataset?.action;

  if (action === 'toggle-audio-flag') {
    const flag = target.dataset.flag;
    state.config.audio[flag] = target.checked;
    saveConfig();
    updateAudioUI();
  } else if (action === 'pyramid-input') {
    const idx = parseInt(target.dataset.index, 10);
    state.config.exercises[idx].params.pyramid = target.value.trim() || '6-4-2';
    if (state.today.activeSession?.exerciseIndex === idx) {
      state.today.activeSession = null;
      saveToday();
    }
    saveConfig();
    showToast('金字塔处方已保存');
    render();
  } else if (target.id === 'import-file-input' && target.files?.[0]) {
    const reader = new FileReader();
    reader.onload = () => {
      try {
        importBackupJSON(String(reader.result));
        showToast('已成功恢复训练数据');
        render();
      } catch (_) {
        showToast('导入失败：备份文件格式无效');
      }
      target.value = '';
    };
    reader.readAsText(target.files[0]);
  }
});

document.addEventListener('input', (e) => {
  const target = e.target;
  if (target.dataset?.action === 'volume-slider') {
    const val = parseFloat(target.value);
    AudioEngine.setVolume(val);
    const pctEl = document.getElementById('volume-pct');
    if (pctEl) pctEl.textContent = `${Math.round(val * 100)}%`;
  }
});

/* ==========================================================================
   跨午夜自动重置监听 + PWA Service Worker 注册
   ========================================================================== */
function checkMidnightReset() {
  if (ensureDailyReset()) {
    if (player.active) player.close();
    showToast('新的一天已开始，今日进度已自动重置');
    render();
  }
}

window.addEventListener('focus', checkMidnightReset);
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) checkMidnightReset();
});

window.addEventListener('DOMContentLoaded', () => {
  loadState();
  updateAudioUI();
  render();

  if ('serviceWorker' in navigator && location.protocol.startsWith('http')) {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
});
