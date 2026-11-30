const DEBT_KEY = 'financehub-debts';

const state = { debts: [], editingId: null, strategy: 'avalanche', extra: 0 };
const els = {};

const t = (key, values) => window.miniappI18n?.t(key, values) ?? key;
const fmtUsd = (n) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(n || 0);

function collectElements() {
  [
    'debtForm', 'debtFormTitle', 'debtName', 'debtBalance', 'debtApr', 'debtMin',
    'debtError', 'debtSaveButton', 'debtCancelButton',
    'debtAddButton', 'debtList', 'debtEmpty',
    'debtStrategyAvalanche', 'debtStrategySnowball',
    'debtExtra', 'debtMonths', 'debtInterest', 'debtTotalPaid', 'debtPayoffDate',
    'debtComparison', 'debtStatus'
  ].forEach((id) => { els[id] = document.getElementById(id); });
}

function uid() {
  return `d-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function seedDebts() {
  return [
    { id: uid(), name: 'Credit card', balance: 4500, apr: 24.9, minPayment: 135 },
    { id: uid(), name: 'Car loan', balance: 12000, apr: 7.5, minPayment: 320 },
    { id: uid(), name: 'Personal loan', balance: 8000, apr: 12.0, minPayment: 250 }
  ];
}

async function loadDebts() {
  try {
    const raw = await window.miniappsAI?.storage?.getItem(DEBT_KEY);
    if (raw === null || raw === undefined) {
      state.debts = seedDebts();
      await saveDebts();
      return;
    }
    const parsed = JSON.parse(raw);
    state.debts = Array.isArray(parsed) ? parsed : [];
  } catch (error) {
    state.debts = [];
  }
}

async function saveDebts() {
  try {
    await window.miniappsAI?.storage?.setItem(DEBT_KEY, JSON.stringify(state.debts));
  } catch (error) {
    showStatus(t('debt.saveFailed'), true);
  }
}

function showStatus(message, isError = false) {
  const line = els.debtStatus;
  if (!line) return;
  line.textContent = message;
  line.classList.toggle('error', isError);
  line.hidden = false;
  window.clearTimeout(showStatus.timer);
  showStatus.timer = window.setTimeout(() => { line.hidden = true; }, 4200);
}

function calculatePayoff(debts, extra, strategy) {
  if (!debts.length) return { months: 0, totalInterest: 0, totalPaid: 0, payoffDate: null };

  const items = debts.map((d) => ({ ...d, balance: d.balance }));

  let totalInterest = 0;
  let totalPaid = 0;
  let months = 0;
  const maxMonths = 1200;

  while (items.some((d) => d.balance > 0.01) && months < maxMonths) {
    months++;

    for (const d of items) {
      if (d.balance > 0.01) {
        const interest = d.balance * (d.apr / 100 / 12);
        d.balance += interest;
        totalInterest += interest;
      }
    }

    for (const d of items) {
      if (d.balance > 0.01) {
        const minPay = Math.min(d.minPayment, d.balance);
        d.balance -= minPay;
        totalPaid += minPay;
      }
    }

    if (extra > 0) {
      const target = strategy === 'avalanche'
        ? items.filter((d) => d.balance > 0.01).sort((a, b) => b.apr - a.apr)[0]
        : items.filter((d) => d.balance > 0.01).sort((a, b) => a.balance - b.balance)[0];
      if (target) {
        const extraPay = Math.min(extra, target.balance);
        target.balance -= extraPay;
        totalPaid += extraPay;
      }
    }
  }

  const payoffDate = new Date();
  payoffDate.setMonth(payoffDate.getMonth() + months);

  return { months, totalInterest, totalPaid, payoffDate };
}

function formatDate(date) {
  if (!date) return '—';
  return date.toLocaleDateString('en-US', { month: 'long', year: 'numeric' });
}

function renderList() {
  const list = els.debtList;
  if (!list) return;
  list.innerHTML = '';
  if (els.debtEmpty) els.debtEmpty.hidden = state.debts.length > 0;

  for (const d of state.debts) {
    const li = document.createElement('li');
    li.className = 'holding-card';

    const main = document.createElement('div');
    main.className = 'holding-main';

    const badge = document.createElement('span');
    badge.className = 'holding-badge';
    badge.textContent = (d.name || '?').slice(0, 2).toUpperCase();

    const text = document.createElement('div');
    const name = document.createElement('p');
    name.className = 'holding-name';
    name.textContent = d.name || '—';
    const meta = document.createElement('p');
    meta.className = 'holding-meta';
    meta.textContent = `${fmtUsd(d.balance)} · ${d.apr}% APR · ${fmtUsd(d.minPayment)}/mo`;
    text.append(name, meta);
    main.append(badge, text);

    const right = document.createElement('div');
    right.className = 'holding-right';
    const val = document.createElement('p');
    val.className = 'holding-value';
    val.textContent = fmtUsd(d.balance);
    const actions = document.createElement('div');
    actions.className = 'holding-actions';
    const editBtn = document.createElement('button');
    editBtn.type = 'button';
    editBtn.className = 'icon-button';
    editBtn.textContent = t('actions.edit');
    editBtn.setAttribute('aria-label', t('actions.editAria', { name: d.name }));
    editBtn.addEventListener('click', () => startEdit(d.id));
    const deleteBtn = document.createElement('button');
    deleteBtn.type = 'button';
    deleteBtn.className = 'icon-button danger';
    deleteBtn.textContent = t('actions.delete');
    deleteBtn.setAttribute('aria-label', t('actions.deleteAria', { name: d.name }));
    deleteBtn.addEventListener('click', () => deleteDebt(d.id));
    actions.append(editBtn, deleteBtn);
    right.append(val, actions);

    li.append(main, right);
    list.appendChild(li);
  }
}

function renderResults() {
  const extra = state.extra;
  const avalanche = calculatePayoff(state.debts, extra, 'avalanche');
  const snowball = calculatePayoff(state.debts, extra, 'snowball');
  const selected = state.strategy === 'avalanche' ? avalanche : snowball;

  if (els.debtMonths) els.debtMonths.textContent = String(selected.months);
  if (els.debtInterest) els.debtInterest.textContent = fmtUsd(selected.totalInterest);
  if (els.debtTotalPaid) els.debtTotalPaid.textContent = fmtUsd(selected.totalPaid);
  if (els.debtPayoffDate) els.debtPayoffDate.textContent = formatDate(selected.payoffDate);

  if (els.debtComparison) {
    if (!state.debts.length) {
      els.debtComparison.textContent = '';
      els.debtComparison.hidden = true;
    } else {
      els.debtComparison.hidden = false;
      const interestDiff = Math.abs(avalanche.totalInterest - snowball.totalInterest);
      const monthsDiff = Math.abs(avalanche.months - snowball.months);
      const faster = avalanche.months <= snowball.months ? 'avalanche' : 'snowball';
      const cheaper = avalanche.totalInterest <= snowball.totalInterest ? 'avalanche' : 'snowball';
      const fasterLabel = faster === 'avalanche' ? t('debt.avalanche') : t('debt.snowball');
      const cheaperLabel = cheaper === 'avalanche' ? t('debt.avalanche') : t('debt.snowball');
      els.debtComparison.innerHTML = '';
      const strong = document.createElement('strong');
      strong.textContent = `${fasterLabel} ${t('debt.faster')}`;
      els.debtComparison.append(strong);
      if (monthsDiff > 0) {
        els.debtComparison.append(` ${t('debt.monthsFaster', { count: monthsDiff })}.`);
      }
      if (interestDiff > 0.5) {
        els.debtComparison.append(` ${cheaperLabel} ${t('debt.cheaper', { amount: fmtUsd(interestDiff) })}.`);
      }
    }
  }

  if (els.debtStrategyAvalanche) els.debtStrategyAvalanche.classList.toggle('is-active', state.strategy === 'avalanche');
  if (els.debtStrategySnowball) els.debtStrategySnowball.classList.toggle('is-active', state.strategy === 'snowball');
}

function render() {
  renderList();
  renderResults();
}

function openForm(mode) {
  if (!els.debtForm) return;
  els.debtForm.hidden = false;
  if (els.debtError) els.debtError.hidden = true;
  if (mode === 'add') {
    state.editingId = null;
    if (els.debtFormTitle) els.debtFormTitle.textContent = t('debt.titleAdd');
    if (els.debtSaveButton) els.debtSaveButton.textContent = t('debt.save');
    if (els.debtName) els.debtName.value = '';
    if (els.debtBalance) els.debtBalance.value = '';
    if (els.debtApr) els.debtApr.value = '';
    if (els.debtMin) els.debtMin.value = '';
    if (els.debtName) els.debtName.focus();
  }
}

function startEdit(id) {
  const d = state.debts.find((x) => x.id === id);
  if (!d) return;
  state.editingId = id;
  openForm('edit');
  if (els.debtFormTitle) els.debtFormTitle.textContent = t('debt.titleEdit');
  if (els.debtSaveButton) els.debtSaveButton.textContent = t('debt.update');
  if (els.debtName) els.debtName.value = d.name;
  if (els.debtBalance) els.debtBalance.value = d.balance;
  if (els.debtApr) els.debtApr.value = d.apr;
  if (els.debtMin) els.debtMin.value = d.minPayment;
  if (els.debtName) els.debtName.focus();
}

function closeForm() {
  if (els.debtForm) els.debtForm.hidden = true;
  state.editingId = null;
}

function showFormError(message) {
  if (!els.debtError) return;
  els.debtError.textContent = message;
  els.debtError.hidden = false;
}

async function deleteDebt(id) {
  state.debts = state.debts.filter((d) => d.id !== id);
  await saveDebts();
  render();
  showStatus(t('debt.deleted'));
}

function validateDebt(name, balance, apr, minPayment) {
  if (!name) return t('debt.errorName');
  if (!Number.isFinite(balance) || balance <= 0) return t('debt.errorBalance');
  if (!Number.isFinite(apr) || apr < 0) return t('debt.errorApr');
  if (!Number.isFinite(minPayment) || minPayment <= 0) return t('debt.errorMin');
  return null;
}

function wireEvents() {
  if (els.debtAddButton) els.debtAddButton.addEventListener('click', () => openForm('add'));
  if (els.debtCancelButton) els.debtCancelButton.addEventListener('click', closeForm);

  if (els.debtStrategyAvalanche) els.debtStrategyAvalanche.addEventListener('click', () => {
    state.strategy = 'avalanche';
    renderResults();
  });
  if (els.debtStrategySnowball) els.debtStrategySnowball.addEventListener('click', () => {
    state.strategy = 'snowball';
    renderResults();
  });

  if (els.debtExtra) els.debtExtra.addEventListener('input', () => {
    state.extra = Math.max(0, parseFloat(els.debtExtra.value) || 0);
    renderResults();
  });

  if (els.debtForm) els.debtForm.addEventListener('submit', async (event) => {
    event.preventDefault();
    const name = (els.debtName?.value || '').trim();
    const balance = parseFloat(els.debtBalance?.value);
    const apr = parseFloat(els.debtApr?.value);
    const minPayment = parseFloat(els.debtMin?.value);
    const error = validateDebt(name, balance, apr, minPayment);
    if (error) { showFormError(error); return; }
    if (els.debtError) els.debtError.hidden = true;

    if (state.editingId) {
      const d = state.debts.find((x) => x.id === state.editingId);
      if (d) Object.assign(d, { name, balance, apr, minPayment });
    } else {
      state.debts.push({ id: uid(), name, balance, apr, minPayment });
    }
    await saveDebts();
    closeForm();
    render();
    showStatus(t('debt.saved'));
  });
}

export async function initDebt() {
  collectElements();
  wireEvents();
  await loadDebts();
  render();
}
