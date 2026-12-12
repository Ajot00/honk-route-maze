// render.js — everything HONK ROUTE draws, one canvas frame at a time.
//
// One job: the picture. A bright cream city: saturated building blocks
// are the maze walls, pale streets with lane dashes are the corridors,
// a big yellow bus is the hero, orange cones block the shortcuts, and
// the green DEPOT gate with its EXIT sign is findable from anywhere on
// screen. The HUD carries the timed, counted run in big numbers —
// time, steps, fuel, passengers — and the right rail holds the route
// map that fills as you drive plus the eight numbered routes.
//
// All art is canvas shapes; there are no image files to load.

import { TILE } from './maze-gen.js';
import { drawMinimap, inkedPercent, roundRect } from './minimap.js';
import { ringRadius } from './honk.js';
import { formatTime, ROUTES } from './missions.js';
import { routeUnlocked } from './save.js';

export const VIEW = {
  width: 1280,
  height: 800,
  hud: { x: 16, y: 14, w: 1248, h: 84 },
  maze: { x: 16, y: 110, w: 920, h: 676 },
  rail: { x: 952, y: 110, w: 312, h: 676 },
};

const INK = '#26324a';
const CREAM = '#fff6e3';
const STREET = '#fdf0cd';
const STREET_VISITED = '#ffe49a';
const BUS_YELLOW = '#ffc61a';
const DEPOT_GREEN = '#16a34a';
const CONE_ORANGE = '#f76707';

// Saturated building palette: each block gets a stable colour from its
// coordinates, so the city looks built, not randomised per frame.
const BUILDINGS = [
  '#ff6b5e',
  '#12b5a5',
  '#3d7bff',
  '#8b5cf6',
  '#ff5da2',
  '#37c978',
  '#ff9f2e',
  '#00a8cc',
];

function buildingColour(x, y) {
  let hash = (x * 374761393 + y * 668265263) | 0;
  hash = Math.imul(hash ^ (hash >> 13), 1274126177);
  hash ^= hash >> 16;
  return BUILDINGS[Math.abs(hash >> 8) % BUILDINGS.length];
}

function font(weight, size) {
  return weight + ' ' + size + 'px "Trebuchet MS", "Segoe UI", sans-serif';
}

// Pixel geometry of the maze inside its box for a given city.
export function mazeGeometry(city) {
  // Reserve the bottom strip for the route street sign.
  const tile = Math.min(
    VIEW.maze.w / city.cols,
    (VIEW.maze.h - 92) / city.rows,
  );
  const w = tile * city.cols;
  const h = tile * city.rows;
  return {
    tile,
    ox: VIEW.maze.x + (VIEW.maze.w - w) / 2,
    oy: VIEW.maze.y + 12,
    w,
    h,
  };
}

export function tileCentre(geo, x, y) {
  return {
    px: geo.ox + (x + 0.5) * geo.tile,
    py: geo.oy + (y + 0.5) * geo.tile,
  };
}

// ---------------------------------------------------------------- HUD

function drawHud(ctx, view) {
  const { hud } = VIEW;
  ctx.save();
  ctx.fillStyle = INK;
  roundRect(ctx, hud.x, hud.y, hud.w, hud.h, 16);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#16203a';
  ctx.stroke();

  // Title block: the game's name and the route being driven.
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = BUS_YELLOW;
  ctx.font = font(900, 40);
  ctx.fillText('HONK ROUTE', hud.x + 22, hud.y + 32);
  ctx.fillStyle = '#ffffff';
  ctx.font = font(700, 19);
  ctx.fillText(
    'ROUTE ' + view.route.id + ' OF 8 · ' + view.route.name.toUpperCase(),
    hud.x + 24,
    hud.y + 64,
  );

  const stats = [
    { label: 'TIME', value: formatTime(view.time), x: 452 },
    { label: 'STEPS', value: String(view.steps), x: 592 },
  ];
  for (const stat of stats) {
    ctx.fillStyle = '#9fb4d8';
    ctx.font = font(800, 15);
    ctx.fillText(stat.label, hud.x + stat.x, hud.y + 24);
    ctx.fillStyle = '#ffffff';
    ctx.font = font(900, 40);
    ctx.fillText(stat.value, hud.x + stat.x, hud.y + 56);
  }

  // Fuel: the number and the tank bar, red when the shift is in danger.
  const fuelX = hud.x + 716;
  ctx.fillStyle = '#9fb4d8';
  ctx.font = font(800, 15);
  ctx.fillText('FUEL', fuelX, hud.y + 24);
  const fuelPct = Math.max(0, Math.min(1, view.fuel / view.route.fuel));
  ctx.fillStyle = '#ffffff';
  roundRect(ctx, fuelX, hud.y + 38, 190, 26, 8);
  ctx.fill();
  ctx.fillStyle =
    view.fuel <= 18 ? '#ef4444' : view.fuel <= 35 ? '#f59e0b' : '#22c55e';
  if (fuelPct > 0.01) {
    roundRect(ctx, fuelX + 3, hud.y + 41, 184 * fuelPct, 20, 6);
    ctx.fill();
  }
  ctx.fillStyle = INK;
  ctx.font = font(900, 19);
  ctx.textAlign = 'center';
  ctx.fillText(Math.ceil(view.fuel) + '', fuelX + 95, hud.y + 52);
  ctx.textAlign = 'left';

  // Passengers aboard, as little people in seats.
  const seatX = hud.x + 940;
  ctx.fillStyle = '#9fb4d8';
  ctx.font = font(800, 15);
  ctx.fillText('PASSENGERS', seatX, hud.y + 24);
  for (let i = 0; i < view.totalPassengers; i += 1) {
    const cx = seatX + 18 + i * 40;
    const cy = hud.y + 54;
    const aboard = i < view.collected;
    ctx.beginPath();
    ctx.arc(cx, cy, 16, 0, Math.PI * 2);
    ctx.fillStyle = aboard ? BUS_YELLOW : '#3b4a68';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = aboard ? '#ffffff' : '#5b6f94';
    ctx.stroke();
    drawPerson(ctx, cx, cy + 3, 17, aboard ? INK : '#8fa3c4');
  }

  // Horn readiness chip: the verb, its key and its price.
  const chipX = hud.x + hud.w - 168;
  const ready = view.honk.cooldown <= 0;
  ctx.fillStyle = ready ? CONE_ORANGE : '#3b4a68';
  roundRect(ctx, chipX, hud.y + 16, 148, 52, 12);
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = ready ? '#ffffff' : '#5b6f94';
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.font = font(900, 25);
  ctx.fillText('HONK!', chipX + 74, hud.y + 36);
  ctx.font = font(800, 14);
  ctx.fillText(ready ? 'SPACE · -6 FUEL' : 'RECHARGING…', chipX + 74, hud.y + 57);
  ctx.restore();
}

