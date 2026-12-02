# Seasonal Harvest

[![make.fun · best-gardening-game-20261201-2200](https://make.fun/badge/best-gardening-game-20261201-2200.svg)](https://make.fun/bounty/best-gardening-game-20261201-2200?utm_source=github&utm_medium=readme&utm_campaign=best-gardening-game-20261201-2200)
[![rank](https://make.fun/badge/best-gardening-game-20261201-2200/blacksky2301/gardening-game/rank.svg)](https://make.fun/bounty/best-gardening-game-20261201-2200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-gardening-game-20261201-2200)
[![reward](https://make.fun/badge/best-gardening-game-20261201-2200/blacksky2301/gardening-game/reward.svg)](https://make.fun/bounty/best-gardening-game-20261201-2200?utm_source=github&utm_medium=readme&utm_campaign=best-gardening-game-20261201-2200)

A cozy gardening game, built from scratch for the Make.Fun competition
["Make the best gardening game"](https://make.fun/bounty/best-gardening-game-20261201-2200).

## How to play

You are the gardener of a 6x4 plot. Pick a seed from the shop, plant it in an
empty bed, water it with the watering can, and harvest it when it is ripe.

- **4 crops**: Radish (fast, cheap), Tomato (steady), Pumpkin (slow, pricey),
  Sunflower (Sunny bonus in Summer). Each crop has a favourite season: crops
  planted in season grow faster and sell for more. Winter slows all growth.
- **5 growth stages**, each drawn differently: seed, sprout, growing,
  almost ripe, ripe. A ripe crop glows gold and shows READY.
- **Watering can**: the gardener holds one, and it follows your mouse when
  the Water tool is active. Dry soil stops growth; moisture carries over to
  the next day, a little drier.
- **Pests** appear at random and eat a plant in 8 seconds - click them to
  squash them for +5 points.
- **Combo**: harvest in a row without a mistake to raise the multiplier up
  to x5.
- **3 hearts**: lose one when a crop wilts (12 seconds after ripening) or a
  pest eats a plant. Lose all three and the garden is over.
- **Seasons**: Spring, Summer, Autumn, Winter, 3 days each. The season
  calendar is always on screen, with the current season and day marked.
- **Days**: each day lasts 75 seconds, or press End Day (N) early for a
  $15 bonus. Credits buy more seeds; harvests pay credits back.

## Controls

- Mouse: click beds, shop cards, tool buttons and End Day.
- Keys: 1-4 pick a seed, Q water, H harvest, Arrows or WASD move the
  cursor, Space or Enter use the tool, N end day, P pause, M mute,
  Enter starts and restarts.

## HUD

Score (top left), Day and Season plus Hi-Score (top centre), lives as
hearts and Credits (top right), seed shop and harvest basket below the
garden, season calendar under the HUD. Hi-score is saved in localStorage.

## Tech

- Plain static files under `game/`: `index.html`, `style.css`, `game.js`.
  No build step, no library, no network request, no external assets.
- All art is drawn on canvas; all sound is synthesized with WebAudio.
- Screenshot scenes: `?demo=start`, `?demo=mid`, `?demo=combo`,
  `?demo=over` set a fixed, frozen game state so each shot is
  deterministic.

## Run it

```
node serve.ts
```

Then open http://localhost:8080.

## License

MIT (see LICENSE).
