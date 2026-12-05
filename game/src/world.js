// The game's rules and state, with no drawing and no browser in it: the survey
// ship, the eight places, fuel and hull, scanning, relics, the hidden beacon,
// asteroids, upgrades, the discovery log and the win/lose ends. step() advances
// one fixed step and returns what happened as bit flags, so the caller can react
// (sounds, announcements) without the world knowing about screens or sound.
// Nothing here allocates after createWorld returns, except log lines.
import {
  ANOMALY_DRAIN, ANOMALY_RANGE, ASTEROID_HIT, ASTEROIDS, BEACON, FIELD, FUEL_U_PER_FUEL,
  PLANETS, RANGE_PER_FUEL, REFUEL_HOME, REFUEL_MAX_SPEED, REFUEL_RATE_HOME,
  REFUEL_RATE_STATION, REFUEL_STATION, RELIC_TEXT, RING_ROCKS, SCAN_RANGE, SHIP, UPGRADES,
} from './config.js';
import { randomRange } from './random.js';

export const EVENT_SCAN = 1;
export const EVENT_RELIC = 2;
export const EVENT_HIT = 4;
export const EVENT_OVER = 8;
export const EVENT_UPGRADE = 16;
export const EVENT_REFUEL = 32;

/** Placeholder for the fuel-cell icon in log/banner strings (V2.1 #2): the
 * renderer draws its own vector fuel cell wherever this token appears, so no
 * fuel-pump emoji (or any other emoji) ever reaches the screen. The token is plain
 * text — the log and the banner wrap it like a word, and the rich-text
 * renderer counts the icon's width when it wraps. */
export const FUEL_TOKEN = '{FUEL}';

const LOG_MAX = 6;
const PARTICLES_MAX = 140;
const TRAIL_MAX = 48;

/**
 * Perkiraan biaya fuel (V2): jarak dibagi laju kaki terboros (27u/fuel,
 * lihat FUEL_U_PER_FUEL) ditambah biaya pindaian di tujuan. Dipakai label
 * biaya ke target, banner "rute baru", dan log — satu angka yang sama di
 * mana-mana, jadi pemain bisa percaya labelnya.
 */
export function fuelCostFor(dist, scanSeconds) {
  return Math.ceil(dist / FUEL_U_PER_FUEL) + Math.ceil((scanSeconds || 0) * SHIP.scanDrain);
}

/** Lingkar jangkauan di sekitar kapal (V2): fuel × 13u — pergi + cadangan pulang. */
export function rangeRadius(fuel) {
  return fuel * RANGE_PER_FUEL;
}

function dist(ax, ay, bx, by) {
  const dx = bx - ax;
  const dy = by - ay;
  return Math.sqrt(dx * dx + dy * dy);
}

