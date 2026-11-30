const UP = '#4ade80';
const DOWN = '#f87171';
const GRID = '#2a2a2a';
const TEXT_MUTED = '#a3a3a3';
const MA_COLOR = '#f5c518';
const LAST_PRICE = '#f5c518';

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

export function generateCandles(holding, period) {
  const isLong = period === 'long';
  const count = isLong ? 24 : 30;
  const seed = hashString(`${holding.symbol}-${period}-${holding.buyPrice}-${holding.currentPrice}`);
  const rand = mulberry32(seed);
  const start = Math.max(0.01, holding.buyPrice);
  const end = Math.max(0.01, holding.currentPrice);
  const candles = [];
  let prevClose = start;
  const now = new Date();
  for (let i = 0; i < count; i++) {
    const progress = count === 1 ? 1 : i / (count - 1);
    const base = start + (end - start) * progress;
    const noise = (rand() - 0.5) * start * 0.07;
    const open = prevClose;
    let close = base + noise;
    if (i === count - 1) close = end;
    const high = Math.max(open, close) + rand() * start * 0.03;
    const low = Math.max(0.01, Math.min(open, close) - rand() * start * 0.03);
    const date = new Date(now);
    if (isLong) date.setDate(date.getDate() - (count - 1 - i) * 7);
    else date.setDate(date.getDate() - (count - 1 - i));
    const volume = Math.round((0.4 + rand() * 0.6) * 1000000 * (1 + Math.abs(close - open) / start * 8));
    candles.push({ open, high, low, close, date, volume });
    prevClose = close;
  }
  return candles;
}

export function chartStats(candles) {
  if (!candles.length) return null;
  const high = Math.max(...candles.map((c) => c.high));
  const low = Math.min(...candles.map((c) => c.low));
  const first = candles[0].open;
  const last = candles[candles.length - 1].close;
  const returnPct = first > 0 ? ((last - first) / first) * 100 : 0;
  return { high, low, first, last, returnPct };
}

function computeMA(candles, period) {
  if (!candles.length) return [];
  const result = [];
  for (let i = 0; i < candles.length; i++) {
    const slice = candles.slice(Math.max(0, i - period + 1), i + 1);
    const sum = slice.reduce((acc, c) => acc + c.close, 0);
    result.push(sum / slice.length);
  }
  return result;
}

