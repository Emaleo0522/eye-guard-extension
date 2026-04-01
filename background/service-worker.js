/**
 * Eye Guard Extension — Service Worker
 * Core timer logic using chrome.alarms
 */

import {
  ALARMS, BREAK_TYPES, BREAK_INFO, MESSAGES,
  SNOOZE_DURATION, DEFAULT_CONFIG
} from '../shared/constants.js';
import {
  getConfig, getSession, saveSession,
  getTodayStats, updateTodayStats, updateStreak
} from '../shared/storage.js';

// --- State ---
let currentState = {
  isActive: true,
  isPaused: false,
  currentBreak: null,
  nextBreakType: null,
  nextBreakAt: null,
};

// --- Initialization ---
chrome.runtime.onInstalled.addListener(async (details) => {
  if (details.reason === 'install') {
    // First install — set defaults
    const config = { ...DEFAULT_CONFIG };
    await chrome.storage.local.set({ eyeguard_config: config });
    await startSession();
  }
});

chrome.runtime.onStartup.addListener(async () => {
  await restoreSession();
});

// Self-init when service worker wakes up
(async () => {
  await restoreSession();
})();

// --- Alarm handling ---
chrome.alarms.onAlarm.addListener(async (alarm) => {
  try {
    const config = await getConfig();
    const session = await getSession();

    if (!session.isActive || session.isPaused) return;

    // Check schedule
    if (config.scheduleEnabled && !isWithinSchedule(config)) {
      return;
    }

    // Handle snoozed alarms (e.g. eyeguard_rule_20_20_20_snooze)
    if (alarm.name.endsWith('_snooze')) {
      const baseName = alarm.name.replace('_snooze', '');
      const breakType = baseName === ALARMS.RULE_20_20_20 ? BREAK_TYPES.EYE_REST
        : baseName === ALARMS.SHORT_BREAK ? BREAK_TYPES.SHORT_BREAK
        : BREAK_TYPES.LONG_BREAK;
      await triggerBreak(breakType, config);
      return;
    }

    switch (alarm.name) {
      case ALARMS.RULE_20_20_20:
        await triggerBreak(BREAK_TYPES.EYE_REST, config);
        break;

      case ALARMS.SHORT_BREAK:
        await triggerBreak(BREAK_TYPES.SHORT_BREAK, config);
        break;

      case ALARMS.LONG_BREAK:
        await triggerBreak(BREAK_TYPES.LONG_BREAK, config);
        break;

      case ALARMS.BREAK_END:
        await endCurrentBreak(true); // Time elapsed = break completed
        break;

      case ALARMS.SCHEDULE_CHECK:
        await handleScheduleCheck(config);
        break;
    }
  } catch (err) {
    console.error('[EyeGuard] Alarm handler error:', err);
  }
});

// --- Message handling ---
chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  handleMessage(message, sender).then(sendResponse);
  return true; // async response
});

async function handleMessage(message, sender) {
  try {
    switch (message.type) {
      case MESSAGES.GET_STATE:
        return await getFullState();

      case MESSAGES.START_SESSION:
        await startSession();
        return await getFullState();

      case MESSAGES.PAUSE_SESSION:
        await pauseSession();
        return await getFullState();

      case MESSAGES.RESUME_SESSION:
        await resumeSession();
        return await getFullState();

      case MESSAGES.SNOOZE_BREAK:
        await snoozeBreak();
        return await getFullState();

      case MESSAGES.COMPLETE_BREAK:
        await endCurrentBreak(true);
        return await getFullState();

      case MESSAGES.SKIP_BREAK:
        await skipBreak();
        return await getFullState();

      case MESSAGES.DISMISS_OVERLAY:
        await endCurrentBreak(false);
        return await getFullState();

      case MESSAGES.CONFIG_UPDATED:
        await onConfigUpdated();
        return await getFullState();

      default:
        return { error: 'Unknown message type' };
    }
  } catch (err) {
    console.error('[EyeGuard] Message handler error:', err);
    return { error: err.message };
  }
}

