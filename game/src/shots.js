// The screenshot scenes behind ?shot=launch|scan|deep|beacon. Each one plays
// the real rules forward from a fresh world for a fixed number of steps,
// steered by a simple autopilot (turn toward the next goal, thrust when aligned,
// brake to hold still while scanning, refuel at home when the tank runs low),
// so the frame is what a real expedition looks like and the same seed always
// gives the same frame. The four shots are four stages of one journey:
// en route with a scan running, a scan finishing, the deep sector on low fuel,
// and the beacon reached.
import { FIELD, STEP } from './config.js';
import { EVENT_OVER } from './world.js';
import { SCREEN_LOSE, SCREEN_PLAY, SCREEN_WIN } from './render.js';

const MAX_SECONDS = 240;
const NO_CTL = { turn: 0, thrust: false, scan: false, scanTarget: -1, buy: null };

function angleDiff(a, b) {
  let d = a - b;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return d;
}

/**
 * Steer the ship toward (tx, ty): aim for a velocity that points at the target
 * and shrinks as the ship closes in, then turn the nose onto the difference
 * between that velocity and the current one and thrust. The same rule brakes
 * the ship to a stop when `hold` is set (used while a scan runs, and while
 * docking to refuel), because the wanted velocity is then zero.
 */
function steer(state, tx, ty, hold) {
  const s = state.ship;
  const dx = tx - s.x;
  const dy = ty - s.y;
  const d = Math.sqrt(dx * dx + dy * dy);
  const ctl = { turn: 0, thrust: false, scan: false, scanTarget: -1, buy: null };
  let wantVx = 0;
  let wantVy = 0;
  if (!hold && d > 1) {
    const speed = Math.min(300, d * 0.9);
    wantVx = (dx / d) * speed;
    wantVy = (dy / d) * speed;
  }
  const ax = wantVx - s.vx;
  const ay = wantVy - s.vy;
  const aMag = Math.sqrt(ax * ax + ay * ay);
  if (aMag < 12) return ctl;
  const wantAngle = Math.atan2(ay, ax);
  const diff = angleDiff(wantAngle, s.angle);
  ctl.turn = diff > 0.12 ? 1 : diff < -0.12 ? -1 : 0;
  ctl.thrust = Math.abs(diff) < 0.6;
  return ctl;
}

/** The pilot for one shot: a queue of goals, each a planet to scan or a place to reach.
 * With `noRefuel` the pilot never detours home, however low the tank gets. */
function makePilot(world, goals, noRefuel) {
  let goalIndex = 0;
  let refuelling = false;
  return function pilot() {
    const state = world.state;
    if (goalIndex >= goals.length) return NO_CTL;
    const goal = goals[goalIndex];
    const planet = goal.planet >= 0 ? state.planets[goal.planet] : null;

    // Finish a goal the moment its condition is met.
    if (goal.kind === 'scan' && planet.scanned) {
      goalIndex += 1;
      return NO_CTL;
    }
    if (goal.kind === 'goto' && goal.at !== undefined) {
      const d = Math.sqrt((state.ship.x - goal.at.x) ** 2 + (state.ship.y - goal.at.y) ** 2);
      if (d < 70) {
        goalIndex += 1;
        return NO_CTL;
      }
    }

    // Detour home for fuel before a long leg, unless already heading home.
    if (!noRefuel && !refuelling && goal.kind === 'scan' && state.fuel < 58 && goal.planet !== 0) {
      refuelling = true;
    }
    if (refuelling) {
      const home = state.planets[0];
      const d = Math.sqrt((state.ship.x - home.x) ** 2 + (state.ship.y - home.y) ** 2);
      if (state.fuel >= state.fuelMax - 1 && d < home.r + 120) {
        refuelling = false;
      } else {
        return steer(state, home.x, home.y + 90, d < 60);
      }
    }

    if (goal.kind === 'scan') {
      const d = Math.sqrt((state.ship.x - planet.x) ** 2 + (state.ship.y - planet.y) ** 2);
      // Hold at a standoff from the planet while scanning — never parked on
      // top of the disc itself. A goal may fix the standoff side (goal.stand,
      // a unit vector from the planet): the Samara shots hold WEST of the
      // planet so the ship stays clear of the centred result card.
      let ux;
      let uy;
      if (goal.stand) {
        ux = goal.stand.x;
        uy = goal.stand.y;
      } else {
        ux = d > 1 ? (state.ship.x - planet.x) / d : 1;
        uy = d > 1 ? (state.ship.y - planet.y) / d : 0;
      }
      const standX = planet.x + ux * (planet.r + 70);
      const standY = planet.y + uy * (planet.r + 70);
      if (state.scan !== null) {
        return steer(state, standX, standY, false);
      }
      if (d < planet.r + 96) {
        const ctl = steer(state, standX, standY, false);
        ctl.scanTarget = goal.planet;
        return ctl;
      }
      // Inside the approach lane, already aim for the standoff point so the
      // ship arrives slow and never overshoots onto the planet itself.
      if (d < planet.r + 220) return steer(state, standX, standY, false);
      return steer(state, planet.x, planet.y, false);
    }
    if (goal.kind === 'goto') {
      return steer(state, goal.at.x, goal.at.y, false);
    }
    return NO_CTL;
  };
}

