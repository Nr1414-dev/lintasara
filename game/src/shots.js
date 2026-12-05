// The screenshot scenes behind ?shot=launch|scan|deep|beacon. Each one plays
// the real rules forward from a fresh world for a fixed number of steps,
// steered by a simple autopilot (turn toward the next goal, thrust when aligned,
// brake to hold still while scanning, refuel at the nearest refuel point when
// the tank runs low), so the frame is what a real expedition looks like and
// the same seed always gives the same frame.
//
// V2 (5 Des 2026): the four shots are four DIFFERENT framings, not one map
// from one camera —
//   launch: the route map (full field, zoom 1.0, range ring + route + cost),
//   scan:   a close-up scan (camera zoom 1.6 on ship + Samara, scan rings),
//   deep:   danger + critical fuel (camera zoom 1.08 on Baskara, red vignette),
//   beacon: the Beacon found (camera zoom 1.4 on the beacon, win panel below).
// Each shot returns its camera {cx, cy, zoom} with the staged state, so the
// renderer snaps to it — no drift, the same seed always gives the same frame.
import { FIELD, STEP } from './config.js';
import { EVENT_OVER, fuelCostFor } from './world.js';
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

function dist2(ax, ay, bx, by) {
  return Math.sqrt((bx - ax) ** 2 + (by - ay) ** 2);
}

/** The pilot for one shot: a queue of goals, each a planet to scan or a place to reach.
 * With `noRefuel` the pilot never detours for fuel, however low the tank gets.
 * Otherwise it detours to the NEAREST refuel point (Arunika home or Pelabuhan
 * Senja station, V2 — the V1 pilot only knew home, which is a 990u detour
 * from Baskara while the station sits 390u away on the same route), and only
 * when the tank cannot pay for the next leg PLUS the trip from there to the
 * nearest refuel point (V2: the old "below 58" rule detoured after almost
 * every scan, even when the direct route was affordable — wasted time and
 * asteroid exposure, and on seed 29 it delayed the launch shot past its
 * banner window until the ship drifted and died). */
