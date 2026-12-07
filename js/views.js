import { MODULES, PT_TAGS, SOUNDSCAPES } from './data.js';
import { state, getTodayDateStr } from './store.js';
import { estimateExerciseSec, formatMinutesLabel, getExerciseSummaryText } from './compiler.js';

export function escapeHtml(str) {
  return String(str ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

/* ==========================================================================
   视图 1：今日跟练
   ========================================================================== */
export function renderTodayView() {
  const exercises = state.config.exercises;
  const total = exercises.length;
  const done = state.today.completedIds.length;
  const pct = Math.round((done / total) * 100);
  const minsToday = Math.floor(state.today.totalSecToday / 60);
  const totalPlanSec = exercises.reduce((acc, ex) => acc + estimateExerciseSec(ex), 0);

  let resumeCard = '';
  if (state.today.activeSession) {
    const s = state.today.activeSession;
    const ex = exercises[s.exerciseIndex];
    if (ex) {
      resumeCard = `
        <div class="resume-card fade-up">
          <div class="resume-meta">
            <p class="resume-kicker">检测到未完成断点</p>
            <h3 class="resume-title">${escapeHtml(ex.name)}</h3>
            <p class="resume-sub">一键恢复至退出时的精确步骤与剩余秒数</p>
          </div>
          <button class="resume-btn" data-action="resume-session">继续跟练</button>
        </div>
      `;
    }
  }

  const modulesHtml = MODULES.map((mod) => {
    const modExs = exercises
      .map((ex, idx) => ({ ex, idx }))
      .filter((item) => item.ex.moduleId === mod.id);
    const modDone = modExs.filter((item) => state.today.completedIds.includes(item.ex.id)).length;
    const modSec = modExs.reduce((sum, item) => sum + estimateExerciseSec(item.ex), 0);

    return `
      <section class="module-section">
        <div class="module-header">
          <div>
            <h2 class="module-title">${escapeHtml(mod.title)}</h2>
            <p class="module-desc">${escapeHtml(mod.desc)}</p>
          </div>
          <span class="module-pill">${modDone}/${modExs.length} · ${formatMinutesLabel(modSec)}</span>
        </div>
        <div class="ex-list">
          ${modExs
            .map(({ ex, idx }) => {
              const isDone = state.today.completedIds.includes(ex.id);
              return `
                <article class="ex-card ${isDone ? 'is-done' : ''}">
                  <div class="ex-left">
                    <button
                      class="check-circle ${isDone ? 'is-checked' : ''}"
                      data-action="toggle-done"
                      data-id="${ex.id}"
                      aria-label="标记${escapeHtml(ex.name)}完成状态"
                    >
                      <svg width="14" height="14" fill="none" stroke="currentColor" stroke-width="3" viewBox="0 0 24 24">
                        <path stroke-linecap="round" stroke-linejoin="round" d="M5 13l4 4L19 7"/>
                      </svg>
                    </button>
                    <div class="ex-info" data-action="start-exercise" data-index="${idx}">
                      <h3 class="ex-name">${escapeHtml(ex.name)}</h3>
                      <p class="ex-meta">${escapeHtml(getExerciseSummaryText(ex))}</p>
                      <p class="ex-redline">⚠️ ${escapeHtml(ex.redline)}</p>
                    </div>
                  </div>
                  <button
                    class="play-mini-btn"
                    data-action="start-exercise"
                    data-index="${idx}"
                    aria-label="开始跟练${escapeHtml(ex.name)}"
                  >
                    <svg width="16" height="16" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M8 5v14l11-7z"/>
                    </svg>
                  </button>
                </article>
              `;
            })
            .join('')}
        </div>
      </section>
    `;
  }).join('');

  return `
    <div class="fade-up">
      ${resumeCard}

      <div class="card overview-card">
        <div class="overview-top">
          <div>
            <p class="overview-label">今日理疗处方 · 全套${formatMinutesLabel(totalPlanSec)}</p>
            <div class="overview-numbers">
              <span class="overview-big">${done}</span>
              <span class="overview-sub">/ ${total} 项 · 已练 ${minsToday} 分钟</span>
            </div>
          </div>
          <button class="btn-primary" data-action="start-next">
            ${done === 0 ? '开始跟练' : done === total ? '再次跟练' : '继续下一项'}
          </button>
        </div>

        <div class="progress-track">
          <div class="progress-fill" style="width: ${pct}%"></div>
        </div>

        <div class="overview-footer">
          <button class="text-link-sage" data-action="open-feedback">📝 结束并记录体感</button>
          <button class="text-link-muted" data-action="confirm-reset-today">↺ 重置今日进度</button>
        </div>
      </div>

      ${modulesHtml}
    </div>
  `;
}

/* ==========================================================================
   视图 2：训练记录与 28 天热力图
   ========================================================================== */
function calcStreak() {
  if (!state.history.length) return 0;
  const uniqueDates = new Set(state.history.map((h) => h.date));
  let streak = 0;
  const today = new Date();
  for (let i = 0; i < 365; i++) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const str = getTodayDateStr(d);
    if (uniqueDates.has(str)) {
      streak++;
    } else if (i === 0) {
      continue;
    } else {
      break;
    }
  }
  return streak;
}

export function renderHistoryView() {
  const streak = calcStreak();
  const totalSessions = state.history.length;
  const totalMins = Math.round(state.history.reduce((acc, h) => acc + (h.durationSec || 0), 0) / 60);

  const today = new Date();
  const dayLabels = ['日', '一', '二', '三', '四', '五', '六'];
  const byDate = new Map();
  state.history.forEach((h) => {
    const prev = byDate.get(h.date);
    if (!prev || h.completedCount > prev.completedCount) byDate.set(h.date, h);
  });

  // 近 7 天
  const last7 = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const str = getTodayDateStr(d);
    last7.push({ label: dayLabels[d.getDay()], dayNum: d.getDate(), done: byDate.has(str), isToday: i === 0 });
  }

  // 近 28 天热力日历
  const last28 = [];
  for (let i = 27; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const str = getTodayDateStr(d);
    const log = byDate.get(str);
    const status = !log ? 'none' : log.completedCount >= log.totalCount ? 'done' : 'partial';
    last28.push({ dayNum: d.getDate(), status });
  }

  const logsHtml =
    state.history.length === 0
      ? `
        <div class="card" style="text-align:center; padding: 30px 18px;">
          <p style="font-size:28px; margin:0 0 8px;">🌿</p>
          <p style="font-size:14px; font-weight:700; margin:0;">还没有训练记录</p>
          <p style="font-size:12px; color:var(--color-ink-muted); margin:6px 0 0;">完成跟练后记录体感，可帮助追踪左膝、右肩与核心稳定性变化</p>
        </div>
      `
      : state.history
          .slice()
          .reverse()
          .map(
            (log) => `
          <article class="log-card">
            <div class="log-head">
              <div>
                <span class="log-date">${escapeHtml(log.date)}</span>
                <span class="log-meta">${Math.max(1, Math.round((log.durationSec || 0) / 60))} 分钟 · ${log.completedCount}/${log.totalCount} 项</span>
              </div>
              <div style="display:flex; align-items:center; gap:8px;">
                <span class="log-stars">${'★'.repeat(log.rating || 5)}</span>
                <button class="text-link-muted" style="font-size:11px;" data-action="delete-log" data-id="${log.id}" title="删除该记录">✕</button>
              </div>
            </div>
            ${
              log.tags?.length
                ? `<div class="tag-row">
                    ${log.tags
                      .map(
                        (t) =>
                          `<span class="tag-chip ${t === '触发降阶' ? 'is-warn' : ''}">${escapeHtml(t)}</span>`
                      )
                      .join('')}
                   </div>`
                : ''
            }
            ${log.note ? `<p class="log-note">${escapeHtml(log.note)}</p>` : ''}
          </article>
        `
          )
          .join('');

  return `
    <div class="fade-up stack-md">
      <div class="stats-grid">
        <div class="stat-card">
          <p class="stat-label">连续打卡</p>
          <p class="stat-value text-sage">${streak}<span class="stat-unit">天</span></p>
        </div>
        <div class="stat-card">
          <p class="stat-label">累计训练</p>
          <p class="stat-value">${totalSessions}<span class="stat-unit">次</span></p>
        </div>
        <div class="stat-card">
          <p class="stat-label">累计时长</p>
          <p class="stat-value text-mist">${totalMins}<span class="stat-unit">分</span></p>
        </div>
      </div>

      <div class="card">
        <h3 class="section-heading" style="margin-bottom:12px;">近 7 天打卡状态</h3>
        <div class="week-grid">
          ${last7
            .map(
              (d) => `
            <div class="day-col">
              <span class="day-weekday">${d.label}</span>
              <div class="day-dot ${d.done ? 'is-done' : ''} ${d.isToday ? 'is-today' : ''}">
                ${d.done ? '✓' : d.dayNum}
              </div>
            </div>
          `
            )
            .join('')}
        </div>

        <h3 class="section-heading" style="margin:16px 0 4px; font-size:12px; color:var(--color-ink-muted);">近 28 天康复一致性</h3>
        <div class="heatmap-grid">
          ${last28
            .map(
              (cell) =>
                `<div class="heatmap-cell ${cell.status === 'done' ? 'is-done' : cell.status === 'partial' ? 'is-partial' : ''}">${cell.dayNum}</div>`
            )
            .join('')}
        </div>
      </div>

      <div class="stack-sm">
        <div class="section-bar">
          <h3 class="section-heading">PT 体感日志</h3>
          <button class="text-link-sage" style="font-size:12px;" data-action="open-feedback">+ 补记今日</button>
        </div>
        ${logsHtml}
      </div>
    </div>
  `;
}