/**
 * Set `world` to the named scene and return the screen to draw over it and
 * the best score to show. Unknown names stage the launch scene.
 */
export function stageShot(name, world) {
  world.reset();
  const state = world.state;
  let pilot;
  let stop = null;

  if (name === 'scan') {
    // Finish scanning Samara and catch the result card while it is up.
    // The Samara hold is WEST of the planet so the ship is never behind
    // the centred result card (4 Des 2026: it used to hide there).
    pilot = makePilot(world, [
      { kind: 'scan', planet: 1 },
      { kind: 'scan', planet: 2, stand: { x: -1, y: 0 } },
    ]);
    stop = () => state.planets[2].scanned && state.result !== null
      && state.elapsed - (state.result.until - 5) > 0.8;
  } else if (name === 'deep') {
    // The long way round — Kirana, Samara, Candramawa, Sagara, a detour to
    // the far north-west, then the giant — with no refuel stop, so the tank
    // is nearly dry at the ringed planet. The detour leg exists because the
    // thrust drain was cut 20% (4 Des 2026 balance fix): without it the
    // tank would still read ~35 at Baskara and the low-fuel frame would
    // lose its warning and red vignette. It is a plain fly-to, not a scan,
    // so it adds no relic, no Helium-3 and no refuel.
    pilot = makePilot(world, [
      { kind: 'scan', planet: 1 },
      { kind: 'scan', planet: 2 },
      { kind: 'scan', planet: 4 },
      { kind: 'scan', planet: 5 },
      { kind: 'goto', at: { x: 950, y: 620 } },
      { kind: 'scan', planet: 3 },
    ], true);
    stop = () => state.planets[3].scanned && state.fuel < 25;
  } else if (name === 'beacon') {
    // All three relics, then the beacon: the winning frame.
    pilot = makePilot(world, [
      { kind: 'scan', planet: 1 },
      { kind: 'scan', planet: 3 },
      { kind: 'scan', planet: 7 },
      { kind: 'goto', at: { x: state.beacon.x, y: state.beacon.y } },
    ]);
    stop = () => state.over !== null;
  } else {
    // launch (the cover): a relic already found, now scanning Samara with
    // the discovery banner still up and the route line pointing onward.
    // The Samara hold is WEST of the planet so the ship is never behind
    // the centred result card (4 Des 2026: it used to hide there). The stop
    // waits until the scan is 75% done so the ship has settled at that
    // standoff instead of still crossing the planet's edge.
    pilot = makePilot(world, [
      { kind: 'scan', planet: 1 },
      { kind: 'scan', planet: 2, stand: { x: -1, y: 0 } },
    ]);
    stop = () => state.scan !== null && state.scan.progress > 0.75
      && state.banner !== null && state.elapsed < state.banner.until;
  }

  for (let i = 0; i < MAX_SECONDS / STEP; i += 1) {
    const events = world.step(STEP, pilot(), false);
    if (events & EVENT_OVER) break;
    if (stop !== null && stop()) break;
  }
  const over = state.over;
  return {
    screen: over === 'win' ? SCREEN_WIN : over !== null ? SCREEN_LOSE : SCREEN_PLAY,
    best: state.he3,
  };
}
