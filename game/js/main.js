// main.js — HONK ROUTE game state, input and the frame loop.
//
// One job: wire the modules together. missions.js says what the eight
// routes are, maze-gen.js builds the city, bus.js drives, honk.js
// scatters cones, traffic.js cruises the patrols, minimap.js inks the
// route map, render.js draws, audio.js honks and save.js keeps the
// logbook. This file owns the run itself: fuel, timer, steps,
// passengers, the depot gate, and every key the driver can press.
//
// Drive with WASD or the arrow keys. Space honks (-6 fuel, scatters
// every cone in the ring). Click a street to auto-drive there. Pick up
// every passenger to open the green DEPOT gate, then drive in before
// the tank runs dry. R restarts, P pauses, Esc opens the route board,
// M mutes.

import { ROUTES, FUEL, routeById, starsFor } from './missions.js';
import { generateCity, findPath, isRoad, key } from './maze-gen.js';
import {
  createBus,
  steerBus,
  releaseSteer,
  queueRoute,
  updateBus,
  bumpBus,
  busTile,
} from './bus.js';
import {
  createHonkState,
  standingConeTiles,
  blastHorn,
  updateHonk,
  honkReady,
} from './honk.js';
import { createPatrols, updatePatrols, nearestPatrolGap } from './traffic.js';
import { createRouteMap, inkTile, inkedPercent } from './minimap.js';
import { drawGame, mazeGeometry, VIEW } from './render.js';
import {
  unlockAudio,
  toggleMute,
  honkSound,
  coneClatter,
  passengerBell,
  depotOpenChime,
  bumpThud,
  wallTap,
  emptyTankSound,
  finishJingle,
  uiClick,
} from './audio.js';
import {
  loadLogbook,
  recordFinish,
  routeUnlocked,
  totalStars,
} from './save.js';

const canvas = document.getElementById('board');
if (!canvas || !canvas.getContext) {
  document.body.classList.add('no-canvas');
  throw new Error('HONK ROUTE needs a canvas');
}
const ctx = canvas.getContext('2d');

const logbook = loadLogbook();

const game = {
  mode: 'playing', // playing | menu | paused | finished | failed
  route: routeById(1),
  city: null,
  bus: null,
  patrols: [],
  honk: createHonkState(),
  map: null,
  fuel: 100,
  time: 0,
  steps: 0,
  collected: 0,
  started: false, // timer and idle fuel wait for the first move
  toast: null,
  confetti: [],
  finishStars: 0,
  now: 0,
  lastBumpAt: -9,
};

function toast(text, colour) {
  game.toast = { text, colour: colour || '#26324a', age: 0 };
}

function startRoute(routeId) {
  game.route = routeById(routeId);
  game.city = generateCity(game.route);
  game.bus = createBus(game.city.start);
  game.patrols = createPatrols(game.city, game.route);
  game.honk = createHonkState();
  game.map = createRouteMap(game.city);
  game.fuel = game.route.fuel;
  game.time = 0;
  game.steps = 0;
  game.collected = 0;
  game.started = false;
  game.confetti = [];
  game.finishStars = 0;
  game.mode = 'playing';
  toast(
    'ROUTE ' + game.route.id + ': ' + game.route.name.toUpperCase(),
    '#26324a',
  );
}

function depotOpen() {
  return game.collected >= game.city.passengers.length;
}

function spendFuel(amount) {
  game.fuel = Math.max(0, game.fuel - amount);
  if (game.fuel <= 0 && game.mode === 'playing') {
    game.mode = 'failed';
    emptyTankSound();
  }
}

function honk() {
  if (game.mode !== 'playing') return;
  if (!honkReady(game.honk)) return;
  if (game.fuel <= FUEL.honk) {
    toast('NOT ENOUGH FUEL TO HONK', '#dc2626');
    wallTap();
    return;
  }
  game.started = true;
  spendFuel(FUEL.honk);
  const hits = blastHorn(game.honk, game.city, game.bus.x, game.bus.y);
  honkSound();
  if (hits.length > 0) {
    coneClatter(hits.length);
    toast(
      'HONK! ' + hits.length + (hits.length === 1 ? ' CONE' : ' CONES') +
        ' SCATTERED',
      '#e8590c',
    );
  } else {
    toast('HONK! NO CONES IN RANGE (-6 FUEL)', '#b45309');
  }
}

function collectPassenger(passenger) {
  passenger.collected = true;
  game.collected += 1;
  game.fuel = Math.min(game.route.fuel, game.fuel + FUEL.passengerFare);
  passengerBell();
  if (depotOpen()) {
    depotOpenChime();
    toast('ALL ABOARD! DEPOT GATE OPEN ▶', '#16a34a');
  } else {
    const left = game.city.passengers.length - game.collected;
    toast(
      'PASSENGER ABOARD (+6 FUEL) · ' + left + ' TO GO',
      '#2563eb',
    );
  }
}