/* ==========================================================================
   视图 3：处方与音频设置
   ========================================================================== */
function renderStepper(exIdx, key, label, val, min = 1, max = 180) {
  return `
    <div>
      <span class="field-label">${escapeHtml(label)}</span>
      <div class="stepper">
        <button class="stepper-btn" data-action="step-param" data-index="${exIdx}" data-key="${key}" data-delta="-1" data-min="${min}" data-max="${max}">−</button>
        <span class="stepper-val">${val}</span>
        <button class="stepper-btn" data-action="step-param" data-index="${exIdx}" data-key="${key}" data-delta="1" data-min="${min}" data-max="${max}">+</button>
      </div>
    </div>
  `;
}

export function renderSettingsView() {
  const audio = state.config.audio;

  const exCards = state.config.exercises
    .map((ex, idx) => {
      const p = ex.params;
      let fields = '';
      if (ex.type === 'breath') {
        fields = `
          ${renderStepper(idx, 'sets', '组数', p.sets, 1, 10)}
          ${renderStepper(idx, 'reps', '每组呼吸次数', p.reps, 1, 20)}
          ${renderStepper(idx, 'inhaleSec', '吸气(秒)', p.inhaleSec, 2, 12)}
          ${renderStepper(idx, 'exhaleSec', '呼气(秒)', p.exhaleSec, 2, 15)}
          ${renderStepper(idx, 'restSec', '组间休息(秒)', p.restSec, 5, 120)}
        `;
      } else if (ex.type === 'pyramid' || ex.type === 'pyramid_bilateral') {
        fields = `
          <div class="param-span-2">
            <label class="field-label">金字塔次数（如 6-4-2 或 5-3-1）</label>
            <input
              type="text"
              class="text-input"
              value="${escapeHtml(p.pyramid)}"
              data-action="pyramid-input"
              data-index="${idx}"
              placeholder="例如 6-4-2"
            />
          </div>
          ${renderStepper(idx, 'holdSec', '单次保持(秒)', p.holdSec, 3, 60)}
          ${renderStepper(idx, 'repRelaxSec', '次间放松(秒)', p.repRelaxSec, 1, 20)}
          ${renderStepper(idx, 'restSec', '组间休息(秒)', p.restSec, 5, 120)}
        `;
      } else if (ex.type === 'tempo_bilateral' || ex.type === 'tempo') {
        fields = `
          ${renderStepper(idx, 'sets', '组数', p.sets, 1, 10)}
          ${renderStepper(idx, 'reps', '每组次数', p.reps, 1, 30)}
          ${renderStepper(idx, 'holdSec', '终点停顿(秒)', p.holdSec, 1, 15)}
          ${renderStepper(idx, 'restSec', '组间休息(秒)', p.restSec, 5, 120)}
          ${p.leftOutSec !== undefined ? renderStepper(idx, 'leftOutSec', '左侧慢放(秒)', p.leftOutSec, 1, 10) : ''}
          ${p.leftOutSec !== undefined ? renderStepper(idx, 'outSec', '右侧下放(秒)', p.outSec, 1, 10) : ''}
        `;
      } else if (ex.type === 'tempo_asymmetric') {
        fields = `
          ${renderStepper(idx, 'leftSets', '左侧组数', p.leftSets, 1, 10)}
          ${renderStepper(idx, 'leftReps', '左侧次数', p.leftReps, 1, 30)}
          ${renderStepper(idx, 'rightSets', '右侧组数', p.rightSets, 0, 10)}
          ${renderStepper(idx, 'rightReps', '右侧次数', p.rightReps, 1, 30)}
          ${renderStepper(idx, 'holdSec', '终点停顿(秒)', p.holdSec, 1, 15)}
          ${renderStepper(idx, 'restSec', '组间休息(秒)', p.restSec, 5, 120)}
        `;
      } else if (ex.type === 'hold') {
        fields = `
          ${renderStepper(idx, 'sets', '组数', p.sets, 1, 10)}
          ${renderStepper(idx, 'holdSec', '保持时长(秒)', p.holdSec, 5, 120)}
          ${renderStepper(idx, 'restSec', '组间休息(秒)', p.restSec, 5, 180)}
        `;
      } else if (ex.type === 'cooldown_dual') {
        fields = `
          ${renderStepper(idx, 'chinReps', '收下巴次数', p.chinReps, 1, 15)}
          ${renderStepper(idx, 'chinHoldSec', '收下巴保持(秒)', p.chinHoldSec, 2, 15)}
          ${renderStepper(idx, 'breathReps', '呼吸收操次数', p.breathReps, 1, 15)}
          ${renderStepper(idx, 'inhaleSec', '吸气时长(秒)', p.inhaleSec, 2, 10)}
          ${renderStepper(idx, 'exhaleSec', '呼气时长(秒)', p.exhaleSec, 2, 12)}
        `;
      }

      return `
        <details class="param-accordion">
          <summary class="param-summary">
            <div style="min-width:0;">
              <div style="font-size:14px; font-weight:650;">${escapeHtml(ex.name)}</div>
              <div style="font-size:11px; color:var(--color-sage); margin-top:2px;">
                ${escapeHtml(getExerciseSummaryText(ex))} · ${formatMinutesLabel(estimateExerciseSec(ex))}
              </div>
            </div>
            <span class="chevron">▼</span>
          </summary>
          <div class="param-grid">${fields}</div>
        </details>
      `;
    })
    .join('');

  return `
    <div class="fade-up stack-md">
      <!-- 音频与引导设置 -->
      <div class="card stack-sm">
        <h3 class="section-heading">正念冥想音景与听觉引导</h3>
        <div class="soundscape-grid">
          ${SOUNDSCAPES.map(
            (s) => `
            <button
              class="soundscape-btn ${audio.soundscape === s.id ? 'is-selected' : ''}"
              data-action="select-soundscape"
              data-soundscape="${s.id}"
            >
              ${escapeHtml(s.label)}
            </button>
          `
          ).join('')}
        </div>

        <div>
          <div style="display:flex; justify-content:space-between; font-size:12px; color:var(--color-ink-muted); margin-bottom:6px;">
            <span>冥想背景音量</span>
            <span id="volume-pct">${Math.round(audio.ambientVolume * 100)}%</span>
          </div>
          <input type="range" min="0.05" max="1" step="0.05" value="${audio.ambientVolume}" data-action="volume-slider" />
        </div>

        <label class="setting-row">
          <span>谐波颂钵阶段提示音</span>
          <input type="checkbox" class="switch-input" ${audio.chimeOn ? 'checked' : ''} data-action="toggle-audio-flag" data-flag="chimeOn" />
        </label>
        <label class="setting-row">
          <span>阶段结束前 3-2-1 轻柔倒数</span>
          <input type="checkbox" class="switch-input" ${audio.countdownBeepOn ? 'checked' : ''} data-action="toggle-audio-flag" data-flag="countdownBeepOn" />
        </label>
        <label class="setting-row">
          <span>中文语音引导播报</span>
          <input type="checkbox" class="switch-input" ${audio.voiceOn ? 'checked' : ''} data-action="toggle-audio-flag" data-flag="voiceOn" />
        </label>
        <label class="setting-row">
          <span>轻柔震动反馈（支持设备）</span>
          <input type="checkbox" class="switch-input" ${audio.hapticOn ? 'checked' : ''} data-action="toggle-audio-flag" data-flag="hapticOn" />
        </label>
      </div>

      <!-- 理疗处方参数 -->
      <div class="stack-sm">
        <div class="section-bar">
          <h3 class="section-heading">理疗处方参数自定义</h3>
          <button class="text-link-terra" style="font-size:12px;" data-action="confirm-reset-defaults">恢复默认处方</button>
        </div>
        ${exCards}
      </div>

      <!-- 数据备份与恢复 -->
      <div class="card stack-sm">
        <h3 class="section-heading">训练数据备份（防清理丢失）</h3>
        <p style="margin:0; font-size:12px; color:var(--color-ink-muted); line-height:1.5;">
          所有记录仅保存在本机浏览器中。建议定期导出 JSON 备份，换机或清理缓存后可一键恢复。
        </p>
        <div style="display:flex; gap:10px;">
          <button class="btn-secondary" style="flex:1;" data-action="export-backup">导出备份</button>
          <button class="btn-secondary" style="flex:1;" data-action="trigger-import">导入恢复</button>
        </div>
      </div>
    </div>
  `;
}

