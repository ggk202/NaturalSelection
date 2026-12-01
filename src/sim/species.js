import { GENES, genomeDistance, cloneGenome, traitsOf } from './genome.js';
import { cloneBodyPlan } from './bodyplan.js';
const HISTORY_MAX = 300;

export const SYLLABLES = ['ka', 'ru', 'mi', 'to'];
const MEANINGS = [['threat', 'alarm'], ['food', 'food'], ['kin', 'kin']];
const add = (o, ctx) => { o.n++; if (ctx.threat) o.threat++; if (ctx.food) o.food++; if (ctx.kin) o.kin++; };
const halve = (o) => {
  for (const k of ['n', 'threat', 'food', 'kin']) o[k] = Math.floor(o[k] / 2);
  for (const m of [o.biomes, o.dirs]) if (m) for (const k in m) m[k] = Math.floor(m[k] / 2);
};
const blank = () => ({ n: 0, threat: 0, food: 0, kin: 0 });
const tallyPlace = (o, ctx) => {
  if (ctx.biome) (o.biomes ||= {})[ctx.biome] = (o.biomes[ctx.biome] || 0) + 1;
  if (ctx.dir) (o.dirs ||= {})[ctx.dir] = (o.dirs[ctx.dir] || 0) + 1;
};
const CALL_GAP = 40, CALLER_MEMORY = 200, MIN_CALLERS = 5; // steps; distinct callers needed for a word

const INT_GENES = GENES.filter((g) => g.int && g.key !== 'parts').map((g) => g.key); // part count is redundant with the specific shifts
const MIN_ANNOUNCE = 10;
const REVERT_WINDOW = 300; // s: flipping back to a value announced this recently is noise, not a milestone

// Keeps every 'first' and 'new-species' milestone plus the most recent other checkpoints.
export function capCheckpoints(list, max = 200) {
  if (list.length <= max) return list;
  const milestone = (c) => c.kind === 'first' || c.kind === 'new-species' || c.kind === 'colonized';
  const keepOthers = max - list.filter(milestone).length;
  let others = list.filter((c) => !milestone(c)).length;
  return list.filter((c) => milestone(c) || others-- <= keepOthers);
}

// Records an announced value; returns false if it just reverts to a recently announced value.
function fresh(s, key, value, time) {
  const recent = (s.recent[key] ||= []).filter((r) => time - r.time < REVERT_WINDOW);
  const isFresh = !recent.some((r) => r.value === value);
  if (isFresh) recent.push({ value, time });
  s.recent[key] = recent;
  return isFresh;
}

export class SpeciesTracker {
  constructor({ threshold = 0.25 } = {}) {
    this.threshold = threshold;
    this.species = [];
    this.nextId = 1;
    this.nextCheckpointId = 1;
    this.seenLegs = null; // global "first N-legged lineage"
    this.firstCarnivores = false;
    this.firstMeaning = {};
    this.firsts = {}; // one-off milestones (tool use, …)
    this.history = []; // announced species, kept after extinction: the family tree
  }

  // biomeOf(creature) -> biome key; optional so callers without terrain still work.
  // Signal statistics per species. Each syllable's call contexts are compared with its own callers'
  // everyday contexts (not the whole species), so a family that simply lives near food proves nothing.
  sigOf(c) {
    const s = c.speciesId != null && this.species.find((x) => x.id === c.speciesId);
    if (!s) return null;
    return (s.sig ||= { calls: SYLLABLES.map(() => ({ ...blank(), callers: [] })), callerBase: SYLLABLES.map(blank), base: blank(), words: {} });
  }
  // Everyday context sample; also credited to the syllable this creature has used recently.
  noteContext(c, ctx, step = 0) {
    const g = this.sigOf(c);
    if (!g) return;
    add(g.base, ctx);
    tallyPlace(g.base, ctx);
    if (c.lastCall && step - c.lastCall.step < CALLER_MEMORY) add(g.callerBase[c.lastCall.syll], ctx);
  }
  // A call counts as one event per caller per CALL_GAP steps; distinct callers are tracked.
  noteCall(c, syll, ctx, step = 0) {
    const g = this.sigOf(c);
    if (!g) return;
    const prev = c.lastCall;
    c.lastCall = { syll, step };
    if (prev && prev.syll === syll && step - prev.noted < CALL_GAP) { c.lastCall.noted = prev.noted; return; }
    c.lastCall.noted = step;
    const k = g.calls[syll];
    add(k, ctx);
    if (!k.callers.includes(c.id)) { k.callers.push(c.id); if (k.callers.length > MIN_CALLERS * 2) k.callers.shift(); }
  }

