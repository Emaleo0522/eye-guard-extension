/**
 * Eye Guard Extension — Options Page Script
 * Manages configuration persistence and UI
 */

import { DEFAULT_CONFIG, MESSAGES } from '../shared/constants.js';
import { getConfig, saveConfig } from '../shared/storage.js';
import { renderStats } from './stats.js';

// --- DOM refs ---
const saveStatus = document.getElementById('save-status');
const scheduleDetails = document.getElementById('schedule-details');
const volumeRow = document.getElementById('volume-row');

// Range inputs with labels
const rangeInputs = {
  eyeRestInterval: { unit: 'min' },
  eyeRestDuration: { unit: 'seg' },
  shortBreakInterval: { unit: 'min' },
  shortBreakDuration: { unit: 'min' },
  longBreakInterval: { unit: 'min' },
  longBreakDuration: { unit: 'min' },
  soundVolume: { unit: '%', multiplier: 100 },
};

// Toggle inputs
const toggleInputs = [
  'overlayModeStrict',
  'soundEnabled',
  'scheduleEnabled',
  'fullscreenPause',
  'minimalistMode',
];

let saveTimeout = null;

// --- Init ---
async function init() {
  const config = await getConfig();
  populateForm(config);
  setupListeners();

  // Render stats section
  const statsSection = document.getElementById('stats-section');
  if (statsSection) {
    await renderStats(statsSection);
  }
}

function populateForm(config) {
  // Range inputs
  Object.entries(rangeInputs).forEach(([id, meta]) => {
    const input = document.getElementById(id);
    const label = document.getElementById(`${id}-value`);
    if (!input) return;

    let value;
    if (id === 'shortBreakDuration' || id === 'longBreakDuration') {
      // Stored in seconds, display in minutes
      value = config[id] / 60;
    } else {
      value = config[id];
    }

    input.value = value;
    if (label) {
      const displayVal = meta.multiplier ? Math.round(value * meta.multiplier) : value;
      label.textContent = `${displayVal} ${meta.unit}`;
    }
  });

  // Select
  const notifType = document.getElementById('notificationType');
  if (notifType) notifType.value = config.notificationType;

  // Toggles
  const strictToggle = document.getElementById('overlayModeStrict');
  if (strictToggle) strictToggle.checked = config.overlayMode === 'strict';

  const soundToggle = document.getElementById('soundEnabled');
  if (soundToggle) soundToggle.checked = config.soundEnabled;

  const scheduleToggle = document.getElementById('scheduleEnabled');
  if (scheduleToggle) {
    scheduleToggle.checked = config.scheduleEnabled;
    scheduleDetails.classList.toggle('hidden', !config.scheduleEnabled);
  }

  const fullscreenToggle = document.getElementById('fullscreenPause');
  if (fullscreenToggle) fullscreenToggle.checked = config.fullscreenPause;

  const minimalistToggle = document.getElementById('minimalistMode');
  if (minimalistToggle) minimalistToggle.checked = config.minimalistMode;

  // Schedule times
  const schedStart = document.getElementById('scheduleStart');
  if (schedStart) schedStart.value = config.scheduleStart;

  const schedEnd = document.getElementById('scheduleEnd');
  if (schedEnd) schedEnd.value = config.scheduleEnd;

  // Active days
  document.querySelectorAll('.day-btn').forEach(btn => {
    const day = parseInt(btn.dataset.day);
    btn.classList.toggle('active', config.activeDays.includes(day));
  });

  // Volume row visibility
  if (volumeRow) {
    volumeRow.classList.toggle('hidden', !config.soundEnabled);
  }
}

