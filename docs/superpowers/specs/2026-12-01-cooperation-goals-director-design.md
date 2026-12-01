# Early Game, Cooperation, Player Goals, Director Camera and Family Tree — Design

User request (2026-12-01): add 1, 3, 4, 5 from the suggestion list. The user chose a challenge list, creatures reacting
to the player, food sharing, pack hunting and a director toggle. Other details are my calls (Claude).

## 1 Early crash (done)
Kinematic founders get a foraging instinct (food ahead → throttle, food to a side → turn); evolution may undo it.
Seeds 1–3 now reach the population cap in 2–5 sim-min, where before they crashed to the respawn floor.

## 5 Cooperation
- **Food sharing:** a new `share` brain output. A creature with more than 30% energy gives 1 energy (90% arrives) to the
  nearest creature in reach, at most twice a second. Brains decide whom, using the kin sense.
  Milestone: first food shared with kin (relatedness > 0.5).
- **Pack hunting:** bites on the same target from different hunters within 0.5 s add +50% damage per extra hunter
  (up to 3 extra). The carcass is split evenly among those hunters. Milestone: first pack hunt.

## 4 Player goals
- **Challenge list** (saved with the run): survive 10 min, eat 20 food, crack a nut, build a shelter, harvest a crop you
  planted, share food, kill a predator, teach a word to 5 creatures.
  - Each challenge is worth points; completing one shows a toast.
  - The list appears in the Play sheet, and the HUD shows the score.
- **Creatures react to you:** a new `playerSeen` input (the nearest seen creature is the player). Founders don't wire it;
  mutation can, so brains may evolve to flee, follow or hunt you. The player gets a Share button and the 5 key.

## 3 Director camera and family tree
- **🎬 toggle:** the camera follows the most interesting recent event and switches after at least 8 s (real time),
  with a caption. Scores:
  - first-ever milestones 10
  - threats 8
  - new species 7
  - pack hunts 7
  - ambushes 6
  - kills 5
  - multi-syllable words 3

  Location events (fires) move the camera to a point. Spawning as the player or inspecting a creature turns the director off.
- **Family tree:** each species records its parent species (the species of the founder's parent) and a history entry
  that is kept after extinction (first and last seen, peak count, look).
  - A "Tree" tab in the Timeline sheet draws bars over time, linked to their parents and coloured like the species.
  - Tapping a bar shows a 3D preview and stats.

Schema 10.
