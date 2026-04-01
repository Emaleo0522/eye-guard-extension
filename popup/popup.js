/**
 * Eye Guard Extension — Popup Script
 * Controls the popup panel UI and communicates with service worker
 */

import { MESSAGES, BREAK_INFO, BREAK_TYPES, WELLNESS_PHRASES } from '../shared/constants.js';
import { getStreak } from '../shared/storage.js';

// --- DOM refs ---
const statusCard = document.getElementById('status-card');
const statusIcon = document.getElementById('status-icon');
const countdown = document.getElementById('countdown');
const statusLabel = document.getElementById('status-label');
const breakLabel = document.getElementById('break-label');
const btnToggle = document.getElementById('btn-toggle');
const btnToggleText = document.getElementById('btn-toggle-text');
const btnStrict = document.getElementById('btn-strict');
const strictIndicator = document.getElementById('strict-indicator');
const btnSkip = document.getElementById('btn-skip');
const btnSettings = document.getElementById('btn-settings');
const statCompleted = document.getElementById('stat-completed');
const statSkipped = document.getElementById('stat-skipped');
const statStreak = document.getElementById('stat-streak');
const nextBreaks = document.getElementById('next-breaks');
const wellnessPhrase = document.getElementById('wellness-phrase');

let state = null;
let countdownTimer = null;

// --- Init ---
async function init() {
  // Get state from service worker
  state = await sendMessage(MESSAGES.GET_STATE);
  if (state) {
    renderState();
  }

  // Load streak
  const streak = await getStreak();
  statStreak.textContent = streak.current;

  // Set wellness phrase
  wellnessPhrase.textContent = `"${getRandomPhrase()}"`;

  // Setup event listeners
  setupListeners();

  // Start countdown update loop
  startCountdownLoop();
}

function setupListeners() {
  btnToggle.addEventListener('click', async () => {
    if (!state) return;

    if (state.currentBreak) {
      // During a break, button completes break
      state = await sendMessage(MESSAGES.COMPLETE_BREAK);
    } else if (state.isPaused) {
      state = await sendMessage(MESSAGES.RESUME_SESSION);
    } else {
      state = await sendMessage(MESSAGES.PAUSE_SESSION);
    }
    renderState();
  });

  btnStrict.addEventListener('click', async () => {
    if (!state) return;
    const newMode = state.config.overlayMode === 'strict' ? 'normal' : 'strict';
    // Update config in storage (promise-based API)
    const result = await chrome.storage.local.get('eyeguard_config');
    const config = result.eyeguard_config || {};
    config.overlayMode = newMode;
    await chrome.storage.local.set({ eyeguard_config: config });
    state.config.overlayMode = newMode;
    await sendMessage(MESSAGES.CONFIG_UPDATED);
    renderStrictButton();
  });

  btnSkip.addEventListener('click', async () => {
    if (!state || !state.currentBreak) return;
    state = await sendMessage(MESSAGES.SKIP_BREAK);
    renderState();
  });

  btnSettings.addEventListener('click', () => {
    chrome.runtime.openOptionsPage();
  });

  // Listen for state updates
  chrome.runtime.onMessage.addListener((message) => {
    if (message.type === MESSAGES.STATE_UPDATE && message.state) {
      state = message.state;
      renderState();
    }
  });
}

// --- Rendering ---
function renderState() {
  if (!state) return;

  renderStatusCard();
  renderControls();
  renderStats();
  renderNextBreaks();
  renderStrictButton();
}

function renderStatusCard() {
  statusCard.classList.remove('paused', 'on-break');

  if (state.currentBreak) {
    // On break
    statusCard.classList.add('on-break');
    const info = BREAK_INFO[state.currentBreak.type];
    statusIcon.textContent = info.icon;
    statusLabel.textContent = info.message;
    breakLabel.textContent = info.label;
    breakLabel.classList.remove('hidden');

    const elapsed = Math.floor((Date.now() - state.currentBreak.startedAt) / 1000);
    const remaining = Math.max(0, state.currentBreak.duration - elapsed);
    countdown.textContent = formatTime(remaining);
  } else if (state.isPaused) {
    // Paused
    statusCard.classList.add('paused');
    statusIcon.textContent = '⏸️';
    countdown.textContent = '--:--';
    statusLabel.textContent = 'Sesión en pausa';
    breakLabel.classList.add('hidden');
  } else if (state.nextBreak) {
    // Active — show next break
    const info = BREAK_INFO[state.nextBreak.type];
    statusIcon.textContent = '👁️';
    const remaining = Math.max(0, Math.floor(state.nextBreak.inMs / 1000));
    countdown.textContent = formatTime(remaining);
    statusLabel.textContent = `Próximo: ${info.label}`;
    breakLabel.classList.add('hidden');
  } else {
    // Active, no upcoming
    statusIcon.textContent = '👁️';
    countdown.textContent = '--:--';
    statusLabel.textContent = 'Eye Guard activo';
    breakLabel.classList.add('hidden');
  }
}

