// maze-gen.js — street-maze generation for HONK ROUTE.
//
// One job: turn a route definition into a city block maze. Buildings are
// walls, cream streets are corridors. The generator carves a perfect
// maze with a recursive backtracker, knocks a few extra walls through
// so the streets loop like a real city grid (a wrong turn should cost
// fuel, not end the run), then places the depot gate at the far end of
// the longest drive, passengers at far-flung bus stops, cone barriers
// on chokepoints and near the depot approach, and patrol cars far from
// the bus depot start.
//
// Everything is seeded, so a route is the same streets on every shift.

export const TILE = {
  ROAD: 0,
  BUILDING: 1,
};

const DIRS = [
  { x: 1, y: 0 },
  { x: -1, y: 0 },
  { x: 0, y: 1 },
  { x: 0, y: -1 },
];

// Small deterministic PRNG (mulberry32): same seed, same city.
export function makeRng(seed) {
  let state = seed >>> 0;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(list, rng) {
  for (let i = list.length - 1; i > 0; i -= 1) {
    const j = Math.floor(rng() * (i + 1));
    const tmp = list[i];
    list[i] = list[j];
    list[j] = tmp;
  }
  return list;
}

export function key(x, y) {
  return x + ',' + y;
}

// Breadth-first distances over road tiles from a start tile.
// Returns a Map of "x,y" -> steps. Cones are ignored here: placement
// maths uses the street network as built, before barriers drop.
export function roadDistances(maze, from) {
  const dist = new Map();
  const queue = [{ x: from.x, y: from.y }];
  dist.set(key(from.x, from.y), 0);
  for (let head = 0; head < queue.length; head += 1) {
    const cur = queue[head];
    const d = dist.get(key(cur.x, cur.y));
    for (const dir of DIRS) {
      const nx = cur.x + dir.x;
      const ny = cur.y + dir.y;
      if (nx < 0 || ny < 0 || nx >= maze.cols || ny >= maze.rows) continue;
      if (maze.tiles[ny * maze.cols + nx] !== TILE.ROAD) continue;
      const k = key(nx, ny);
      if (dist.has(k)) continue;
      dist.set(k, d + 1);
      queue.push({ x: nx, y: ny });
    }
  }
  return dist;
}

function roadNeighbours(maze, x, y) {
  let count = 0;
  for (const dir of DIRS) {
    const nx = x + dir.x;
    const ny = y + dir.y;
    if (nx < 0 || ny < 0 || nx >= maze.cols || ny >= maze.rows) continue;
    if (maze.tiles[ny * maze.cols + nx] === TILE.ROAD) count += 1;
  }
  return count;
}

function carveStreets(cols, rows, rng) {
  const tiles = new Array(cols * rows).fill(TILE.BUILDING);
  const at = (x, y) => y * cols + x;
  // Recursive backtracker over the odd-coordinate cell lattice.
  const stack = [{ x: 1, y: 1 }];
  tiles[at(1, 1)] = TILE.ROAD;
  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const options = [];
    for (const dir of DIRS) {
      const nx = cur.x + dir.x * 2;
      const ny = cur.y + dir.y * 2;
      if (nx < 1 || ny < 1 || nx >= cols - 1 || ny >= rows - 1) continue;
      if (tiles[at(nx, ny)] === TILE.ROAD) continue;
      options.push({ dir, nx, ny });
    }
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const pick = options[Math.floor(rng() * options.length)];
    tiles[at(cur.x + pick.dir.x, cur.y + pick.dir.y)] = TILE.ROAD;
    tiles[at(pick.nx, pick.ny)] = TILE.ROAD;
    stack.push({ x: pick.nx, y: pick.ny });
  }
  return tiles;
}

function braidLoops(maze, rng, fraction) {
  // Knock through a share of interior building tiles that separate two
  // streets, so the city has loops: shortcuts exist, and so do traps
  // that look like shortcuts.
  const candidates = [];
  for (let y = 1; y < maze.rows - 1; y += 1) {
    for (let x = 1; x < maze.cols - 1; x += 1) {
      if (maze.tiles[y * maze.cols + x] !== TILE.BUILDING) continue;
      const horizontal =
        maze.tiles[y * maze.cols + x - 1] === TILE.ROAD &&
        maze.tiles[y * maze.cols + x + 1] === TILE.ROAD;
      const vertical =
        maze.tiles[(y - 1) * maze.cols + x] === TILE.ROAD &&
        maze.tiles[(y + 1) * maze.cols + x] === TILE.ROAD;
      if (horizontal || vertical) candidates.push({ x, y });
    }
  }
  shuffle(candidates, rng);
  const knock = Math.floor(candidates.length * fraction);
  for (let i = 0; i < knock; i += 1) {
    const c = candidates[i];
    maze.tiles[c.y * maze.cols + c.x] = TILE.ROAD;
  }
}

