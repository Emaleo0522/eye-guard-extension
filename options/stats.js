/**
 * Eye Guard Extension — Stats Module
 * Renders statistics chart and summary in options page
 */

import { getStatsHistory, getStreak, getTodayStats } from '../shared/storage.js';
import { BREAK_TYPES } from '../shared/constants.js';

/**
 * Render stats section into a container element
 * @param {HTMLElement} container
 */
export async function renderStats(container) {
  const history = await getStatsHistory(7);
  const streak = await getStreak();
  const today = await getTodayStats();

  const totalCompleted = (today.eyeRestsCompleted || 0) +
    (today.shortBreaksCompleted || 0) +
    (today.longBreaksCompleted || 0);
  const totalSkipped = (today.eyeRestsSkipped || 0) +
    (today.shortBreaksSkipped || 0) +
    (today.longBreaksSkipped || 0);
  const total = totalCompleted + totalSkipped;
  const rate = total > 0 ? Math.round((totalCompleted / total) * 100) : 0;

  container.innerHTML = `
    <h2 class="section-header">Estadísticas</h2>

    <!-- Today summary -->
    <div class="stats-summary grid grid-cols-3 gap-3 mb-6">
      <div class="stat-item card">
        <div class="stat-value">${totalCompleted}</div>
        <div class="stat-label">Completados hoy</div>
      </div>
      <div class="stat-item card">
        <div class="stat-value">${totalSkipped}</div>
        <div class="stat-label">Saltados hoy</div>
      </div>
      <div class="stat-item card">
        <div class="stat-value">${rate}%</div>
        <div class="stat-label">Cumplimiento</div>
      </div>
    </div>

    <!-- Streak -->
    <div class="flex items-center justify-between mb-4">
      <span class="text-sm font-medium">Racha actual</span>
      <span class="streak-badge">${streak.current} día${streak.current !== 1 ? 's' : ''}</span>
    </div>
    <div class="flex items-center justify-between mb-6">
      <span class="text-sm text-muted">Mejor racha</span>
      <span class="text-sm font-semibold">${streak.best} día${streak.best !== 1 ? 's' : ''}</span>
    </div>

    <!-- 7-day chart -->
    <div class="text-xs text-muted font-medium mb-2">Últimos 7 días</div>
    <div class="chart-wrapper card p-4">
      <div class="chart-container" id="stats-chart"></div>
    </div>

    <!-- Breakdown today -->
    <div class="text-xs text-muted font-medium mt-6 mb-2">Detalle de hoy</div>
    <div class="breakdown-grid">
      <div class="breakdown-item">
        <span class="breakdown-icon">👁️</span>
        <span class="text-sm">Descansos visuales</span>
        <span class="text-sm font-semibold">${today.eyeRestsCompleted || 0} / ${(today.eyeRestsCompleted || 0) + (today.eyeRestsSkipped || 0)}</span>
      </div>
      <div class="breakdown-item">
        <span class="breakdown-icon">☕</span>
        <span class="text-sm">Pausas cortas</span>
        <span class="text-sm font-semibold">${today.shortBreaksCompleted || 0} / ${(today.shortBreaksCompleted || 0) + (today.shortBreaksSkipped || 0)}</span>
      </div>
      <div class="breakdown-item">
        <span class="breakdown-icon">🚶</span>
        <span class="text-sm">Pausas largas</span>
        <span class="text-sm font-semibold">${today.longBreaksCompleted || 0} / ${(today.longBreaksCompleted || 0) + (today.longBreaksSkipped || 0)}</span>
      </div>
      <div class="breakdown-item">
        <span class="breakdown-icon">⏰</span>
        <span class="text-sm">Snoozes usados</span>
        <span class="text-sm font-semibold">${today.snoozesUsed || 0}</span>
      </div>
    </div>
  `;

  // Render chart bars
  renderChart(history);
}

function renderChart(history) {
  const chartEl = document.getElementById('stats-chart');
  if (!chartEl) return;

  const maxVal = Math.max(1, ...history.map(d =>
    (d.eyeRestsCompleted || 0) + (d.shortBreaksCompleted || 0) + (d.longBreaksCompleted || 0)
  ));

  const isToday = (idx) => idx === history.length - 1;

  chartEl.innerHTML = history.map((day, idx) => {
    const completed = (day.eyeRestsCompleted || 0) + (day.shortBreaksCompleted || 0) + (day.longBreaksCompleted || 0);
    const heightPct = Math.max(4, (completed / maxVal) * 100);
    const todayClass = isToday(idx) ? 'today' : '';

    return `
      <div class="chart-bar ${todayClass}" style="height:${heightPct}%" title="${completed} completados">
        <span class="chart-bar-label">${day.dayName}</span>
      </div>
    `;
  }).join('');
}
