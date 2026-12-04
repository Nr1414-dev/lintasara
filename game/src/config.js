// LINTASARA — every tuning number, colour and place in one place.
// The playfield is a fixed 1280x720 logical area; the renderer scales it to
// the window, so no rule below depends on the screen size.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

export const SHIP = {
  accel: 300,
  turn: 3.6,
  maxSpeed: 340,
  drag: 0.22,
  radius: 15,
  fuelMax: 100,
  fuelMaxTank2: 150,
  hullMax: 100,
  hullMaxHull2: 140,
  thrustDrain: 5.6, // 20% di bawah 7.0 (4 Des 2026): rute 3 relik + beacon
  // terlalu ketat untuk pemain manusia; autopilot deep-shot tetap dibuat
  // kehabisan bahan bakar lewat rute yang lebih panjang, bukan lewat drain.
  scanDrain: 2.5,
  invulnerable: 1.2,
};

export const SCAN_RANGE = 110;
export const REFUEL_HOME = 130;
export const REFUEL_STATION = 100;
export const REFUEL_RATE_HOME = 26;
export const REFUEL_RATE_STATION = 18;
/** Refuelling is docking: the ship must be nearly stopped to take on fuel. */
export const REFUEL_MAX_SPEED = 90;

export const ASTEROID_HIT = 10;
export const ANOMALY_DRAIN = 2.5;
export const ANOMALY_RANGE = 110;

export const UPGRADES = {
  tank: { cost: 40, name: 'Tangki' },
  scanner: { cost: 30, name: 'Scanner' },
  hull: { cost: 35, name: 'Hull' },
};

export const LOW_FUEL = 30;

/** The eight places worth reaching. relic: true on the three relic sites. */
export const PLANETS = [
  {
    id: 'arunika', name: 'Arunika', kind: 'ocean', x: 170, y: 545, r: 66,
    base: '#1fa8a0', accent: '#7fe7d2', he3: 20, scanTime: 1.6, relic: false, hazard: 'none',
    found: 'Arunika: samudra pirus, kota terapung Nusa Raya',
  },
  {
    id: 'kirana', name: 'Kirana', kind: 'ice', x: 400, y: 150, r: 50,
    base: '#bfe3f2', accent: '#ffffff', he3: 45, scanTime: 2.6, relic: true, hazard: 'none',
    found: 'Kirana: es abadi, kristal helium membeku di retakan',
  },
  {
    id: 'samara', name: 'Samara', kind: 'desert', x: 650, y: 560, r: 56,
    base: '#d99a35', accent: '#f7cf7a', he3: 55, scanTime: 2.2, relic: false, hazard: 'none',
    found: 'Samara: gurun amber, reruntuhan menara pasir',
  },
  {
    id: 'baskara', name: 'Baskara', kind: 'giant', x: 1090, y: 180, r: 92,
    base: '#7a5fd0', accent: '#f2a94c', he3: 80, scanTime: 3.2, relic: true, hazard: 'ring',
    found: 'Baskara: raksasa gas bercincin, badai violet abadi',
  },
  {
    id: 'candramawa', name: 'Candramawa', kind: 'moon', x: 960, y: 570, r: 38,
    base: '#9aa3ad', accent: '#d7dde3', he3: 30, scanTime: 1.8, relic: false, hazard: 'none',
    found: 'Candramawa: kawah kuno, jejak pendaratan lama',
  },
  {
    id: 'sagara', name: 'Sagara', kind: 'water', x: 1190, y: 430, r: 46,
    base: '#1d5f9e', accent: '#4fc3f7', he3: 50, scanTime: 2.4, relic: false, hazard: 'none',
    found: 'Sagara: lautan dalam, cahaya bioluminesen di palung',
  },
  {
    id: 'senja', name: 'Pelabuhan Senja', kind: 'station', x: 700, y: 120, r: 30,
    base: '#b06a3b', accent: '#e8b06a', he3: 25, scanTime: 2.0, relic: false, hazard: 'none',
    found: 'Pelabuhan Senja: stasiun karam, tangki bahan bakar utuh',
  },
  {
    id: 'niskala', name: 'Pusaran Niskala', kind: 'anomaly', x: 120, y: 300, r: 44,
    base: '#8a4fd0', accent: '#e08aff', he3: 70, scanTime: 3.0, relic: true, hazard: 'drain',
    found: 'Pusaran Niskala: anomali berdenyut, sinyal tak dikenal',
  },
];

export const RELIC_TEXT = {
  kirana: 'RELIK: Prasasti Es (1/3) — koordinat kuno',
  baskara: 'RELIK: Cincin Baskara (2/3) — peta bintang',
  niskala: 'RELIK: Inti Niskala (3/3) — kunci terakhir',
};

export const BEACON = { x: 1080, y: 480, r: 26 };

export const ASTEROIDS = 14;
export const RING_ROCKS = 6;

export const PALETTE = {
  backdrop: '#050914',
  space: '#0a1230',
  nebulaA: '#123a5e',
  nebulaB: '#3d1f66',
  nebulaC: '#7a3b1e',
  text: '#eef3ff',
  muted: '#9fb0d8',
  fuel: '#2fd6c8',
  hull: '#f2a94c',
  he3: '#ffd166',
  relic: '#c77dff',
  danger: '#ff5a5a',
  panel: 'rgba(8, 16, 38, 0.93)',
  panelEdge: '#2a4a7a',
  scan: '#4fc3f7',
  beacon: '#ffd166',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best Helium-3 haul is kept between visits (this browser only). */
export const BEST_KEY = 'lintasara.best';
