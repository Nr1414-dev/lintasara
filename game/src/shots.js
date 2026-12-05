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
//   scan:   a close-up scan (camera zoom 1.70 on ship + Samara, scan rings),
//   deep:   the impact (camera zoom 1.55 on the ship ramming a ring rock),
//   beacon: the Beacon found (camera zoom 1.75 on the beacon, win panel top).
// V2.1 (5 Des 2026): scan 1.6→1.70 (Candramawa's label clear of the
// minimap; 1.75 culled Candramawa entirely), deep re-staged as a real
// asteroid collision, beacon 1.4→1.75 with the win panel moved to the top
// and the beacon drawn 1.4x.
// V2.2 (6 Des 2026): deep freezes ~0.1 s after the hit (rock still touching
// the hull, burst tight) with an impact flash + big "HULL -10" (render.js,
// from state.lastHit); deep camera offset 175→250u west so the station label
// clears the relocated log; the log moved (render.js) so shot 1's Baskara
// is finally uncovered; 'fullmap' staging added for the 8/8 map-bonus probe
// (not a deliverable shot). Rules, fuel, prices, planet positions and the
// win condition are untouched — the beacon harness numbers must stay
// identical to V2.
// Each shot returns its camera {cx, cy, zoom} with the staged state, so the
// renderer snaps to it — no drift, the same seed always gives the same frame.
import { FIELD, STEP } from './config.js';
import { EVENT_HIT, EVENT_OVER, fuelCostFor } from './world.js';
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
 * The deep shot's second phase (V2.1 #3): after the Baskara scan, ram the
 * NEAREST ring rock (ring === 3 — they orbit close to the ship at the scan
 * standoff) and freeze the frame on the collision. The hit comes from the
 * real world.step, never staged by hand: the ship is steered at the rock's
 * predicted position, thrusting only while fuel > 0.5 so the tank never
 * burns its last drop, and the frame stops one step after the hit — the
 * ship visible again (the blink phase hides it on the exact hit step),
 * the impact burst still alive, and the FUEL RENDAH flash on.
 * Measured on seed 7 (probe-ram.txt): nearest ring rock 45u away at scan
 * end, hit 1.1s later at fuel 0.4, hull 60, 29 burst particles alive.
 */