export function renderChart(container, candles, opts = {}) {
  container.innerHTML = '';
  if (!candles.length) return;

  const showMA = opts.showMA !== false;
  const showVolume = opts.showVolume !== false;
  const showLastPrice = opts.showLastPrice !== false;
  const maPeriod = opts.maPeriod || 20;

  const W = 720;
  const H = 340;
  const padL = 8;
  const padR = 68;
  const padT = 14;
  const padB = 26;
  const volumeH = showVolume ? 52 : 0;
  const innerW = W - padL - padR;
  const innerH = H - padT - padB - volumeH - (showVolume ? 6 : 0);

  const allPrices = candles.flatMap((c) => [c.high, c.low]);
  const min = Math.min(...allPrices);
  const max = Math.max(...allPrices);
  const range = max - min || 1;
  const y = (p) => padT + innerH - ((p - min) / range) * innerH;
  const slot = innerW / candles.length;
  const bodyW = Math.max(3, slot * 0.55);

  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
  svg.setAttribute('class', 'chart-svg');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', opts.ariaLabel || 'Price chart');

  const ns = 'http://www.w3.org/2000/svg';

  // horizontal gridlines + price labels
  const gridCount = 4;
  for (let i = 0; i <= gridCount; i++) {
    const p = min + (range * i) / gridCount;
    const gy = y(p);
    const line = document.createElementNS(ns, 'line');
    line.setAttribute('x1', padL);
    line.setAttribute('x2', W - padR);
    line.setAttribute('y1', gy);
    line.setAttribute('y2', gy);
    line.setAttribute('stroke', GRID);
    line.setAttribute('stroke-width', '1');
    line.setAttribute('stroke-dasharray', '3 4');
    svg.appendChild(line);

    const text = document.createElementNS(ns, 'text');
    text.setAttribute('x', W - padR + 8);
    text.setAttribute('y', gy + 4);
    text.setAttribute('fill', TEXT_MUTED);
    text.setAttribute('font-size', '11');
    text.setAttribute('font-family', 'Inter, sans-serif');
    text.setAttribute('font-variant-numeric', 'tabular-nums');
    text.textContent = p.toFixed(2);
    svg.appendChild(text);
  }

  // volume bars
  if (showVolume) {
    const maxVol = Math.max(...candles.map((c) => c.volume || 0)) || 1;
    const volTop = padT + innerH + 6;
    candles.forEach((c, i) => {
      const cx = padL + slot * i + slot / 2;
      const barH = ((c.volume || 0) / maxVol) * volumeH;
      const up = c.close >= c.open;
      const rect = document.createElementNS(ns, 'rect');
      rect.setAttribute('x', cx - bodyW / 2);
      rect.setAttribute('y', volTop + (volumeH - barH));
      rect.setAttribute('width', bodyW);
      rect.setAttribute('height', barH);
      rect.setAttribute('fill', up ? UP : DOWN);
      rect.setAttribute('opacity', '0.35');
      rect.setAttribute('rx', '1');
      svg.appendChild(rect);
    });
  }

  // candles
  candles.forEach((c, i) => {
    const cx = padL + slot * i + slot / 2;
    const up = c.close >= c.open;
    const color = up ? UP : DOWN;

    const wick = document.createElementNS(ns, 'line');
    wick.setAttribute('x1', cx);
    wick.setAttribute('x2', cx);
    wick.setAttribute('y1', y(c.high));
    wick.setAttribute('y2', y(c.low));
    wick.setAttribute('stroke', color);
    wick.setAttribute('stroke-width', '1.5');
    svg.appendChild(wick);

    const bodyTop = y(Math.max(c.open, c.close));
    const bodyBottom = y(Math.min(c.open, c.close));
    const bodyH = Math.max(2, bodyBottom - bodyTop);
    const rect = document.createElementNS(ns, 'rect');
    rect.setAttribute('x', cx - bodyW / 2);
    rect.setAttribute('y', bodyTop);
    rect.setAttribute('width', bodyW);
    rect.setAttribute('height', bodyH);
    rect.setAttribute('fill', color);
    rect.setAttribute('rx', '1.5');
    svg.appendChild(rect);
  });

  // moving average line
  if (showMA && candles.length >= 2) {
    const ma = computeMA(candles, maPeriod);
    const points = ma.map((v, i) => {
      const cx = padL + slot * i + slot / 2;
      return `${cx},${y(v)}`;
    }).join(' ');
    const polyline = document.createElementNS(ns, 'polyline');
    polyline.setAttribute('points', points);
    polyline.setAttribute('fill', 'none');
    polyline.setAttribute('stroke', MA_COLOR);
    polyline.setAttribute('stroke-width', '2');
    polyline.setAttribute('stroke-linejoin', 'round');
    polyline.setAttribute('stroke-linecap', 'round');
    polyline.setAttribute('opacity', '0.85');
    svg.appendChild(polyline);
  }

  // last price line + label
  if (showLastPrice && candles.length) {
    const last = candles[candles.length - 1];
    const lastPrice = last.close;
    const ly = y(lastPrice);
    const line = document.createElementNS(ns, 'line');
    line.setAttribute('x1', padL);
    line.setAttribute('x2', W - padR);
    line.setAttribute('y1', ly);
    line.setAttribute('y2', ly);
    line.setAttribute('stroke', LAST_PRICE);
    line.setAttribute('stroke-width', '1');
    line.setAttribute('stroke-dasharray', '4 3');
    line.setAttribute('opacity', '0.6');
    svg.appendChild(line);

    const labelBg = document.createElementNS(ns, 'rect');
    labelBg.setAttribute('x', W - padR + 2);
    labelBg.setAttribute('y', ly - 10);
    labelBg.setAttribute('width', padR - 6);
    labelBg.setAttribute('height', '20');
    labelBg.setAttribute('rx', '5');
    labelBg.setAttribute('fill', LAST_PRICE);
    svg.appendChild(labelBg);

    const labelText = document.createElementNS(ns, 'text');
    labelText.setAttribute('x', W - padR + 8);
    labelText.setAttribute('y', ly + 4);
    labelText.setAttribute('fill', '#0a0a0a');
    labelText.setAttribute('font-size', '11');
    labelText.setAttribute('font-weight', '700');
    labelText.setAttribute('font-family', 'Inter, sans-serif');
    labelText.setAttribute('font-variant-numeric', 'tabular-nums');
    labelText.textContent = lastPrice.toFixed(2);
    svg.appendChild(labelText);

    // pulsing live dot at last candle
    const cx = padL + slot * (candles.length - 1) + slot / 2;
    const dot = document.createElementNS(ns, 'circle');
    dot.setAttribute('cx', cx);
    dot.setAttribute('cy', ly);
    dot.setAttribute('r', '4');
    dot.setAttribute('fill', LAST_PRICE);
    dot.setAttribute('class', 'live-dot');
    svg.appendChild(dot);
  }

  // date labels (first, middle, last)
  const labelIdx = [0, Math.floor(candles.length / 2), candles.length - 1];
  labelIdx.forEach((idx) => {
    const c = candles[idx];
    const cx = padL + slot * idx + slot / 2;
    const text = document.createElementNS(ns, 'text');
    text.setAttribute('x', cx);
    text.setAttribute('y', H - 6);
    text.setAttribute('fill', TEXT_MUTED);
    text.setAttribute('font-size', '10');
    text.setAttribute('font-family', 'Inter, sans-serif');
    text.setAttribute('text-anchor', idx === 0 ? 'start' : idx === candles.length - 1 ? 'end' : 'middle');
    text.textContent = c.date.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    svg.appendChild(text);
  });

  container.appendChild(svg);
}
