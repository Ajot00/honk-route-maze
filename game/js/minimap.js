// minimap.js — the route map that fills as you drive.
//
// One job: remember where the bus has been and draw it small. Every
// street tile the bus rolls over is inked onto the map in route yellow,
// with the driven trail joined up, so the map literally fills in
// behind you. Buildings stay as faint blocks, the depot gate is a
// green beacon, waiting passengers are dots in their coat colours,
// standing cones are orange specks, and the bus is a pulsing marker.
// The percentage inked is the exploration score in the HUD.

import { TILE, key } from './maze-gen.js';

export function createRouteMap(city) {
  const map = {
    visited: new Set(),
    trail: [],
    roadCount: city.roadCount,
  };
  inkTile(map, city.start.x, city.start.y);
  return map;
}

export function inkTile(map, x, y) {
  const k = key(x, y);
  if (map.visited.has(k)) return false;
  map.visited.add(k);
  map.trail.push({ x, y });
  return true;
}

export function inkedPercent(map) {
  if (map.roadCount === 0) return 0;
  return Math.min(100, Math.round((map.visited.size / map.roadCount) * 100));
}

// Draw the minimap inside the given pixel box. `now` is seconds, for
// the bus marker pulse.
export function drawMinimap(ctx, city, map, bus, box, now) {
  const pad = 8;
  const innerW = box.w - pad * 2;
  const innerH = box.h - pad * 2;
  const cell = Math.min(innerW / city.cols, innerH / city.rows);
  const ox = box.x + (box.w - cell * city.cols) / 2;
  const oy = box.y + (box.h - cell * city.rows) / 2;

  ctx.save();
  ctx.fillStyle = '#fffdf4';
  roundRect(ctx, box.x, box.y, box.w, box.h, 12);
  ctx.fill();
  ctx.lineWidth = 3;
  ctx.strokeStyle = '#26324a';
  ctx.stroke();

  // City blocks: faint buildings, pale streets, inked route on top.
  for (let y = 0; y < city.rows; y += 1) {
    for (let x = 0; x < city.cols; x += 1) {
      const px = ox + x * cell;
      const py = oy + y * cell;
      if (city.tiles[y * city.cols + x] === TILE.BUILDING) {
        ctx.fillStyle = '#b39b6d';
        ctx.fillRect(px, py, cell, cell);
      } else if (map.visited.has(key(x, y))) {
        ctx.fillStyle = '#ffd23e';
        ctx.fillRect(px, py, cell, cell);
      } else {
        ctx.fillStyle = '#ffffff';
        ctx.fillRect(px, py, cell, cell);
      }
    }
  }

  // The driven trail, joined centre to centre. Segments only join
  // neighbouring tiles: backtracking through inked streets then
  // striking out elsewhere must not draw a diagonal across town.
  if (map.trail.length > 1) {
    ctx.beginPath();
    map.trail.forEach((tile, i) => {
      const px = ox + (tile.x + 0.5) * cell;
      const py = oy + (tile.y + 0.5) * cell;
      const prev = map.trail[i - 1];
      const adjacent =
        prev &&
        Math.abs(tile.x - prev.x) + Math.abs(tile.y - prev.y) === 1;
      if (!adjacent) ctx.moveTo(px, py);
      else ctx.lineTo(px, py);
    });
    ctx.lineWidth = Math.max(2, cell * 0.34);
    ctx.strokeStyle = '#e8590c';
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  // Standing cones: orange specks on streets you may need to honk.
  ctx.fillStyle = '#f76707';
  for (const cone of city.cones) {
    if (!cone.standing) continue;
    const px = ox + (cone.x + 0.5) * cell;
    const py = oy + (cone.y + 0.5) * cell;
    ctx.beginPath();
    ctx.arc(px, py, Math.max(1.6, cell * 0.16), 0, Math.PI * 2);
    ctx.fill();
  }

  // Waiting passengers in their coat colours.
  for (const passenger of city.passengers) {
    if (passenger.collected) continue;
    const px = ox + (passenger.x + 0.5) * cell;
    const py = oy + (passenger.y + 0.5) * cell;
    ctx.beginPath();
    ctx.arc(px, py, Math.max(3, cell * 0.3), 0, Math.PI * 2);
    ctx.fillStyle = 'hsl(' + passenger.hue + ' 85% 52%)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#ffffff';
    ctx.stroke();
  }

  // The depot gate: a green beacon you can find at a glance.
  const depotX = ox + (city.depot.x + 0.5) * cell;
  const depotY = oy + (city.depot.y + 0.5) * cell;
  const beacon = Math.max(5, cell * 0.52) + Math.sin(now * 4) * 1.2;
  ctx.beginPath();
  ctx.arc(depotX, depotY, beacon, 0, Math.PI * 2);
  ctx.fillStyle = '#16a34a';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#ffffff';
  ctx.stroke();
  ctx.fillStyle = '#ffffff';
  ctx.font = '900 ' + Math.max(8, cell * 0.62) + 'px "Trebuchet MS", sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText('D', depotX, depotY + 0.5);

  // The bus marker, pulsing so your eye lands on it first.
  const busX = ox + (bus.x + 0.5) * cell;
  const busY = oy + (bus.y + 0.5) * cell;
  const pulse = Math.max(4.5, cell * 0.44) + Math.sin(now * 6) * 1;
  ctx.beginPath();
  ctx.arc(busX, busY, pulse + 3, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(255, 210, 62, 0.45)';
  ctx.fill();
  ctx.beginPath();
  ctx.arc(busX, busY, pulse, 0, Math.PI * 2);
  ctx.fillStyle = '#ffb703';
  ctx.fill();
  ctx.lineWidth = 2.5;
  ctx.strokeStyle = '#26324a';
  ctx.stroke();

  ctx.restore();
}

export function roundRect(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.arcTo(x + w, y, x + w, y + radius, radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.arcTo(x + w, y + h, x + w - radius, y + h, radius);
  ctx.lineTo(x + radius, y + h);
  ctx.arcTo(x, y + h, x, y + h - radius, radius);
  ctx.lineTo(x, y + radius);
  ctx.arcTo(x, y, x + radius, y, radius);
  ctx.closePath();
}
