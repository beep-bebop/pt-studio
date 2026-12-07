import { DEFAULT_EXERCISES } from './data.js';

const STORAGE_KEYS = {
  CONFIG: 'pt_studio_config_v2',
  TODAY: 'pt_studio_today_v2',
  HISTORY: 'pt_studio_history_v2',
  // 兼容旧版单文件数据自动迁移
  LEGACY_CONFIG: 'pt_studio_config_v1',
  LEGACY_TODAY: 'pt_studio_today_v1',
  LEGACY_HISTORY: 'pt_studio_history_v1',
};

export function getTodayDateStr(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function formatDisplayDate(date = new Date()) {
  const days = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  return `${date.getMonth() + 1}月${date.getDate()}日 · ${days[date.getDay()]}`;
}

export function deepClone(obj) {
  return JSON.parse(JSON.stringify(obj));
}

function createEmptyToday(dateStr = getTodayDateStr()) {
  return {
    date: dateStr,
    completedIds: [],
    activeSession: null, // { exerciseId, exerciseIndex, stepIndex, remainingMs }
    totalSecToday: 0,
    discomfortFlags: [], // [{ exerciseId, name, time }]
  };
}

export const state = {
  currentTab: 'today',
  config: {
    exercises: deepClone(DEFAULT_EXERCISES),
    audio: {
      ambientOn: false,
      soundscape: 'bowl',
      ambientVolume: 0.35,
      chimeOn: true,
      voiceOn: true,
      countdownBeepOn: true,
      hapticOn: true,
    },
  },
  today: createEmptyToday(),
  history: [],
};

/**
 * 将已保存的动作参数合并到最新默认结构，确保新增字段（如 regression, leftOutSec）不会丢失
 */
function mergeExercises(savedList) {
  if (!Array.isArray(savedList)) return deepClone(DEFAULT_EXERCISES);
  const byId = new Map(savedList.map((item) => [item.id, item]));
  return DEFAULT_EXERCISES.map((def) => {
    const saved = byId.get(def.id);
    if (!saved || !saved.params) return deepClone(def);
    return {
      ...deepClone(def),
      params: { ...deepClone(def.params), ...saved.params },
    };
  });
}

export function loadState() {
  try {
    const rawConfig =
      localStorage.getItem(STORAGE_KEYS.CONFIG) ||
      localStorage.getItem(STORAGE_KEYS.LEGACY_CONFIG);
    if (rawConfig) {
      const parsed = JSON.parse(rawConfig);
      state.config.exercises = mergeExercises(parsed.exercises);
      if (parsed.audio) {
        state.config.audio = {
          ...state.config.audio,
          ...parsed.audio,
          ambientOn: false, // 浏览器禁止自动播音，需用户手动开启
        };
      }
    }

    const rawHistory =
      localStorage.getItem(STORAGE_KEYS.HISTORY) ||
      localStorage.getItem(STORAGE_KEYS.LEGACY_HISTORY);
    if (rawHistory) {
      const parsed = JSON.parse(rawHistory);
      if (Array.isArray(parsed)) state.history = parsed;
    }

    const rawToday =
      localStorage.getItem(STORAGE_KEYS.TODAY) ||
      localStorage.getItem(STORAGE_KEYS.LEGACY_TODAY);
    const todayStr = getTodayDateStr();
    if (rawToday) {
      const parsedToday = JSON.parse(rawToday);
      if (parsedToday.date === todayStr) {
        state.today = { ...createEmptyToday(todayStr), ...parsedToday };
      } else {
        state.today = createEmptyToday(todayStr);
        saveToday();
      }
    } else {
      state.today = createEmptyToday(todayStr);
      saveToday();
    }
  } catch (err) {
    console.error('Failed to load state:', err);
  }
}

/**
 * 跨午夜自动检查（防止手机后台挂机过夜未刷新页面）
 */
export function ensureDailyReset() {
  const todayStr = getTodayDateStr();
  if (state.today.date !== todayStr) {
    state.today = createEmptyToday(todayStr);
    saveToday();
    return true;
  }
  return false;
}

export function saveConfig() {
  try {
    localStorage.setItem(STORAGE_KEYS.CONFIG, JSON.stringify(state.config));
  } catch (err) {
    console.error('Failed to save config:', err);
  }
}

export function saveToday() {
  try {
    localStorage.setItem(STORAGE_KEYS.TODAY, JSON.stringify(state.today));
  } catch (err) {
    console.error('Failed to save today:', err);
  }
}

export function saveHistory() {
  try {
    localStorage.setItem(STORAGE_KEYS.HISTORY, JSON.stringify(state.history));
  } catch (err) {
    console.error('Failed to save history:', err);
  }
}

export function resetTodayState() {
  state.today = createEmptyToday(getTodayDateStr());
  saveToday();
}

export function resetConfigDefaults() {
  state.config.exercises = deepClone(DEFAULT_EXERCISES);
  state.today.activeSession = null;
  saveConfig();
  saveToday();
}

export function exportBackupJSON() {
  return JSON.stringify(
    {
      schema: 'pt-studio-backup-v2',
      exportedAt: new Date().toISOString(),
      config: state.config,
      today: state.today,
      history: state.history,
    },
    null,
    2
  );
}

export function importBackupJSON(jsonText) {
  const parsed = JSON.parse(jsonText);
  if (!parsed || typeof parsed !== 'object' || !Array.isArray(parsed.history)) {
    throw new Error('无效的备份文件格式');
  }
  if (parsed.config?.exercises) {
    state.config.exercises = mergeExercises(parsed.config.exercises);
  }
  if (parsed.config?.audio) {
    state.config.audio = { ...state.config.audio, ...parsed.config.audio, ambientOn: false };
  }
  state.history = parsed.history;
  if (parsed.today && parsed.today.date === getTodayDateStr()) {
    state.today = { ...createEmptyToday(), ...parsed.today };
  }
  saveConfig();
  saveToday();
  saveHistory();
}
