// Optional goals for the player, saved with the run.
export const CHALLENGES = [
  { key: 'survive', title: 'Survive 10 minutes', points: 2 },
  { key: 'eat', title: 'Eat 20 food', points: 1 },
  { key: 'share', title: 'Share food', points: 1 },
  { key: 'nut', title: 'Crack a nut with a stone', points: 2 },
  { key: 'shelter', title: 'Build a shelter', points: 2 },
  { key: 'harvest', title: 'Harvest a crop you planted', points: 3 },
  { key: 'predator', title: 'Kill a predator', points: 3 },
  { key: 'teach', title: 'Teach a word to 5 creatures', points: 3 },
];

export const score = (done) => CHALLENGES.reduce((s, c) => s + (done[c.key] != null ? c.points : 0), 0);

// Checked every few seconds: time alive, and how many creatures know a word the player has spoken well.
export function checkChallenges(w) {
  const p = w.player;
  if (p && p.age >= 600) w.challenge('survive');
  if (w.challenges.teach != null || !w.playerWords.length) return;
  let n = 0;
  for (const c of w.creatures) {
    if (c.player || !c.vocab) continue;
    if (w.playerWords.some((k) => { const v = c.vocab[k]; return v && Math.max(v.t, v.f, v.k) > 0.5; })) n++;
  }
  if (n >= 5) w.challenge('teach');
}