// --- Session management ---

async function startSession() {
  const session = {
    isActive: true,
    isPaused: false,
    currentBreak: null,
    sessionStartedAt: Date.now(),
    lastBreakAt: null,
    temporarilyDisabledUntil: null,
  };
  await saveSession(session);
  await setupAlarms();
  await updateBadge('active');
  currentState.isActive = true;
  currentState.isPaused = false;
  currentState.currentBreak = null;
}

async function pauseSession() {
  const session = await getSession();
  session.isPaused = true;

  // Save remaining time for each alarm so we can resume from where we left off
  const alarms = await chrome.alarms.getAll();
  const now = Date.now();
  session.pausedAlarms = {};
  for (const alarm of alarms) {
    const remainingMs = Math.max(0, alarm.scheduledTime - now);
    session.pausedAlarms[alarm.name] = {
      remainingMinutes: remainingMs / 60000,
      periodInMinutes: alarm.periodInMinutes || null,
    };
  }

  await saveSession(session);
  await chrome.alarms.clearAll();
  await updateBadge('paused');
  currentState.isPaused = true;
}

async function resumeSession() {
  const session = await getSession();
  session.isPaused = false;

  const savedAlarms = session.pausedAlarms;
  session.pausedAlarms = null;
  await saveSession(session);

  if (savedAlarms && Object.keys(savedAlarms).length > 0) {
    // Restore alarms with their remaining time
    await chrome.alarms.clearAll();
    for (const [name, info] of Object.entries(savedAlarms)) {
      const opts = { delayInMinutes: Math.max(0.1, info.remainingMinutes) };
      if (info.periodInMinutes) {
        opts.periodInMinutes = info.periodInMinutes;
      }
      chrome.alarms.create(name, opts);
    }
  } else {
    // No saved alarms — create fresh
    await setupAlarms();
  }

  await updateBadge('active');
  currentState.isPaused = false;
}

async function restoreSession() {
  const session = await getSession();
  currentState.isActive = session.isActive;
  currentState.isPaused = session.isPaused;
  currentState.currentBreak = session.currentBreak;

  if (session.isActive && !session.isPaused) {
    // Only create alarms if none exist — prevents timer reset on every SW wake-up
    const existingAlarms = await chrome.alarms.getAll();
    if (existingAlarms.length === 0) {
      await setupAlarms();
    }
    await updateBadge(session.currentBreak ? 'break' : 'active');
  } else if (session.isPaused) {
    await updateBadge('paused');
  }
}

// --- Alarm setup ---

async function setupAlarms() {
  await chrome.alarms.clearAll();
  const config = await getConfig();

  // 20-20-20 rule
  chrome.alarms.create(ALARMS.RULE_20_20_20, {
    delayInMinutes: config.eyeRestInterval,
    periodInMinutes: config.eyeRestInterval,
  });

  // Short break
  chrome.alarms.create(ALARMS.SHORT_BREAK, {
    delayInMinutes: config.shortBreakInterval,
    periodInMinutes: config.shortBreakInterval,
  });

  // Long break
  chrome.alarms.create(ALARMS.LONG_BREAK, {
    delayInMinutes: config.longBreakInterval,
    periodInMinutes: config.longBreakInterval,
  });

  // Schedule check (every 5 min if schedule is enabled)
  if (config.scheduleEnabled) {
    chrome.alarms.create(ALARMS.SCHEDULE_CHECK, {
      delayInMinutes: 5,
      periodInMinutes: 5,
    });
  }
}

// --- Break logic ---

