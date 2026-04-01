/**
 * Eye Guard — Break Page Script
 * Full-screen break view opened by service worker
 * Receives break info via URL params, communicates back via chrome.runtime messages
 */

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

const BREAK_DATA = {
  eye_rest: {
    icon: '👁️',
    title: 'Descanso visual',
    message: 'Mirá algo a 6 metros de distancia',
    secondary: 'Pestañeá 5-10 veces lentamente',
  },
  short_break: {
    icon: '☕',
    title: 'Pausa corta',
    message: 'Levantate, estirate, tomá agua',
    secondary: 'Tu cuerpo te lo agradece',
  },
  long_break: {
    icon: '🚶',
    title: 'Pausa larga',
    message: 'Caminá un poco, alejate de la pantalla',
    secondary: 'Es buen momento para descansar de verdad',
  },
};

// Parse URL params
const params = new URLSearchParams(window.location.search);
const breakType = params.get('type') || 'eye_rest';
const duration = parseInt(params.get('duration') || '20', 10);
const mode = params.get('mode') || 'strict';

const data = BREAK_DATA[breakType] || BREAK_DATA.eye_rest;

// DOM elements
const iconEl = document.getElementById('break-icon');
const titleEl = document.getElementById('break-title');
const messageEl = document.getElementById('break-message');
const secondaryEl = document.getElementById('break-secondary');
const timerEl = document.getElementById('break-timer');
const phraseEl = document.getElementById('break-phrase');
const ringFill = document.getElementById('ring-fill');
const btnDone = document.getElementById('btn-done');
const btnSnooze = document.getElementById('btn-snooze');
const btnSkip = document.getElementById('btn-skip');

// Ring circumference (2 * PI * r where r=52)
const CIRCUMFERENCE = 2 * Math.PI * 52;

let remaining = duration;
let intervalId = null;

// --- Init ---
function init() {
  iconEl.textContent = data.icon;
  titleEl.textContent = data.title;
  messageEl.textContent = data.message;
  secondaryEl.textContent = data.secondary;
  phraseEl.textContent = `"${WELLNESS_PHRASES[Math.floor(Math.random() * WELLNESS_PHRASES.length)]}"`;

  ringFill.style.strokeDasharray = CIRCUMFERENCE;
  updateTimer();
  playChime();

  intervalId = setInterval(() => {
    remaining--;
    updateTimer();

    if (remaining <= 0) {
      clearInterval(intervalId);
      sendAction('complete_break');
    }
  }, 1000);

  btnDone.addEventListener('click', () => {
    clearInterval(intervalId);
    sendAction('complete_break');
  });

  btnSnooze.addEventListener('click', () => {
    clearInterval(intervalId);
    sendAction('snooze_break');
  });

  btnSkip.addEventListener('click', () => {
    clearInterval(intervalId);
    sendAction('skip_break');
  });
}

function updateTimer() {
  const secs = Math.max(0, remaining);
  const m = Math.floor(secs / 60);
  const s = secs % 60;

  if (m > 0) {
    timerEl.textContent = `${m}:${String(s).padStart(2, '0')}`;
  } else {
    timerEl.textContent = `${s}s`;
  }

  // Update ring progress
  const progress = duration > 0 ? secs / duration : 0;
  const offset = CIRCUMFERENCE * (1 - progress);
  ringFill.style.strokeDashoffset = offset;
}

function sendAction(type) {
  chrome.runtime.sendMessage({ type }, () => {
    window.close();
  });
}

function playChime() {
  try {
    chrome.storage.local.get('eyeguard_config', (result) => {
      const config = result?.eyeguard_config || {};
      if (config.soundEnabled === false) return;

      const volume = config.soundVolume || 0.5;
      const ctx = new AudioContext();
      const now = ctx.currentTime;
      const freqs = [523.25, 659.25];
      const durs = [0.15, 0.25];
      let offset = 0;

      freqs.forEach((freq, i) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq, now + offset);
        gain.gain.setValueAtTime(0, now + offset);
        gain.gain.linearRampToValueAtTime(volume * 0.3, now + offset + 0.02);
        gain.gain.exponentialRampToValueAtTime(0.001, now + offset + durs[i]);
        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + offset);
        osc.stop(now + offset + durs[i]);
        offset += durs[i] + 0.05;
      });
    });
  } catch (e) {
    // silent
  }
}

init();