function placeDepot(maze, start, distFromStart) {
  // The depot gate stands at the end of the longest drive from the
  // start, biased toward the far corner so it reads as "across town".
  let best = null;
  let bestScore = -1;
  for (let y = 0; y < maze.rows; y += 1) {
    for (let x = 0; x < maze.cols; x += 1) {
      if (maze.tiles[y * maze.cols + x] !== TILE.ROAD) continue;
      const d = distFromStart.get(key(x, y)) || 0;
      const cornerBonus = (x / maze.cols + y / maze.rows) * 6;
      const score = d + cornerBonus;
      if (score > bestScore) {
        bestScore = score;
        best = { x, y };
      }
    }
  }
  return best;
}

function placePassengers(maze, route, start, depot, distFromStart, rng) {
  // Passengers wait at stops spread across town: far from the start,
  // far from the depot, and far from each other, so the route to the
  // gate bends through their streets. Dead ends preferred — a stop at
  // the end of a cul-de-sac is a detour you choose on purpose.
  const pool = [];
  for (let y = 1; y < maze.rows - 1; y += 1) {
    for (let x = 1; x < maze.cols - 1; x += 1) {
      if (maze.tiles[y * maze.cols + x] !== TILE.ROAD) continue;
      if (x === start.x && y === start.y) continue;
      if (x === depot.x && y === depot.y) continue;
      const d = distFromStart.get(key(x, y)) || 0;
      if (d < 6) continue;
      const deadEnd = roadNeighbours(maze, x, y) === 1;
      pool.push({ x, y, d, deadEnd, jitter: rng() * 4 });
    }
  }
  const chosen = [];
  while (chosen.length < route.passengers && pool.length > 0) {
    let bestIndex = -1;
    let bestScore = -Infinity;
    for (let i = 0; i < pool.length; i += 1) {
      const c = pool[i];
      let spread = 40;
      for (const other of chosen) {
        spread = Math.min(
          spread,
          Math.abs(c.x - other.x) + Math.abs(c.y - other.y),
        );
      }
      const depotGap = Math.abs(c.x - depot.x) + Math.abs(c.y - depot.y);
      const score =
        c.d * 0.7 +
        spread * 1.6 +
        Math.min(depotGap, 14) * 0.8 +
        (c.deadEnd ? 7 : 0) +
        c.jitter;
      if (score > bestScore) {
        bestScore = score;
        bestIndex = i;
      }
    }
    chosen.push(pool.splice(bestIndex, 1)[0]);
  }
  return chosen.map((c, i) => ({
    x: c.x,
    y: c.y,
    id: i,
    collected: false,
    hue: [222, 348, 160, 28][i % 4],
  }));
}

function placeCones(maze, route, start, depot, passengers, distFromStart, rng) {
  // Cone barriers sit on corridor tiles: the approach streets to the
  // depot get the first two, so the gate is always guarded by cones you
  // can honk away in sight of it. The rest favour chokepoints — tiles
  // with exactly two street neighbours, where a barrier really bites.
  // Cones never touch each other, a passenger stop, or the start, so a
  // honk from the neighbouring street always reaches them.
  const taken = new Set([
    key(start.x, start.y),
    key(depot.x, depot.y),
    ...passengers.map((p) => key(p.x, p.y)),
  ]);
  const distFromDepot = roadDistances(maze, depot);
  const pool = [];
  for (let y = 1; y < maze.rows - 1; y += 1) {
    for (let x = 1; x < maze.cols - 1; x += 1) {
      if (maze.tiles[y * maze.cols + x] !== TILE.ROAD) continue;
      if (taken.has(key(x, y))) continue;
      const fromStart = distFromStart.get(key(x, y)) || 0;
      if (fromStart < 4) continue;
      const neighbours = roadNeighbours(maze, x, y);
      if (neighbours < 2) continue;
      pool.push({
        x,
        y,
        fromStart,
        fromDepot: distFromDepot.get(key(x, y)) || 99,
        chokepoint: neighbours === 2,
        jitter: rng() * 3,
      });
    }
  }
  const cones = [];
  const blockedNear = (x, y) =>
    cones.some((c) => Math.abs(c.x - x) + Math.abs(c.y - y) <= 1);
  const take = (candidate) => {
    cones.push({ x: candidate.x, y: candidate.y, id: cones.length, standing: true });
  };
  // Depot guards first: closest corridor tiles to the gate.
  const guards = pool
    .filter((c) => c.fromDepot >= 2 && c.fromDepot <= 5)
    .sort((a, b) => a.fromDepot - b.fromDepot || b.jitter - a.jitter);
  for (const guard of guards) {
    if (cones.length >= Math.min(2, route.cones)) break;
    if (blockedNear(guard.x, guard.y)) continue;
    take(guard);
  }
  // Then chokepoints across town, spread apart.
  const rest = pool
    .filter((c) => !cones.some((k) => k.x === c.x && k.y === c.y))
    .sort(
      (a, b) =>
        (b.chokepoint ? 6 : 0) + b.jitter - ((a.chokepoint ? 6 : 0) + a.jitter),
    );
  for (const candidate of rest) {
    if (cones.length >= route.cones) break;
    if (blockedNear(candidate.x, candidate.y)) continue;
    const tooClose = cones.some(
      (c) => Math.abs(c.x - candidate.x) + Math.abs(c.y - candidate.y) < 3,
    );
    if (tooClose && cones.length < route.cones - 2) continue;
    take(candidate);
  }
  return cones;
}

