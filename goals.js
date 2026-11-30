const GOALS_KEY = 'financehub-goals';

const state = { goals: [], editingId: null };
const els = {};

const t = (key, values) => window.miniappI18n?.t(key, values) ?? key;
const fmtUsd = (n) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(n || 0);

function collectElements() {
  [
    'goalsForm', 'goalsFormTitle', 'goalsName', 'goalsTarget', 'goalsSaved', 'goalsMonthly', 'goalsDate',
    'goalsError', 'goalsSaveButton', 'goalsCancelButton',
    'goalsAddButton', 'goalsList', 'goalsEmpty',
    'goalsTotalTarget', 'goalsTotalSaved', 'goalsTotalRemaining',
    'goalsStatus'
  ].forEach((id) => { els[id] = document.getElementById(id); });
}

function uid() {
  return `g-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function seedGoals() {
  return [
    { id: uid(), name: 'Emergency fund', target: 10000, saved: 4500, monthly: 500, date: '2026-12-31' },
    { id: uid(), name: 'New car', target: 25000, saved: 8000, monthly: 600, date: '2027-06-30' },
    { id: uid(), name: 'Vacation', target: 3000, saved: 1200, monthly: 200, date: '2026-09-30' }
  ];
}

async function loadGoals() {
  try {
    const raw = await window.miniappsAI?.storage?.getItem(GOALS_KEY);
    if (raw === null || raw === undefined) {
      state.goals = seedGoals();
      await saveGoals();
      return;
    }
    const parsed = JSON.parse(raw);
    state.goals = Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    state.goals = [];
  }
}

async function saveGoals() {
  try {
    await window.miniappsAI?.storage?.setItem(GOALS_KEY, JSON.stringify(state.goals));
  } catch (error) {
    showStatus(t('goals.saveFailed'), true);
  }
}

function showStatus(message, isError = false) {
  const line = els.goalsStatus;
  if (!line) return;
  line.textContent = message;
  line.classList.toggle('error', isError);
  line.hidden = false;
  window.clearTimeout(showStatus.timer);
  showStatus.timer = window.setTimeout(() => { line.hidden = true; }, 4200);
}

function computeSummary() {
  let target = 0, saved = 0;
  for (const g of state.goals) {
    target += g.target;
    saved += Math.min(g.saved, g.target);
  }
  return { target, saved, remaining: Math.max(0, target - saved) };
}

function formatDate(dateStr) {
  if (!dateStr) return '—';
  const d = new Date(dateStr + 'T00:00:00');
  if (isNaN(d.getTime())) return '—';
  return d.toLocaleDateString('en-US', { month: 'short', year: 'numeric' });
}

function monthsUntil(dateStr) {
  if (!dateStr) return null;
  const d = new Date(dateStr + 'T00:00:00');
  if (isNaN(d.getTime())) return null;
  const now = new Date();
  const diff = (d.getFullYear() - now.getFullYear()) * 12 + (d.getMonth() - now.getMonth());
  return Math.max(0, diff);
}

function renderSummary() {
  const { target, saved, remaining } = computeSummary();
  if (els.goalsTotalTarget) els.goalsTotalTarget.textContent = fmtUsd(target);
  if (els.goalsTotalSaved) els.goalsTotalSaved.textContent = fmtUsd(saved);
  if (els.goalsTotalRemaining) els.goalsTotalRemaining.textContent = fmtUsd(remaining);
}

function renderList() {
  const list = els.goalsList;
  if (!list) return;
  list.innerHTML = '';
  if (els.goalsEmpty) els.goalsEmpty.hidden = state.goals.length > 0;

  for (const g of state.goals) {
    const pct = g.target > 0 ? Math.min(100, (g.saved / g.target) * 100) : 0;
    const remaining = Math.max(0, g.target - g.saved);
    const months = monthsUntil(g.date);
    const li = document.createElement('li');
    li.className = 'goal-card';

    const main = document.createElement('div');
    main.className = 'goal-main';

    const badge = document.createElement('span');
    badge.className = 'goal-badge';
    badge.textContent = (g.name || '?').slice(0, 2).toUpperCase();

    const text = document.createElement('div');
    const name = document.createElement('p');
    name.className = 'holding-name';
    name.textContent = g.name || '—';
    const meta = document.createElement('p');
    meta.className = 'holding-meta';
    const parts = [];
    if (g.monthly > 0) parts.push(t('goals.monthlyAmount', { amount: fmtUsd(g.monthly) }));
    if (g.date) parts.push(t('goals.targetDate', { date: formatDate(g.date) }));
    if (months !== null && months > 0) parts.push(t('goals.monthsLeft', { count: months }));
    meta.textContent = parts.join(' · ');
    text.append(name, meta);
    main.append(badge, text);

    const right = document.createElement('div');
    right.className = 'goal-right';

    const values = document.createElement('div');
    values.className = 'goal-values';
    const savedEl = document.createElement('p');
    savedEl.className = 'goal-saved';
    savedEl.textContent = `${fmtUsd(g.saved)} / ${fmtUsd(g.target)}`;
    const remainingEl = document.createElement('p');
    remainingEl.className = 'goal-remaining';
    remainingEl.textContent = remaining > 0 ? t('goals.remaining', { amount: fmtUsd(remaining) }) : t('goals.complete');
    values.append(savedEl, remainingEl);

    const bar = document.createElement('div');
    bar.className = 'goal-bar';
    bar.setAttribute('role', 'progressbar');
    bar.setAttribute('aria-valuenow', String(Math.round(pct)));
    bar.setAttribute('aria-valuemin', '0');
    bar.setAttribute('aria-valuemax', '100');
    const fill = document.createElement('div');
    fill.className = 'goal-bar-fill';
    fill.style.width = `${pct}%`;
    bar.appendChild(fill);

    const actions = document.createElement('div');
    actions.className = 'holding-actions';
    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'icon-button';
    editBtn.textContent = t('actions.edit');
    editBtn.setAttribute('aria-label', t('actions.editAria', { name: g.name }));
    editBtn.addEventListener('click', () => startEdit(g.id));
    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'icon-button danger';
    deleteBtn.textContent = t('actions.delete');
    deleteBtn.setAttribute('aria-label', t('actions.deleteAria', { name: g.name }));
    deleteBtn.addEventListener('click', () => deleteGoal(g.id));
    actions.append(editBtn, deleteBtn);

    right.append(values, bar, actions);
    li.append(main, right);
    list.appendChild(li);
  }
}

function render() {
  renderSummary();
  renderList();
}

function openForm(mode) {
  if (!els.goalsForm) return;
  els.goalsForm.hidden = false;
  if (els.goalsError) els.goalsError.hidden = true;
  if (mode === 'add') {
    state.editingId = null;
    if (els.goalsFormTitle) els.goalsFormTitle.textContent = t('goals.titleAdd');
    if (els.goalsSaveButton) els.goalsSaveButton.textContent = t('goals.save');
    if (els.goalsName) els.goalsName.value = '';
    if (els.goalsTarget) els.goalsTarget.value = '';
    if (els.goalsSaved) els.goalsSaved.value = '';
    if (els.goalsMonthly) els.goalsMonthly.value = '';
    if (els.goalsDate) els.goalsDate.value = '';
    if (els.goalsName) els.goalsName.focus();
  }
}

function startEdit(id) {
  const g = state.goals.find((x) => x.id === id);
  if (!g) return;
  state.editingId = id;
  openForm('edit');
  if (els.goalsFormTitle) els.goalsFormTitle.textContent = t('goals.titleEdit');
  if (els.goalsSaveButton) els.goalsSaveButton.textContent = t('goals.update');
  if (els.goalsName) els.goalsName.value = g.name;
  if (els.goalsTarget) els.goalsTarget.value = g.target;
  if (els.goalsSaved) els.goalsSaved.value = g.saved;
  if (els.goalsMonthly) els.goalsMonthly.value = g.monthly;
  if (els.goalsDate) els.goalsDate.value = g.date || '';
  if (els.goalsName) els.goalsName.focus();
}

function closeForm() {
  if (els.goalsForm) els.goalsForm.hidden = true;
  state.editingId = null;
}

function showFormError(message) {
  if (!els.goalsError) return;
  els.goalsError.textContent = message;
  els.goalsError.hidden = false;
}

async function deleteGoal(id) {
  state.goals = state.goals.filter((g) => g.id !== id);
  await saveGoals();
  render();
  showStatus(t('goals.deleted'));
}

function validateGoal(name, target, saved, monthly, date) {
  if (!name) return t('goals.errorName');
  if (!Number.isFinite(target) || target <= 0) return t('goals.errorTarget');
  if (!Number.isFinite(saved) || saved < 0) return t('goals.errorSaved');
  if (!Number.isFinite(monthly) || monthly < 0) return t('goals.errorMonthly');
  if (saved > target) return t('goals.errorSavedExceeds');
  if (date && isNaN(new Date(date + 'T00:00:00').getTime())) return t('goals.errorDate');
  return null;
}

function wireEvents() {
  if (els.goalsAddButton) els.goalsAddButton.addEventListener('click', () => openForm('add'));
  if (els.goalsCancelButton) els.goalsCancelButton.addEventListener('click', closeForm);

  if (els.goalsForm) els.goalsForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = (els.goalsName?.value || '').trim();
    const target = parseFloat(els.goalsTarget?.value);
    const saved = parseFloat(els.goalsSaved?.value) || 0;
    const monthly = parseFloat(els.goalsMonthly?.value) || 0;
    const date = (els.goalsDate?.value || '').trim();
    const error = validateGoal(name, target, saved, monthly, date);
    if (error) { showFormError(error); return; }
    if (els.goalsError) els.goalsError.hidden = true;

    if (state.editingId) {
      const g = state.goals.find((x) => x.id === state.editingId);
      if (g) Object.assign(g, { name, target, saved, monthly, date });
    } else {
      state.goals.push({ id: uid(), name, target, saved, monthly, date });
    }
    await saveGoals();
    closeForm();
    render();
    showStatus(t('goals.savedStatus'));
  });
}

export async function initGoals() {
  collectElements();
  wireEvents();
  await loadGoals();
  render();
}