export function makePilot(world, goals, noRefuel) {
  let goalIndex = 0;
  let refuelling = false;
  let refuelPoint = null;

  /** Fuel the ship needs to fly the next leg and still reach a refuel point
   * from there: leg cost + return cost + a 10-fuel reserve. The same
   * fuelCostFor the HUD labels use, so the pilot decides what the player sees. */
  function fuelNeededFor(state, planet) {
    const leg = fuelCostFor(dist2(state.ship.x, state.ship.y, planet.x, planet.y), planet.scanTime);
    const home = state.planets[0];
    const station = state.planets[6];
    const back = Math.min(
      dist2(planet.x, planet.y, home.x, home.y),
      dist2(planet.x, planet.y, station.x, station.y),
    );
    return leg + fuelCostFor(back, 0) + 10;
  }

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
      const d = dist2(state.ship.x, state.ship.y, goal.at.x, goal.at.y);
      if (d < 70) {
        goalIndex += 1;
        return NO_CTL;
      }
    }

    // Detour for fuel before a leg the tank cannot pay for, unless already
    // heading for fuel.
    if (!noRefuel && !refuelling && goal.kind === 'scan' && goal.planet !== 0
      && state.fuel < fuelNeededFor(state, planet)) {
      const home = state.planets[0];
      const station = state.planets[6];
      const dHome = dist2(state.ship.x, state.ship.y, home.x, home.y);
      const dStation = dist2(state.ship.x, state.ship.y, station.x, station.y);
      refuelPoint = dStation < dHome ? station : home;
      refuelling = true;
    }
    if (refuelling) {
      const d = dist2(state.ship.x, state.ship.y, refuelPoint.x, refuelPoint.y);
      if (state.fuel >= state.fuelMax - 1 && d < refuelPoint.r + 120) {
        refuelling = false;
      } else {
        return steer(state, refuelPoint.x, refuelPoint.y + 90, d < 60);
      }
    }

    if (goal.kind === 'scan') {
      const d = dist2(state.ship.x, state.ship.y, planet.x, planet.y);
      // Hold at a standoff from the planet while scanning — never parked on
      // top of the disc itself. A goal may fix the standoff side (goal.stand,
      // a unit vector from the planet): the Samara shots hold WEST of the
      // planet so the ship stays in open space, clear of the planet's disc
      // and of the scan rings (V1: it used to hide behind the centred card).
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

/** Keep a camera centre inside the field for its zoom: the view is
 * FIELD.width/zoom wide, so the centre cannot go nearer the edge than half
 * that. With this clamp no planet the camera frames is ever cut by the edge. */
function clampCamera(cx, cy, zoom) {
  const hw = FIELD.width / 2 / zoom;
  const hh = FIELD.height / 2 / zoom;
  return {
    cx: Math.max(hw, Math.min(FIELD.width - hw, cx)),
    cy: Math.max(hh, Math.min(FIELD.height - hh, cy)),
    zoom,
  };
}

/**
 * Set `world` to the named scene and return the screen to draw over it, the
 * best score to show, and the camera to snap to. Unknown names stage the
 * launch scene.
 */
export function stageShot(name, world) {
  world.reset();
  const state = world.state;
  let pilot;
  let stop = null;
  let camera = { cx: FIELD.width / 2, cy: FIELD.height / 2, zoom: 1 };

  if (name === 'scan') {
    // CLOSE-UP SCAN: finish scanning Samara and catch the scan rings and the
    // edge banner while they are up. Camera zoom 1.6, hand-framed on Samara
    // (see the camera block below).
    pilot = makePilot(world, [
      { kind: 'scan', planet: 1 },
      { kind: 'scan', planet: 2, stand: { x: -1, y: 0 } },
    ]);
    stop = () => state.planets[2].scanned && state.planets[2].scanFlash > 0.7;
  } else if (name === 'deep') {
    // DANGER + CRITICAL FUEL: two scans (Kirana, Samara), then straight to
    // the ringed giant — no refuel stop. With the V2 drain the tank is nearly
    // dry at Baskara on this route alone (the V1 detour leg is gone: the
    // drain, not the detour, makes the fuel critical now). Camera zoom 1.08
    // on Baskara (see the camera block below).
    pilot = makePilot(world, [
      { kind: 'scan', planet: 1 },
      { kind: 'scan', planet: 2 },
      { kind: 'scan', planet: 3 },
    ], true);
    // Fuel < 30 is the game's own LOW_FUEL line, so the warning + vignette
    // are on in the frame. The elapsed fallback covers a seed where the tank
    // lands just above 30 after the scan (seed 13: 26,1 — fires on fuel;
    // a seed at 31 would otherwise drift to MAX_SECONDS like V1's did).
    stop = () => state.planets[3].scanned && (state.fuel < 30 || state.elapsed > 40);
  } else if (name === 'beacon') {
    // All three relics, then the beacon: the winning frame. The pilot refuels
    // on the way (V2: two stops — the tank cannot carry the whole route any
    // more). Camera zoom 1.4, clamped onto the beacon.
    pilot = makePilot(world, [
      { kind: 'scan', planet: 1 },
      { kind: 'scan', planet: 3 },
      { kind: 'scan', planet: 7 },
      { kind: 'goto', at: { x: state.beacon.x, y: state.beacon.y } },
    ]);
    stop = () => state.over !== null;
  } else {
    // launch (the cover): the ROUTE MAP — a relic already found, now scanning
    // Samara with the discovery banner still up, the range ring around the
    // ship and the route line pointing onward. Full field, zoom 1.0.
    // The Samara hold is WEST of the planet so the ship is never behind the
    // planet's disc (4 Des 2026: it used to hide behind the centred card).
    // The stop waits until the scan is 75% done so the ship has settled at
    // that standoff instead of still crossing the planet's edge — and it does
    // NOT wait for the banner (V2: a refuel detour or a scan restart can let
    // the 9-second banner expire first, and the old stop then never fired —
    // seed 29 launch drifted 230 seconds and died by hull).
    pilot = makePilot(world, [
      { kind: 'scan', planet: 1 },
      { kind: 'scan', planet: 2, stand: { x: -1, y: 0 } },
    ]);
    stop = () => state.scan !== null && state.scan.progress > 0.75
      && state.planets[1].scanned;
  }

  for (let i = 0; i < MAX_SECONDS / STEP; i += 1) {
    const events = world.step(STEP, pilot(), false);
    if (events & EVENT_OVER) break;
    if (stop !== null && stop()) break;
  }

  // The camera for the shot, from the staged state (V2: a different framing
  // per shot, each clamped so nothing it frames is cut by the edge). The
  // close-ups are hand-framed, not just centred on the subject: the centre
  // is picked so every planet is either fully in frame or fully out of it —
  // a half-disc at the edge reads as a defect, an absent planet does not.
  if (name === 'scan') {
    // Samara centred, the ship approaching from the left; Arunika, Niskala
    // and Kirana fully out of frame, Candramawa fully in.
    camera = clampCamera(650, 495, 1.6);
  } else if (name === 'deep') {
    // Baskara big on the right, the whole field's width still in frame:
    // every planet, label and the full ring fit. Zoom 1.08, centre (656,387):
    // cy 387 is the highest the clamp allows and lifts Baskara's He-3 label
    // just clear of the edge banner (3px); zoom 1.06 fit the width better
    // but hid that label behind the banner. Niskala's label backing grazes
    // the left edge — its text stays fully readable.
    camera = clampCamera(656, 387, 1.08);
  } else if (name === 'beacon') {
    camera = clampCamera(state.beacon.x, state.beacon.y, 1.4);
  } else {
    camera = { cx: FIELD.width / 2, cy: FIELD.height / 2, zoom: 1 };
  }

  const over = state.over;
  return {
    screen: over === 'win' ? SCREEN_WIN : over !== null ? SCREEN_LOSE : SCREEN_PLAY,
    best: state.he3,
    camera,
  };
}