/* ==========================================================================
   弹窗模板：体感反馈 / 物理治疗降阶指南
   ========================================================================== */
export function renderFeedbackModalHtml(isAllComplete, selectedTags = [], rating = 5) {
  const title = isAllComplete ? '🎉 今日全部理疗已完成' : '📝 记录今日训练体感';
  const subtitle = `已完成 ${state.today.completedIds.length}/${state.config.exercises.length} 项 · 累计 ${Math.max(
    1,
    Math.round(state.today.totalSecToday / 60)
  )} 分钟`;

  const hasDiscomfort = state.today.discomfortFlags?.length > 0;
  const prefillNote = hasDiscomfort
    ? `今日触发降阶/不适提示：${state.today.discomfortFlags.map((f) => f.name).join('、')}`
    : '';

  return `
    <div style="text-align:center;">
      <h3 style="margin:0; font-size:17px; font-weight:800;">${title}</h3>
      <p style="margin:4px 0 0; font-size:12px; color:var(--color-ink-muted);">${subtitle}</p>
    </div>

    <div style="margin-top:16px;">
      <span class="field-label" style="text-align:center;">今日整体舒适度</span>
      <div id="star-group" style="display:flex; justify-content:center; gap:8px;">
        ${[1, 2, 3, 4, 5]
          .map(
            (n) => `
          <button
            data-action="set-rating"
            data-star="${n}"
            style="font-size:28px; color:${n <= rating ? '#E5A024' : 'var(--color-oat-dark)'};"
          >★</button>
        `
          )
          .join('')}
      </div>
    </div>

    <div style="margin-top:16px;">
      <span class="field-label">身体感受标签（可多选）</span>
      <div style="display:flex; flex-wrap:wrap; gap:8px;">
        ${PT_TAGS.map(
          (tag) => `
          <button
            class="tag-toggle ${selectedTags.includes(tag) ? 'is-selected' : ''}"
            data-action="toggle-feedback-tag"
            data-tag="${escapeHtml(tag)}"
          >${escapeHtml(tag)}</button>
        `
        ).join('')}
      </div>
    </div>

    <div style="margin-top:16px;">
      <label class="field-label" for="feedback-note">简短备注（可选）</label>
      <textarea
        id="feedback-note"
        rows="2"
        class="text-input"
        style="font-size:12px; font-weight:400; resize:none;"
        placeholder="例如：左侧直腿抬高控制更稳，左腹股沟无刺卡..."
      >${escapeHtml(prefillNote)}</textarea>
    </div>

    <div class="modal-actions">
      <button class="btn-secondary" data-action="close-modal">稍后再说</button>
      <button class="btn-primary" data-action="save-feedback">保存打卡</button>
    </div>
  `;
}

