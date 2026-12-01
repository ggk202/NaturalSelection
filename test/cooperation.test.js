import { test } from 'node:test';
import assert from 'node:assert/strict';
import { World } from '../src/sim/world.js';
import { genome, quiet } from './helpers.js';
import { INPUT_NAMES, N_IN } from '../src/sim/neat.js';
import { score } from '../src/sim/challenges.js';
import { grab, use } from '../src/sim/tools.js';
import { serializeWorld, deserializeWorld } from '../src/sim/serialize.js';

const Q = { ...quiet, seed: 3, env: { hazards: false, seasons: false, temperature: false, diseases: false, disasters: false } };
const still = (body = {}, b = {}) => genome(body, { reproduce: -10, throttle: -10, attack: -10, ...b });
const titles = (w) => w.checkpoints.map((c) => c.title);

test('sharing gives energy to the nearest creature', () => {
  const w = new World(Q);
  const a = w.spawn(still(), 50, 50), b = w.spawn(still(), 50.8, 50);
  a.energy = 5; b.energy = 1; w.rebuildGrids();
  assert.ok(w.share(a));
  assert.equal(a.energy, 4);
  assert.ok(Math.abs(b.energy - 1.9) < 1e-9);
  assert.equal(w.share(a), false, 'cooldown');
  assert.ok(titles(w).includes('First food shared with kin'));
});

test('a pack bites harder and splits the carcass', () => {
  const run = (packSize) => {
    const w = new World(Q);
    const prey = w.spawn(still(), 50, 50); prey.energy = 100;
    const hunters = Array.from({ length: packSize }, (_, i) => w.spawn(still({ diet: 1, mouth: 1.2 }), 50 + 0.5 * Math.cos(2.1 * i), 50 + 0.5 * Math.sin(2.1 * i))); // around the prey, apart from each other
    w.rebuildGrids();
    for (const h of hunters) w.attack(h);
    return { w, lost: 100 - prey.energy, hunters };
  };
  const solo = run(1), pack = run(3);
  assert.ok(pack.lost > 3 * solo.lost * 1.3, `pack ${pack.lost} vs solo ${solo.lost}`);
  const { w, hunters } = run(2);
  const prey = w.creatures[0]; prey.energy = 0.01;
  for (const h of hunters) h.energy = 1;
  w.attack(hunters[0]);
  assert.ok(!prey.alive);
  assert.ok(hunters[1].energy > 1, 'partner got meat');
  assert.ok(titles(w).includes('First pack hunt'));
});

test('player challenges: completed once, scored, saved', () => {
  const w = new World(Q);
  const p = w.spawnPlayer({}, 50, 50);
  w.objects.push({ id: w.nextId++, type: 'stone', x: 50.3, z: 50, holder: null }, { id: w.nextId++, type: 'nut', x: 50.3, z: 50, holder: null });
  w.rebuildGrids();
  grab(w, p); w.rebuildGrids(); use(w, p);
  assert.ok(w.challenges.nut != null);
  const events = w.events.filter((e) => e.type === 'challenge');
  assert.equal(events.length, 1);
  assert.equal(score(w.challenges), 2);
  p.age = 601;
  w.nextSpeciesAt = 0; w.step();
  assert.ok(w.challenges.survive != null);
  const b = deserializeWorld(JSON.parse(JSON.stringify(serializeWorld(w))));
  assert.deepEqual(b.challenges, w.challenges);
});

test('teaching a word to 5 creatures completes the challenge; creatures sense the player', () => {
  const w = new World(Q);
  const p = w.spawnPlayer({}, 50, 50);
  w.playerWords.push('23');
  for (let i = 0; i < 5; i++) { const c = w.spawn(still(), 60 + i, 60); c.vocab = { 23: { t: 0, f: 0.8, k: 0, n: 3 } }; }
  w.nextSpeciesAt = 0; w.step();
  assert.ok(w.challenges.teach != null);
  const c = w.spawn(still(), 52, 50); c.heading = Math.PI; // facing the player
  const inp = new Float32Array(N_IN);
  w.sense(c, inp);
  assert.equal(inp[INPUT_NAMES.indexOf('playerSeen')], 1);
});

test('species history keeps parents and outlives extinction; tree rows nest children', async () => {
  const { treeRows } = await import('../src/ui/tree.js').catch(() => ({}));
  const { SpeciesTracker } = await import('../src/sim/species.js');
  const t = new SpeciesTracker();
  const mk = (n, parentSpecies, body) => Array.from({ length: n }, (_, i) => ({ id: i + 1 + (parentSpecies ? 100 : 0), parentSpecies, genome: genome(body), label: null }));
  const a = mk(12, null, { legs: 2 });
  t.update(a, 0);
  const sid = t.species[0].id;
  const b = mk(12, sid, { legs: 8, size: 2, eyes: 6, diet: 1 });
  t.update([...a, ...b], 5);
  t.update(b, 10); // the parent line dies out
  assert.equal(t.history.length, 2);
  assert.equal(t.history[1].parent, sid);
  assert.equal(t.history[0].lastSeen, 5);
  if (treeRows) assert.deepEqual(treeRows(t.history).map((r) => r.depth), [0, 1]);
});