// ------------------------------------------------------------- streets

// The city panel hugs the maze geometry; the space under it carries
// the route's street sign naming this route's twist.
export function cityPanel(geo) {
  return {
    x: geo.ox - 10,
    y: geo.oy - 10,
    w: geo.w + 20,
    h: geo.h + 20,
  };
}

function drawStreets(ctx, view, geo) {
  const { city, map } = view;
  const panelBox = cityPanel(geo);
  ctx.save();
  // City panel behind the maze.
  ctx.fillStyle = '#ffffff';
  roundRect(ctx, panelBox.x, panelBox.y, panelBox.w, panelBox.h, 16);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.beginPath();
  roundRect(ctx, panelBox.x, panelBox.y, panelBox.w, panelBox.h, 16);
  ctx.clip();

  for (let y = 0; y < city.rows; y += 1) {
    for (let x = 0; x < city.cols; x += 1) {
      const px = geo.ox + x * geo.tile;
      const py = geo.oy + y * geo.tile;
      if (city.tiles[y * city.cols + x] === TILE.BUILDING) {
        drawBuilding(ctx, px, py, geo.tile, x, y);
      } else {
        const visited = map.visited.has(x + ',' + y);
        ctx.fillStyle = visited ? STREET_VISITED : STREET;
        ctx.fillRect(px, py, geo.tile + 1, geo.tile + 1);
        drawLaneDashes(ctx, city, geo, x, y, px, py);
      }
    }
  }

  // Driven trail dots along the streets already rolled over.
  ctx.fillStyle = 'rgba(232, 89, 12, 0.55)';
  for (const tile of map.trail) {
    const c = tileCentre(geo, tile.x, tile.y);
    ctx.beginPath();
    ctx.arc(c.px, c.py, Math.max(2.4, geo.tile * 0.09), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawLaneDashes(ctx, city, geo, x, y, px, py) {
  const t = geo.tile;
  const cx = px + t / 2;
  const cy = py + t / 2;
  ctx.save();
  ctx.strokeStyle = 'rgba(38, 50, 74, 0.28)';
  ctx.lineWidth = Math.max(2, t * 0.055);
  ctx.setLineDash([t * 0.22, t * 0.18]);
  ctx.beginPath();
  const road = (nx, ny) =>
    nx >= 0 &&
    ny >= 0 &&
    nx < city.cols &&
    ny < city.rows &&
    city.tiles[ny * city.cols + nx] === TILE.ROAD;
  if (road(x - 1, y) || road(x + 1, y)) {
    ctx.moveTo(px, cy);
    ctx.lineTo(px + t, cy);
  }
  if (road(x, y - 1) || road(x, y + 1)) {
    ctx.moveTo(cx, py);
    ctx.lineTo(cx, py + t);
  }
  ctx.stroke();
  ctx.restore();
}

function drawBuilding(ctx, px, py, t, x, y) {
  const colour = buildingColour(x, y);
  const inset = Math.max(1.5, t * 0.045);
  ctx.fillStyle = colour;
  ctx.fillRect(px, py, t + 1, t + 1);
  // Roof slab, lighter, with a hard ink edge so walls read instantly.
  ctx.fillStyle = 'rgba(255,255,255,0.22)';
  roundRect(ctx, px + inset, py + inset, t - inset * 2, t - inset * 2, t * 0.14);
  ctx.fill();
  ctx.lineWidth = Math.max(1.6, t * 0.05);
  ctx.strokeStyle = 'rgba(38, 50, 74, 0.55)';
  ctx.stroke();
  // Windows: a tidy grid of lit panes, some dark.
  const cols = t > 40 ? 3 : 2;
  const rows = t > 40 ? 3 : 2;
  const pane = t * 0.13;
  for (let wy = 0; wy < rows; wy += 1) {
    for (let wx = 0; wx < cols; wx += 1) {
      const lit = ((x * 31 + y * 17 + wx * 7 + wy * 13) % 4) !== 0;
      ctx.fillStyle = lit ? 'rgba(255,246,227,0.92)' : 'rgba(38,50,74,0.35)';
      const wxPx = px + t * (0.2 + wx * (0.6 / Math.max(1, cols - 1 || 1))) - pane / 2;
      const wyPx = py + t * (0.2 + wy * (0.6 / Math.max(1, rows - 1 || 1))) - pane / 2;
      ctx.fillRect(wxPx, wyPx, pane, pane * 1.25);
    }
  }
}

// --------------------------------------------------------------- depot

function drawDepot(ctx, view, geo) {
  const { city, now } = view;
  const open = view.collected >= view.totalPassengers;
  const c = tileCentre(geo, city.depot.x, city.depot.y);
  const t = geo.tile;
  ctx.save();

  // Chequered threshold the bus rolls over to finish.
  const sq = t / 4;
  for (let i = 0; i < 4; i += 1) {
    for (let j = 0; j < 4; j += 1) {
      ctx.fillStyle = (i + j) % 2 === 0 ? '#14532d' : '#dcfce7';
      ctx.fillRect(c.px - t / 2 + i * sq, c.py - t / 2 + j * sq, sq + 1, sq + 1);
    }
  }
  if (open) {
    const glow = 0.35 + Math.sin(now * 5) * 0.15;
    ctx.beginPath();
    ctx.arc(c.px, c.py, t * 1.15, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(34, 197, 94,' + glow + ')';
    ctx.fill();
  }

  // Gate pillars and the big sign: DEPOT / EXIT, readable at thumbnail.
  const pillarW = Math.max(9, t * 0.24);
  const pillarH = t * 1.5;
  ctx.fillStyle = DEPOT_GREEN;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3;
  for (const side of [-1, 1]) {
    const px = c.px + side * t * 0.78 - pillarW / 2;
    roundRect(ctx, px, c.py - pillarH / 2, pillarW, pillarH, 5);
    ctx.fill();
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(px + pillarW / 2, c.py - pillarH / 2, pillarW * 0.62, 0, Math.PI * 2);
    ctx.fillStyle = '#facc15';
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = DEPOT_GREEN;
  }
  const signW = t * 2.5;
  const signH = Math.max(34, t * 0.92);
  const signY = c.py - pillarH / 2 - signH * 0.72;
  ctx.fillStyle = DEPOT_GREEN;
  roundRect(ctx, c.px - signW / 2, signY, signW, signH, 10);
  ctx.fill();
  ctx.lineWidth = 3.5;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.font = font(900, Math.max(19, t * 0.52));
  ctx.fillText('DEPOT', c.px, signY + signH * 0.32);
  ctx.fillStyle = '#bbf7d0';
  ctx.font = font(900, Math.max(14, t * 0.38));
  ctx.fillText(open ? 'EXIT OPEN ▶' : 'EXIT · LOCKED', c.px, signY + signH * 0.74);

  if (!open) {
    // Barrier arm across the gate plus a badge of passengers still out.
    ctx.save();
    ctx.translate(c.px - t * 0.78, c.py + t * 0.1);
    ctx.rotate(-0.06);
    const armW = t * 1.56;
    const armH = Math.max(9, t * 0.24);
    for (let i = 0; i < 6; i += 1) {
      ctx.fillStyle = i % 2 === 0 ? '#ef4444' : '#ffffff';
      ctx.fillRect((armW / 6) * i, -armH / 2, armW / 6 + 1, armH);
    }
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = INK;
    ctx.strokeRect(0, -armH / 2, armW, armH);
    ctx.restore();
    const left = view.totalPassengers - view.collected;
    const badgeY = c.py + t * 0.78;
    ctx.beginPath();
    ctx.arc(c.px, badgeY, Math.max(15, t * 0.4), 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = INK;
    ctx.stroke();
    drawPerson(ctx, c.px - 8, badgeY + 2, 17, INK);
    ctx.fillStyle = INK;
    ctx.font = font(900, Math.max(15, t * 0.42));
    ctx.fillText('×' + left, c.px + 11, badgeY + 1);
  }
  ctx.restore();
}

// -------------------------------------------------------------- people

export function drawPerson(ctx, cx, cy, size, colour) {
  // A simple bold person: round head, trapezoid coat. Reads at 300px.
  ctx.save();
  ctx.fillStyle = colour;
  ctx.beginPath();
  ctx.arc(cx, cy - size * 0.52, size * 0.3, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx - size * 0.42, cy + size * 0.62);
  ctx.lineTo(cx - size * 0.24, cy - size * 0.18);
  ctx.lineTo(cx + size * 0.24, cy - size * 0.18);
  ctx.lineTo(cx + size * 0.42, cy + size * 0.62);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawPassengerStop(ctx, passenger, geo, now) {
  const c = tileCentre(geo, passenger.x, passenger.y);
  const t = geo.tile;
  const bob = Math.sin(now * 3.4 + passenger.id * 1.9) * t * 0.05;
  ctx.save();
  // Pulsing pickup ring on the street.
  const ring = t * (0.52 + Math.sin(now * 4 + passenger.id) * 0.06);
  ctx.beginPath();
  ctx.arc(c.px, c.py, ring, 0, Math.PI * 2);
  ctx.fillStyle = 'hsla(' + passenger.hue + ', 85%, 60%, 0.28)';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = 'hsl(' + passenger.hue + ' 85% 45%)';
  ctx.stroke();
  // Stop sign pole.
  ctx.strokeStyle = INK;
  ctx.lineWidth = Math.max(3, t * 0.07);
  ctx.beginPath();
  ctx.moveTo(c.px + t * 0.34, c.py + t * 0.42);
  ctx.lineTo(c.px + t * 0.34, c.py - t * 0.62);
  ctx.stroke();
  ctx.fillStyle = '#2563eb';
  const signW = t * 0.78;
  const signH = Math.max(17, t * 0.4);
  roundRect(ctx, c.px + t * 0.34 - signW / 2, c.py - t * 0.62 - signH, signW, signH, 6);
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = font(900, Math.max(12, t * 0.3));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('STOP', c.px + t * 0.34, c.py - t * 0.62 - signH / 2 + 1);
  // The passenger, big in a white disc so the pickup reads at a glance.
  ctx.beginPath();
  ctx.arc(c.px - t * 0.08, c.py + bob, t * 0.44, 0, Math.PI * 2);
  ctx.fillStyle = '#ffffff';
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = INK;
  ctx.stroke();
  drawPerson(
    ctx,
    c.px - t * 0.08,
    c.py + bob + t * 0.04,
    t * 0.62,
    'hsl(' + passenger.hue + ' 85% 45%)',
  );
  ctx.restore();
}

// --------------------------------------------------------------- cones

export function drawCone(ctx, px, py, size, angle) {
  ctx.save();
  ctx.translate(px, py);
  ctx.rotate(angle || 0);
  const w = size;
  const h = size * 1.25;
  ctx.fillStyle = 'rgba(38,50,74,0.25)';
  ctx.beginPath();
  ctx.ellipse(0, h * 0.42, w * 0.52, h * 0.14, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(0, -h * 0.55);
  ctx.lineTo(w * 0.44, h * 0.38);
  ctx.lineTo(-w * 0.44, h * 0.38);
  ctx.closePath();
  ctx.fillStyle = CONE_ORANGE;
  ctx.fill();
  ctx.lineWidth = Math.max(2, size * 0.07);
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.moveTo(-w * 0.27, h * 0.02);
  ctx.lineTo(w * 0.27, h * 0.02);
  ctx.lineTo(w * 0.35, h * 0.24);
  ctx.lineTo(-w * 0.35, h * 0.24);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = '#ea580c';
  roundRect(ctx, -w * 0.55, h * 0.36, w * 1.1, h * 0.16, 3);
  ctx.fill();
  ctx.strokeRect(-w * 0.55, h * 0.36, w * 1.1, h * 0.16);
  ctx.restore();
}

function drawCones(ctx, view, geo) {
  const t = geo.tile;
  for (const cone of view.city.cones) {
    if (!cone.standing) continue;
    const c = tileCentre(geo, cone.x, cone.y);
    drawCone(ctx, c.px, c.py, t * 0.72, 0);
  }
  // Scattered cones in flight, with motion streaks.
  for (const cone of view.honk.flying) {
    const c = tileCentre(geo, cone.x, cone.y);
    ctx.save();
    ctx.strokeStyle = 'rgba(247, 103, 7, 0.65)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(c.px - cone.vx * t * 0.09, c.py - cone.vy * t * 0.09);
    ctx.lineTo(c.px, c.py);
    ctx.stroke();
    ctx.restore();
    drawCone(ctx, c.px, c.py, t * 0.72, cone.angle);
  }
}

// ------------------------------------------------------------ vehicles

function drawBus(ctx, view, geo) {
  const { bus, now } = view;
  const c = tileCentre(geo, bus.x, bus.y);
  const t = geo.tile;
  const shake =
    bus.bumpShake > 0
      ? Math.sin(now * 70) * bus.bumpShake * t * 0.06
      : 0;
  ctx.save();
  ctx.translate(c.px + shake, c.py);
  // Soft shadow and a hero ring so the bus is the loudest object.
  ctx.beginPath();
  ctx.ellipse(0, t * 0.34, t * 0.82, t * 0.3, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(38,50,74,0.28)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(0, 0, t * (0.92 + Math.sin(now * 4) * 0.03), 0, Math.PI * 2);
  ctx.lineWidth = Math.max(3, t * 0.08);
  ctx.strokeStyle = 'rgba(255, 198, 26, 0.85)';
  ctx.stroke();

  ctx.rotate(bus.heading);
  const squash = 1 - bus.squash * 0.16;
  ctx.scale(2 - squash > 1.16 ? 1.16 : 1 / squash, squash);
  const len = t * 1.62;
  const wid = t * 0.94;
  if (bus.invulnerable > 0 && Math.floor(now * 10) % 2 === 0) {
    ctx.globalAlpha = 0.55;
  }
  // Body.
  ctx.fillStyle = BUS_YELLOW;
  roundRect(ctx, -len / 2, -wid / 2, len, wid, wid * 0.3);
  ctx.fill();
  ctx.lineWidth = Math.max(3, t * 0.075);
  ctx.strokeStyle = INK;
  ctx.stroke();
  // Roof stripe and route band.
  ctx.fillStyle = '#f59e0b';
  roundRect(ctx, -len / 2 + 4, wid * 0.18, len - 8, wid * 0.2, 6);
  ctx.fill();
  // Windshield and side windows.
  ctx.fillStyle = '#a5e3ff';
  roundRect(ctx, len * 0.22, -wid * 0.36, len * 0.24, wid * 0.72, 7);
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.stroke();
  for (let i = 0; i < 3; i += 1) {
    roundRect(ctx, -len * 0.42 + i * len * 0.2, -wid * 0.36, len * 0.15, wid * 0.3, 5);
    ctx.fill();
    ctx.stroke();
  }
  // BUS lettering along the flank, flipped upright when the bus
  // drives left so it never reads upside down.
  ctx.save();
  ctx.translate(-len * 0.14, wid * 0.3);
  if (Math.cos(bus.heading) < 0) ctx.rotate(Math.PI);
  ctx.fillStyle = INK;
  ctx.font = font(900, Math.max(13, t * 0.34));
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('BUS', 0, 0);
  ctx.restore();
  // Headlights.
  ctx.fillStyle = '#fff7cc';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(len / 2 - 3, side * wid * 0.3, Math.max(3.5, t * 0.09), 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  // Wheels.
  ctx.fillStyle = INK;
  for (const wx of [-len * 0.32, len * 0.32]) {
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(wx, side * wid * 0.5, Math.max(4.5, t * 0.13), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#e5e7eb';
      ctx.beginPath();
      ctx.arc(wx, side * wid * 0.5, Math.max(2, t * 0.055), 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = INK;
    }
  }
  ctx.restore();

  // Passengers aboard ride in a bubble over the roof.
  if (view.collected > 0) {
    ctx.save();
    const bubbleY = c.py - t * 0.95;
    ctx.beginPath();
    ctx.arc(c.px, bubbleY, Math.max(14, t * 0.34), 0, Math.PI * 2);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = INK;
    ctx.stroke();
    drawPerson(ctx, c.px - 7, bubbleY + 2, 16, INK);
    ctx.fillStyle = INK;
    ctx.font = font(900, 16);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('×' + view.collected, c.px + 10, bubbleY + 1);
    ctx.restore();
  }
}

function drawPatrol(ctx, patrol, geo, now) {
  const c = tileCentre(geo, patrol.x, patrol.y);
  const t = geo.tile;
  ctx.save();
  ctx.translate(c.px, c.py);
  ctx.beginPath();
  ctx.ellipse(0, t * 0.3, t * 0.66, t * 0.24, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(38,50,74,0.25)';
  ctx.fill();
  ctx.rotate(patrol.heading);
  const len = t * 1.3;
  const wid = t * 0.76;
  ctx.fillStyle = '#ffffff';
  roundRect(ctx, -len / 2, -wid / 2, len, wid, wid * 0.32);
  ctx.fill();
  ctx.lineWidth = Math.max(2.5, t * 0.065);
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.fillStyle = '#2563eb';
  roundRect(ctx, -len / 2 + 3, -wid * 0.16, len - 6, wid * 0.32, 6);
  ctx.fill();
  ctx.fillStyle = '#a5e3ff';
  roundRect(ctx, len * 0.08, -wid * 0.34, len * 0.3, wid * 0.68, 6);
  ctx.fill();
  ctx.lineWidth = 2;
  ctx.strokeStyle = INK;
  ctx.stroke();
  // Flashing light bar: red and blue taking turns.
  const flash = Math.sin(patrol.flashPhase) > 0;
  ctx.fillStyle = flash ? '#ef4444' : '#fca5a5';
  roundRect(ctx, -len * 0.16, -wid * 0.3, len * 0.14, wid * 0.26, 4);
  ctx.fill();
  ctx.fillStyle = flash ? '#93c5fd' : '#2563eb';
  roundRect(ctx, -len * 0.16, wid * 0.05, len * 0.14, wid * 0.26, 4);
  ctx.fill();
  ctx.fillStyle = INK;
  for (const wx of [-len * 0.3, len * 0.3]) {
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.arc(wx, side * wid * 0.5, Math.max(4, t * 0.11), 0, Math.PI * 2);
      ctx.fill();
    }
  }
  ctx.restore();
  // Warning badge when the patrol is close enough to matter.
  const gap = Math.hypot(patrol.x - view_bus.x, patrol.y - view_bus.y);
  if (gap < 3.2) {
    ctx.save();
    const bob = Math.sin(now * 8) * 3;
    ctx.beginPath();
    ctx.arc(c.px, c.py - t * 0.85 + bob, Math.max(12, t * 0.3), 0, Math.PI * 2);
    ctx.fillStyle = '#ef4444';
    ctx.fill();
    ctx.lineWidth = 2.5;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.font = font(900, Math.max(15, t * 0.42));
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('!', c.px, c.py - t * 0.85 + bob + 1);
    ctx.restore();
  }
}

// Set per frame so drawPatrol can judge distance without a long
// parameter list; rendering is single-threaded and immediate.
let view_bus = { x: 0, y: 0 };

function drawHonkRings(ctx, view, geo) {
  for (const ring of view.honk.rings) {
    const c = tileCentre(geo, ring.x, ring.y);
    const radius = ringRadius(ring) * geo.tile;
    const fade = Math.min(1, 1.25 - ring.age / 0.55);
    ctx.save();
    for (let i = 0; i < 3; i += 1) {
      ctx.beginPath();
      ctx.arc(c.px, c.py, Math.max(4, radius - i * geo.tile * 0.34), 0, Math.PI * 2);
      ctx.lineWidth = Math.max(4, geo.tile * (0.2 - i * 0.04));
      ctx.strokeStyle =
        i === 0
          ? 'rgba(234, 88, 12,' + 0.98 * fade + ')'
          : i === 1
            ? 'rgba(247, 103, 7,' + 0.85 * fade + ')'
            : 'rgba(255, 198, 26,' + 0.8 * fade + ')';
      ctx.stroke();
    }
    if (ring.age < 0.5) {
      const pop = 1 + Math.sin((ring.age / 0.5) * Math.PI) * 0.22;
      ctx.translate(c.px, c.py - geo.tile * 1.6);
      ctx.scale(pop, pop);
      ctx.rotate(-0.06);
      ctx.font = font(900, Math.max(34, geo.tile * 0.95));
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 9;
      ctx.strokeStyle = INK;
      ctx.strokeText('HONK!', 0, 0);
      ctx.fillStyle = '#ffd23e';
      ctx.fillText('HONK!', 0, 0);
    }
    ctx.restore();
  }
}

// The street sign under the city: this route's twist and the prices
// of the run, so depth is visible in every frame, not buried in a menu.
function drawStreetSign(ctx, view, geo) {
  const top = geo.oy + geo.h + 22;
  const bottom = VIEW.maze.y + VIEW.maze.h;
  if (bottom - top < 48) return;
  const h = Math.min(74, bottom - top);
  ctx.save();
  ctx.fillStyle = INK;
  roundRect(ctx, VIEW.maze.x, top, VIEW.maze.w, h, 14);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#16203a';
  ctx.stroke();
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = BUS_YELLOW;
  ctx.font = font(900, 23);
  ctx.fillText(
    'ROUTE ' + view.route.id + ' · ' + view.route.name.toUpperCase(),
    VIEW.maze.x + 22,
    top + h / 2 - 14,
  );
  ctx.fillStyle = '#ffffff';
  ctx.font = font(700, 20);
  ctx.fillText(view.route.twist, VIEW.maze.x + 22, top + h / 2 + 15);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#9fb4d8';
  ctx.font = font(800, 16);
  ctx.fillText(
    'PAR ' + formatTime(view.route.parTime) + ' · ' +
      view.route.parSteps + ' STEPS',
    VIEW.maze.x + VIEW.maze.w - 22,
    top + h / 2 - 14,
  );
  ctx.fillStyle = '#ffffff';
  ctx.font = font(800, 17);
  ctx.fillText(
    'HONK -6 · PATROL BUMP -10 · FARE +6',
    VIEW.maze.x + VIEW.maze.w - 22,
    top + h / 2 + 15,
  );
  ctx.restore();
}

// ---------------------------------------------------------------- rail

function drawRail(ctx, view) {
  const { rail } = VIEW;
  ctx.save();
  ctx.fillStyle = '#fffdf4';
  roundRect(ctx, rail.x, rail.y, rail.w, rail.h, 16);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = INK;
  ctx.stroke();

  ctx.fillStyle = INK;
  ctx.font = font(900, 21);
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillText('ROUTE MAP', rail.x + 18, rail.y + 26);
  ctx.textAlign = 'right';
  ctx.fillStyle = '#e8590c';
  ctx.font = font(900, 21);
  ctx.fillText(inkedPercent(view.map) + '% INKED', rail.x + rail.w - 18, rail.y + 26);
  ctx.textAlign = 'left';

  drawMinimap(
    ctx,
    view.city,
    view.map,
    view.bus,
    { x: rail.x + 14, y: rail.y + 44, w: rail.w - 28, h: 216 },
    view.now,
  );

  // Objective card: what opens the gate, in one glance.
  const objY = rail.y + 272;
  const open = view.collected >= view.totalPassengers;
  ctx.fillStyle = open ? '#dcfce7' : '#fff3d6';
  roundRect(ctx, rail.x + 14, objY, rail.w - 28, 84, 12);
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = open ? DEPOT_GREEN : '#f59e0b';
  ctx.stroke();
  ctx.fillStyle = INK;
  ctx.font = font(900, 20);
  const left = view.totalPassengers - view.collected;
  ctx.fillText(
    open ? 'DEPOT OPEN — DRIVE IN!' : 'PICK UP ' + left + ' MORE',
    rail.x + 28,
    objY + 24,
  );
  ctx.font = font(700, 16);
  ctx.fillStyle = '#4b5a75';
  ctx.fillText(
    open
      ? 'The green gate is waiting.'
      : 'Passengers open the depot gate.',
    rail.x + 28,
    objY + 50,
  );
  if (view.patrolWarning) {
    ctx.fillStyle = '#dc2626';
    ctx.font = font(900, 15);
    ctx.fillText('PATROL NEAR — MIND THE TANK', rail.x + 28, objY + 70);
  }

  // The eight numbered routes with stars and padlocks.
  const listY = objY + 102;
  ctx.fillStyle = INK;
  ctx.font = font(900, 18);
  ctx.fillText('8 CITY ROUTES', rail.x + 18, listY);
  ROUTES.forEach((route, i) => {
    const rowY = listY + 23 + i * 25;
    const current = route.id === view.route.id;
    if (current) {
      ctx.fillStyle = BUS_YELLOW;
      roundRect(ctx, rail.x + 12, rowY - 12, rail.w - 24, 25, 8);
      ctx.fill();
    }
    const unlocked = routeUnlocked(view.logbook, route.id);
    const result = view.logbook.results[route.id];
    ctx.fillStyle = unlocked ? INK : '#9aa7bd';
    ctx.font = font(800, 16);
    ctx.fillText(
      route.id + '. ' + route.name,
      rail.x + 20,
      rowY + 1,
    );
    ctx.textAlign = 'right';
    if (!unlocked) {
      ctx.fillText('LOCKED', rail.x + rail.w - 20, rowY + 1);
    } else if (result) {
      ctx.fillStyle = '#f59e0b';
      ctx.font = font(900, 17);
      ctx.fillText(
        '★'.repeat(result.stars) + '☆'.repeat(3 - result.stars),
        rail.x + rail.w - 20,
        rowY + 1,
      );
    } else {
      ctx.fillStyle = '#7c8aa5';
      ctx.fillText('☆☆☆', rail.x + rail.w - 20, rowY + 1);
    }
    ctx.textAlign = 'left';
  });

  ctx.fillStyle = '#4b5a75';
  ctx.font = font(700, 15);
  ctx.fillText(
    'WASD / arrows drive · Space honk',
    rail.x + 18,
    rail.y + rail.h - 38,
  );
  ctx.fillText(
    'Click a street to auto-drive · R restart',
    rail.x + 18,
    rail.y + rail.h - 16,
  );
  ctx.restore();
}

// ------------------------------------------------------------- overlays

function dimCity(ctx) {
  ctx.fillStyle = 'rgba(38, 50, 74, 0.55)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
}

function panel(ctx, w, h) {
  const x = (VIEW.width - w) / 2;
  const y = (VIEW.height - h) / 2;
  ctx.fillStyle = CREAM;
  roundRect(ctx, x, y, w, h, 22);
  ctx.fill();
  ctx.lineWidth = 4;
  ctx.strokeStyle = INK;
  ctx.stroke();
  return { x, y, w, h };
}

function drawMenu(ctx, view) {
  dimCity(ctx);
  const p = panel(ctx, 980, 640);
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = INK;
  ctx.font = font(900, 64);
  ctx.fillText('HONK ROUTE', VIEW.width / 2, p.y + 58);
  ctx.font = font(700, 22);
  ctx.fillStyle = '#4b5a75';
  ctx.fillText(
    'Pick up every passenger, honk the cones away, reach the green DEPOT.',
    VIEW.width / 2,
    p.y + 104,
  );
  // Eight route cards, four across.
  ROUTES.forEach((route, i) => {
    const col = i % 4;
    const row = Math.floor(i / 4);
    const cardW = 218;
    const cardH = 168;
    const cx = p.x + 34 + col * (cardW + 14);
    const cy = p.y + 138 + row * (cardH + 16);
    const unlocked = routeUnlocked(view.logbook, route.id);
    const result = view.logbook.results[route.id];
    ctx.fillStyle = unlocked ? '#ffffff' : '#e8e0cc';
    roundRect(ctx, cx, cy, cardW, cardH, 14);
    ctx.fill();
    ctx.lineWidth = route.id === view.route.id ? 5 : 3;
    ctx.strokeStyle = route.id === view.route.id ? CONE_ORANGE : INK;
    ctx.stroke();
    ctx.fillStyle = unlocked ? BUS_YELLOW : '#c9bfa5';
    ctx.beginPath();
    ctx.arc(cx + 34, cy + 36, 24, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 3;
    ctx.strokeStyle = INK;
    ctx.stroke();
    ctx.fillStyle = INK;
    ctx.font = font(900, 30);
    ctx.fillText(String(route.id), cx + 34, cy + 37);
    ctx.textAlign = 'left';
    ctx.font = font(900, route.name.length > 12 ? 17.5 : 20);
    ctx.fillText(route.name, cx + 68, cy + 30);
    ctx.font = font(700, 14.5);
    ctx.fillStyle = '#4b5a75';
    wrapText(ctx, route.twist, cx + 16, cy + 74, cardW - 32, 19, 2);
    ctx.fillStyle = INK;
    ctx.font = font(800, 15);
    ctx.fillText(
      route.passengers +
        (route.passengers === 1 ? ' passenger' : ' passengers') +
        ' · ' + route.cones + ' cones',
      cx + 16,
      cy + 122,
    );
    ctx.fillText(
      route.patrols === 0
        ? 'No patrols · par ' + formatTime(route.parTime)
        : route.patrols + ' patrol' + (route.patrols > 1 ? 's' : '') +
            ' · par ' + formatTime(route.parTime),
      cx + 16,
      cy + 144,
    );
    ctx.textAlign = 'right';
    if (!unlocked) {
      ctx.fillStyle = '#8a7f63';
      ctx.font = font(900, 15);
      ctx.fillText('LOCKED', cx + cardW - 14, cy + 54);
    } else if (result) {
      ctx.fillStyle = '#f59e0b';
      ctx.font = font(900, 19);
      ctx.fillText(
        '★'.repeat(result.stars) + '☆'.repeat(3 - result.stars),
        cx + cardW - 14,
        cy + 54,
      );
    }
    ctx.textAlign = 'center';
  });
  ctx.fillStyle = INK;
  ctx.font = font(800, 20);
  ctx.fillText(
    'Press 1–8 or click a route · WASD drive · Space honk (-6 fuel)',
    VIEW.width / 2,
    p.y + p.h - 34,
  );
  ctx.restore();
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
  const words = text.split(' ');
  const lines = [];
  let line = '';
  for (const word of words) {
    const trial = line ? line + ' ' + word : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      lines.push(line);
      line = word;
    } else {
      line = trial;
    }
  }
  if (line) lines.push(line);
  lines.slice(0, maxLines).forEach((l, i) => {
    ctx.fillText(l, x, y + i * lineHeight);
  });
}

function drawStars(ctx, cx, cy, stars, size) {
  for (let i = 0; i < 3; i += 1) {
    const x = cx + (i - 1) * size * 1.5;
    drawStar(ctx, x, cy, size, i < stars ? '#facc15' : '#d6cdb4');
  }
}

function drawStar(ctx, cx, cy, r, fill) {
  ctx.save();
  ctx.beginPath();
  for (let i = 0; i < 10; i += 1) {
    const radius = i % 2 === 0 ? r : r * 0.45;
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = cx + Math.cos(angle) * radius;
    const y = cy + Math.sin(angle) * radius;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = INK;
  ctx.stroke();
  ctx.restore();
}

function drawFinish(ctx, view) {
  dimCity(ctx);
  const p = panel(ctx, 640, 520);
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = DEPOT_GREEN;
  ctx.font = font(900, 52);
  ctx.fillText('DEPOT REACHED!', VIEW.width / 2, p.y + 58);
  ctx.fillStyle = INK;
  ctx.font = font(800, 22);
  ctx.fillText(
    'Route ' + view.route.id + ' of 8 · ' + view.route.name,
    VIEW.width / 2,
    p.y + 102,
  );
  drawStars(ctx, VIEW.width / 2, p.y + 168, view.finishStars, 44);
  const rows = [
    ['TIME', formatTime(view.time), 'par ' + formatTime(view.route.parTime),
      view.time <= view.route.parTime],
    ['STEPS', String(view.steps), 'par ' + view.route.parSteps,
      view.steps <= view.route.parSteps],
    ['FUEL LEFT', Math.ceil(view.fuel) + '', view.honk.totalBlasts + ' honks', true],
    ['MAP INKED', inkedPercent(view.map) + '%',
      view.honk.totalScattered + ' cones scattered', true],
  ];
  rows.forEach((row, i) => {
    const y = p.y + 238 + i * 52;
    ctx.textAlign = 'left';
    ctx.fillStyle = '#4b5a75';
    ctx.font = font(800, 19);
    ctx.fillText(row[0], p.x + 70, y);
    ctx.fillStyle = INK;
    ctx.font = font(900, 32);
    ctx.fillText(row[1], p.x + 250, y);
    ctx.textAlign = 'right';
    ctx.fillStyle = row[3] ? DEPOT_GREEN : '#b45309';
    ctx.font = font(800, 19);
    ctx.fillText(row[2], p.x + p.w - 70, y);
  });
  ctx.textAlign = 'center';
  ctx.fillStyle = INK;
  ctx.font = font(900, 23);
  ctx.fillText(
    view.route.id < 8
      ? 'ENTER — Route ' + (view.route.id + 1) + '   ·   R — drive it again'
      : 'All 8 routes done! ENTER — route board',
    VIEW.width / 2,
    p.y + p.h - 42,
  );
  ctx.restore();
}

function drawFail(ctx, view) {
  dimCity(ctx);
  const p = panel(ctx, 620, 420);
  ctx.save();
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#dc2626';
  ctx.font = font(900, 52);
  ctx.fillText('OUT OF FUEL', VIEW.width / 2, p.y + 66);
  ctx.fillStyle = INK;
  ctx.font = font(700, 22);
  ctx.fillText(
    'The tow truck wins this shift on Route ' + view.route.id + '.',
    VIEW.width / 2,
    p.y + 118,
  );
  ctx.font = font(800, 24);
  ctx.fillText(
    view.collected + ' of ' + view.totalPassengers +
      ' passengers · ' + view.steps + ' steps · ' + formatTime(view.time),
    VIEW.width / 2,
    p.y + 176,
  );
  ctx.font = font(700, 20);
  ctx.fillStyle = '#4b5a75';
  ctx.fillText(
    'Wrong turns and spare honks drink the tank.',
    VIEW.width / 2,
    p.y + 226,
  );
  ctx.fillStyle = INK;
  ctx.font = font(900, 24);
  ctx.fillText('R — restart the route', VIEW.width / 2, p.y + p.h - 52);
  ctx.restore();
}

function drawToast(ctx, view) {
  if (!view.toast || view.toast.age > 2.2) return;
  const fade = view.toast.age < 0.15
    ? view.toast.age / 0.15
    : view.toast.age > 1.8
      ? (2.2 - view.toast.age) / 0.4
      : 1;
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, fade));
  ctx.font = font(900, 27);
  const w = ctx.measureText(view.toast.text).width + 52;
  const x = VIEW.maze.x + (VIEW.maze.w - w) / 2;
  const y = VIEW.maze.y + 18;
  ctx.fillStyle = view.toast.colour || INK;
  roundRect(ctx, x, y, w, 52, 14);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(view.toast.text, x + w / 2, y + 27);
  ctx.restore();
}

function drawConfetti(ctx, view, geo) {
  for (const bit of view.confetti) {
    const c = tileCentre(geo, bit.x, bit.y);
    ctx.save();
    ctx.translate(c.px, c.py);
    ctx.rotate(bit.angle);
    ctx.fillStyle = bit.colour;
    ctx.fillRect(-6, -3.5, 12, 7);
    ctx.restore();
  }
}

// ------------------------------------------------------------ the frame

export function drawGame(ctx, view) {
  view_bus = view.bus;
  const geo = mazeGeometry(view.city);
  ctx.save();
  ctx.fillStyle = CREAM;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  // Faint city dots on the page backdrop.
  ctx.fillStyle = 'rgba(38,50,74,0.06)';
  for (let y = 24; y < VIEW.height; y += 44) {
    for (let x = 24 + ((y / 44) % 2) * 22; x < VIEW.width; x += 44) {
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  drawHud(ctx, view);
  drawStreets(ctx, view, geo);
  drawStreetSign(ctx, view, geo);
  const panelBox = cityPanel(geo);
  ctx.save();
  ctx.beginPath();
  roundRect(ctx, panelBox.x, panelBox.y, panelBox.w, panelBox.h, 16);
  ctx.clip();
  drawDepot(ctx, view, geo);
  for (const passenger of view.city.passengers) {
    if (!passenger.collected) drawPassengerStop(ctx, passenger, geo, view.now);
  }
  drawCones(ctx, view, geo);
  for (const patrol of view.patrols) drawPatrol(ctx, patrol, geo, view.now);
  drawBus(ctx, view, geo);
  drawHonkRings(ctx, view, geo);
  drawConfetti(ctx, view, geo);
  ctx.restore();
  drawRail(ctx, view);
  drawToast(ctx, view);

  if (view.mode === 'menu') drawMenu(ctx, view);
  if (view.mode === 'finished') drawFinish(ctx, view);
  if (view.mode === 'failed') drawFail(ctx, view);
  if (view.mode === 'paused') {
    dimCity(ctx);
    const p = panel(ctx, 460, 240);
    ctx.fillStyle = INK;
    ctx.font = font(900, 48);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('PAUSED', VIEW.width / 2, p.y + 82);
    ctx.font = font(800, 21);
    ctx.fillText('P or Esc — back on the road', VIEW.width / 2, p.y + 152);
  }
  ctx.restore();
  return geo;
}
