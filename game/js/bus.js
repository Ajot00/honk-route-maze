// bus.js — the yellow city bus and how it drives.
//
// One job: grid driving with a smooth glide. The bus sits on street
// tiles but moves continuously between them, so a held key flows
// through junctions and a tap still finishes the tile it started.
// Direction changes are buffered: press the turn a little early and
// the bus takes it at the junction, the way a real driver would.
// Buildings and standing cones are solid; bumping one gives a small
// squash-and-shake so a dead end is something you feel coming.

import { isRoad, key } from './maze-gen.js';

export const BUS_SPEED = 5.4; // street tiles per second

export function createBus(start) {
  return {
    x: start.x,
    y: start.y,
    tileX: start.x,
    tileY: start.y,
    dirX: 1,
    dirY: 0,
    heading: 0, // radians, for drawing; eases toward the drive direction
    moving: false,
    buffered: null, // next turn the driver asked for
    held: null, // direction key currently held down
    routeQueue: [], // click-to-drive directions, one per tile
    stun: 0, // seconds left of patrol-bump stun
    invulnerable: 0, // seconds of grace after a bump
    bumpShake: 0, // wall-bump feedback timer
    squash: 0, // squash-and-stretch amount, decays
    wheelSpin: 0,
  };
}

export function busTile(bus) {
  return { x: Math.round(bus.x), y: Math.round(bus.y) };
}

function passable(city, coneTiles, x, y) {
  return isRoad(city, x, y) && !coneTiles.has(key(x, y));
}

function tryDirection(bus, city, coneTiles, dir) {
  const tile = busTile(bus);
  if (!passable(city, coneTiles, tile.x + dir.x, tile.y + dir.y)) return false;
  bus.dirX = dir.x;
  bus.dirY = dir.y;
  bus.moving = true;
  return true;
}

// The driver asked for a direction: reverse at once, otherwise buffer
// the turn for the next junction. A manual steer cancels click-drive.
export function steerBus(bus, dir) {
  bus.routeQueue.length = 0;
  bus.held = dir;
  if (!bus.moving) {
    bus.buffered = dir;
    return;
  }
  if (dir.x === -bus.dirX && dir.y === -bus.dirY) {
    bus.dirX = dir.x;
    bus.dirY = dir.y;
    bus.buffered = null;
    return;
  }
  bus.buffered = dir;
}

export function releaseSteer(bus, dir) {
  if (bus.held && bus.held.x === dir.x && bus.held.y === dir.y) {
    bus.held = null;
  }
}

// Queue a click-to-drive route as a list of per-tile directions.
export function queueRoute(bus, directions) {
  bus.routeQueue = directions.slice();
  bus.buffered = null;
  bus.held = null;
}

function nextWantedDirection(bus) {
  if (bus.buffered) return bus.buffered;
  if (bus.routeQueue.length > 0) return bus.routeQueue[0];
  if (bus.held) return bus.held;
  return null;
}

function consumeWanted(bus, dir) {
  if (bus.buffered && bus.buffered.x === dir.x && bus.buffered.y === dir.y) {
    bus.buffered = null;
  } else if (
    bus.routeQueue.length > 0 &&
    bus.routeQueue[0].x === dir.x &&
    bus.routeQueue[0].y === dir.y
  ) {
    bus.routeQueue.shift();
  }
}

// Advance the bus. Returns the list of tiles newly entered this frame
// (usually zero or one) so the caller can charge fuel, count steps,
// ink the minimap and check for passengers.
export function updateBus(bus, city, coneTiles, dt) {
  const entered = [];
  bus.bumpShake = Math.max(0, bus.bumpShake - dt * 3.2);
  bus.squash *= Math.pow(0.0015, dt);
  bus.invulnerable = Math.max(0, bus.invulnerable - dt);
  if (bus.stun > 0) {
    bus.stun -= dt;
    bus.moving = false;
    easeHeading(bus, dt);
    return entered;
  }

  let travel = BUS_SPEED * dt;
  let guard = 0;
  while (travel > 0 && guard < 6) {
    guard += 1;
    if (!bus.moving) {
      const wanted = nextWantedDirection(bus);
      if (!wanted) break;
      if (tryDirection(bus, city, coneTiles, wanted)) {
        consumeWanted(bus, wanted);
      } else {
        // Asked to drive into a building or a cone: feel it, stop.
        bus.bumpShake = 1;
        bus.squash = Math.max(bus.squash, 0.35);
        if (bus.buffered === wanted) bus.buffered = null;
        if (bus.routeQueue[0] === wanted) bus.routeQueue.length = 0;
        break;
      }
    }
    // Distance to the centre of the next tile along the drive axis.
    const axisX = bus.dirX !== 0;
    const pos = axisX ? bus.x : bus.y;
    const dir = axisX ? bus.dirX : bus.dirY;
    const centre = dir > 0 ? Math.floor(pos) + 1 : Math.ceil(pos) - 1;
    const gap = Math.abs(centre - pos) || 1;
    const step = Math.min(travel, gap);
    bus.x += bus.dirX * step;
    bus.y += bus.dirY * step;
    bus.wheelSpin += step * 2.4;
    travel -= step;
    if (step < gap) break;
    // Arrived exactly on a tile centre: snap, record, decide the turn.
    bus.x = Math.round(bus.x);
    bus.y = Math.round(bus.y);
    if (bus.x !== bus.tileX || bus.y !== bus.tileY) {
      bus.tileX = bus.x;
      bus.tileY = bus.y;
      entered.push({ x: bus.x, y: bus.y });
    }
    const wanted = nextWantedDirection(bus);
    let turned = false;
    if (wanted && (wanted.x !== bus.dirX || wanted.y !== bus.dirY)) {
      if (tryDirection(bus, city, coneTiles, wanted)) {
        consumeWanted(bus, wanted);
        turned = true;
      } else if (bus.buffered === wanted) {
        bus.buffered = null;
      }
    }
    if (!turned) {
      const keepGoing =
        (bus.held && bus.held.x === bus.dirX && bus.held.y === bus.dirY) ||
        bus.routeQueue.length > 0;
      const aheadOpen = passable(
        city,
        coneTiles,
        bus.x + bus.dirX,
        bus.y + bus.dirY,
      );
      if (!keepGoing || !aheadOpen) {
        if (keepGoing && !aheadOpen) {
          bus.bumpShake = 1;
          bus.squash = Math.max(bus.squash, 0.3);
        }
        bus.moving = false;
        bus.routeQueue.length = 0;
        break;
      }
      if (bus.routeQueue.length > 0) {
        // Click-drive: the queued direction for this tile is spent.
        const queued = bus.routeQueue[0];
        if (queued.x === bus.dirX && queued.y === bus.dirY) {
          bus.routeQueue.shift();
        } else {
          bus.routeQueue.length = 0;
          bus.moving = false;
          break;
        }
      }
    }
  }
  easeHeading(bus, dt);
  return entered;
}

function easeHeading(bus, dt) {
  const target = Math.atan2(bus.dirY, bus.dirX);
  let diff = target - bus.heading;
  while (diff > Math.PI) diff -= Math.PI * 2;
  while (diff < -Math.PI) diff += Math.PI * 2;
  bus.heading += diff * Math.min(1, dt * 14);
}

// A patrol car bumped the bus: stun, grace period, and a squash.
export function bumpBus(bus) {
  bus.stun = 0.85;
  bus.invulnerable = 2.2;
  bus.squash = 1;
  bus.bumpShake = 1;
  bus.moving = false;
  bus.routeQueue.length = 0;
  bus.buffered = null;
}
