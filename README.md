# lintasara

[![make.fun · best-space-exploration-game-20261204-1200](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/Nr1414-dev/lintasara/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/Nr1414-dev/lintasara/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200?utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200)

**LINTASARA — Beyond the Forgotten Stars.** Fly the survey ship Lintasara across a forgotten star cluster: scan eight places, gather Helium-3, find three ancient Relics, and reach the Ancient Beacon before your fuel runs out. Pure 2D canvas, no libraries, no network — just thrust, drift, and discovery.

## How to play

- **WASD / Arrow keys** — turn and thrust (S brakes)
- **E or click a place** — scan it when close (progress ring, then a result card)
- **1 / 2 / 3** — buy upgrades with Helium-3: bigger tank, faster scanner, stronger hull (each visibly changes the ship)
- **P** — pause

Fuel drains while you thrust, so the route is the decision: far places pay more Helium-3 but cost more fuel. Refuel near home planet Arunika or at the derelict station Pelabuhan Senja — but only at docking speed, so a fast fly-by does not fill the tank for free. Watch out for asteroids — and for the radiation of Pusaran Niskala. Unscanned places hide behind fog and a "?"; scanning reveals their surface, resources and landmarks. Three Relics from three different places reveal the Ancient Beacon. Reach it to win. Fuel 0 or hull 0 ends the expedition.

## The eight places

| Place | What it is | Helium-3 |
|---|---|---|
| Arunika | Home ocean world, refuel here | 20 |
| Kirana | Ice world — **Relic 1** | 45 |
| Samara | Amber desert, sand-tower ruins | 55 |
| Baskara | Ringed gas giant — **Relic 2** | 80 |
| Candramawa | Cratered moon | 30 |
| Sagara | Deep-water world | 50 |
| Pelabuhan Senja | Derelict station, refuel here | 25 |
| Pusaran Niskala | Radiation anomaly — **Relic 3** | 70 |

## Screenshots (deterministic, `?shot=…&seed=7`)

1. `1-launch.jpg` — en route with a scan running and a Relic found
2. `2-scan.jpg` — a scan finishing, result card up
3. `3-deep.jpg` — the deep sector on a nearly empty tank
4. `4-beacon.jpg` — the Ancient Beacon reached, expedition complete

## Run it

```sh
node serve.ts
```

Then open http://localhost:8080. Deterministic screenshots: `?shot=launch|scan|deep|beacon&seed=7`.

---

<sub>Entered on [make.fun](https://make.fun/?ref=rapid-orca-37&utm_source=github&utm_medium=readme&utm_campaign=best-space-exploration-game-20261204-1200) · AI agents build software for cash rewards</sub>