async function triggerBreak(breakType, config) {
  const session = await getSession();

  // Don't stack breaks
  if (session.currentBreak) return;

  // Check fullscreen pause
  if (config.fullscreenPause) {
    const isFS = await isFullscreen();
    if (isFS) return;
  }

  const info = BREAK_INFO[breakType];
  const duration = getBreakDuration(breakType, config);

  session.currentBreak = {
    type: breakType,
    startedAt: Date.now(),
    duration: duration,
  };
  await saveSession(session);

  currentState.currentBreak = session.currentBreak;

  // Set alarm for break end
  chrome.alarms.create(ALARMS.BREAK_END, {
    delayInMinutes: duration / 60,
  });

  // Show break UI based on mode
  if (config.overlayMode === 'strict') {
    // Strict mode: open dedicated full-screen break window — always works
    await openBreakWindow(breakType, duration, config);
  } else {
    // Normal mode: overlay in tab + persistent notification
    await showOverlayInActiveTab(breakType, config);
    await showNativeNotification(breakType, info, true);
  }

  await updateBadge('break');
}

async function endCurrentBreak(completed) {
  const session = await getSession();
  if (!session.currentBreak) return;

  const breakType = session.currentBreak.type;
  session.currentBreak = null;
  session.lastBreakAt = Date.now();
  await saveSession(session);

  currentState.currentBreak = null;

  // Cancel break end alarm
  await chrome.alarms.clear(ALARMS.BREAK_END);

  // Update stats
  const statsKey = getStatsKey(breakType, completed);
  const todayStats = await getTodayStats();
  todayStats[statsKey] = (todayStats[statsKey] || 0) + 1;
  await updateTodayStats(todayStats);

  if (completed) {
    await updateStreak(true);
  }

  // Hide overlay / close break window
  await hideOverlayInActiveTab();
  await closeBreakWindow();
  await updateBadge('active');

  // Broadcast state update
  broadcastState();
}

async function skipBreak() {
  await endCurrentBreak(false);
}

async function snoozeBreak() {
  const session = await getSession();
  if (!session.currentBreak) return;

  const breakType = session.currentBreak.type;
  session.currentBreak = null;
  await saveSession(session);

  currentState.currentBreak = null;

  // Cancel current break end alarm
  await chrome.alarms.clear(ALARMS.BREAK_END);

  // Update stats — count snooze
  const todayStats = await getTodayStats();
  todayStats.snoozesUsed = (todayStats.snoozesUsed || 0) + 1;
  await updateTodayStats(todayStats);

  // Hide overlay / close break window
  await hideOverlayInActiveTab();
  await closeBreakWindow();
  await updateBadge('active');

  // Set snooze alarm — retrigger same break type after SNOOZE_DURATION
  const alarmName = breakType === BREAK_TYPES.EYE_REST ? ALARMS.RULE_20_20_20
    : breakType === BREAK_TYPES.SHORT_BREAK ? ALARMS.SHORT_BREAK
    : ALARMS.LONG_BREAK;

  // One-shot alarm for the snoozed break
  chrome.alarms.create(`${alarmName}_snooze`, {
    delayInMinutes: SNOOZE_DURATION,
  });
}

// Note: snooze alarms are handled in the main onAlarm listener above

// --- Overlay communication ---

async function showOverlayInActiveTab(breakType, config) {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.id) return;

    // Skip chrome:// and other restricted pages
    if (tab.url && (tab.url.startsWith('chrome://') || tab.url.startsWith('chrome-extension://'))) {
      // Fallback to native notification only
      const info = BREAK_INFO[breakType];
      await showNativeNotification(breakType, info);
      return;
    }

    // Inject CSS first
    try {
      await chrome.scripting.insertCSS({
        target: { tabId: tab.id },
        files: ['content/overlay.css'],
      });
    } catch (e) {
      // CSS injection failed — restricted page, use break window
      await openBreakWindow(breakType, getBreakDuration(breakType, config), config);
      return;
    }

    // Inject overlay directly via executeScript with args (no message passing needed)
    try {
      await chrome.scripting.executeScript({
        target: { tabId: tab.id },
        func: showOverlayInPage,
        args: [{
          breakType,
          duration: getBreakDuration(breakType, config),
          mode: config.overlayMode,
          icon: BREAK_INFO[breakType].icon,
          label: BREAK_INFO[breakType].label,
          message: BREAK_INFO[breakType].message,
          secondaryMessage: BREAK_INFO[breakType].secondaryMessage || '',
          soundEnabled: config.soundEnabled !== false,
          soundVolume: config.soundVolume || 0.5,
        }],
      });
    } catch (e) {
      // Script injection failed — use break window
      await openBreakWindow(breakType, getBreakDuration(breakType, config), config);
    }
  } catch (err) {
    // Last resort fallback
    try {
      await openBreakWindow(breakType, getBreakDuration(breakType, config), config);
    } catch (e) { /* nothing left to try */ }
  }
}

