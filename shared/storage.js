/**
 * Eye Guard Extension — Storage Utilities
 * Safe read/write to chrome.storage.local with validation
 */

import { STORAGE_KEYS, DEFAULT_CONFIG } from './constants.js';

/**
 * Get config from storage with defaults
 * @returns {Promise<object>} Validated config
 */
export async function getConfig() {
  try {
    const result = await chrome.storage.local.get(STORAGE_KEYS.CONFIG);
    const stored = result[STORAGE_KEYS.CONFIG] || {};
    // Merge with defaults — stored values override defaults
    return { ...DEFAULT_CONFIG, ...stored };
  } catch (err) {
    console.error('[EyeGuard] Error reading config:', err);
    return { ...DEFAULT_CONFIG };
  }
}

/**
 * Save config to storage (partial update)
 * @param {object} updates - Partial config to merge
 */
export async function saveConfig(updates) {
  try {
    const current = await getConfig();
    const merged = { ...current, ...updates };
    await chrome.storage.local.set({ [STORAGE_KEYS.CONFIG]: merged });
    return merged;
  } catch (err) {
    console.error('[EyeGuard] Error saving config:', err);
    throw err;
  }
}

/**
 * Get today's stats
 * @returns {Promise<object>} Stats for today
 */
export async function getTodayStats() {
  try {
    const today = getDateKey();
    const result = await chrome.storage.local.get(STORAGE_KEYS.STATS);
    const allStats = result[STORAGE_KEYS.STATS] || {};
    return allStats[today] || createEmptyDayStats();
  } catch (err) {
    console.error('[EyeGuard] Error reading stats:', err);
    return createEmptyDayStats();
  }
}

/**
 * Update today's stats
 * @param {object} updates - Partial stats to merge
 */
export async function updateTodayStats(updates) {
  try {
    const today = getDateKey();
    const result = await chrome.storage.local.get(STORAGE_KEYS.STATS);
    const allStats = result[STORAGE_KEYS.STATS] || {};
    const todayStats = allStats[today] || createEmptyDayStats();

    allStats[today] = { ...todayStats, ...updates };

    // Keep only last 30 days of stats
    const keys = Object.keys(allStats).sort();
    if (keys.length > 30) {
      const toRemove = keys.slice(0, keys.length - 30);
      toRemove.forEach(key => delete allStats[key]);
    }

    await chrome.storage.local.set({ [STORAGE_KEYS.STATS]: allStats });
    return allStats[today];
  } catch (err) {
    console.error('[EyeGuard] Error updating stats:', err);
    throw err;
  }
}

/**
 * Get stats for last N days (for chart)
 * @param {number} days - Number of days
 * @returns {Promise<Array>} Array of { date, ...stats }
 */
export async function getStatsHistory(days = 7) {
  try {
    const result = await chrome.storage.local.get(STORAGE_KEYS.STATS);
    const allStats = result[STORAGE_KEYS.STATS] || {};
    const history = [];

    for (let i = days - 1; i >= 0; i--) {
      const date = new Date();
      date.setDate(date.getDate() - i);
      const key = formatDateKey(date);
      history.push({
        date: key,
        dayName: date.toLocaleDateString('es', { weekday: 'short' }),
        ...(allStats[key] || createEmptyDayStats()),
      });
    }

    return history;
  } catch (err) {
    console.error('[EyeGuard] Error reading stats history:', err);
    return [];
  }
}

/**
 * Get/update streak
 */
export async function getStreak() {
  try {
    const result = await chrome.storage.local.get(STORAGE_KEYS.STREAK);
    return result[STORAGE_KEYS.STREAK] || { current: 0, best: 0, lastDate: null };
  } catch (err) {
    return { current: 0, best: 0, lastDate: null };
  }
}

export async function updateStreak(completedToday) {
  try {
    const streak = await getStreak();
    const today = getDateKey();

    if (completedToday && streak.lastDate !== today) {
      const yesterday = getPreviousDateKey();
      if (streak.lastDate === yesterday) {
        streak.current += 1;
      } else if (streak.lastDate !== today) {
        streak.current = 1;
      }
      streak.lastDate = today;
      streak.best = Math.max(streak.best, streak.current);
    }

    await chrome.storage.local.set({ [STORAGE_KEYS.STREAK]: streak });
    return streak;
  } catch (err) {
    console.error('[EyeGuard] Error updating streak:', err);
    throw err;
  }
}

/**
 * Get session state
 */
export async function getSession() {
  try {
    const result = await chrome.storage.local.get(STORAGE_KEYS.SESSION);
    return result[STORAGE_KEYS.SESSION] || createDefaultSession();
  } catch (err) {
    return createDefaultSession();
  }
}

export async function saveSession(session) {
  try {
    await chrome.storage.local.set({ [STORAGE_KEYS.SESSION]: session });
  } catch (err) {
    console.error('[EyeGuard] Error saving session:', err);
  }
}

// --- Helpers ---

function createEmptyDayStats() {
  return {
    eyeRestsCompleted: 0,
    eyeRestsSkipped: 0,
    shortBreaksCompleted: 0,
    shortBreaksSkipped: 0,
    longBreaksCompleted: 0,
    longBreaksSkipped: 0,
    totalScreenTime: 0, // minutes
    snoozesUsed: 0,
  };
}

function createDefaultSession() {
  return {
    isActive: true,
    isPaused: false,
    currentBreak: null,  // { type, startedAt, duration }
    sessionStartedAt: Date.now(),
    lastBreakAt: null,
    temporarilyDisabledUntil: null,
  };
}

function getDateKey() {
  return formatDateKey(new Date());
}

function formatDateKey(date) {
  return date.toISOString().split('T')[0]; // YYYY-MM-DD
}

function getPreviousDateKey() {
  const d = new Date();
  d.setDate(d.getDate() - 1);
  return formatDateKey(d);
}