function setupListeners() {
  // Range inputs — live update label + autosave
  Object.entries(rangeInputs).forEach(([id, meta]) => {
    const input = document.getElementById(id);
    const label = document.getElementById(`${id}-value`);
    if (!input) return;

    input.addEventListener('input', () => {
      const val = parseFloat(input.value);
      if (label) {
        const displayVal = meta.multiplier ? Math.round(val * meta.multiplier) : val;
        label.textContent = `${displayVal} ${meta.unit}`;
      }
      debounceSave();
    });
  });

  // Select
  document.getElementById('notificationType')?.addEventListener('change', debounceSave);

  // Toggles
  toggleInputs.forEach(id => {
    document.getElementById(id)?.addEventListener('change', () => {
      // Special: schedule toggle shows/hides details
      if (id === 'scheduleEnabled') {
        const checked = document.getElementById(id).checked;
        scheduleDetails.classList.toggle('hidden', !checked);
      }
      // Special: sound toggle shows/hides volume
      if (id === 'soundEnabled') {
        const checked = document.getElementById(id).checked;
        volumeRow?.classList.toggle('hidden', !checked);
      }
      debounceSave();
    });
  });

  // Schedule time inputs
  document.getElementById('scheduleStart')?.addEventListener('change', debounceSave);
  document.getElementById('scheduleEnd')?.addEventListener('change', debounceSave);

  // Day buttons
  document.querySelectorAll('.day-btn').forEach(btn => {
    btn.addEventListener('click', () => {
      btn.classList.toggle('active');
      debounceSave();
    });
  });

  // Reset button
  document.getElementById('btn-reset')?.addEventListener('click', async () => {
    await saveConfig(DEFAULT_CONFIG);
    populateForm(DEFAULT_CONFIG);
    showSaveStatus();
    notifyServiceWorker();
  });
}

// --- Save logic ---
function debounceSave() {
  if (saveTimeout) clearTimeout(saveTimeout);
  saveTimeout = setTimeout(collectAndSave, 400);
}

async function collectAndSave() {
  const config = {};

  // Range values
  config.eyeRestInterval = parseInt(document.getElementById('eyeRestInterval')?.value || 20);
  config.eyeRestDuration = parseInt(document.getElementById('eyeRestDuration')?.value || 20);
  config.shortBreakInterval = parseInt(document.getElementById('shortBreakInterval')?.value || 60);
  config.shortBreakDuration = parseInt(document.getElementById('shortBreakDuration')?.value || 5) * 60; // to seconds
  config.longBreakInterval = parseInt(document.getElementById('longBreakInterval')?.value || 180);
  config.longBreakDuration = parseInt(document.getElementById('longBreakDuration')?.value || 15) * 60; // to seconds

  // Select
  config.notificationType = document.getElementById('notificationType')?.value || 'overlay';

  // Toggles
  config.overlayMode = document.getElementById('overlayModeStrict')?.checked ? 'strict' : 'normal';
  config.soundEnabled = document.getElementById('soundEnabled')?.checked ?? true;
  config.soundVolume = parseFloat(document.getElementById('soundVolume')?.value || 0.5);
  config.scheduleEnabled = document.getElementById('scheduleEnabled')?.checked ?? false;
  config.fullscreenPause = document.getElementById('fullscreenPause')?.checked ?? true;
  config.minimalistMode = document.getElementById('minimalistMode')?.checked ?? false;

  // Schedule
  config.scheduleStart = document.getElementById('scheduleStart')?.value || '09:00';
  config.scheduleEnd = document.getElementById('scheduleEnd')?.value || '18:00';

  // Active days
  const activeDays = [];
  document.querySelectorAll('.day-btn.active').forEach(btn => {
    activeDays.push(parseInt(btn.dataset.day));
  });
  config.activeDays = activeDays;

  await saveConfig(config);
  showSaveStatus();
  notifyServiceWorker();
}

function showSaveStatus() {
  saveStatus.classList.remove('hidden');
  saveStatus.style.opacity = '1';
  setTimeout(() => {
    saveStatus.style.opacity = '0';
    setTimeout(() => saveStatus.classList.add('hidden'), 300);
  }, 1500);
}

function notifyServiceWorker() {
  try {
    chrome.runtime.sendMessage({ type: MESSAGES.CONFIG_UPDATED });
  } catch (e) {
    // Service worker might not be active
  }
}

// --- Start ---
init();