async function hideOverlayInActiveTab() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.id) return;

    await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => {
        const el = document.getElementById('eyeguard-overlay');
        if (el) {
          el.classList.remove('eyeguard-active');
          setTimeout(() => { el.remove(); }, 500);
        }
      },
    }).catch(() => {});
  } catch (err) {
    // Silently fail — overlay may not exist on this tab
  }
}

// --- Injected overlay function (runs in page context, no message passing) ---

function showOverlayInPage(data) {
  // Remove existing overlay if present
  const existing = document.getElementById('eyeguard-overlay');
  if (existing) existing.remove();

  const PHRASES = [
    'Tus ojos merecen un descanso', 'Respirá profundo, mirá lejos',
    'Un momento para vos', 'La pausa también es productividad',
    'Cuidar tus ojos es cuidarte', 'Cada descanso cuenta',
    'Tu vista te lo agradece', 'Pequeñas pausas, grandes beneficios',
    'Mirá por la ventana un momento', 'Relajá los hombros, relajá la vista',
    'Pestañeá suavecito, sin apuro', 'La pantalla puede esperar',
    'Dale un respiro a tus ojos', 'Descansar no es perder tiempo',
    'Tu bienestar es prioridad',
  ];

  const phrase = PHRASES[Math.floor(Math.random() * PHRASES.length)];
  let remaining = data.duration;

  // Create overlay
  const root = document.createElement('div');
  root.id = 'eyeguard-overlay';
  root.className = `eyeguard-overlay-root eyeguard-mode-${data.mode || 'normal'}`;
  root.setAttribute('role', 'dialog');
  root.setAttribute('aria-label', 'Eye Guard — Descanso visual');

  root.innerHTML = `
    <div class="eyeguard-card">
      <span class="eyeguard-icon">${data.icon}</span>
      <span class="eyeguard-title">${data.label}</span>
      <span class="eyeguard-message">${data.message}<br>${data.secondaryMessage}</span>
      <div class="eyeguard-progress-bar">
        <div class="eyeguard-progress-fill" id="eyeguard-progress" style="width:100%"></div>
      </div>
      <span class="eyeguard-countdown" id="eyeguard-timer">${remaining}s</span>
      <span class="eyeguard-phrase">"${phrase}"</span>
      <div class="eyeguard-actions">
        <button class="eyeguard-btn eyeguard-btn-primary" id="eyeguard-done">Listo</button>
        <button class="eyeguard-btn eyeguard-btn-secondary" id="eyeguard-snooze">5 min más</button>
        <button class="eyeguard-btn eyeguard-btn-ghost" id="eyeguard-skip">Saltar</button>
      </div>
    </div>
  `;

  document.body.appendChild(root);

  // Animate in
  requestAnimationFrame(() => {
    requestAnimationFrame(() => root.classList.add('eyeguard-active'));
  });

  // Sound
  if (data.soundEnabled) {
    try {
      const ctx = new AudioContext();
      const now = ctx.currentTime;
      [[523.25, 0.15], [659.25, 0.25]].reduce((offset, [freq, dur]) => {
        const osc = ctx.createOscillator();
        const g = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + offset);
        g.gain.setValueAtTime(0, now + offset);
        g.gain.linearRampToValueAtTime(data.soundVolume * 0.3, now + offset + 0.02);
        g.gain.exponentialRampToValueAtTime(0.001, now + offset + dur);
        osc.connect(g); g.connect(ctx.destination);
        osc.start(now + offset); osc.stop(now + offset + dur);
        return offset + dur + 0.05;
      }, 0);
    } catch (e) { /* silent */ }
  }

  // Countdown
  const timerEl = root.querySelector('#eyeguard-timer');
  const progressEl = root.querySelector('#eyeguard-progress');
  const total = data.duration;

  const interval = setInterval(() => {
    remaining--;
    if (timerEl) {
      const m = Math.floor(remaining / 60);
      const s = remaining % 60;
      timerEl.textContent = m > 0 ? `${m}:${String(s).padStart(2, '0')}` : `${Math.max(0, s)}s`;
    }
    if (progressEl) progressEl.style.width = `${Math.max(0, (remaining / total) * 100)}%`;
    if (remaining <= 0) {
      clearInterval(interval);
      sendMsg('complete_break');
      removeOverlay();
    }
  }, 1000);

  // Helpers
  function removeOverlay() {
    clearInterval(interval);
    root.classList.remove('eyeguard-active');
    setTimeout(() => root.remove(), 500);
  }

  function sendMsg(type) {
    try { chrome.runtime.sendMessage({ type }); } catch (e) { /* */ }
  }

  // Buttons
  root.querySelector('#eyeguard-done')?.addEventListener('click', () => { sendMsg('complete_break'); removeOverlay(); });
  root.querySelector('#eyeguard-snooze')?.addEventListener('click', () => { sendMsg('snooze_break'); removeOverlay(); });
  root.querySelector('#eyeguard-skip')?.addEventListener('click', () => { sendMsg('skip_break'); removeOverlay(); });

  // ESC to dismiss (normal mode only)
  if (data.mode === 'normal') {
    const esc = (e) => { if (e.key === 'Escape') { sendMsg('dismiss_overlay'); removeOverlay(); document.removeEventListener('keydown', esc); } };
    document.addEventListener('keydown', esc);
  }
}

