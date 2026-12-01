import { h } from './dom.js';
import { createPreview } from '../render/preview.js';
import { creatureColor } from '../render/creatures.js';
import { fmtTime } from './charts.js';

// Family tree: one bar per announced species over time, joined to its parent species where it branched off.
const ROW = 16;

// Rows in depth-first order (children under their parent, oldest first). Exported for tests.
export function treeRows(history) {
  const ids = new Set(history.map((x) => x.id)), kids = new Map();
  for (const x of history) { const p = ids.has(x.parent) ? x.parent : null; if (!kids.has(p)) kids.set(p, []); kids.get(p).push(x); }
  const rows = [], walk = (p, depth) => { for (const x of (kids.get(p) || []).sort((a, b) => a.firstSeen - b.firstSeen)) { rows.push({ ...x, depth }); walk(x.id, depth + 1); } };
  walk(null, 0);
  return rows;
}

export function mountTree(app) {
  const canvas = h('canvas', { class: 'tree' }), info = h('div', { class: 'tree-info', hidden: true }), pvCanvas = h('canvas', { class: 'preview' });
  const el = h('div', { class: 'tree-view' }, h('small', {}, 'Each bar is a species, from when it emerged to now (or extinction). Tap one.'), canvas, info, pvCanvas);
  const pv = createPreview(pvCanvas);
  let rows = [];
  pvCanvas.hidden = true;
  function render() {
    const w = app.world, live = new Set(w.tracker.species.map((s) => s.id));
    rows = treeRows(w.tracker.history);
    const W = canvas.clientWidth || 320, H = Math.max(60, rows.length * ROW + 20), dpr = Math.min(devicePixelRatio || 1, 2);
    canvas.style.height = `${H}px`; canvas.width = W * dpr; canvas.height = H * dpr;
    const g = canvas.getContext('2d');
    g.scale(dpr, dpr);
    g.clearRect(0, 0, W, H);
    const end = Math.max(1, w.time), x = (t) => 6 + (t / end) * (W - 12), y = (i) => 10 + i * ROW;
    const at = new Map(rows.map((r, i) => [r.id, i]));
    rows.forEach((r, i) => {
      const col = `#${creatureColor({ hue: r.body.hue ?? 0.5, diet: r.diet }).getHexString()}`;
      if (at.has(r.parent)) { g.strokeStyle = 'rgba(255,255,255,.35)'; g.beginPath(); g.moveTo(x(r.firstSeen), y(at.get(r.parent))); g.lineTo(x(r.firstSeen), y(i)); g.stroke(); }
      g.fillStyle = col;
      g.globalAlpha = live.has(r.id) ? 1 : 0.45; // extinct species fade
      g.fillRect(x(r.firstSeen), y(i) - 4, Math.max(3, x(live.has(r.id) ? w.time : r.lastSeen) - x(r.firstSeen)), 8);
      g.globalAlpha = 1;
    });
    if (!rows.length) { g.fillStyle = '#999'; g.font = '13px system-ui'; g.fillText('No species announced yet.', 8, 30); }
  }
  canvas.addEventListener('click', (e) => {
    const r = rows[Math.round((e.offsetY - 10) / ROW)];
    if (!r) return;
    const alive = app.world.tracker.species.some((s) => s.id === r.id);
    info.hidden = false; pvCanvas.hidden = false;
    info.textContent = `Species ${r.id} · emerged ${fmtTime(r.firstSeen)} · peak ${r.peak} · ${alive ? 'alive' : `extinct by ${fmtTime(r.lastSeen)}`}${r.parent != null ? ` · from species ${r.parent}` : ' · founder line'} · ${r.diet > 0.5 ? 'carnivore' : 'herbivore'}`;
    pv.show({ body: r.body });
  });
  return { el, render, dispose: () => pv.dispose() };
}
