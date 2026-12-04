// Drawing only: the world's state and the current screen in, pixels out. The
// 1280x720 playfield is scaled to fit the window and centred, the margin filled
// with the backdrop colour. Nebula, eight distinct places, the survey ship with
// its upgrade silhouette, HUD, discovery log, minimap and the end panels — all
// canvas 2D, no images, no network.
import { BEACON, FIELD, FONT, LOW_FUEL, PALETTE, UPGRADES } from './config.js';
import { createRandom } from './random.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_WIN = 'win';
export const SCREEN_LOSE = 'lose';

const LOG_W = 336;
const LOG_H = 168;
const MAP_W = 208;
const MAP_H = 118;

export function createRenderer(canvas) {
  const context = canvas.getContext('2d');
  const view = { scale: 1, x: 0, y: 0 };

  // Fixed starfield and nebula, from a fixed seed so every run paints the same sky.
  const rng = createRandom(20261204);
  const stars = [];
  for (let i = 0; i < 210; i += 1) {
    stars.push({
      x: rng() * FIELD.width, y: rng() * FIELD.height,
      r: 0.6 + rng() * 1.7, phase: rng() * Math.PI * 2, speed: 0.4 + rng() * 1.6,
    });
  }
  const nebulae = [
    { x: 300, y: 180, r: 320, color: PALETTE.nebulaA },
    { x: 980, y: 480, r: 360, color: PALETTE.nebulaB },
    { x: 1150, y: 120, r: 240, color: PALETTE.nebulaC },
    { x: 120, y: 620, r: 220, color: PALETTE.nebulaB },
  ];

  const fonts = new Map();
  function text(value, x, y, size, color, align, weight) {
    const key = `${weight || ''}${size}`;
    if (!fonts.has(key)) fonts.set(key, `${weight ? `${weight} ` : ''}${size}px ${FONT}`);
    context.font = fonts.get(key);
    context.fillStyle = color;
    context.textAlign = align || 'left';
    context.fillText(value, x, y);
  }

  function resize() {
    const ratio = window.devicePixelRatio || 1;
    const width = Math.round(window.innerWidth * ratio);
    const height = Math.round(window.innerHeight * ratio);
    canvas.width = width;
    canvas.height = height;
    view.scale = Math.min(width / FIELD.width, height / FIELD.height);
    view.x = (width - FIELD.width * view.scale) / 2;
    view.y = (height - FIELD.height * view.scale) / 2;
  }

  function bar(x, y, w, h, frac, color, bg) {
    context.fillStyle = bg || 'rgba(255,255,255,0.14)';
    context.fillRect(x, y, w, h);
    context.fillStyle = color;
    context.fillRect(x, y, Math.max(0, Math.min(1, frac)) * w, h);
    context.strokeStyle = 'rgba(255,255,255,0.35)';
    context.lineWidth = 1;
    context.strokeRect(x + 0.5, y + 0.5, w, h);
  }

  function panel(x, y, w, h) {
    context.fillStyle = PALETTE.panel;
    context.fillRect(x, y, w, h);
    context.strokeStyle = PALETTE.panelEdge;
    context.lineWidth = 2;
    context.strokeRect(x + 1, y + 1, w - 2, h - 2);
  }

  function drawSky(state) {
    context.fillStyle = PALETTE.space;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    for (const n of nebulae) {
      const g = context.createRadialGradient(n.x, n.y, 0, n.x, n.y, n.r);
      g.addColorStop(0, n.color);
      g.addColorStop(1, 'rgba(5,9,20,0)');
      context.globalAlpha = 0.55;
      context.fillStyle = g;
      context.fillRect(n.x - n.r, n.y - n.r, n.r * 2, n.r * 2);
      context.globalAlpha = 1;
    }
    for (const s of stars) {
      const tw = 0.45 + 0.55 * (0.5 + 0.5 * Math.sin(state.elapsed * s.speed + s.phase));
      context.globalAlpha = tw;
      context.fillStyle = '#dfe9ff';
      context.beginPath();
      context.arc(s.x, s.y, s.r, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  function disc(x, y, r, color) {
    context.fillStyle = color;
    context.beginPath();
    context.arc(x, y, r, 0, Math.PI * 2);
    context.fill();
  }

  function ring(x, y, r, color, width) {
    context.strokeStyle = color;
    context.lineWidth = width;
    context.beginPath();
    context.arc(x, y, r, 0, Math.PI * 2);
    context.stroke();
  }

  function clipped(x, y, r, fn) {
    context.save();
    context.beginPath();
    context.arc(x, y, r, 0, Math.PI * 2);
    context.clip();
    fn();
    context.restore();
  }

  function drawPlanet(p, t) {
    const { x, y, r } = p;
    // Atmosphere glow.
    const glow = context.createRadialGradient(x, y, r * 0.7, x, y, r * 1.5);
    glow.addColorStop(0, p.accent);
    glow.addColorStop(1, 'rgba(5,9,20,0)');
    context.globalAlpha = p.scanned ? 0.30 : 0.14;
    context.fillStyle = glow;
    context.fillRect(x - r * 1.5, y - r * 1.5, r * 3, r * 3);
    context.globalAlpha = 1;

    if (p.kind === 'station') {
      drawStation(p, t);
    } else if (p.kind === 'anomaly') {
      drawAnomaly(p, t);
    } else if (p.scanned) {
      clipped(x, y, r, () => {
        disc(x, y, r, p.base);
        if (p.kind === 'ocean') {
          context.fillStyle = 'rgba(255,255,255,0.25)';
          for (let i = 0; i < 3; i += 1) {
            context.beginPath();
            context.ellipse(x - r * 0.4 + i * r * 0.3, y - r * 0.5 + i * r * 0.35, r * 0.55, r * 0.14, -0.4, 0, Math.PI * 2);
            context.fill();
          }
          context.fillStyle = '#0d5c52';
          context.beginPath();
          context.ellipse(x + r * 0.25, y + r * 0.3, r * 0.5, r * 0.3, 0.3, 0, Math.PI * 2);
          context.fill();
        } else if (p.kind === 'ice') {
          context.strokeStyle = 'rgba(255,255,255,0.8)';
          context.lineWidth = 2;
          for (let i = 0; i < 4; i += 1) {
            context.beginPath();
            context.moveTo(x - r + i * r * 0.5, y - r * 0.6);
            context.lineTo(x - r * 0.5 + i * r * 0.4, y + r * 0.7);
            context.stroke();
          }
          disc(x, y - r * 0.75, r * 0.35, '#ffffff');
        } else if (p.kind === 'desert') {
          context.fillStyle = p.accent;
          for (let i = 0; i < 3; i += 1) {
            context.beginPath();
            context.ellipse(x, y - r * 0.5 + i * r * 0.5, r * 0.95, r * 0.16, 0, 0, Math.PI * 2);
            context.fill();
          }
          context.fillStyle = '#8a5a1d';
          context.beginPath();
          context.arc(x - r * 0.4, y + r * 0.25, r * 0.12, 0, Math.PI * 2);
          context.arc(x + r * 0.3, y - r * 0.1, r * 0.09, 0, Math.PI * 2);
          context.fill();
        } else if (p.kind === 'giant') {
          const bands = [p.base, p.accent, '#5a3fb0', '#e8b06a', p.base, '#6a4fc0'];
          for (let i = 0; i < bands.length; i += 1) {
            context.fillStyle = bands[i];
            context.fillRect(x - r, y - r + (i * 2 * r) / bands.length, r * 2, (2 * r) / bands.length + 1);
          }
          context.fillStyle = '#ff8a5a';
          context.beginPath();
          context.ellipse(x + r * 0.35, y + r * 0.25, r * 0.22, r * 0.13, 0, 0, Math.PI * 2);
          context.fill();
        } else if (p.kind === 'moon') {
          context.fillStyle = 'rgba(0,0,0,0.25)';
          const craters = [[-0.35, -0.2, 0.2], [0.3, 0.25, 0.26], [0.05, -0.45, 0.14], [-0.1, 0.45, 0.16]];
          for (const [cx, cy, cr] of craters) {
            context.beginPath();
            context.arc(x + cx * r, y + cy * r, cr * r, 0, Math.PI * 2);
            context.fill();
          }
        } else if (p.kind === 'water') {
          context.strokeStyle = 'rgba(255,255,255,0.35)';
          context.lineWidth = 2;
          for (let i = 0; i < 3; i += 1) {
            context.beginPath();
            context.arc(x, y - r * 0.4 + i * r * 0.4, r * (0.5 + i * 0.12), Math.PI * 1.15, Math.PI * 1.85);
            context.stroke();
          }
          disc(x, y - r * 0.85, r * 0.22, '#cfe9ff');
        }
        // Shade: night side on the lower right.
        const shade = context.createRadialGradient(x + r * 0.5, y + r * 0.5, r * 0.2, x + r * 0.4, y + r * 0.4, r * 1.4);
        shade.addColorStop(0, 'rgba(0,0,10,0.35)');
        shade.addColorStop(1, 'rgba(0,0,10,0)');
        context.fillStyle = shade;
        context.fillRect(x - r, y - r, r * 2, r * 2);
      });
      if (p.kind === 'giant') {
        context.save();
        context.translate(x, y);
        context.rotate(-0.35);
        context.strokeStyle = 'rgba(240,200,120,0.75)';
        context.lineWidth = 7;
        context.beginPath();
        context.ellipse(0, 0, r * 1.55, r * 0.34, 0, 0, Math.PI * 2);
        context.stroke();
        context.strokeStyle = 'rgba(240,200,120,0.4)';
        context.lineWidth = 3;
        context.beginPath();
        context.ellipse(0, 0, r * 1.7, r * 0.42, 0, 0, Math.PI * 2);
        context.stroke();
        context.restore();
      }
      if (p.scanFlash > 0) {
        context.globalAlpha = p.scanFlash * 0.5;
        ring(x, y, r + 4, '#ffffff', 3);
        context.globalAlpha = 1;
      }
    } else {
      // Unscanned: a mystery. Fog hides the surface; only a "?" shows.
      disc(x, y, r, '#1a2440');
      context.globalAlpha = 0.5;
      context.fillStyle = '#8a7fd0';
      context.beginPath();
      context.arc(x - r * 0.3, y - r * 0.2, r * 0.45, 0, Math.PI * 2);
      context.arc(x + r * 0.35, y + r * 0.25, r * 0.35, 0, Math.PI * 2);
      context.fill();
      context.globalAlpha = 1;
      text('?', x, y + r * 0.32, Math.round(r * 0.9), '#e8e4ff', 'center', '700');
    }

    // Name tag under the place; a check once it is charted.
    context.textBaseline = 'alphabetic';
    text(`${p.scanned ? '✓ ' : ''}${p.name}`, x, y + r + 24, 17, p.scanned ? '#eef3ff' : '#c9b8ff', 'center', '600');
    if (p.scanned) {
      text(`He-3 +${p.he3}`, x, y + r + 44, 15, PALETTE.he3, 'center');
    }
    if (p.relic && !p.scanned) {
      const pulse = 0.6 + 0.4 * Math.sin(t * 3);
      context.globalAlpha = pulse;
      text('◈', x + r * 0.75, y - r * 0.55, 22, PALETTE.relic, 'center');
      context.globalAlpha = 1;
    }
  }

  function drawStation(p, t) {
    const { x, y } = p;
    context.save();
    context.translate(x, y);
    context.rotate(Math.sin(t * 0.4) * 0.05);
    context.fillStyle = '#7a4a28';
    context.fillRect(-34, -8, 68, 16);
    context.fillStyle = '#b06a3b';
    context.fillRect(-14, -14, 28, 28);
    context.fillStyle = '#2a4a7a';
    context.fillRect(-58, -4, 24, 8);
    context.fillRect(34, -4, 24, 8);
    context.strokeStyle = '#e8b06a';
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(0, -14);
    context.lineTo(0, -30);
    context.stroke();
    const blink = Math.sin(t * 4) > 0;
    disc(0, -32, blink ? 4 : 2.5, blink ? '#ff5a5a' : '#7a2a2a');
    context.restore();
    if (p.scanned) {
      text('⛽ isi bahan bakar di sini', x, y + 52, 15, PALETTE.fuel, 'center');
    }
  }

  function drawAnomaly(p, t) {
    const { x, y, r } = p;
    const g = context.createRadialGradient(x, y, 0, x, y, r * 1.6);
    g.addColorStop(0, 'rgba(200,120,255,0.8)');
    g.addColorStop(0.5, 'rgba(120,60,200,0.35)');
    g.addColorStop(1, 'rgba(5,9,20,0)');
    context.fillStyle = g;
    context.fillRect(x - r * 1.6, y - r * 1.6, r * 3.2, r * 3.2);
    for (let i = 0; i < 3; i += 1) {
      context.strokeStyle = i === 0 ? '#e08aff' : 'rgba(160,90,255,0.7)';
      context.lineWidth = 3 - i * 0.7;
      context.beginPath();
      for (let a = 0; a < Math.PI * 4.4; a += 0.25) {
        const rr = (a / (Math.PI * 4.4)) * r * (0.9 - i * 0.18);
        const px = x + Math.cos(a + t * (1.2 - i * 0.25)) * rr;
        const py = y + Math.sin(a + t * (1.2 - i * 0.25)) * rr;
        if (a === 0) context.moveTo(px, py);
        else context.lineTo(px, py);
      }
      context.stroke();
    }
    disc(x, y, 7 + Math.sin(t * 2.5) * 2, '#ffffff');
  }

  function drawBeacon(state) {
    if (!state.beacon.revealed) return;
    const { x, y, r } = state.beacon;
    const t = state.elapsed;
    const pulse = 0.7 + 0.3 * Math.sin(t * 3);
    const g = context.createRadialGradient(x, y, 0, x, y, r * 3.4);
    g.addColorStop(0, `rgba(255,209,102,${0.55 * pulse})`);
    g.addColorStop(1, 'rgba(5,9,20,0)');
    context.fillStyle = g;
    context.fillRect(x - r * 3.4, y - r * 3.4, r * 6.8, r * 6.8);
    ring(x, y, r + 10 + ((t * 26) % 26), 'rgba(255,209,102,0.7)', 2);
    ring(x, y, r + 4, PALETTE.beacon, 3);
    // A four-point star with a pulsing halo — a beacon, not an X in a
    // circle (the old glyph read as a close/error button).
    const starR = (r + 2) * pulse;
    const innerR = starR * 0.26;
    context.fillStyle = '#fff3c4';
    context.beginPath();
    for (let i = 0; i < 8; i += 1) {
      const ang = (i / 8) * Math.PI * 2 - Math.PI / 2;
      const rr = i % 2 === 0 ? starR : innerR;
      const px = x + Math.cos(ang) * rr;
      const py = y + Math.sin(ang) * rr;
      if (i === 0) context.moveTo(px, py);
      else context.lineTo(px, py);
    }
    context.closePath();
    context.fill();
    disc(x, y, 5, '#ffffff');
    // The label is clamped inside the field so it never runs off the edge.
    context.font = `700 19px ${FONT}`;
    const labelW = context.measureText('✦ ANCIENT BEACON').width;
    const labelX = Math.max(labelW / 2 + 8, Math.min(x, FIELD.width - labelW / 2 - 8));
    text('✦ ANCIENT BEACON', labelX, y - r - 22, 19, PALETTE.beacon, 'center', '700');
  }

  function drawAsteroids(state) {
    for (const a of state.asteroids) {
      context.save();
      context.translate(a.x, a.y);
      context.rotate(a.rot);
      context.fillStyle = '#6a5a4a';
      context.beginPath();
      const n = 7;
      for (let i = 0; i < n; i += 1) {
        const ang = (i / n) * Math.PI * 2;
        const rr = a.r * (0.8 + 0.25 * Math.sin(i * 2.7 + a.rot));
        const px = Math.cos(ang) * rr;
        const py = Math.sin(ang) * rr;
        if (i === 0) context.moveTo(px, py);
        else context.lineTo(px, py);
      }
      context.closePath();
      context.fill();
      context.fillStyle = 'rgba(0,0,0,0.3)';
      context.beginPath();
      context.arc(-a.r * 0.25, -a.r * 0.2, a.r * 0.22, 0, Math.PI * 2);
      context.fill();
      context.restore();
    }
  }

  function drawParticles(state) {
    for (const p of state.particles) {
      if (!p.active) continue;
      context.globalAlpha = Math.max(0, p.life / p.max);
      context.fillStyle = p.color;
      context.beginPath();
      context.arc(p.x, p.y, p.size, 0, Math.PI * 2);
      context.fill();
    }
    context.globalAlpha = 1;
  }

  function drawShip(state) {
    const s = state.ship;
    const up = state.upgrades;
    const blink = s.invulnerable > 0 && Math.floor(s.invulnerable * 10) % 2 === 0;
    if (blink) return;
    context.save();
    context.translate(s.x, s.y);
    context.rotate(s.angle + Math.PI / 2);
    // Engine flame.
    if (s.thrusting) {
      const fl = 22 + Math.sin(state.elapsed * 31) * 7;
      context.fillStyle = '#ff7a3d';
      context.beginPath();
      context.moveTo(-7, 16);
      context.lineTo(0, 16 + fl);
      context.lineTo(7, 16);
      context.closePath();
      context.fill();
      context.fillStyle = '#ffd166';
      context.beginPath();
      context.moveTo(-4, 16);
      context.lineTo(0, 16 + fl * 0.6);
      context.lineTo(4, 16);
      context.closePath();
      context.fill();
      if (up.tank >= 2) {
        context.fillStyle = '#ff7a3d';
        context.beginPath();
        context.moveTo(-20, 10);
        context.lineTo(-16, 10 + fl * 0.8);
        context.lineTo(-12, 10);
        context.closePath();
        context.moveTo(12, 10);
        context.lineTo(16, 10 + fl * 0.8);
        context.lineTo(20, 10);
        context.closePath();
        context.fill();
      }
    }
    // Twin engine pods with the tank upgrade, single pods otherwise.
    context.fillStyle = '#3d5a80';
    if (up.tank >= 2) {
      context.fillRect(-22, -2, 8, 16);
      context.fillRect(14, -2, 8, 16);
    } else {
      context.fillRect(-19, 2, 6, 12);
      context.fillRect(13, 2, 6, 12);
    }
    // Wings.
    context.fillStyle = '#2fd6c8';
    context.beginPath();
    context.moveTo(-8, 2);
    context.lineTo(-26, 14);
    context.lineTo(-8, 12);
    context.closePath();
    context.moveTo(8, 2);
    context.lineTo(26, 14);
    context.lineTo(8, 12);
    context.closePath();
    context.fill();
    // Hull — a long survey dart, not a plain triangle.
    context.fillStyle = '#e8eef7';
    context.beginPath();
    context.moveTo(0, -24);
    context.lineTo(8, -6);
    context.lineTo(9, 12);
    context.lineTo(0, 17);
    context.lineTo(-9, 12);
    context.lineTo(-8, -6);
    context.closePath();
    context.fill();
    // Hull-plating upgrade: grey armour strips along the sides.
    if (up.hull >= 2) {
      context.fillStyle = '#8a97a8';
      context.fillRect(-9, -4, 3, 14);
      context.fillRect(6, -4, 3, 14);
    }
    // Cockpit dome.
    context.fillStyle = '#4fc3f7';
    context.beginPath();
    context.ellipse(0, -8, 4.5, 8, 0, 0, Math.PI * 2);
    context.fill();
    context.fillStyle = 'rgba(255,255,255,0.8)';
    context.beginPath();
    context.ellipse(-1, -11, 1.6, 3, 0, 0, Math.PI * 2);
    context.fill();
    // Scanner upgrade: a dish antenna on the spine.
    if (up.scanner >= 2) {
      context.strokeStyle = '#e8eef7';
      context.lineWidth = 2;
      context.beginPath();
      context.moveTo(0, -14);
      context.lineTo(0, -26);
      context.stroke();
      context.fillStyle = '#ffd166';
      context.beginPath();
      context.arc(0, -28, 6, 0, Math.PI * 2);
      context.fill();
      context.strokeStyle = '#ffd166';
      context.beginPath();
      context.arc(0, -28, 9, -Math.PI * 0.7, -Math.PI * 0.3);
      context.stroke();
    }
    context.restore();
    // Refuel glow.
    if (state.refuelling) {
      context.globalAlpha = 0.5 + 0.3 * Math.sin(state.elapsed * 6);
      text('⛽ MENGISI BAHAN BAKAR…', s.x, s.y - 34, 16, PALETTE.fuel, 'center', '700');
      context.globalAlpha = 1;
    }
  }

  function drawRoute(state) {
    const s = state.ship;
    let tx = null;
    let ty = null;
    let color = PALETTE.scan;
    if (state.beacon.revealed) {
      tx = state.beacon.x; ty = state.beacon.y; color = PALETTE.beacon;
    } else if (state.target >= 0) {
      tx = state.planets[state.target].x;
      ty = state.planets[state.target].y;
    }
    if (tx === null) return;
    context.save();
    context.setLineDash([8, 8]);
    context.strokeStyle = color;
    context.globalAlpha = 0.55;
    context.lineWidth = 2;
    context.beginPath();
    context.moveTo(s.x, s.y);
    context.lineTo(tx, ty);
    context.stroke();
    context.restore();
    context.globalAlpha = 1;
  }

  function drawScan(state) {
    if (state.scan === null) return;
    const p = state.scan.planet;
    const prog = state.scan.progress;
    const rr = p.r + 26;
    context.strokeStyle = 'rgba(79,195,247,0.25)';
    context.lineWidth = 5;
    context.beginPath();
    context.arc(p.x, p.y, rr, 0, Math.PI * 2);
    context.stroke();
    context.strokeStyle = PALETTE.scan;
    context.lineWidth = 5;
    context.beginPath();
    context.arc(p.x, p.y, rr, -Math.PI / 2, -Math.PI / 2 + prog * Math.PI * 2);
    context.stroke();
    const pulse = 0.5 + 0.5 * Math.sin(state.elapsed * 8);
    context.globalAlpha = 0.4 + 0.4 * pulse;
    context.strokeStyle = '#bfe9ff';
    context.lineWidth = 2;
    context.beginPath();
    context.arc(p.x, p.y, rr - 8, 0, Math.PI * 2);
    context.stroke();
    context.globalAlpha = 1;
    text(`MEMINDAI ${p.name.toUpperCase()}… ${Math.floor(prog * 100)}%`, p.x, p.y - rr - 14, 19, '#bfe9ff', 'center', '700');
  }

  /** Cut a log line to fit `maxW` pixels, with an ellipsis when it is cut. */
  function fitLine(value, maxW) {
    context.font = `16px ${FONT}`;
    if (context.measureText(value).width <= maxW) return value;
    let cut = value;
    while (cut.length > 4 && context.measureText(`${cut}…`).width > maxW) {
      cut = cut.slice(0, -1);
    }
    return `${cut}…`;
  }

  function drawHud(state) {
    context.textBaseline = 'alphabetic';
    // Top-left: fuel + hull bars, then the big resource numbers.
    text('FUEL', 24, 34, 17, PALETTE.muted, 'left', '700');
    bar(24, 42, 230, 18, state.fuel / state.fuelMax, state.fuel < LOW_FUEL ? PALETTE.danger : PALETTE.fuel);
    text(`${Math.ceil(state.fuel)} / ${state.fuelMax}`, 262, 58, 17, PALETTE.text, 'left', '600');
    text('HULL', 24, 88, 17, PALETTE.muted, 'left', '700');
    bar(24, 96, 230, 18, state.hull / state.hullMax, PALETTE.hull);
    text(`${Math.ceil(state.hull)} / ${state.hullMax}`, 262, 112, 17, PALETTE.text, 'left', '600');
    if (state.fuel < LOW_FUEL) {
      const flash = Math.sin(state.elapsed * 6) > 0;
      // Centred under the target line: in the left column the text ran
      // into Kirana's disc (the line is ~340px wide, Kirana starts at x=350).
      if (flash) text('⚠ FUEL RENDAH — kembali ke Arunika!', FIELD.width / 2, 72, 18, PALETTE.danger, 'center', '700');
    }
    // Indented 10px: a fixed star sits at (18.6, 211) and read as a bullet
    // stuck to the R of RELIK.
    text(`He-3  ${state.he3}`, 34, 178, 32, PALETTE.he3, 'left', '800');
    text(`RELIK  ${state.relics}/3`, 34, 214, 32, PALETTE.relic, 'left', '800');
    const mission = state.beacon.revealed
      ? 'MISI: Capai Ancient Beacon ✦'
      : `MISI: Temukan 3 Relik — ${state.relics}/3`;
    text(mission, 24, 244, 19, '#ffffff', 'left', '700');

    // Top-right: the discovery log. Long lines are cut to fit the panel.
    panel(FIELD.width - LOG_W - 20, 20, LOG_W, LOG_H);
    text('✦ DISCOVERY LOG', FIELD.width - LOG_W - 4, 48, 18, PALETTE.text, 'left', '800');
    const entries = state.log.slice(-5);
    for (let i = 0; i < entries.length; i += 1) {
      text(fitLine(entries[i].text, LOG_W - 24), FIELD.width - LOG_W - 4, 76 + i * 22, 16, '#d7e2ff', 'left');
    }

    // Bottom-left: upgrades + controls.
    const up = state.upgrades;
    const upLine = `[1] Tangki ${up.tank >= 2 ? '✓Lv2' : `${UPGRADES.tank.cost} He-3`}  ·  `
      + `[2] Scanner ${up.scanner >= 2 ? '✓Lv2' : `${UPGRADES.scanner.cost} He-3`}  ·  `
      + `[3] Hull ${up.hull >= 2 ? '✓Lv2' : `${UPGRADES.hull.cost} He-3`}`;
    text(upLine, 24, FIELD.height - 52, 16, state.he3 >= 30 ? '#ffd166' : PALETTE.muted, 'left', '600');
    text('WASD / Panah: terbang   ·   E / klik: pindai   ·   1/2/3: upgrade   ·   P: jeda   ·   M: suara', 24, FIELD.height - 28, 16, PALETTE.muted, 'left');

    // Top-centre: the active target, clear of the controls line below.
    let targetText = '';
    if (state.beacon.revealed) targetText = 'TARGET: ✦ Ancient Beacon — ikuti garis emas!';
    else if (state.target >= 0) {
      const p = state.planets[state.target];
      const d = Math.round(Math.sqrt((p.x - state.ship.x) ** 2 + (p.y - state.ship.y) ** 2));
      targetText = `TARGET: ${p.name} — ${d}u${p.scanned ? ' (sudah dipindai)' : ''}`;
    }
    if (targetText !== '') text(targetText, FIELD.width / 2, 44, 17, '#ffffff', 'center', '700');

    drawMinimap(state);
  }

  function drawMinimap(state) {
    const x0 = FIELD.width - MAP_W - 20;
    const y0 = FIELD.height - MAP_H - 20;
    panel(x0, y0, MAP_W, MAP_H);
    text('PETA', x0 + MAP_W - 10, y0 + 20, 14, PALETTE.muted, 'right', '700');
    const sx = MAP_W / FIELD.width;
    const sy = MAP_H / FIELD.height;
    for (const p of state.planets) {
      const px = x0 + p.x * sx;
      const py = y0 + p.y * sy;
      if (p.scanned) {
        context.fillStyle = p.base;
        context.beginPath();
        context.arc(px, py, 4, 0, Math.PI * 2);
        context.fill();
      } else {
        context.fillStyle = '#c9b8ff';
        context.font = `700 13px ${FONT}`;
        context.textAlign = 'center';
        context.fillText('?', px, py + 5);
      }
    }
    if (state.beacon.revealed) {
      context.fillStyle = PALETTE.beacon;
      context.font = `700 15px ${FONT}`;
      context.textAlign = 'center';
      context.fillText('✦', x0 + state.beacon.x * sx, y0 + state.beacon.y * sy + 5);
    }
    const s = state.ship;
    context.save();
    context.translate(x0 + s.x * sx, y0 + s.y * sy);
    context.rotate(s.angle + Math.PI / 2);
    context.fillStyle = '#ffffff';
    context.beginPath();
    context.moveTo(0, -6);
    context.lineTo(4.5, 5);
    context.lineTo(-4.5, 5);
    context.closePath();
    context.fill();
    context.restore();
  }

  function drawBanner(state) {
    if (state.banner === null || state.elapsed > state.banner.until) return;
    const b = state.banner;
    const w = 640;
    const x = (FIELD.width - w) / 2;
    const y = 268;
    context.fillStyle = 'rgba(8,16,38,0.88)';
    context.fillRect(x, y, w, 86);
    context.strokeStyle = PALETTE.beacon;
    context.lineWidth = 3;
    context.strokeRect(x + 1.5, y + 1.5, w - 3, 83);
    text(b.title, FIELD.width / 2, y + 36, 28, PALETTE.beacon, 'center', '800');
    text(b.sub, FIELD.width / 2, y + 66, 17, '#ffffff', 'center');
  }

  function drawResult(state) {
    if (state.result === null || state.elapsed > state.result.until) return;
    const r = state.result;
    const w = 560;
    const h = 64 + r.lines.length * 26;
    const x = (FIELD.width - w) / 2;
    const y = 372;
    panel(x, y, w, h);
    text(r.title, FIELD.width / 2, y + 34, 21, PALETTE.scan, 'center', '800');
    for (let i = 0; i < r.lines.length; i += 1) {
      text(r.lines[i], FIELD.width / 2, y + 64 + i * 26, 17, '#ffffff', 'center');
    }
  }

  function drawDanger(state) {
    if (state.fuel >= LOW_FUEL && !state.anomalyWarning) return;
    const a = state.anomalyWarning ? 0.10 : Math.max(0, (LOW_FUEL - state.fuel) / LOW_FUEL) * 0.55;
    const g = context.createRadialGradient(
      FIELD.width / 2, FIELD.height / 2, FIELD.height * 0.42,
      FIELD.width / 2, FIELD.height / 2, FIELD.height * 0.85,
    );
    g.addColorStop(0, 'rgba(255,40,40,0)');
    g.addColorStop(1, `rgba(255,40,40,${a})`);
    context.fillStyle = g;
    context.fillRect(0, 0, FIELD.width, FIELD.height);
    if (state.anomalyWarning) {
      text('⚠ RADIASI ANOMALI — lambung terkikis!', FIELD.width / 2, 300, 19, PALETTE.danger, 'center', '700');
    }
  }

  function drawPanelScreen(title, lines, prompt, accent, dy) {
    const w = 680;
    const h = 190 + lines.length * 36;
    const x = (FIELD.width - w) / 2;
    // dy shifts the panel down (win screen: +48) so it no longer covers
    // the planet label behind its top edge.
    const y = (FIELD.height - h) / 2 + (dy || 0);
    panel(x, y, w, h);
    text(title, FIELD.width / 2, y + 74, 46, accent || PALETTE.text, 'center', '800');
    context.textBaseline = 'alphabetic';
    for (let i = 0; i < lines.length; i += 1) {
      text(lines[i], FIELD.width / 2, y + 126 + i * 36, 21, PALETTE.muted, 'center');
    }
    text(prompt, FIELD.width / 2, y + h - 34, 22, PALETTE.he3, 'center', '700');
  }

  /** Paint one frame: the field, then the HUD or a panel for the screen the game is on. */
  function draw(state, screen, best) {
    context.setTransform(1, 0, 0, 1, 0, 0);
    context.fillStyle = PALETTE.backdrop;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.setTransform(view.scale, 0, 0, view.scale, view.x, view.y);
    drawSky(state);
    if (screen !== SCREEN_TITLE) {
      drawRoute(state);
    }
    for (const p of state.planets) drawPlanet(p, state.elapsed);
    drawBeacon(state);
    drawAsteroids(state);
    drawParticles(state);
    drawShip(state);
    drawScan(state);
    drawDanger(state);
    if (screen === SCREEN_TITLE) {
      const lines = [
        'Kapal survei Lintasara menjelajahi gugus bintang yang terlupakan.',
        'Pindai 8 tempat, kumpulkan Helium-3, temukan 3 Relik kuno,',
        'dan capai Ancient Beacon sebelum bahan bakar habis.',
        '',
        `Rekor Helium-3: ${best}`,
      ];
      drawPanelScreen('LINTASARA', lines, 'Tekan Spasi atau klik untuk mulai', '#2fd6c8');
      text('Beyond the Forgotten Stars', FIELD.width / 2, 128, 24, PALETTE.relic, 'center', '600');
      return;
    }
    drawHud(state);
    if (screen !== SCREEN_WIN && screen !== SCREEN_LOSE) {
      // The end panels already say everything; the banner would bleed through them.
      drawBanner(state);
      drawResult(state);
    }
    if (screen === SCREEN_PAUSED) {
      drawPanelScreen('JEDA', ['Kapal menunggu di kehampaan.'], 'Tekan P untuk lanjut', PALETTE.text);
    } else if (screen === SCREEN_WIN) {
      const lines = [
        `Tempat dipindai: ${state.scannedCount} / 8      Helium-3: ${state.he3}`,
        `Relik: 3 / 3      Waktu: ${Math.floor(state.elapsed)} detik`,
        'Gugus ini akhirnya punya nama lagi — Lintasara.',
      ];
      drawPanelScreen('✦ BEACON DITEMUKAN ✦', lines, 'Tekan Spasi untuk ekspedisi baru', PALETTE.beacon, 48);
    } else if (screen === SCREEN_LOSE) {
      const reason = state.over === 'lose-fuel'
        ? 'Bahan bakar habis — kapal hanyut di kehampaan.'
        : 'Lambung hancur — kapal pecah berkeping.';
      const lines = [
        reason,
        `Tempat dipindai: ${state.scannedCount} / 8      Helium-3: ${state.he3}`,
        `Relik: ${state.relics} / 3`,
      ];
      drawPanelScreen('KAPAL HILANG', lines, 'Tekan Spasi untuk mencoba lagi', PALETTE.danger);
    }
  }

  resize();
  window.addEventListener('resize', resize);
  return { draw };
}