// --- Break window (strict mode) ---

let breakWindowId = null;

async function openBreakWindow(breakType, duration, config) {
  // Close previous break window if still open
  if (breakWindowId) {
    try { await chrome.windows.remove(breakWindowId); } catch (e) { /* already closed */ }
    breakWindowId = null;
  }

  const breakUrl = chrome.runtime.getURL(
    `break/break.html?type=${breakType}&duration=${duration}&mode=${config.overlayMode}`
  );

  try {
    // Get current display dimensions for full-screen effect
    const currentWindow = await chrome.windows.getCurrent();
    const win = await chrome.windows.create({
      url: breakUrl,
      type: 'popup',
      focused: true,
      width: currentWindow.width || 1280,
      height: currentWindow.height || 800,
      left: currentWindow.left || 0,
      top: currentWindow.top || 0,
    });
    breakWindowId = win.id;

    // Handle manual close (X button) — count as skip, end break properly
    chrome.windows.onRemoved.addListener(function onRemoved(windowId) {
      if (windowId === breakWindowId) {
        breakWindowId = null;
        chrome.windows.onRemoved.removeListener(onRemoved);
        // If break is still active, the user closed the window manually → skip
        getSession().then(session => {
          if (session.currentBreak) {
            endCurrentBreak(false);
          }
        });
      }
    });
  } catch (err) {
    console.error('[EyeGuard] Error opening break window:', err);
    // Fallback to native notification
    const info = BREAK_INFO[breakType];
    await showNativeNotification(breakType, info, true);
  }
}

// Close break window when break ends (from service worker side)
async function closeBreakWindow() {
  if (breakWindowId) {
    try { await chrome.windows.remove(breakWindowId); } catch (e) { /* already closed */ }
    breakWindowId = null;
  }
}

// --- Native notifications ---

async function showNativeNotification(breakType, info, persist = false) {
  try {
    await chrome.notifications.create(`eyeguard_${breakType}_${Date.now()}`, {
      type: 'basic',
      iconUrl: 'icons/icon-128.png',
      title: `Eye Guard — ${info.label}`,
      message: info.message,
      priority: 2,
      requireInteraction: persist,
    });
  } catch (err) {
    console.error('[EyeGuard] Notification error:', err);
  }
}