function renderControls() {
  if (state.currentBreak) {
    btnToggleText.textContent = 'Listo';
    btnToggle.className = 'btn btn-primary btn-lg';
    btnSkip.disabled = false;
  } else if (state.isPaused) {
    btnToggleText.textContent = 'Reanudar';
    btnToggle.className = 'btn btn-primary btn-lg';
    btnSkip.disabled = true;
  } else {
    btnToggleText.textContent = 'Pausar';
    btnToggle.className = 'btn btn-secondary btn-lg';
    btnSkip.disabled = true;
  }
  btnToggle.style.width = '100%';
}

function renderStats() {
  if (!state.todayStats) return;
  const s = state.todayStats;
  const completed = (s.eyeRestsCompleted || 0) + (s.shortBreaksCompleted || 0) + (s.longBreaksCompleted || 0);
  const skipped = (s.eyeRestsSkipped || 0) + (s.shortBreaksSkipped || 0) + (s.longBreaksSkipped || 0);
  statCompleted.textContent = completed;
  statSkipped.textContent = skipped;
}

function renderStrictButton() {
  if (!state) return;
  const isStrict = state.config.overlayMode === 'strict';
  strictIndicator.classList.toggle('active', isStrict);
}

function renderNextBreaks() {
  // Show all upcoming alarms
  if (!state.nextBreak) {
    nextBreaks.innerHTML = '<div class="text-xs text-muted">Sin descansos programados</div>';
    return;
  }

  const items = [];

  // Create items for each break type based on config
  const breakTypes = [
    { type: BREAK_TYPES.EYE_REST, interval: state.config.eyeRestInterval },
    { type: BREAK_TYPES.SHORT_BREAK, interval: state.config.shortBreakInterval },
    { type: BREAK_TYPES.LONG_BREAK, interval: state.config.longBreakInterval },
  ];

  breakTypes.forEach(({ type, interval }) => {
    const info = BREAK_INFO[type];
    items.push(`
      <div class="next-break-item">
        <span class="break-icon">${info.icon}</span>
        <span>${info.label}</span>
        <span class="break-time">cada ${interval} min</span>
      </div>
    `);
  });

  nextBreaks.innerHTML = items.join('');
}

// --- Countdown loop ---
function startCountdownLoop() {
  if (countdownTimer) clearInterval(countdownTimer);

  countdownTimer = setInterval(() => {
    if (!state) return;

    if (state.currentBreak) {
      const elapsed = Math.floor((Date.now() - state.currentBreak.startedAt) / 1000);
      const remaining = Math.max(0, state.currentBreak.duration - elapsed);
      countdown.textContent = formatTime(remaining);
    } else if (state.nextBreak && !state.isPaused) {
      const remaining = Math.max(0, Math.floor((state.nextBreak.at - Date.now()) / 1000));
      countdown.textContent = formatTime(remaining);
      if (remaining <= 0) {
        // Refresh state
        sendMessage(MESSAGES.GET_STATE).then(s => {
          if (s) { state = s; renderState(); }
        });
      }
    }
  }, 1000);
}

// --- Helpers ---
function formatTime(totalSeconds) {
  if (totalSeconds < 0) totalSeconds = 0;
  const h = Math.floor(totalSeconds / 3600);
  const m = Math.floor((totalSeconds % 3600) / 60);
  const s = totalSeconds % 60;

  if (h > 0) {
    return `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

function getRandomPhrase() {
  return WELLNESS_PHRASES[Math.floor(Math.random() * WELLNESS_PHRASES.length)];
}

async function sendMessage(type) {
  try {
    return await chrome.runtime.sendMessage({ type });
  } catch (err) {
    console.error('[EyeGuard Popup] Error:', err);
    return null;
  }
}

// --- Start ---
init();
