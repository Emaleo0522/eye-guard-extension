/**
 * Eye Guard Extension — Shared Constants
 * Used by service worker, popup, options, and content script
 */

// Storage key prefix
export const STORAGE_PREFIX = 'eyeguard_';

// Storage keys
export const STORAGE_KEYS = {
  CONFIG: `${STORAGE_PREFIX}config`,
  STATS: `${STORAGE_PREFIX}stats`,
  SESSION: `${STORAGE_PREFIX}session`,
  STREAK: `${STORAGE_PREFIX}streak`,
};

// Alarm names
export const ALARMS = {
  RULE_20_20_20: 'eyeguard_rule_20_20_20',
  SHORT_BREAK: 'eyeguard_short_break',
  LONG_BREAK: 'eyeguard_long_break',
  BREAK_END: 'eyeguard_break_end',
  SCHEDULE_CHECK: 'eyeguard_schedule_check',
};

// Break types
export const BREAK_TYPES = {
  EYE_REST: 'eye_rest',       // 20-20-20 rule
  SHORT_BREAK: 'short_break', // 5 min every 1-2h
  LONG_BREAK: 'long_break',   // 15 min every 3-4h
};

// Break info (defaults)
export const BREAK_INFO = {
  [BREAK_TYPES.EYE_REST]: {
    label: 'Descanso visual',
    icon: '👁️',
    message: 'Mirá algo a 6 metros de distancia',
    secondaryMessage: 'Pestañeá 5-10 veces lentamente',
    defaultDuration: 20, // seconds
  },
  [BREAK_TYPES.SHORT_BREAK]: {
    label: 'Pausa corta',
    icon: '☕',
    message: 'Levantate, estirate, tomá agua',
    secondaryMessage: 'Tu cuerpo te lo agradece',
    defaultDuration: 5 * 60, // 5 minutes in seconds
  },
  [BREAK_TYPES.LONG_BREAK]: {
    label: 'Pausa larga',
    icon: '🚶',
    message: 'Caminá un poco, alejate de la pantalla',
    secondaryMessage: 'Es buen momento para descansar de verdad',
    defaultDuration: 15 * 60, // 15 minutes in seconds
  },
};

// Default configuration
export const DEFAULT_CONFIG = {
  // Intervals (in minutes)
  eyeRestInterval: 20,      // 20-20-20 rule
  shortBreakInterval: 60,   // every 1 hour
  longBreakInterval: 180,   // every 3 hours

  // Durations (in seconds)
  eyeRestDuration: 20,
  shortBreakDuration: 5 * 60,
  longBreakDuration: 15 * 60,

  // Notification preferences
  notificationType: 'overlay', // 'overlay' | 'native' | 'both'
  overlayMode: 'normal',       // 'normal' | 'strict'
  soundEnabled: true,
  soundVolume: 0.5,

  // Schedule
  scheduleEnabled: false,
  scheduleStart: '09:00',
  scheduleEnd: '18:00',
  activeDays: [1, 2, 3, 4, 5], // Mon-Fri (0=Sun, 6=Sat)

  // Features
  fullscreenPause: true,
  minimalistMode: false,

  // Session
  isActive: true,
};

// Messages between service worker and content/popup
export const MESSAGES = {
  // Service worker → content script
  SHOW_OVERLAY: 'show_overlay',
  HIDE_OVERLAY: 'hide_overlay',

  // Popup/content → service worker
  GET_STATE: 'get_state',
  START_SESSION: 'start_session',
  PAUSE_SESSION: 'pause_session',
  RESUME_SESSION: 'resume_session',
  SNOOZE_BREAK: 'snooze_break',
  COMPLETE_BREAK: 'complete_break',
  SKIP_BREAK: 'skip_break',
  DISMISS_OVERLAY: 'dismiss_overlay',

  // Config updates
  CONFIG_UPDATED: 'config_updated',

  // State responses
  STATE_UPDATE: 'state_update',
};

// Snooze duration in minutes
export const SNOOZE_DURATION = 5;

// Wellness phrases bank
export const WELLNESS_PHRASES = [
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
  'Estirá las manos, mirá lejos',
  'Un break inteligente para seguir mejor',
  'Hidratá tus ojos: pestañeá',
  'Alejá la vista, despejá la mente',
  'Tu futuro yo te agradece este descanso',
];

// Day names for schedule
export const DAY_NAMES = ['Dom', 'Lun', 'Mar', 'Mié', 'Jue', 'Vie', 'Sáb'];
export const DAY_NAMES_FULL = ['Domingo', 'Lunes', 'Martes', 'Miércoles', 'Jueves', 'Viernes', 'Sábado'];