  // A finished word of two or more syllables: one event per caller per CALL_GAP steps.
  noteWord(c, word, ctx, step = 0) {
    const g = this.sigOf(c);
    if (!g || (c.wordNoted != null && step - c.wordNoted < CALL_GAP)) return;
    c.wordNoted = step;
    const k = (g.words ||= {})[word] ||= { ...blank(), callers: [] };
    add(k, ctx);
    tallyPlace(k, ctx);
    if (!k.callers.includes(c.id)) { k.callers.push(c.id); if (k.callers.length > MIN_CALLERS * 2) k.callers.shift(); }
    const keys = Object.keys(g.words);
    if (keys.length > 64) delete g.words[keys.reduce((a, b) => (g.words[a].n <= g.words[b].n ? a : b))]; // forget the rarest
  }

  // Words: like syllables, plus place — a biome or compass direction (of remembered food) the word
  // reliably goes with, well above how often the species is there anyway.
  // shortcut: words compare with the species' base rates, not each caller's own; upgrade if families skew it.
  wordMeanings(s, cp) {
    const g = s.sig;
    for (const [word, k] of Object.entries(g.words || {})) {
      if (k.n < 30 || k.callers.length < MIN_CALLERS || g.base.n < 20) continue;
      const labels = [];
      for (const [ctx, label] of MEANINGS) { const p = k[ctx] / k.n; if (p >= 0.6 && p >= 2 * (g.base[ctx] / g.base.n)) labels.push(label); }
      const place = (key, min, ratio) => {
        const top = Object.keys(k[key] || {}).sort((a, b) => k[key][b] - k[key][a])[0];
        if (!top) return;
        const p = k[key][top] / k.n, base = ((g.base[key] || {})[top] || 0) / g.base.n;
        if (p >= min && p >= ratio * base) labels.push(top);
      };
      place('biomes', 0.6, 1.5);
      place('dirs', 0.5, 2);
      if (!labels.length) continue;
      s.lexicon[word] = labels;
      if (s.meant[`word:${word}`]) continue;
      s.meant[`word:${word}`] = true;
      cp(s, 'first', `Species ${s.id} coined a word: "${word}" (${labels.join(', ')})`);
      if (!this.firstMeaning.word) { this.firstMeaning.word = true; cp(s, 'first', 'First multi-syllable word'); }
      if (!this.firstMeaning.place && labels.some((l) => !MEANINGS.some(([, m]) => m === l))) { this.firstMeaning.place = true; cp(s, 'first', 'First word describing a place'); }
    }
  }

