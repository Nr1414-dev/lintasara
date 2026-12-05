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
  thrustDrain: 9.0, // V2 (5 Des 2026): naik dari 5,6 — di V1 rute menang 3 relik
  // + beacon cuma makan 65 fuel dari 100 (menang seed 7: 25,0 dtk, fuel 93),
  // bahkan TANPA isi ulang autopilot menang dengan sisa 22-37 fuel. Dengan
  // 9,0 + scanDrain 4,5 rute yang sama butuh ~108 fuel: tanpa isi ulang
  // autopilot kehabisan bahan bakar di 4/4 seed yang diukur (kalah di
  // 16,8-19,6 dtk), dengan 1x isi ulang di Pelabuhan Senja menang 4/4
  // (24,5-34,1 dtk, fuel 55 saat menang). Fuel jadi keputusan, bukan angka
  // hiasan. Batas atas: 9,5 sudah membunuh staging deep-shot seed 7 (kapal
  // kehabisan fuel di tengah pindaian Baskara) — jangan naikkan lagi tanpa
  // ukur ulang deep + no-refuel + beacon sekaligus.
  scanDrain: 4.5, // V2: naik dari 2,5 — pindaian 3 relik (8,8 dtk) makan ~40 fuel.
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

/**
 * Fuel-cost model (V2, diukur dari autopilot seed 7/13/29/51 pada drain 9,0):
 * kaki terboros dalam penerbangan bersih (Kirana→Baskara, 691u) makan ~23
 * fuel → ~30u per fuel; FUEL_U_PER_FUEL 27 dipakai supaya label biaya tidak
 * pernah janji lebih murah dari kenyataan (tabrakan asteroid bisa bikin satu
 * kaki lebih boros lagi). RANGE_PER_FUEL setengahnya: pergi + cadangan
 * pulang ke titik isi ulang. Kalau thrustDrain berubah, ukur ulang angka ini.
 */
export const FUEL_U_PER_FUEL = 27;
export const RANGE_PER_FUEL = 13;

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
