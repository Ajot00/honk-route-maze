// honk.js — the horn: HONK ROUTE's signature verb.
//
// One job: cone barriers and the blast that clears them. Standing
// cones are solid street furniture. A honk sends a visible sound ring
// rolling out from the bus; every cone inside the ring is scattered —
// it flies off with a spin and a bounce and stops blocking the street
// for the rest of the route. The blast costs fuel whether it clears
// three cones or none, so the horn is a route-changing tool with a
// price: honk a chokepoint open, or drive the long way round and keep
// the fuel.

import { key } from './maze-gen.js';

export const HONK_RADIUS = 2.7; // street tiles
export const HONK_COOLDOWN = 0.9; // seconds between blasts
export const RING_LIFE = 0.55; // seconds the sound ring stays visible

export function createHonkState() {
  return {
    cooldown: 0,
    rings: [], // {x, y, age} expanding sound rings
    flying: [], // scattered cones in the air {x, y, vx, vy, spin, age}
    totalBlasts: 0,
    totalScattered: 0,
  };
}

// Set of "x,y" tiles blocked by standing cones, for driving checks.
export function standingConeTiles(city) {
  const tiles = new Set();
  for (const cone of city.cones) {
    if (cone.standing) tiles.add(key(cone.x, cone.y));
  }
  return tiles;
}

export function conesInRadius(city, x, y) {
  const hits = [];
  for (const cone of city.cones) {
    if (!cone.standing) continue;
    const dx = cone.x - x;
    const dy = cone.y - y;
    if (Math.hypot(dx, dy) <= HONK_RADIUS) hits.push(cone);
  }
  return hits;
}

// Fire the horn from the bus position. Returns the cones scattered
// (possibly none — the fuel is spent either way, which is the point).
export function blastHorn(state, city, busX, busY) {
  state.cooldown = HONK_COOLDOWN;
  state.totalBlasts += 1;
  state.rings.push({ x: busX, y: busY, age: 0 });
  const hits = conesInRadius(city, busX, busY);
  for (const cone of hits) {
    cone.standing = false;
    const dx = cone.x - busX;
    const dy = cone.y - busY;
    const len = Math.hypot(dx, dy) || 1;
    const power = 3.4 + (HONK_RADIUS - len) * 1.1;
    state.flying.push({
      x: cone.x,
      y: cone.y,
      vx: (dx / len) * power + (cone.id % 3 - 1) * 0.7,
      vy: (dy / len) * power - 1.6,
      spin: (cone.id % 2 === 0 ? 1 : -1) * (5 + (cone.id % 4)),
      angle: 0,
      age: 0,
    });
  }
  state.totalScattered += hits.length;
  return hits;
}

export function updateHonk(state, dt) {
  state.cooldown = Math.max(0, state.cooldown - dt);
  for (const ring of state.rings) ring.age += dt;
  state.rings = state.rings.filter((ring) => ring.age < RING_LIFE);
  for (const cone of state.flying) {
    cone.age += dt;
    cone.x += cone.vx * dt;
    cone.y += cone.vy * dt;
    cone.vy += 7.5 * dt; // gravity pulls the cone back to the street
    cone.vx *= Math.pow(0.35, dt);
    cone.angle += cone.spin * dt;
  }
  state.flying = state.flying.filter((cone) => cone.age < 1.15);
}

// Ring radius in tiles at a given age, easing out to the full blast.
export function ringRadius(ring) {
  const t = Math.min(1, ring.age / RING_LIFE);
  const eased = 1 - Math.pow(1 - t, 3);
  return 0.4 + eased * (HONK_RADIUS + 0.35);
}

export function honkReady(state) {
  return state.cooldown <= 0;
}