function finishRoute() {
  game.mode = 'finished';
  game.finishStars = starsFor(game.route, game.time, game.steps);
  recordFinish(
    logbook,
    game.route.id,
    game.finishStars,
    game.time,
    game.steps,
  );
  finishJingle(game.finishStars);
  const colours = ['#ffc61a', '#f76707', '#16a34a', '#3d7bff', '#ff5da2'];
  for (let i = 0; i < 90; i += 1) {
    game.confetti.push({
      x: game.city.depot.x + (Math.random() - 0.5) * 1.6,
      y: game.city.depot.y - Math.random() * 1.2,
      vx: (Math.random() - 0.5) * 3.4,
      vy: -(1.4 + Math.random() * 2.6),
      angle: Math.random() * Math.PI,
      spin: (Math.random() - 0.5) * 9,
      colour: colours[i % colours.length],
      age: 0,
    });
  }
}

function onTileEntered(tile) {
  game.steps += 1;
  game.started = true;
  spendFuel(FUEL.perTile);
  inkTile(game.map, tile.x, tile.y);
  for (const passenger of game.city.passengers) {
    if (
      !passenger.collected &&
      passenger.x === tile.x &&
      passenger.y === tile.y
    ) {
      collectPassenger(passenger);
    }
  }
  if (tile.x === game.city.depot.x && tile.y === game.city.depot.y) {
    if (depotOpen()) {
      finishRoute();
    } else {
      const left = game.city.passengers.length - game.collected;
      toast(
        'DEPOT LOCKED — ' + left +
          (left === 1 ? ' PASSENGER' : ' PASSENGERS') + ' STILL WAITING',
        '#dc2626',
      );
      wallTap();
    }
  }
}

function update(dt) {
  game.now += dt;
  if (game.toast) game.toast.age += dt;
  updateHonk(game.honk, dt);
  for (const bit of game.confetti) {
    bit.age += dt;
    bit.x += bit.vx * dt;
    bit.y += bit.vy * dt;
    bit.vy += 4.6 * dt;
    bit.angle += bit.spin * dt;
  }
  game.confetti = game.confetti.filter((bit) => bit.age < 2.6);
  if (game.mode !== 'playing') return;

  if (game.started) {
    game.time += dt;
    spendFuel(FUEL.perSecond * dt);
    if (game.mode !== 'playing') return;
  }
  const coneTiles = standingConeTiles(game.city);
  const entered = updateBus(game.bus, game.city, coneTiles, dt);
  for (const tile of entered) {
    onTileEntered(tile);
    if (game.mode !== 'playing') return;
  }
  const bumper = updatePatrols(
    game.patrols,
    game.city,
    coneTiles,
    game.bus,
    dt,
  );
  if (bumper) {
    bumpBus(game.bus);
    spendFuel(FUEL.patrolHit);
    bumpThud();
    toast('PATROL BUMP! -10 FUEL', '#dc2626');
  }
}

function view() {
  return {
    mode: game.mode,
    route: game.route,
    city: game.city,
    bus: game.bus,
    patrols: game.patrols,
    honk: game.honk,
    map: game.map,
    fuel: game.fuel,
    time: game.time,
    steps: game.steps,
    collected: game.collected,
    totalPassengers: game.city.passengers.length,
    toast: game.toast,
    confetti: game.confetti,
    finishStars: game.finishStars,
    logbook,
    now: game.now,
    patrolWarning: nearestPatrolGap(game.patrols, game.bus) < 3.2,
  };
}

// ---------------------------------------------------------------- input

const KEY_DIRS = {
  ArrowUp: { x: 0, y: -1 },
  ArrowDown: { x: 0, y: 1 },
  ArrowLeft: { x: -1, y: 0 },
  ArrowRight: { x: 1, y: 0 },
  w: { x: 0, y: -1 },
  s: { x: 0, y: 1 },
  a: { x: -1, y: 0 },
  d: { x: 1, y: 0 },
  W: { x: 0, y: -1 },
  S: { x: 0, y: 1 },
  A: { x: -1, y: 0 },
  D: { x: 1, y: 0 },
};