function stageDeepShot(world, pilot) {
  const state = world.state;
  // Phase 1: the V2 route — Kirana, Samara, Baskara, no refuel — until the
  // Baskara scan completes and the tank is critical.
  for (let i = 0; i < MAX_SECONDS / STEP; i += 1) {
    const events = world.step(STEP, pilot(), false);
    if (events & EVENT_OVER) break;
    if (state.planets[3].scanned) break;
  }
  // Phase 2: ram the nearest ring rock.
  let hitAt = null;
  for (let i = 0; i < 30 / STEP && hitAt === null; i += 1) {
    if (state.over !== null) break;
    let best = null;
    let bestD = Infinity;
    for (const a of state.asteroids) {
      if (a.ring !== 3) continue;
      const dd = dist2(state.ship.x, state.ship.y, a.x, a.y);
      if (dd < bestD) { bestD = dd; best = a; }
    }
    let ctl = NO_CTL;
    if (best !== null) {
      // Lead the rock: aim where it will be when the ship gets there.
      const lead = Math.min(1.5, bestD / 250);
      ctl = steer(state, best.x + best.vx * lead, best.y + best.vy * lead, false);
      // Never burn the last fuel: below 0.5 the ship coasts and turns only.
      if (state.fuel <= 0.5) ctl.thrust = false;
    }
    const events = world.step(STEP, ctl, false);
    if (events & EVENT_HIT) hitAt = state.elapsed;
  }
  // Phase 3: freeze the frame — ship visible, burst alive, warning flashing.
  // V2.2 #3: freeze FAST. V2.1 waited up to 1.5 s for the warning flash, by
  // when the burst had spread into a dotted trail, faded, and the ship had
  // bounced tens of units away from the rock — the frame read as "ship near
  // rocks", not a collision. Now at most 6 extra steps (~0.1 s) waiting for
  // the warning to be ON, then freeze whatever the flash phase is: the rock
  // is still touching the hull, the burst is a tight bright cloud, and the
  // impact flash + "HULL -10" (render.js, from state.lastHit) are at full
  // strength. The fuel bar itself already reads critical either way.
  if (hitAt !== null) {
    for (let i = 0; i < 6; i += 1) {
      const s = state.ship;
      const visible = !(s.invulnerable > 0 && Math.floor(s.invulnerable * 10) % 2 === 0);
      const burstAlive = state.particles.some((p) => p.active);
      const warnOn = Math.sin(state.elapsed * 6) > 0;
      if (visible && burstAlive && warnOn) break;
      if (i === 5) break;
      if (state.over !== null) break;
      world.step(STEP, NO_CTL, false);
    }
  }
  // Close-up on the ship (zoom 1.55). The centre sits 175u WEST of the ship
  // (V2.1): that pushes Baskara's ring just past the frame's right edge, so
  // the giant is fully OUT of the frame instead of half behind a panel, and
  // it keeps Kirana JUST culled (view left 357 > Kirana's disc left 350) —
  // a 250u offset was tried in V2.2 and pulled Kirana into the frame, where
  // the relocated log and the banner covered its label and He-3 tag. The
  // station label starts at x ~414, ~10px clear of the relocated log's
  // right edge (404) and of the FUEL RENDAH warning (ends x 405). The
  // station stays in frame, upper left, as the shot's second landmark.
  const camera = clampCamera(state.ship.x - 175, state.ship.y, 1.55);
  const over = state.over;
  return {
    screen: over === 'win' ? SCREEN_WIN : over !== null ? SCREEN_LOSE : SCREEN_PLAY,
    best: state.he3,
    camera,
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
    // edge banner while they are up. Camera zoom 1.70, hand-framed on Samara
    // (see the camera block below).
    pilot = makePilot(world, [
      { kind: 'scan', planet: 1 },
      { kind: 'scan', planet: 2, stand: { x: -1, y: 0 } },
    ]);
    stop = () => state.planets[2].scanned && state.planets[2].scanFlash > 0.7;
  } else if (name === 'deep') {
    // DANGER + CRITICAL FUEL, re-staged V2.1 #3: two scans (Kirana, Samara),
    // then straight to the ringed giant — no refuel stop — and after the
    // Baskara scan the ship RAMS the nearest ring rock. The frame freezes
    // on the impact: burst alive, ship visible, fuel critical. See
    // stageDeepShot above for the phases and the camera.
    pilot = makePilot(world, [
      { kind: 'scan', planet: 1 },
      { kind: 'scan', planet: 2 },
      { kind: 'scan', planet: 3 },
    ], true);
    return stageDeepShot(world, pilot);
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
  } else if (name === 'fullmap') {
    // TEST STAGING ONLY (V2.2 #4 probe — not one of the four deliverable
    // shots, not in shots.json): scan ALL EIGHT places, refuelling on the
    // way, then the beacon — the winning frame with the "PETA LENGKAP"
    // bonus line on the win panel. Same pilot, same rules; only the goal
    // list is longer. Camera: the beacon camera, like the beacon shot.
    pilot = makePilot(world, [
      { kind: 'scan', planet: 0 },
      { kind: 'scan', planet: 1 },
      { kind: 'scan', planet: 2 },
      { kind: 'scan', planet: 3 },
      { kind: 'scan', planet: 4 },
      { kind: 'scan', planet: 5 },
      { kind: 'scan', planet: 6 },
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
    // and Kirana fully out of frame, Candramawa fully in. Zoom 1.70, centre
    // (652,508): the zoom is bracketed both ways — above 1.663 so cy at its
    // clamp max lifts Candramawa's label clear of the minimap (V2.1 #5e;
    // at V2's 1.6/495 the label sat 16px behind it), below 1.746 so the
    // ship's left edge (x 381) and the label's right edge (x 1269) both
    // still fit between the banner (ends 368) and the frame edge (1280).
    // At 1.75 the culling dropped Candramawa entirely (label right 1022
    // past the view edge 1011) — a close-up without the second planet.
    // Label bottom sits 2.6px above the minimap; ship 13px clear of the
    // banner; Samara at screen x ~637, centred.
    camera = clampCamera(652, 508, 1.70);
  } else if (name === 'beacon') {
    // The Beacon found, reframed V2.1 #4: zoom 1.75 clamped on the beacon,
    // cy 441 — the beacon star sits below the top-placed win panel with
    // 7px to spare, Samara's disc and label fall left of the panel
    // (screen x 88-284, panel starts at 300), Candramawa and Sagara are
    // fully in frame below the panel, Baskara is fully out. The beacon
    // itself is drawn 1.4x (render.js), so it dominates the frame.
    camera = clampCamera(910, 441, 1.75);
  } else if (name === 'fullmap') {
    // The 8/8 win frame (V2.2 #4 probe): same beacon framing as the beacon
    // shot, so the bonus panel reads against the same backdrop.
    camera = clampCamera(910, 441, 1.75);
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