export function createWorld(random) {
  const ship = {
    x: 0, y: 0, vx: 0, vy: 0, angle: -Math.PI / 2, thrusting: false, invulnerable: 0,
  };
  const planets = PLANETS.map((p) => ({
    ...p, scanned: false, scanFlash: 0,
  }));
  const asteroids = [];
  for (let i = 0; i < ASTEROIDS; i += 1) {
    asteroids.push({
      x: 0, y: 0, vx: 0, vy: 0, r: 10, rot: 0, spin: 0, ring: -1,
    });
  }
  const particles = [];
  for (let i = 0; i < PARTICLES_MAX; i += 1) {
    particles.push({ active: false, x: 0, y: 0, vx: 0, vy: 0, life: 0, max: 1, size: 2, color: '#ffffff' });
  }
  // Jejak kapal (V2): posisi kapal tiap 2 langkah, cincin 48 titik (~1,6 detik
  // terbang) — digambar sebagai garis yang memudar, jadi jejak thrust dan
  // drift terbaca di gambar diam. Prealokasi seperti partikel: tidak ada
  // alokasi baru setelah createWorld.
  const trail = [];
  for (let i = 0; i < TRAIL_MAX; i += 1) {
    trail.push({ x: 0, y: 0 });
  }
  const state = {
    ship, planets, asteroids, particles, trail,
    trailHead: 0, trailCount: 0, trailTick: 0,
    fuel: SHIP.fuelMax, fuelMax: SHIP.fuelMax,
    hull: SHIP.hullMax, hullMax: SHIP.hullMax,
    he3: 0, relics: 0, scannedCount: 0,
    upgrades: { tank: 1, scanner: 1, hull: 1 },
    scan: null, // { planet, progress }
    banner: null, // { title, sub, until } — the one discovery banner (V2: edge strip)
    log: [],
    beacon: { revealed: false, x: BEACON.x, y: BEACON.y, r: BEACON.r },
    over: null, // 'win' | 'lose-fuel' | 'lose-hull'
    elapsed: 0,
    // V2.2 #3: remember where/when the hit happened for the impact
    // flash + "HULL -10" presentation (display-only) — including the
    // rock itself, so the renderer can ring the very rock that hit.
    lastHit: null, // { x, y, t, rockX, rockY, rockR } | null
    target: 1, // planet index the mission line points at
    refuelling: false,
    anomalyWarning: false,
  };

  function log(text) {
    state.log.push({ text, t: state.elapsed });
    if (state.log.length > LOG_MAX) state.log.shift();
  }

  function freeParticle() {
    for (let i = 0; i < particles.length; i += 1) {
      if (!particles[i].active) return particles[i];
    }
    return null;
  }

  function burst(x, y, color, count, speed) {
    for (let i = 0; i < count; i += 1) {
      const p = freeParticle();
      if (p === null) return;
      const a = random() * Math.PI * 2;
      const s = speed * (0.4 + random() * 0.8);
      p.active = true;
      p.x = x; p.y = y;
      p.vx = Math.cos(a) * s; p.vy = Math.sin(a) * s;
      p.max = 0.5 + random() * 0.6; p.life = p.max;
      p.size = 2 + random() * 3; p.color = color;
    }
  }

  function exhaust() {
    const back = ship.angle + Math.PI;
    const bx = ship.x + Math.cos(back) * 20;
    const by = ship.y + Math.sin(back) * 20;
    for (let i = 0; i < 2; i += 1) {
      const p = freeParticle();
      if (p === null) return;
      const spread = (random() - 0.5) * 0.5;
      const a = back + spread;
      const s = 120 + random() * 90;
      p.active = true;
      p.x = bx; p.y = by;
      p.vx = Math.cos(a) * s + ship.vx * 0.4;
      p.vy = Math.sin(a) * s + ship.vy * 0.4;
      // V2: exhaust hidup ~2x lebih lama (0,6-1,1 dtk) supaya jejak thrust
      // tetap terbaca di gambar diam, bukan cuma saat gerak.
      p.max = 0.6 + random() * 0.5; p.life = p.max;
      p.size = 2 + random() * 3;
      p.color = random() < 0.5 ? '#ffb347' : '#ff7a3d';
    }
  }

  function reset() {
    ship.x = PLANETS[0].x + 130;
    ship.y = PLANETS[0].y - 40;
    ship.vx = 0; ship.vy = 0;
    ship.angle = -Math.PI / 2;
    ship.thrusting = false;
    ship.invulnerable = 0;
    for (const p of planets) {
      p.scanned = false;
      p.scanFlash = 0;
    }
    for (let i = 0; i < asteroids.length; i += 1) {
      const a = asteroids[i];
      // Keep rocks clear of the home planet and the ship's spawn.
      do {
        a.x = 60 + random() * (FIELD.width - 120);
        a.y = 60 + random() * (FIELD.height - 120);
      } while (dist(a.x, a.y, PLANETS[0].x, PLANETS[0].y) < 190
        || dist(a.x, a.y, ship.x, ship.y) < 160);
      const ang = random() * Math.PI * 2;
      const sp = 12 + random() * 26;
      a.vx = Math.cos(ang) * sp;
      a.vy = Math.sin(ang) * sp;
      a.r = randomRange(random, 10, 22);
      a.rot = random() * Math.PI * 2;
      a.spin = (random() - 0.5) * 0.8;
      a.ring = -1;
    }
    // Six extra rocks orbit the ringed giant Baskara (index 3).
    for (let i = 0; i < RING_ROCKS; i += 1) {
      const a = asteroids[i];
      const ang = (i / RING_ROCKS) * Math.PI * 2 + random() * 0.5;
      const rr = PLANETS[3].r + 42 + random() * 26;
      a.x = PLANETS[3].x + Math.cos(ang) * rr;
      a.y = PLANETS[3].y + Math.sin(ang) * rr * 0.42;
      a.vx = -Math.sin(ang) * 34;
      a.vy = Math.cos(ang) * 34 * 0.42;
      a.r = 8 + random() * 7;
      a.ring = 3;
    }
    for (const p of particles) p.active = false;
    state.trailHead = 0;
    state.trailCount = 0;
    state.trailTick = 0;
    state.fuelMax = SHIP.fuelMax;
    state.hullMax = SHIP.hullMax;
    state.fuel = state.fuelMax;
    state.hull = state.hullMax;
    state.he3 = 0;
    state.relics = 0;
    state.scannedCount = 0;
    state.upgrades = { tank: 1, scanner: 1, hull: 1 };
    state.scan = null;
    state.banner = null;
    state.log = [];
    state.beacon = { revealed: false, x: BEACON.x, y: BEACON.y, r: BEACON.r };
    state.over = null;
    state.elapsed = 0;
    state.lastHit = null;
    state.target = 1;
    state.refuelling = false;
    state.anomalyWarning = false;
    log('Kapal survei Lintasara lepas dari Arunika.');
    log('Misi: temukan 3 Relik kuno di gugus ini.');
    // Satu baris lore (V2.1 #6): menggemakan kalimat panel menang ("gugus ini
    // punya nama lagi") — gugus ini dulu bernama, kini sunyi. Satu baris,
    // 37 karakter, muat satu baris wrap pada 17px di lebar log 336px.
    log('Dulu gugus ini punya nama — kini sunyi.');
  }

  function scanTimeOf(planet) {
    return planet.scanTime * (state.upgrades.scanner >= 2 ? 0.6 : 1);
  }

  function startScan(planet) {
    state.scan = { planet, progress: 0 };
  }

  /**
   * Tujuan berikutnya setelah satu pindaian selesai: beacon kalau ketiga
   * relic sudah ketemu, kalau tidak planet yang belum dipindai dan paling
   * dekat — lengkap dengan jarak dan perkiraan biaya fuel. Hasil pindaian
   * yang mengubah rute (V2 #2) dibaca pemain dari baris ini, bukan ditebak.
   */
  function nextDestination() {
    if (state.relics >= 3) {
      const d = dist(ship.x, ship.y, state.beacon.x, state.beacon.y);
      return { name: 'Ancient Beacon', dist: Math.round(d), cost: fuelCostFor(d, 0) };
    }
    let best = null;
    let bestD = Infinity;
    for (let i = 0; i < planets.length; i += 1) {
      if (planets[i].scanned) continue;
      const d = dist(ship.x, ship.y, planets[i].x, planets[i].y);
      if (d < bestD) { bestD = d; best = planets[i]; }
    }
    if (best === null) return null;
    return { name: best.name, dist: Math.round(bestD), cost: fuelCostFor(bestD, best.scanTime) };
  }

  function finishScan() {
    const planet = state.scan.planet;
    state.scan = null;
    planet.scanned = true;
    planet.scanFlash = 1;
    state.scannedCount += 1;
    state.he3 += planet.he3;
    if (planet.relic) {
      state.relics += 1;
      log(RELIC_TEXT[planet.id]);
      if (state.relics >= 3) {
        state.beacon.revealed = true;
        state.target = -1;
        const next = nextDestination();
        log('✦ BEACON KUNO terungkap — menuju koordinat emas!');
        if (next !== null) log(`→ Beacon: ${next.dist}u · ${FUEL_TOKEN} ~${next.cost}`);
        state.banner = {
          title: '✦ BEACON KUNO TERUNGKAP',
          sub: next !== null
            ? `Tiga relic menyatu — Beacon ${next.dist}u · ${FUEL_TOKEN} ~${next.cost}`
            : 'Tiga relic menyatu — terbang ke penanda emas!',
          until: state.elapsed + 9,
        };
      } else {
        const next = nextDestination();
        if (next !== null) log(`→ Rute baru: ${next.name} — ${next.dist}u · ${FUEL_TOKEN} ~${next.cost}`);
        state.banner = {
          title: '◈ RELIK DITEMUKAN',
          sub: next !== null
            ? `${RELIC_TEXT[planet.id]} — Rute baru: ${next.name} ${next.dist}u · ${FUEL_TOKEN} ~${next.cost}`
            : `${RELIC_TEXT[planet.id]} — Beacon terungkap ${state.relics}/3`,
          until: state.elapsed + 9,
        };
      }
    } else {
      const next = nextDestination();
      if (next !== null) log(`→ Rute baru: ${next.name} — ${next.dist}u · ${FUEL_TOKEN} ~${next.cost}`);
      state.banner = {
        title: `✦ ${planet.name.toUpperCase()} DIPINDAI`,
        sub: next !== null
          ? `Helium-3 +${planet.he3} — Rute baru: ${next.name} ${next.dist}u · ${FUEL_TOKEN} ~${next.cost}`
          : `Helium-3 +${planet.he3} — ${planet.found}`,
        until: state.elapsed + 6,
      };
    }
    log(`✦ ${planet.name} dipindai — He-3 +${planet.he3}`);
    burst(planet.x, planet.y, planet.accent, 26, 130);
    return planet.relic ? EVENT_SCAN | EVENT_RELIC : EVENT_SCAN;
  }

  function buyUpgrade(kind) {
    const info = UPGRADES[kind];
    if (state.upgrades[kind] >= 2 || state.he3 < info.cost) return 0;
    state.he3 -= info.cost;
    state.upgrades[kind] = 2;
    if (kind === 'tank') {
      state.fuelMax = SHIP.fuelMaxTank2;
      state.fuel = state.fuelMax;
    } else if (kind === 'hull') {
      state.hullMax = SHIP.hullMaxHull2;
      state.hull = state.hullMax;
    }
    log(`⬢ Upgrade ${info.name} Lv2 terpasang — kapal berubah.`);
    state.banner = {
      title: `⬢ ${info.name.toUpperCase()} Lv2 TERPASANG`,
      sub: kind === 'tank'
        ? 'Tangki ganda + booster kembar — jelajah lebih jauh.'
        : kind === 'scanner'
          ? 'Antena piringan terpasang — pindaian 40% lebih cepat.'
          : 'Pelat baja terpasang — lambung lebih kuat.',
      until: state.elapsed + 6,
    };
    return EVENT_UPGRADE;
  }

  function nearestPlanet(x, y, maxDist) {
    let best = null;
    let bestD = maxDist;
    for (let i = 0; i < planets.length; i += 1) {
      const d = dist(x, y, planets[i].x, planets[i].y) - planets[i].r;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    return best;
  }

  /**
   * One fixed step. `ctl` is { turn (-1..1), thrust (bool), scan (bool),
   * scanTarget (planet index or -1), buy ('tank'|'scanner'|'hull'|null) }.
   * With `harmless` set (the title screen's backdrop) the ship idles and
   * nothing can end the game.
   */
  function step(dt, ctl, harmless) {
    let events = 0;
    if (state.over !== null) return events;
    state.elapsed += dt;

    if (harmless) {
      for (const a of asteroids) {
        a.x += a.vx * dt;
        a.y += a.vy * dt;
        a.rot += a.spin * dt;
        if (a.x < -30) a.x = FIELD.width + 30;
        if (a.x > FIELD.width + 30) a.x = -30;
        if (a.y < -30) a.y = FIELD.height + 30;
        if (a.y > FIELD.height + 30) a.y = -30;
      }
      return events;
    }

    // --- steering and thrust ---
    ship.angle += ctl.turn * SHIP.turn * dt;
    ship.thrusting = ctl.thrust && state.fuel > 0;
    if (ship.thrusting) {
      ship.vx += Math.cos(ship.angle) * SHIP.accel * dt;
      ship.vy += Math.sin(ship.angle) * SHIP.accel * dt;
      state.fuel = Math.max(0, state.fuel - SHIP.thrustDrain * dt);
      exhaust();
    }
    const damp = Math.exp(-SHIP.drag * dt);
    ship.vx *= damp;
    ship.vy *= damp;
    const speed = Math.sqrt(ship.vx * ship.vx + ship.vy * ship.vy);
    if (speed > SHIP.maxSpeed) {
      ship.vx = (ship.vx / speed) * SHIP.maxSpeed;
      ship.vy = (ship.vy / speed) * SHIP.maxSpeed;
    }
    ship.x += ship.vx * dt;
    ship.y += ship.vy * dt;
    // Jejak kapal (V2): catat posisi tiap 2 langkah ke cincin trail.
    state.trailTick += 1;
    if (state.trailTick % 2 === 0) {
      const slot = state.trail[state.trailHead];
      slot.x = ship.x;
      slot.y = ship.y;
      state.trailHead = (state.trailHead + 1) % TRAIL_MAX;
      if (state.trailCount < TRAIL_MAX) state.trailCount += 1;
    }
    if (ship.x < 18) { ship.x = 18; ship.vx = Math.abs(ship.vx) * 0.5; }
    if (ship.x > FIELD.width - 18) { ship.x = FIELD.width - 18; ship.vx = -Math.abs(ship.vx) * 0.5; }
    if (ship.y < 18) { ship.y = 18; ship.vy = Math.abs(ship.vy) * 0.5; }
    if (ship.y > FIELD.height - 18) { ship.y = FIELD.height - 18; ship.vy = -Math.abs(ship.vy) * 0.5; }
    if (ship.invulnerable > 0) ship.invulnerable = Math.max(0, ship.invulnerable - dt);

    // --- refuelling near home or the derelict station: docking speed only,
    // so a fast fly-by past the station does not fill the tank for free ---
    const home = planets[0];
    const station = planets[6];
    const speedNow = Math.sqrt(ship.vx * ship.vx + ship.vy * ship.vy);
    const nearHome = dist(ship.x, ship.y, home.x, home.y) < home.r + REFUEL_HOME;
    const nearStation = dist(ship.x, ship.y, station.x, station.y) < station.r + REFUEL_STATION;
    state.refuelling = false;
    if (speedNow < REFUEL_MAX_SPEED && nearHome && state.fuel < state.fuelMax) {
      state.fuel = Math.min(state.fuelMax, state.fuel + REFUEL_RATE_HOME * dt);
      state.refuelling = true;
      events |= EVENT_REFUEL;
    } else if (speedNow < REFUEL_MAX_SPEED && nearStation && state.fuel < state.fuelMax) {
      state.fuel = Math.min(state.fuelMax, state.fuel + REFUEL_RATE_STATION * dt);
      state.refuelling = true;
      events |= EVENT_REFUEL;
    }

    // --- the anomaly gnaws at the hull ---
    const anomaly = planets[7];
    state.anomalyWarning = dist(ship.x, ship.y, anomaly.x, anomaly.y) < anomaly.r + ANOMALY_RANGE;
    if (state.anomalyWarning && ship.invulnerable === 0) {
      state.hull -= ANOMALY_DRAIN * dt;
    }

    // --- scanning ---
    if (ctl.buy !== null && ctl.buy !== undefined) events |= buyUpgrade(ctl.buy);
    if (state.scan === null) {
      let want = -1;
      if (ctl.scanTarget !== undefined && ctl.scanTarget !== null && ctl.scanTarget >= 0) want = ctl.scanTarget;
      else if (ctl.scan) want = nearestPlanet(ship.x, ship.y, SCAN_RANGE);
      // nearestPlanet returns null when nothing is in range — and null >= 0
      // is TRUE in JS, so without this guard planets[null] is undefined
      // and p.x throws (V2 crash, found by the V2.1 playtest: press E with
      // no planet in range → one uncaught TypeError, frame skipped; the
      // game survived only because frame() re-schedules rAF first). No
      // scan starts when nothing is in range — that was always the intent.
      if (want !== null && want >= 0) {
        const p = planets[want];
        const d = dist(ship.x, ship.y, p.x, p.y);
        if (!p.scanned && d < p.r + SCAN_RANGE) startScan(p);
      }
    } else {
      const p = state.scan.planet;
      const d = dist(ship.x, ship.y, p.x, p.y);
      if (d > p.r + SCAN_RANGE * 1.5) {
        state.scan = null;
        log('Pindaian batal — kapal terlalu jauh.');
      } else {
        state.scan.progress += dt / scanTimeOf(p);
        state.fuel = Math.max(0, state.fuel - SHIP.scanDrain * dt);
        if (state.scan.progress >= 1) events |= finishScan();
      }
    }

    // --- asteroids drift and hit ---
    for (const a of asteroids) {
      a.x += a.vx * dt;
      a.y += a.vy * dt;
      a.rot += a.spin * dt;
      if (a.ring === 3) {
        // Ring rocks keep circling Baskara instead of wandering off.
        const dx = a.x - PLANETS[3].x;
        const dy = (a.y - PLANETS[3].y) / 0.42;
        const rr = Math.sqrt(dx * dx + dy * dy);
        if (rr > PLANETS[3].r + 90 || rr < PLANETS[3].r + 20) {
          const ang = Math.atan2(dy, dx);
          const nr = PLANETS[3].r + 55;
          a.x = PLANETS[3].x + Math.cos(ang) * nr;
          a.y = PLANETS[3].y + Math.sin(ang) * nr * 0.42;
        }
      } else {
        if (a.x < -30) a.x = FIELD.width + 30;
        if (a.x > FIELD.width + 30) a.x = -30;
        if (a.y < -30) a.y = FIELD.height + 30;
        if (a.y > FIELD.height + 30) a.y = -30;
      }
      if (ship.invulnerable === 0 && dist(ship.x, ship.y, a.x, a.y) < a.r + SHIP.radius) {
        state.hull -= ASTEROID_HIT;
        ship.invulnerable = SHIP.invulnerable;
        ship.vx = -ship.vx * 0.6 + (ship.x - a.x) * 2;
        ship.vy = -ship.vy * 0.6 + (ship.y - a.y) * 2;
        // V2.2 #3: remember where/when the hit happened for the impact
        // flash + "HULL -10" presentation (display-only) — including the
        // rock itself, so the renderer can ring the very rock that hit.
        state.lastHit = {
          x: ship.x, y: ship.y, t: state.elapsed,
          rockX: a.x, rockY: a.y, rockR: a.r,
        };
        burst(ship.x, ship.y, '#ff8a5a', 14, 110);
        // One warning per run of hits: repeated identical lines flood the log.
        const last = state.log[state.log.length - 1];
        if (last === undefined || !last.text.startsWith('⚠ Lambung')) {
          log('⚠ Lambung terhantam asteroid — Hull -10');
        }
        events |= EVENT_HIT;
      }
    }

    // --- particles ---
    for (const p of particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) { p.active = false; continue; }
      p.x += p.vx * dt;
      p.y += p.vy * dt;
    }
    for (const p of planets) {
      if (p.scanFlash > 0) p.scanFlash = Math.max(0, p.scanFlash - dt * 0.8);
    }

    // --- mission target: the nearest unscanned planet, or the beacon ---
    if (state.beacon.revealed) state.target = -1;
    else {
      let best = -1;
      let bestD = Infinity;
      for (let i = 0; i < planets.length; i += 1) {
        if (planets[i].scanned) continue;
        const d = dist(ship.x, ship.y, planets[i].x, planets[i].y);
        if (d < bestD) { bestD = d; best = i; }
      }
      state.target = best;
    }

    // --- win / lose ---
    if (state.beacon.revealed && dist(ship.x, ship.y, state.beacon.x, state.beacon.y) < state.beacon.r + 46) {
      state.over = 'win';
      log('✦ BEACON KUNO dicapai — ekspedisi selesai!');
      events |= EVENT_OVER;
    } else if (state.fuel <= 0) {
      state.over = 'lose-fuel';
      log('✖ Bahan bakar habis — kapal hanyut di kehampaan.');
      events |= EVENT_OVER;
    } else if (state.hull <= 0) {
      state.over = 'lose-hull';
      log('✖ Lambung hancur — kapal pecah berkeping.');
      events |= EVENT_OVER;
    }
    return events;
  }

  reset();
  return { state, reset, step, nearestPlanet };
}