  // A syllable means a context when, across several callers, it reliably accompanies it (≥60%)
  // and at least twice as often as those same callers meet that context anyway.
  meanings(s, time, cp) {
    const g = s.sig;
    if (!g) return;
    s.lexicon = {};
    s.meant ||= {};
    SYLLABLES.forEach((name, k) => {
      const c = g.calls[k], cb = g.callerBase[k];
      if (c.n < 50 || c.callers.length < MIN_CALLERS || cb.n < 20) return;
      for (const [ctx, label] of MEANINGS) {
        const p = c[ctx] / c.n, base = cb[ctx] / cb.n;
        if (p < 0.6 || p < 2 * base) continue;
        (s.lexicon[name] ||= []).push(label);
        if (s.meant[`${name}:${ctx}`]) continue;
        s.meant[`${name}:${ctx}`] = true;
        cp(s, 'first', `Species ${s.id} evolved ${label === 'alarm' ? 'an alarm' : `a ${label}`} call ("${name}")`);
        if (!this.firstMeaning[ctx]) { this.firstMeaning[ctx] = true; cp(s, 'first', `First ${label} call`); }
      }
    });
    this.wordMeanings(s, cp);
    // Keep the statistics recent: halve once a species has called a lot.
    if (g.calls.reduce((a, c) => a + c.n, 0) > 2000) { for (const c of g.calls) halve(c); for (const c of g.callerBase) halve(c); for (const w of Object.values(g.words || {})) halve(w); halve(g.base); }
  }

  // Ambush milestones: once globally, once per species.
  noteAmbush(c, time) {
    const out = [], s = this.species.find((x) => x.id === c.speciesId);
    const make = (title) => out.push({ id: this.nextCheckpointId++, time, speciesId: c.speciesId, kind: 'first', title, genome: cloneGenome(c.genome), avgBody: { ...(s ? s.avgBody : traitsOf(c.genome)) } });
    if (!this.firstAmbush) { this.firstAmbush = true; make('First ambush'); }
    if (s && !s.ambushed) { s.ambushed = true; make(`Species ${s.id}: first ambush`); }
    return out;
  }