function placePatrols(maze, route, start, depot, distFromStart, rng) {
  // Patrol cars start on streets far from the bus, so the first bump is
  // something you drive into, not something that spawns on you.
  const pool = [];
  for (let y = 1; y < maze.rows - 1; y += 1) {
    for (let x = 1; x < maze.cols - 1; x += 1) {
      if (maze.tiles[y * maze.cols + x] !== TILE.ROAD) continue;
      if (x === depot.x && y === depot.y) continue;
      const d = distFromStart.get(key(x, y)) || 0;
      if (d < Math.max(10, route.cols * 0.45)) continue;
      pool.push({ x, y, jitter: rng() });
    }
  }
  shuffle(pool, rng);
  const spawns = [];
  for (const candidate of pool) {
    if (spawns.length >= route.patrols) break;
    const spread = spawns.every(
      (s) => Math.abs(s.x - candidate.x) + Math.abs(s.y - candidate.y) >= 6,
    );
    if (spread) spawns.push({ x: candidate.x, y: candidate.y });
  }
  return spawns;
}

// Build the whole city for one route.
export function generateCity(route) {
  const rng = makeRng(route.seed);
  const maze = {
    cols: route.cols,
    rows: route.rows,
    tiles: carveStreets(route.cols, route.rows, rng),
  };
  braidLoops(maze, rng, 0.14);
  const start = { x: 1, y: 1 };
  const distFromStart = roadDistances(maze, start);
  const depot = placeDepot(maze, start, distFromStart);
  const passengers = placePassengers(
    maze,
    route,
    start,
    depot,
    distFromStart,
    rng,
  );
  const cones = placeCones(
    maze,
    route,
    start,
    depot,
    passengers,
    distFromStart,
    rng,
  );
  const patrolSpawns = placePatrols(
    maze,
    route,
    start,
    depot,
    distFromStart,
    rng,
  );
  let roadCount = 0;
  for (const tile of maze.tiles) {
    if (tile === TILE.ROAD) roadCount += 1;
  }
  return {
    cols: maze.cols,
    rows: maze.rows,
    tiles: maze.tiles,
    roadCount,
    start,
    depot,
    passengers,
    cones,
    patrolSpawns,
    solutionSteps: distFromStart.get(key(depot.x, depot.y)) || 0,
  };
}

export function isRoad(city, x, y) {
  if (x < 0 || y < 0 || x >= city.cols || y >= city.rows) return false;
  return city.tiles[y * city.cols + x] === TILE.ROAD;
}

// Shortest street path that treats standing cones as barriers. Used by
// click-to-drive and by the patrol cars' route sense.
export function findPath(city, from, to, coneTiles) {
  const blocked = coneTiles || new Set();
  const prev = new Map();
  const seen = new Set([key(from.x, from.y)]);
  const queue = [{ x: from.x, y: from.y }];
  for (let head = 0; head < queue.length; head += 1) {
    const cur = queue[head];
    if (cur.x === to.x && cur.y === to.y) {
      const path = [cur];
      let k = key(cur.x, cur.y);
      while (prev.has(k)) {
        const p = prev.get(k);
        path.unshift(p);
        k = key(p.x, p.y);
      }
      return path;
    }
    for (const dir of DIRS) {
      const nx = cur.x + dir.x;
      const ny = cur.y + dir.y;
      if (!isRoad(city, nx, ny)) continue;
      const k = key(nx, ny);
      if (seen.has(k)) continue;
      if (blocked.has(k) && !(nx === to.x && ny === to.y)) continue;
      seen.add(k);
      prev.set(k, cur);
      queue.push({ x: nx, y: ny });
    }
  }
  return null;
}
