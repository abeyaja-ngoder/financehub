import { renderChart as renderSvgChart, chartStats } from './chart.js';

const t = (key, values) => window.miniappI18n?.t(key, values) ?? key;

const SYMBOLS = [
  { symbol: 'AAPL', name: 'Apple', base: 195 },
  { symbol: 'TSLA', name: 'Tesla', base: 248 },
  { symbol: 'NVDA', name: 'NVIDIA', base: 880 },
  { symbol: 'MSFT', name: 'Microsoft', base: 415 },
  { symbol: 'AMZN', name: 'Amazon', base: 178 },
  { symbol: 'GOOGL', name: 'Alphabet', base: 172 },
  { symbol: 'META', name: 'Meta', base: 505 },
  { symbol: 'JPM', name: 'JPMorgan', base: 198 }
];

const STORAGE_KEY = 'financehub-demo';

function uid() {
  return `d-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

function fmtUsd(n) {
  return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', maximumFractionDigits: 2 }).format(n || 0);
}

function fmtPct(n) {
  return `${n >= 0 ? '+' : ''}${n.toFixed(2)}%`;
}

function hashString(str) {
  let h = 2166136261;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function generateSeedCandles(symbol, period, count) {
  const sym = SYMBOLS.find((s) => s.symbol === symbol) || SYMBOLS[0];
  const isLong = period === 'long';
  const seed = hashString(`${symbol}-${period}-seed`);
  const rand = mulberry32(seed);
  const start = sym.base * (0.85 + rand() * 0.1);
  const end = sym.base * (0.95 + rand() * 0.1);
  const candles = [];
  let prevClose = start;
  const now = new Date();
  for (let i = 0; i < count; i++) {
    const progress = count === 1 ? 1 : i / (count - 1);
    const base = start + (end - start) * progress;
    const noise = (rand() - 0.5) * sym.base * 0.05;
    const open = prevClose;
    let close = base + noise;
    if (i === count - 1) close = end;
    const high = Math.max(open, close) + rand() * sym.base * 0.02;
    const low = Math.max(0.01, Math.min(open, close) - rand() * sym.base * 0.02);
    const date = new Date(now);
    if (isLong) date.setDate(date.getDate() - (count - 1 - i) * 7);
    else date.setDate(date.getDate() - (count - 1 - i));
    const volume = Math.round((0.4 + rand() * 0.6) * 1000000 * (1 + Math.abs(close - open) / sym.base * 8));
    candles.push({ open, high, low, close, date, volume });
    prevClose = close;
  }
  return candles;
}

function tickPrice(price, symbol) {
  const sym = SYMBOLS.find((s) => s.symbol === symbol) || SYMBOLS[0];
  const volatility = sym.base * 0.012;
  const change = (Math.random() - 0.5) * volatility * 2;
  return Math.max(0.01, price + change);
}

function computeMA(candles, period) {
  if (!candles.length) return 0;
  const slice = candles.slice(-period);
  const sum = slice.reduce((acc, c) => acc + c.close, 0);
  return sum / slice.length;
}

export function initDemoTrading(els) {
  const state = {
    symbol: 'AAPL',
    period: 'short',
    capital: 10000,
    cash: 10000,
    shares: 0,
    avgCost: 0,
    candles: [],
    autoOn: false,
    autoTimer: null,
    log: [],
    initialEquity: 10000
  };

  function countForPeriod() {
    return state.period === 'long' ? 24 : 30;
  }

  function resetCandles() {
    state.candles = generateSeedCandles(state.symbol, state.period, countForPeriod());
  }

  function currentPrice() {
    return state.candles.length ? state.candles[state.candles.length - 1].close : 0;
  }

  function equity() {
    return state.cash + state.shares * currentPrice();
  }

  function pnl() {
    return equity() - state.initialEquity;
  }

  function pnlPct() {
    return state.initialEquity > 0 ? (pnl() / state.initialEquity) * 100 : 0;
  }

  function renderSymbolSelect() {
    const select = els.demoSymbolSelect;
    if (!select) return;
    select.innerHTML = '';
    for (const s of SYMBOLS) {
      const opt = document.createElement('option');
      opt.value = s.symbol;
      opt.textContent = `${s.symbol} — ${s.name}`;
      opt.selected = s.symbol === state.symbol;
      select.appendChild(opt);
    }
  }

  function renderChart() {
    const body = els.demoChartBody;
    if (!body) return;
    renderSvgChart(body, state.candles, { ariaLabel: `${state.symbol} demo chart`, showMA: true, showVolume: true, showLastPrice: true, maPeriod: 20 });
    const stats = chartStats(state.candles);
    if (stats) {
      els.demoHigh.textContent = fmtUsd(stats.high);
      els.demoLow.textContent = fmtUsd(stats.low);
      els.demoReturn.textContent = fmtPct(stats.returnPct);
      els.demoReturn.style.color = stats.returnPct >= 0 ? 'var(--green)' : 'var(--red)';
    }
    const price = currentPrice();
    if (els.demoPriceTag) {
      els.demoPriceTag.textContent = fmtUsd(price);
    }
    if (els.demoChartTitle) {
      els.demoChartTitle.textContent = `${state.symbol} · ${state.period === 'short' ? t('chart.short') : t('chart.long')}`;
      // day change: first candle open vs last close
      if (els.demoDayChange && state.candles.length) {
        const firstOpen = state.candles[0].open;
        const lastClose = state.candles[state.candles.length - 1].close;
        const dayChange = lastClose - firstOpen;
        const dayChangePct = firstOpen > 0 ? (dayChange / firstOpen) * 100 : 0;
        els.demoDayChange.textContent = `${dayChange >= 0 ? '+' : ''}${fmtUsd(dayChange)}`;
        els.demoDayChange.style.color = dayChange >= 0 ? 'var(--green)' : 'var(--red)';
        if (els.demoDayChangePct) {
          els.demoDayChangePct.textContent = fmtPct(dayChangePct);
          els.demoDayChangePct.className = `summary-sub ${dayChange >= 0 ? 'positive' : 'negative'}`;
        }
      }
    }
  }

  function renderSummary() {
    if (els.demoCash) els.demoCash.textContent = fmtUsd(state.cash);
    if (els.demoPosition) els.demoPosition.textContent = String(state.shares);
    if (els.demoPositionValue) {
      const value = state.shares * currentPrice();
      els.demoPositionValue.textContent = t('demo.positionValue', { value: fmtUsd(value) });
    }
    if (els.demoLiveBadge) {
      // live badge always shows LIVE while tick is running
      els.demoLiveBadge.style.display = state.candles.length ? '' : 'none';
    }
    if (els.demoEquity) els.demoEquity.textContent = fmtUsd(equity());
    if (els.demoEquityPnl) {
      const p = pnl();
      const pct = pnlPct();
      els.demoEquityPnl.textContent = t('demo.pnl', { pnl: fmtUsd(Math.abs(p)), pct: fmtPct(pct) });
      els.demoEquityPnl.className = `summary-sub ${p >= 0 ? 'positive' : 'negative'}`;
    }
  }

  function renderLog() {
    const list = els.demoLog;
    const empty = els.demoLogEmpty;
    if (!list) return;
    list.innerHTML = '';
    if (!state.log.length) {
      if (empty) empty.hidden = false;
      return;
    }
    if (empty) empty.hidden = true;
    for (const entry of state.log.slice(0, 30)) {
      const li = document.createElement('li');
      li.className = 'demo-log-item';
      const side = document.createElement('span');
      side.className = `log-side ${entry.side}`;
      side.textContent = entry.side === 'buy' ? t('demo.buy') : t('demo.sell');
      const detail = document.createElement('span');
      detail.className = 'log-detail';
      detail.textContent = entry.side === 'buy'
        ? t('demo.bought', { shares: entry.shares, price: fmtUsd(entry.price) })
        : t('demo.sold', { shares: entry.shares, price: fmtUsd(entry.price) });
      const time = document.createElement('span');
      time.className = 'log-time';
      time.textContent = entry.time;
      li.append(side, detail, time);
      list.appendChild(li);
    }
  }

  function render() {
    renderSummary();
    renderChart();
    renderLog();
  }

  function addLog(side, shares, price) {
    const now = new Date();
    const time = now.toLocaleTimeString('en-US', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false });
    state.log.unshift({ side, shares, price, time });
    if (state.log.length > 50) state.log.length = 50;
  }

  function buy(shares) {
    const price = currentPrice();
    if (!price) return;
    const cost = shares * price;
    if (cost > state.cash) {
      showStatus(t('demo.insufficientCash'), true);
      return;
    }
    const newShares = state.shares + shares;
    const newAvg = (state.shares * state.avgCost + shares * price) / newShares;
    state.cash -= cost;
    state.shares = newShares;
    state.avgCost = newAvg;
    addLog('buy', shares, price);
    render();
    save();
  }

  function sell(shares) {
    const price = currentPrice();
    if (!price) return;
    if (shares > state.shares) {
      showStatus(t('demo.insufficientPosition'), true);
      return;
    }
    const proceeds = shares * price;
    state.cash += proceeds;
    state.shares -= shares;
    if (state.shares === 0) state.avgCost = 0;
    addLog('sell', shares, price);
    render();
    save();
  }

  function showStatus(message, isError = false) {
    const line = els.demoStatus;
    if (!line) return;
    line.textContent = message;
    line.style.color = isError ? 'var(--red)' : 'var(--green)';
    window.clearTimeout(showStatus.timer);
    showStatus.timer = window.setTimeout(() => { line.textContent = ''; }, 3000);
  }

  function tick() {
    const last = state.candles[state.candles.length - 1];
    if (!last) return;
    const newPrice = tickPrice(last.close, state.symbol);
    const newHigh = Math.max(last.high, newPrice);
    const newLow = Math.min(last.low, newPrice);
    const updated = { ...last, close: newPrice, high: newHigh, low: newLow, volume: Math.round((last.volume || 500000) * (0.9 + Math.random() * 0.2)) };
    state.candles[state.candles.length - 1] = updated;
    render();
  }

  function startAuto() {
    if (state.autoOn) return;
    state.autoOn = true;
    if (els.demoAutoToggle) {
      els.demoAutoToggle.textContent = t('demo.stopAuto');
      els.demoAutoToggle.setAttribute('aria-pressed', 'true');
      els.demoAutoToggle.classList.add('is-active');
    }
    showStatus(t('demo.autoOn'));
    const interval = Math.max(1, parseFloat(els.demoInterval?.value) || 3) * 1000;
    state.autoTimer = window.setInterval(() => {
      const ma = computeMA(state.candles, 10);
      const price = currentPrice();
      const shares = parseInt(els.demoShares?.value, 10) || 10;
      if (price < ma && state.cash >= shares * price) {
        buy(shares);
      } else if (price > ma && state.shares > 0) {
        sell(Math.min(shares, state.shares));
      }
    }, interval);
  }

  function stopAuto() {
    if (!state.autoOn) return;
    state.autoOn = false;
    if (state.autoTimer) {
      window.clearInterval(state.autoTimer);
      state.autoTimer = null;
    }
    if (els.demoAutoToggle) {
      els.demoAutoToggle.textContent = t('demo.startAuto');
      els.demoAutoToggle.setAttribute('aria-pressed', 'false');
      els.demoAutoToggle.classList.remove('is-active');
    }
    showStatus(t('demo.autoOff'));
  }

  function reset() {
    stopAuto();
    const capital = Math.max(100, parseFloat(els.demoCapital?.value) || 10000);
    state.capital = capital;
    state.cash = capital;
    state.shares = 0;
    state.avgCost = 0;
    state.initialEquity = capital;
    state.log = [];
    resetCandles();
    render();
    save();
    showStatus(t('demo.resetDone'));
  }

  async function save() {
    try {
      await window.miniappsAI?.storage?.setItem(STORAGE_KEY, JSON.stringify({
        symbol: state.symbol,
        period: state.period,
        capital: state.capital,
        cash: state.cash,
        shares: state.shares,
        avgCost: state.avgCost,
        initialEquity: state.initialEquity,
        log: state.log.slice(0, 30)
      }));
    } catch (error) { /* ignore */ }
  }

  async function load() {
    try {
      const raw = await window.miniappsAI?.storage?.getItem(STORAGE_KEY);
      if (!raw) return;
      const saved = JSON.parse(raw);
      if (saved.symbol) state.symbol = saved.symbol;
      if (saved.period) state.period = saved.period;
      if (saved.capital != null) state.capital = saved.capital;
      if (saved.cash != null) state.cash = saved.cash;
      if (saved.shares != null) state.shares = saved.shares;
      if (saved.avgCost != null) state.avgCost = saved.avgCost;
      if (saved.initialEquity != null) state.initialEquity = saved.initialEquity;
      if (Array.isArray(saved.log)) state.log = saved.log;
    } catch (error) { /* ignore */ }
  }

  function wireEvents() {
    els.demoSymbolSelect?.addEventListener('change', (event) => {
      state.symbol = event.target.value;
      resetCandles();
      render();
      save();
    });

    els.demoPeriodShort?.addEventListener('click', () => {
      state.period = 'short';
      els.demoPeriodShort.classList.add('is-active');
      els.demoPeriodLong.classList.remove('is-active');
      resetCandles();
      render();
      save();
    });

    els.demoPeriodLong?.addEventListener('click', () => {
      state.period = 'long';
      els.demoPeriodLong.classList.add('is-active');
      els.demoPeriodShort.classList.remove('is-active');
      resetCandles();
      render();
      save();
    });

    els.demoCapital?.addEventListener('change', () => {
      reset();
    });

    els.demoBuyButton?.addEventListener('click', () => {
      const shares = parseInt(els.demoShares?.value, 10) || 0;
      if (shares <= 0) return;
      buy(shares);
    });

    els.demoSellButton?.addEventListener('click', () => {
      const shares = parseInt(els.demoShares?.value, 10) || 0;
      if (shares <= 0) return;
      sell(shares);
    });

    els.demoAutoToggle?.addEventListener('click', () => {
      if (state.autoOn) stopAuto();
      else startAuto();
    });

    els.demoInterval?.addEventListener('change', () => {
      if (state.autoOn) {
        stopAuto();
        startAuto();
      }
    });

    els.demoResetButton?.addEventListener('click', () => {
      reset();
    });
  }

  let tickTimer = null;

  function startTick() {
    if (tickTimer) return;
    tickTimer = window.setInterval(tick, 1500);
  }

  function stopTick() {
    if (tickTimer) {
      window.clearInterval(tickTimer);
      tickTimer = null;
    }
  }

  async function init() {
    await load();
    if (els.demoCapital) els.demoCapital.value = state.capital;
    if (els.demoSymbolSelect) els.demoSymbolSelect.value = state.symbol;
    if (els.demoPeriodShort && els.demoPeriodLong) {
      els.demoPeriodShort.classList.toggle('is-active', state.period === 'short');
      els.demoPeriodLong.classList.toggle('is-active', state.period === 'long');
    }
    if (els.demoResetButton) {
      els.demoResetButton.textContent = t('demo.reset');
    }
    renderSymbolSelect();
    resetCandles();
    render();
    wireEvents();
    startTick();
  }

  return { init, reset, stopAuto, startTick, stopTick };
}
