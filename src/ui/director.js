import { h } from './dom.js';
import { SYLLABLES } from '../sim/species.js';

// Director camera: follows the most interesting recent event, switching after a few seconds, with a caption.
const HOLD_MS = 8000, FRESH_MS = 15000, CLOSE = 30;
const CP_SCORE = { first: 10, threat: 8, 'new-species': 7, colonized: 5 };

export function mountDirector(root, app, view) {
  const caption = h('div', { id: 'director-caption', class: 'panel', hidden: true });
  root.append(caption);
  let on = false, since = 0, current = null, curScore = 0; // current: { id } or { at }
  const recent = []; // { score, text, id?, speciesId?, at?, t }
  const note = (e) => { recent.push({ ...e, t: performance.now() }); if (recent.length > 50) recent.shift(); };
  app.listeners.add((evs) => {
    if (!on) return;
    for (const e of evs) {
      if (e.type === 'checkpoint') { const cp = e.checkpoint; note({ score: CP_SCORE[cp.kind] ?? 3, text: cp.title, id: cp.creatureId, speciesId: cp.speciesId, at: cp.at }); }
      else if (e.type === 'pack') note({ score: 7, text: `Pack hunt: ${e.n} hunters share a kill`, id: e.id });
      else if (e.type === 'ambush') note({ score: 6, text: 'Ambush!', id: e.id });
      else if (e.type === 'kill') note({ score: 5, text: 'A hunt succeeds', id: e.killerId });
    }
  });
  let lastWords = 0;
  function listenForWords(w, now) { // talkers are interesting too
    if (now - lastWords < 1000) return;
    lastWords = now;
    const k = w.calls.find((x) => x.word && x.word.length > 1);
    if (k) note({ score: 3, text: `Talking: “${k.word.map((s) => SYLLABLES[s]).join('-')}”`, id: k.id });
  }
  function targetOf(w, e) {
    if (e.id != null && w.find(e.id)) return { id: e.id };
    if (e.speciesId != null) { const c = w.creatures.find((x) => x.speciesId === e.speciesId); if (c) return { id: c.id }; }
    if (e.at) return { at: e.at };
    return null;
  }
  function closeIn() { // bring a far-away camera near enough to see the action
    const off = view.camera.position.clone().sub(view.controls.target);
    if (off.length() > CLOSE) view.camera.position.copy(view.controls.target).add(off.setLength(CLOSE));
  }
  function update(w) {
    if (!on) return;
    if (w.player || app.ui.inspector.id != null) { set(false); return; } // you took the camera
    const now = performance.now();
    listenForWords(w, now);
    const lost = current && current.id != null && !w.find(current.id);
    let best = null, bs = -Infinity;
    for (const e of recent) {
      if (now - e.t > FRESH_MS) continue;
      const sc = e.score - (now - e.t) / 3000;
      if (sc > bs && targetOf(w, e)) { bs = sc; best = e; }
    }
    // Switch when the shot is old, lost, or something much bigger happens.
    if (!current || lost || now - since > HOLD_MS || (best && bs > curScore + 3)) {
      if (best) {
        recent.splice(recent.indexOf(best), 1);
        current = targetOf(w, best); since = now; curScore = best.score;
        caption.textContent = `🎬 ${best.text}`;
        closeIn();
      } else if (!current || lost) { // nothing happening: watch someone on the move
        const c = w.creatures.find((x) => (x.speed || 0) > 0.5 || x.said >= 0) || w.creatures[0];
        current = c ? { id: c.id } : null; since = now; curScore = 0;
        caption.textContent = c ? '🎬 Watching…' : '';
        if (c) closeIn();
      }
    }
    if (current?.id != null) app.followId = current.id;
    else if (current?.at) { app.followId = null; view.follow(current.at); }
  }
  function set(v) {
    on = v; caption.hidden = !on; current = null; recent.length = 0;
    if (!on) app.followId = null;
    document.getElementById('btn-director')?.classList.toggle('on', on);
  }
  return { update, toggle: () => set(!on), get on() { return on; } };
}
