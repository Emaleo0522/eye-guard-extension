/**
 * Eye Guard Extension — Content Script
 * Injects overlay into web pages for break reminders
 * Runs in isolated world — communicates via chrome.runtime messages
 */

(() => {
  // Prevent double injection
  if (window.__eyeguardInjected) return;
  window.__eyeguardInjected = true;

  const WELLNESS_PHRASES = [
    'Tus ojos merecen un descanso',
    'Respirá profundo, mirá lejos',
    'Un momento para vos',
    'La pausa también es productividad',
    'Cuidar tus ojos es cuidarte',
    'Cada descanso cuenta',
    'Tu vista te lo agradece',
    'Pequeñas pausas, grandes beneficios',
    'Mirá por la ventana un momento',
    'Relajá los hombros, relajá la vista',
    'Pestañeá suavecito, sin apuro',
    'La pantalla puede esperar',
    'Dale un respiro a tus ojos',
    'Descansar no es perder tiempo',
    'Tu bienestar es prioridad',
  ];

  let overlayRoot = null;
  let countdownInterval = null;
  let currentBreakData = null;
  let audioContext = null;

  // --- Sound ---
  function playChime(volume = 0.5) {
    try {
      if (!audioContext) {
        audioContext = new (window.AudioContext || window.webkitAudioContext)();
      }
      const now = audioContext.currentTime;
      const frequencies = [523.25, 659.25]; // C5, E5
      const durations = [0.15, 0.25];
      let offset = 0;
      frequencies.forEach((freq, i) => {
        const osc = audioContext.createOscillator();
        const noteGain = audioContext.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + offset);
        noteGain.gain.setValueAtTime(0, now + offset);
        noteGain.gain.linearRampToValueAtTime(volume * 0.3, now + offset + 0.02);
        noteGain.gain.exponentialRampToValueAtTime(0.001, now + offset + durations[i]);
        osc.connect(noteGain);
        noteGain.connect(audioContext.destination);
        osc.start(now + offset);
        osc.stop(now + offset + durations[i]);
        offset += durations[i] + 0.05;
      });
    } catch (err) {
      // Silent fail
    }
  }

  // --- Create overlay DOM ---
  function createOverlay() {
    if (overlayRoot) return overlayRoot;

    overlayRoot = document.createElement('div');
    overlayRoot.className = 'eyeguard-overlay-root';
    overlayRoot.id = 'eyeguard-overlay';
    overlayRoot.setAttribute('role', 'dialog');
    overlayRoot.setAttribute('aria-label', 'Eye Guard — Descanso visual');

    document.body.appendChild(overlayRoot);
    return overlayRoot;
  }

  function getRandomPhrase() {
    return WELLNESS_PHRASES[Math.floor(Math.random() * WELLNESS_PHRASES.length)];
  }

  function formatTime(seconds) {
    if (seconds < 0) seconds = 0;
    const m = Math.floor(seconds / 60);
    const s = seconds % 60;
    if (m > 0) {
      return `${m}:${String(s).padStart(2, '0')}`;
    }
    return `${s}s`;
  }

  // --- Show overlay ---
  function showOverlay(data) {
    const { breakType, duration, mode, info } = data;
    currentBreakData = data;

    const overlay = createOverlay();

    // Set mode class
    overlay.className = `eyeguard-overlay-root eyeguard-mode-${mode || 'normal'}`;

    const phrase = getRandomPhrase();
    let remainingSeconds = duration;

    overlay.innerHTML = `
      <div class="eyeguard-card">
        <span class="eyeguard-icon">${info.icon}</span>
        <span class="eyeguard-title">${info.label}</span>
        <span class="eyeguard-message">${info.message}<br>${info.secondaryMessage || ''}</span>
        <div class="eyeguard-progress-bar">
          <div class="eyeguard-progress-fill" id="eyeguard-progress" style="width: 100%"></div>
        </div>
        <span class="eyeguard-countdown" id="eyeguard-timer">${formatTime(remainingSeconds)}</span>
        <span class="eyeguard-phrase">"${phrase}"</span>
        <div class="eyeguard-actions">
          <button class="eyeguard-btn eyeguard-btn-primary" id="eyeguard-done">Listo</button>
          <button class="eyeguard-btn eyeguard-btn-secondary" id="eyeguard-snooze">5 min más</button>
          <button class="eyeguard-btn eyeguard-btn-ghost" id="eyeguard-skip">Saltar</button>
        </div>
      </div>
    `;

    // Play chime sound
    chrome.storage.local.get('eyeguard_config', (result) => {
      const config = result.eyeguard_config || {};
      if (config.soundEnabled !== false) {
        playChime(config.soundVolume || 0.5);
      }
    });

    // Activate with slight delay for animation
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        overlay.classList.add('eyeguard-active');
      });
    });

    // Setup countdown
    const timerEl = overlay.querySelector('#eyeguard-timer');
    const progressEl = overlay.querySelector('#eyeguard-progress');
    const totalDuration = duration;

    if (countdownInterval) clearInterval(countdownInterval);

    countdownInterval = setInterval(() => {
      remainingSeconds--;
      if (timerEl) timerEl.textContent = formatTime(remainingSeconds);
      if (progressEl) {
        const pct = Math.max(0, (remainingSeconds / totalDuration) * 100);
        progressEl.style.width = `${pct}%`;
      }

      if (remainingSeconds <= 0) {
        clearInterval(countdownInterval);
        countdownInterval = null;
        // Auto-complete
        sendMessage('complete_break');
        hideOverlay();
      }
    }, 1000);

    // Button handlers
    overlay.querySelector('#eyeguard-done')?.addEventListener('click', () => {
      sendMessage('complete_break');
      hideOverlay();
    });

    overlay.querySelector('#eyeguard-snooze')?.addEventListener('click', () => {
      sendMessage('snooze_break');
      hideOverlay();
    });

    overlay.querySelector('#eyeguard-skip')?.addEventListener('click', () => {
      sendMessage('skip_break');
      hideOverlay();
    });

    // ESC to dismiss (only in normal mode)
    const escHandler = (e) => {
      if (e.key === 'Escape' && mode === 'normal') {
        sendMessage('dismiss_overlay');
        hideOverlay();
        document.removeEventListener('keydown', escHandler);
      }
    };
    document.addEventListener('keydown', escHandler);
  }

  // --- Hide overlay ---
  function hideOverlay() {
    if (countdownInterval) {
      clearInterval(countdownInterval);
      countdownInterval = null;
    }

    if (overlayRoot) {
      overlayRoot.classList.remove('eyeguard-active');
      // Remove from DOM after animation
      setTimeout(() => {
        if (overlayRoot) {
          overlayRoot.innerHTML = '';
          overlayRoot.className = 'eyeguard-overlay-root';
        }
      }, 500);
    }

    currentBreakData = null;
  }

  // --- Communication with service worker ---
  function sendMessage(type) {
    try {
      chrome.runtime.sendMessage({ type });
    } catch (err) {
      console.error('[EyeGuard] Error sending message:', err);
    }
  }

  // Listen for messages from service worker
  chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
    try {
      switch (message.type) {
        case 'show_overlay':
          showOverlay(message);
          sendResponse({ ok: true });
          break;

        case 'hide_overlay':
          hideOverlay();
          sendResponse({ ok: true });
          break;

        default:
          sendResponse({ ok: false, error: 'unknown message' });
      }
    } catch (err) {
      console.error('[EyeGuard] Content script error:', err);
      sendResponse({ ok: false, error: err.message });
    }
    return true;
  });
})();