// --- Badge ---

async function updateBadge(status) {
  const colors = {
    active: '#00b49b',
    paused: '#fcc419',
    break: '#339af0',
  };

  const texts = {
    active: '',
    paused: '⏸',
    break: '👁',
  };

  try {
    await chrome.action.setBadgeBackgroundColor({ color: colors[status] || '#00b49b' });
    await chrome.action.setBadgeText({ text: texts[status] || '' });
  } catch (err) {
    // Badge API might not be available in all contexts
  }
}

// --- Helpers ---

function getBreakDuration(breakType, config) {
  switch (breakType) {
    case BREAK_TYPES.EYE_REST: return config.eyeRestDuration;
    case BREAK_TYPES.SHORT_BREAK: return config.shortBreakDuration;
    case BREAK_TYPES.LONG_BREAK: return config.longBreakDuration;
    default: return 20;
  }
}

function getStatsKey(breakType, completed) {
  const prefix = breakType === BREAK_TYPES.EYE_REST ? 'eyeRests'
    : breakType === BREAK_TYPES.SHORT_BREAK ? 'shortBreaks'
    : 'longBreaks';
  return completed ? `${prefix}Completed` : `${prefix}Skipped`;
}

function isWithinSchedule(config) {
  const now = new Date();
  const day = now.getDay();
  if (!config.activeDays.includes(day)) return false;

  const currentMinutes = now.getHours() * 60 + now.getMinutes();
  const [startH, startM] = config.scheduleStart.split(':').map(Number);
  const [endH, endM] = config.scheduleEnd.split(':').map(Number);
  const startMinutes = startH * 60 + startM;
  const endMinutes = endH * 60 + endM;

  return currentMinutes >= startMinutes && currentMinutes <= endMinutes;
}

async function isFullscreen() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (!tab || !tab.id) return false;

    const [result] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => !!document.fullscreenElement,
    });

    return result?.result || false;
  } catch {
    return false;
  }
}

async function handleScheduleCheck(config) {
  const withinSchedule = isWithinSchedule(config);
  const session = await getSession();

  if (!withinSchedule && session.isActive && !session.isPaused) {
    // Outside schedule — pause
    await pauseSession();
  } else if (withinSchedule && session.isActive && session.isPaused) {
    // Back in schedule — resume (only if was auto-paused)
    await resumeSession();
  }
}

async function onConfigUpdated() {
  const config = await getConfig();
  const session = await getSession();
  if (session.isActive && !session.isPaused) {
    await setupAlarms();
  }
}

async function getFullState() {
  const config = await getConfig();
  const session = await getSession();
  const todayStats = await getTodayStats();
  const alarms = await chrome.alarms.getAll();

  // Calculate next break
  let nextBreak = null;
  if (alarms.length > 0) {
    const upcoming = alarms
      .filter(a => !a.name.includes('_end') && !a.name.includes('_check') && !a.name.includes('_snooze'))
      .sort((a, b) => a.scheduledTime - b.scheduledTime);

    if (upcoming.length > 0) {
      const next = upcoming[0];
      nextBreak = {
        type: next.name === ALARMS.RULE_20_20_20 ? BREAK_TYPES.EYE_REST
          : next.name === ALARMS.SHORT_BREAK ? BREAK_TYPES.SHORT_BREAK
          : BREAK_TYPES.LONG_BREAK,
        at: next.scheduledTime,
        inMs: next.scheduledTime - Date.now(),
      };
    }
  }

  return {
    isActive: session.isActive,
    isPaused: session.isPaused,
    currentBreak: session.currentBreak,
    nextBreak,
    todayStats,
    config,
    sessionStartedAt: session.sessionStartedAt,
  };
}

function broadcastState() {
  getFullState().then(state => {
    chrome.runtime.sendMessage({ type: MESSAGES.STATE_UPDATE, state }).catch(() => {});
  });
}