window.addEventListener('keydown', (event) => {
  unlockAudio();
  const dir = KEY_DIRS[event.key];
  if (dir) {
    event.preventDefault();
    if (game.mode === 'playing' && !event.repeat) steerBus(game.bus, dir);
    return;
  }
  if (event.key === ' ' || event.code === 'Space') {
    event.preventDefault();
    if (!event.repeat) honk();
    return;
  }
  if (event.key >= '1' && event.key <= '8') {
    const routeId = Number(event.key);
    if (game.mode === 'menu' && routeUnlocked(logbook, routeId)) {
      uiClick();
      startRoute(routeId);
    }
    return;
  }
  switch (event.key) {
    case 'Enter':
      if (game.mode === 'finished') {
        uiClick();
        if (game.route.id < ROUTES.length) startRoute(game.route.id + 1);
        else game.mode = 'menu';
      } else if (game.mode === 'menu') {
        uiClick();
        startRoute(game.route.id);
      } else if (game.mode === 'failed') {
        startRoute(game.route.id);
      }
      break;
    case 'r':
    case 'R':
      if (game.mode !== 'menu') startRoute(game.route.id);
      break;
    case 'p':
    case 'P':
      if (game.mode === 'playing') game.mode = 'paused';
      else if (game.mode === 'paused') game.mode = 'playing';
      break;
    case 'Escape':
      if (game.mode === 'playing' || game.mode === 'paused') {
        game.mode = 'menu';
      } else if (game.mode === 'menu') {
        game.mode = 'playing';
      }
      break;
    case 'm':
    case 'M':
      toast(toggleMute() ? 'SOUND OFF' : 'SOUND ON', '#26324a');
      break;
    default:
      break;
  }
});

window.addEventListener('keyup', (event) => {
  const dir = KEY_DIRS[event.key];
  if (dir) releaseSteer(game.bus, dir);
});

// Click a street and the bus auto-drives the shortest open route there
// (standing cones still block it — honk first, then click through).
// On the route board, clicking a card starts that route.
canvas.addEventListener('pointerdown', (event) => {
  unlockAudio();
  const rect = canvas.getBoundingClientRect();
  const px = ((event.clientX - rect.left) / rect.width) * VIEW.width;
  const py = ((event.clientY - rect.top) / rect.height) * VIEW.height;
  if (game.mode === 'menu') {
    const panelX = (VIEW.width - 980) / 2;
    const panelY = (VIEW.height - 640) / 2;
    ROUTES.forEach((route, i) => {
      const col = i % 4;
      const row = Math.floor(i / 4);
      const cx = panelX + 34 + col * (218 + 14);
      const cy = panelY + 138 + row * (168 + 16);
      if (
        px >= cx && px <= cx + 218 &&
        py >= cy && py <= cy + 168 &&
        routeUnlocked(logbook, route.id)
      ) {
        uiClick();
        startRoute(route.id);
      }
    });
    return;
  }
  if (game.mode !== 'playing') return;
  const geo = mazeGeometry(game.city);
  const tileX = Math.floor((px - geo.ox) / geo.tile);
  const tileY = Math.floor((py - geo.oy) / geo.tile);
  if (!isRoad(game.city, tileX, tileY)) return;
  const from = busTile(game.bus);
  const path = findPath(
    game.city,
    from,
    { x: tileX, y: tileY },
    standingConeTiles(game.city),
  );
  if (!path || path.length < 2) {
    if (standingConeTiles(game.city).has(key(tileX, tileY))) {
      toast('CONES BLOCK THAT STREET — HONK THEM', '#e8590c');
    }
    return;
  }
  const directions = [];
  for (let i = 1; i < path.length; i += 1) {
    directions.push({
      x: path[i].x - path[i - 1].x,
      y: path[i].y - path[i - 1].y,
    });
  }
  queueRoute(game.bus, directions);
  game.started = true;
});

// A compact read-only summary for play-testing tools and screen-reader
// style debugging: where the bus is, what the run has cost so far.
window.HonkRoute = {
  summary() {
    return {
      route: game.route.id,
      mode: game.mode,
      time: Math.round(game.time * 10) / 10,
      steps: game.steps,
      fuel: Math.round(game.fuel * 10) / 10,
      collected: game.collected,
      passengers: game.city.passengers.map((p) => ({
        x: p.x,
        y: p.y,
        collected: p.collected,
      })),
      cones: game.city.cones
        .filter((c) => c.standing)
        .map((c) => ({ x: c.x, y: c.y })),
      patrols: game.patrols.map((p) => ({
        x: Math.round(p.x * 10) / 10,
        y: Math.round(p.y * 10) / 10,
      })),
      bus: busTile(game.bus),
      depot: { x: game.city.depot.x, y: game.city.depot.y },
      mapInked: inkedPercent(game.map),
      stars: totalStars(logbook),
      maze: {
        cols: game.city.cols,
        rows: game.city.rows,
        tiles: game.city.tiles.slice(),
      },
    };
  },
};

startRoute(1);

let lastStamp = performance.now();
function frame(stamp) {
  const dt = Math.min(0.05, (stamp - lastStamp) / 1000);
  lastStamp = stamp;
  update(dt);
  drawGame(ctx, view());
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
