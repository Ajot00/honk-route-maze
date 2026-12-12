// traffic.js — patrol cars cruising the city blocks.
//
// One job: the moving hazard. Patrol cars drive the street network at
// a steady cruise, choosing turns at junctions with a bias toward the
// bus's neighbourhood — they are traffic you must route around, not
// hunters. A bump costs fuel and stuns the bus, then the patrol pauses
// with its light bar flashing so you can pull away. Cones block patrol
// cars too: honking a street open can also let a patrol through, which
// is exactly the kind of trade the horn is for.

import { isRoad, key, makeRng } from './maze-gen.js';

export const PATROL_SPEED = 2.35; // street tiles per second
const DIRS = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
];

export function createPatrols(city, route) {
  const rng = makeRng(route.seed * 31 + 7);
  return city.patrolSpawns.map((spawn, i) => ({
    id: i,
    x: spawn.x,
    y: spawn.y,
    dirX: 1,
    dirY: 0,
    heading: 0,
    pause: 0,
    flashPhase: i * 1.7,
    rng,
  }));
}

function passable(city, coneTiles, x, y) {
  return isRoad(city, x, y) && !coneTiles.has(key(x, y));
}

function chooseDirection(patrol, city, coneTiles, busX, busY) {
  const tileX = Math.round(patrol.x);
  const tileY = Math.round(patrol.y);
  const options = DIRS.filter((dir) =>
    passable(city, coneTiles, tileX + dir.x, tileY + dir.y),
  );
  if (options.length === 0) return null;
  const forward = options.filter(
    (dir) => !(dir.x === -patrol.dirX && dir.y === -patrol.dirY),
  );
  const pool = forward.length > 0 ? forward : options;
  // Bias toward the bus's side of town, with enough wander to stay
  // traffic rather than a homing missile.
  let best = pool[0];
  let bestScore = -Infinity;
  for (const dir of pool) {
    const gap =
      Math.abs(tileX + dir.x - busX) + Math.abs(tileY + dir.y - busY);
    const straight = dir.x === patrol.dirX && dir.y === patrol.dirY ? 1.5 : 0;
    const score = -gap * 0.34 + straight + patrol.rng() * 5.2;
    if (score > bestScore) {
      bestScore = score;
      best = dir;
    }
  }
  return best;
}

// Advance every patrol car. Returns the patrol that bumped the bus
// this frame, or null. The caller charges fuel and stuns the bus.
export function updatePatrols(patrols, city, coneTiles, bus, dt) {
  let bumper = null;
  for (const patrol of patrols) {
    patrol.flashPhase += dt * 9;
    if (patrol.pause > 0) {
      patrol.pause -= dt;
    } else {
      let travel = PATROL_SPEED * dt;
      let guard = 0;
      while (travel > 0 && guard < 5) {
        guard += 1;
        const axisX = patrol.dirX !== 0;
        const pos = axisX ? patrol.x : patrol.y;
        const dir = axisX ? patrol.dirX : patrol.dirY;
        const centre = dir > 0 ? Math.floor(pos) + 1 : Math.ceil(pos) - 1;
        const gap = Math.abs(centre - pos) || 1;
        const step = Math.min(travel, gap);
        patrol.x += patrol.dirX * step;
        patrol.y += patrol.dirY * step;
        travel -= step;
        if (step < gap) break;
        patrol.x = Math.round(patrol.x);
        patrol.y = Math.round(patrol.y);
        const next = chooseDirection(patrol, city, coneTiles, bus.x, bus.y);
        if (!next) {
          patrol.pause = 0.6;
          break;
        }
        patrol.dirX = next.x;
        patrol.dirY = next.y;
      }
    }
    const target = Math.atan2(patrol.dirY, patrol.dirX);
    let diff = target - patrol.heading;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    patrol.heading += diff * Math.min(1, dt * 10);
    if (
      bus.invulnerable <= 0 &&
      bus.stun <= 0 &&
      Math.hypot(patrol.x - bus.x, patrol.y - bus.y) < 0.58
    ) {
      bumper = patrol;
      patrol.pause = 1.1;
      // The patrol pulls away the way it came, so one bump is one
      // bump — not a shoving match down a dead-end street.
      patrol.dirX = -patrol.dirX;
      patrol.dirY = -patrol.dirY;
    }
  }
  return bumper;
}

// How close the nearest patrol is, for the warning badge in the HUD.
export function nearestPatrolGap(patrols, bus) {
  let gap = Infinity;
  for (const patrol of patrols) {
    gap = Math.min(gap, Math.hypot(patrol.x - bus.x, patrol.y - bus.y));
  }
  return gap;
}