  update(creatures, time, biomeOf = null) {
    for (const s of this.species) { s.members = []; }
    for (const c of creatures) {
      let sp = this.species.find((s) => genomeDistance(s.repGenome, c.genome) < this.threshold);
      if (!sp) {
        sp = { id: this.nextId++, parent: c.parentSpecies ?? null, repGenome: cloneGenome(c.genome), firstSeen: time, announced: false, members: [] };
        this.species.push(sp);
      }
      sp.members.push(c);
      c.speciesId = sp.id;
    }
    this.species = this.species.filter((s) => s.members.length > 0);
    const hist = new Map(this.history.map((x) => [x.id, x]));
    for (const s of this.species) {
      const h = hist.get(s.id);
      if (h) { h.lastSeen = time; h.peak = Math.max(h.peak, s.members.length); }
    }

    const out = [];
    const cp = (s, kind, title) => out.push({
      id: this.nextCheckpointId++, time, speciesId: s.id, kind, title,
      genome: cloneGenome(s.members[0].genome), avgBody: { ...s.avgBody },
    });
    const initLegs = this.seenLegs === null;
    if (initLegs) this.seenLegs = new Set();

    for (const s of this.species) {
      s.count = s.members.length;
      s.avgBody = {};
      for (const { key } of GENES) s.avgBody[key] = s.members.reduce((a, c) => a + traitsOf(c.genome)[key], 0) / s.count;
      const tally = {};
      for (const c of s.members) if (c.label) tally[c.label] = (tally[c.label] || 0) + 1;
      s.dominantLabel = Object.keys(tally).sort((a, b) => tally[b] - tally[a])[0] || null;
      const prevCounts = s.biomeCounts || {};
      s.biomeCounts = {};
      if (biomeOf) for (const c of s.members) { const b = biomeOf(c); s.biomeCounts[b] = (s.biomeCounts[b] || 0) + 1; }
      s.homeBiome = Object.keys(s.biomeCounts).sort((a, b) => s.biomeCounts[b] - s.biomeCounts[a])[0] || null;
      const legs = Math.round(s.avgBody.legs);
      if (initLegs) this.seenLegs.add(legs); // founders don't count as "firsts"

      if (!s.announced) {
        if (s.count < MIN_ANNOUNCE) continue;
        s.announced = true;
        s.shown = Object.fromEntries(INT_GENES.map((k) => [k, Math.round(s.avgBody[k])]));
        s.carnivore = s.avgBody.diet > 0.5;
        s.shownLabel = s.dominantLabel;
        s.recent = {};
        for (const k of INT_GENES) fresh(s, k, s.shown[k], time);
        fresh(s, 'diet', s.carnivore, time);
        if (s.shownLabel) fresh(s, 'label', s.shownLabel, time);
        this.history.push({ id: s.id, parent: s.parent ?? null, firstSeen: s.firstSeen, lastSeen: time, peak: s.count, diet: s.avgBody.diet, body: cloneBodyPlan(s.members[0].genome.body) });
        if (this.history.length > HISTORY_MAX) { // forget the smallest extinct branch
          const live = new Set(this.species.map((x) => x.id)), gone = this.history.filter((x) => !live.has(x.id));
          if (gone.length) this.history.splice(this.history.indexOf(gone.reduce((a, b) => (a.peak <= b.peak ? a : b))), 1);
        }
        if (initLegs) continue;
        cp(s, 'new-species', `Species ${s.id} emerged (${s.count} members, ${legs} legs)`);
      } else {
        // Hysteresis: only announce when the average is clearly past the next whole number.
        for (const k of INT_GENES) {
          const avg = s.avgBody[k], prev = s.shown[k];
          if (Math.abs(avg - prev) >= 0.75) {
            const now = Math.round(avg);
            if (fresh(s, k, now, time)) cp(s, 'body-shift', `Species ${s.id}: ${k} ${prev} → ${now}`);
            s.shown[k] = now;
          }
        }
        const carn = s.carnivore ? s.avgBody.diet > 0.4 : s.avgBody.diet > 0.6;
        if (carn !== s.carnivore) {
          s.carnivore = carn;
          if (fresh(s, 'diet', carn, time)) cp(s, 'body-shift', `Species ${s.id} became ${carn ? 'carnivorous' : 'herbivorous'}`);
        }
        if (s.dominantLabel && s.shownLabel && s.dominantLabel !== s.shownLabel) {
          if (fresh(s, 'label', s.dominantLabel, time)) cp(s, 'behavior-shift', `Species ${s.id}: ${s.shownLabel} → ${s.dominantLabel}`);
        }
        if (s.dominantLabel) s.shownLabel = s.dominantLabel;
        s.colonized ||= {};
        for (const [b, n] of Object.entries(s.biomeCounts)) {
          if (b !== s.homeBiome && n >= 8 && (prevCounts[b] || 0) < 2 && !s.colonized[b]) {
            s.colonized[b] = true;
            cp(s, 'colonized', `Species ${s.id} colonized the ${b}`);
          }
        }
      }
      if (s.announced) this.meanings(s, time, cp);
      if (s.announced && !s.dextrous && s.members.filter((c) => traitsOf(c.genome).grippers > 0).length >= s.count / 2) {
        s.dextrous = true;
        cp(s, 'first', `Species ${s.id} became dextrous`);
        if (!this.firstDextrous) { this.firstDextrous = true; cp(s, 'first', 'First dextrous species'); }
      }
      if (s.carnivore && !this.firstCarnivores) {
        this.firstCarnivores = true;
        if (!initLegs) cp(s, 'first', 'First carnivores evolved');
      }
      if (!this.seenLegs.has(legs)) {
        this.seenLegs.add(legs);
        if (!initLegs) cp(s, 'first', `First ${legs}-legged lineage`);
      }
    }
    return out;
  }
}

// English gloss of a word (syllable indices) from a species lexicon: the whole word if known,
// else its syllables' meanings joined; null when any part is unknown.
export function translate(lexicon, word) {
  if (!lexicon || !word || !word.length) return null;
  const whole = lexicon[word.map((k) => SYLLABLES[k]).join('-')];
  if (whole) return whole.join(', ');
  const parts = word.map((k) => lexicon[SYLLABLES[k]]);
  return parts.every(Boolean) ? parts.map((p) => p[0]).join(' + ') : null;
}