export function renderRegressionModalHtml(ex) {
  return `
    <div>
      <p style="margin:0; font-size:11px; font-weight:700; color:var(--color-terra);">🩺 物理治疗安全降阶指南（已暂停计时）</p>
      <h3 style="margin:6px 0 0; font-size:16px; font-weight:800;">${escapeHtml(ex.name)}</h3>
      <div class="redline-card" style="margin-top:12px;">
        <span class="redline-icon">⚠️</span>
        <div class="redline-text"><strong>绝对红线：</strong>${escapeHtml(ex.redline)}</div>
      </div>
      <div style="margin-top:12px; background:var(--color-sage-light); padding:12px; border-radius:14px; font-size:13px; line-height:1.55; color:var(--color-sage-dark);">
        <strong>PT 降阶调整建议：</strong><br/>
        ${escapeHtml(ex.regression || '立刻减小动作幅度或缩短单次保持时间，保持无痛范围；如仍有锐痛请直接跳过本动作。')}
      </div>
      <div class="modal-actions">
        <button class="btn-secondary" data-action="flag-discomfort-skip" data-id="${ex.id}" data-name="${escapeHtml(ex.name)}">记录不适并跳过</button>
        <button class="btn-primary" data-action="resume-after-regression">调整后继续</button>
      </div>
    </div>
  `;
}
