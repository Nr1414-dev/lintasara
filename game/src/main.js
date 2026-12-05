// Boot and the one loop: input is read every frame, the world advances in fixed
// 1/60 s steps (several in a slow frame, none in a fast one), and the renderer
// paints what is there. The game moves between five screens: title, play,
// paused, win and lose. Clicking a place scans it when the ship is close;
// pressing E scans the nearest place in range.
//
// ?seed=N fixes the starfield and the asteroids. ?shot=launch|scan|deep|beacon
// (with &seed=N) stages that scene instead of running the loop, paints it twice
// and sets window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_HIT, EVENT_OVER, EVENT_RELIC, EVENT_SCAN, EVENT_UPGRADE } from './world.js';
import { ACTION_CONFIRM, ACTION_MUTE, ACTION_PAUSE, ACTION_SCAN, createInput } from './input.js';
import { createAudio } from './audio.js';
import { createRenderer, SCREEN_LOSE, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE, SCREEN_WIN } from './render.js';
import { stageShot } from './shots.js';

/** The longest frame the loop catches up on; a longer stall (a hidden tab) is dropped, not replayed. */
const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best haul then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  // Snap the camera to the shot's framing before the first paint, so the
  // frame is exactly the staged one (V2 #4/#6).
  renderer.setCamera(scene.camera.cx, scene.camera.cy, scene.camera.zoom);
  // V2.3 #2: in the scan shot the route pill sits at screen ~(135, 436),
  // inside the banner's default slot — slide the banner down the same
  // left column to (16, 480) so the pill reads. Other shots keep the
  // default slot; live play is untouched (no ?shot=).
  if (name === 'scan') renderer.setBannerSlot(16, 480);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best);
    // The last frame's element rects (V2.1 #5), for the automated position
    // test: window.__lintasaraRects holds every drawn element's screen-space
    // rect (field 1280x720) — discs, rings, labels, ship, beacon, panels.
    window.__lintasaraRects = renderer.getRects();
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  const audio = createAudio();
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();
  let scanTarget = -1;
  let lastScanTick = -1;

  // Screen readers (and anyone watching the page's text) hear the screen changes and each hit.
  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    accumulator = 0;
    scanTarget = -1;
    screen = SCREEN_PLAY;
    audio.unlock();
    announce('Bermain. Temukan 3 Relik kuno, lalu capai Ancient Beacon.');
  }

  function endGame() {
    screen = world.state.over === 'win' ? SCREEN_WIN : SCREEN_LOSE;
    audio.setThrust(false);
    if (world.state.he3 > best) {
      best = world.state.he3;
      saveBest(best);
    }
    if (world.state.over === 'win') audio.win();
    else audio.lose();
    announce(world.state.over === 'win'
      ? `Beacon ditemukan! Helium-3 ${world.state.he3}.`
      : `Kapal hilang. Helium-3 ${world.state.he3}.`);
  }

  /** Turn a canvas click (CSS pixels) into a playfield point, then a planet. */
  function planetAtClick(click) {
    const p = renderer.screenToWorld(click.x, click.y, click.w, click.h);
    return world.nearestPlanet(p.x, p.y, 70);
  }

  function handleActions() {
    const actions = input.takeActions();
    const buy = input.takeBuy();
    const click = input.takeClick();
    if (click !== null && (screen === SCREEN_TITLE || screen === SCREEN_WIN || screen === SCREEN_LOSE)) {
      startGame();
      return;
    }
    if (actions & ACTION_CONFIRM && (screen === SCREEN_TITLE || screen === SCREEN_WIN || screen === SCREEN_LOSE)) {
      startGame();
      return;
    }
    if (actions & ACTION_PAUSE && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      audio.setThrust(false);
      announce('Jeda.');
      return;
    }
    if (actions & (ACTION_PAUSE | ACTION_CONFIRM) && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Bermain.');
      return;
    }
    if (screen !== SCREEN_PLAY) return;
    if (actions & ACTION_MUTE) {
      const nowMuted = audio.toggleMute();
      announce(nowMuted ? 'Suara mati.' : 'Suara hidup.');
    }
    if (click !== null) {
      const hit = planetAtClick(click);
      if (hit !== null && hit >= 0) scanTarget = hit;
    }
    if (actions & ACTION_SCAN) scanTarget = -2; // -2: scan whatever is nearest in range
    if (buy !== null) {
      // Buy requests ride along with the next step's controls.
      pendingBuy = buy;
    }
  }

  let pendingBuy = null;

  function step() {
    if (screen === SCREEN_TITLE) {
      world.step(STEP, { turn: 0, thrust: false, scan: false, scanTarget: -1, buy: null }, true);
      return;
    }
    const ship = world.state.ship;
    let turn = input.turn();
    let thrust = input.thrusting();
    if (input.braking()) {
      // Down/S brakes: point the nose against the drift and push back.
      const speed = Math.sqrt(ship.vx * ship.vx + ship.vy * ship.vy);
      if (speed > 30) {
        const want = Math.atan2(-ship.vy, -ship.vx);
        let diff = want - ship.angle;
        while (diff > Math.PI) diff -= Math.PI * 2;
        while (diff < -Math.PI) diff += Math.PI * 2;
        turn = diff > 0.1 ? 1 : diff < -0.1 ? -1 : 0;
        thrust = Math.abs(diff) < 0.5;
      } else {
        thrust = false;
      }
    }
    const ctl = {
      turn,
      thrust,
      scan: scanTarget === -2,
      scanTarget: scanTarget >= 0 ? scanTarget : -1,
      buy: pendingBuy,
    };
    pendingBuy = null;
    scanTarget = -1;
    const events = world.step(STEP, ctl, false);
    audio.setThrust(world.state.ship.thrusting);
    if (world.state.scan !== null) {
      const whole = Math.floor(world.state.scan.progress * 20);
      if (whole !== lastScanTick) {
        lastScanTick = whole;
        audio.scanTick();
      }
    } else {
      lastScanTick = -1;
    }
    if (events & EVENT_SCAN) audio.scanDone();
    if (events & EVENT_RELIC) audio.relic();
    if (events & EVENT_HIT) {
      audio.hit();
      announce(`Terhantam asteroid. Hull ${Math.ceil(world.state.hull)}.`);
    }
    if (events & EVENT_UPGRADE) audio.upgrade();
    if (events & EVENT_OVER) endGame();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    const dt = Math.min((now - last) / 1000, MAX_FRAME);
    accumulator += dt;
    last = now;
    handleActions();
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      while (accumulator >= STEP && (screen === SCREEN_TITLE || screen === SCREEN_PLAY)) {
        step();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    // The camera follows the ship while playing (title: map view); on pause
    // and the end screens it holds where it was.
    if (screen === SCREEN_TITLE || screen === SCREEN_PLAY) {
      renderer.followCamera(world.state, screen, dt);
    }
    renderer.draw(world.state, screen, best);
  }

  // Leaving the tab pauses a running game rather than letting the ship drift unseen.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      audio.setThrust(false);
      announce('Jeda.');
    }
  });

  announce('Lintasara. Tekan Spasi atau klik untuk mulai.');
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
