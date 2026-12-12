// missions.js — the eight numbered city routes of HONK ROUTE.
//
// One job: the route table. Every route is a bigger street maze than the
// last, with more passengers waiting at stops, more orange cone barriers
// to honk away, and more patrol cars cruising the blocks. Each route
// names its twist so the player knows why this maze is harder than the
// one before it, and carries a par time and par step count that the
// finish screen scores the run against for up to three stars.
//
// The seed is fixed per route, so Route 3 is the same streets every
// morning shift: a route you can learn, then beat.

export const ROUTES = [
  {
    id: 1,
    name: 'First Shift',
    twist: 'Learn the horn: Space scatters cones',
    cols: 17,
    rows: 11,
    passengers: 1,
    cones: 4,
    patrols: 0,
    fuel: 100,
    parTime: 24,
    parSteps: 62,
    seed: 1507,
  },
  {
    id: 2,
    name: 'Cone Alley',
    twist: 'Cone walls guard the short streets',
    cols: 19,
    rows: 13,
    passengers: 2,
    cones: 8,
    patrols: 0,
    fuel: 100,
    parTime: 37,
    parSteps: 95,
    seed: 3924,
  },
  {
    id: 3,
    name: 'Patrol Hour',
    twist: 'A patrol car cruises the blocks',
    cols: 21,
    rows: 13,
    passengers: 2,
    cones: 8,
    patrols: 1,
    fuel: 100,
    parTime: 44,
    parSteps: 115,
    seed: 22299,
  },
  {
    id: 4,
    name: 'Low Tank',
    twist: 'Short fuel: every honk is a decision',
    cols: 21,
    rows: 15,
    passengers: 3,
    cones: 9,
    patrols: 1,
    fuel: 76,
    parTime: 55,
    parSteps: 143,
    seed: 6845,
  },
  {
    id: 5,
    name: 'Rush Stops',
    twist: 'Three stops, two patrols, no slack',
    cols: 23,
    rows: 15,
    passengers: 3,
    cones: 11,
    patrols: 2,
    fuel: 100,
    parTime: 62,
    parSteps: 160,
    seed: 11995,
  },
  {
    id: 6,
    name: 'Detour District',
    twist: 'Dead ends everywhere; the map is your friend',
    cols: 25,
    rows: 15,
    passengers: 3,
    cones: 13,
    patrols: 2,
    fuel: 100,
    parTime: 68,
    parSteps: 176,
    seed: 11895,
  },
  {
    id: 7,
    name: 'Gridlock',
    twist: 'Cone chokepoints on every shortcut',
    cols: 27,
    rows: 17,
    passengers: 4,
    cones: 16,
    patrols: 2,
    fuel: 100,
    parTime: 78,
    parSteps: 202,
    seed: 10278,
  },
  {
    id: 8,
    name: 'The Grand Depot',
    twist: 'Every passenger, every patrol, one gate',
    cols: 29,
    rows: 17,
    passengers: 4,
    cones: 18,
    patrols: 3,
    fuel: 100,
    parTime: 88,
    parSteps: 230,
    seed: 39470,
  },
];

export const ROUTE_COUNT = ROUTES.length;

// Fuel economics, in one place so the HUD, the horn and the patrols all
// charge the same prices. A wrong turn costs fuel twice: the tiles you
// drove and the seconds you burned doing it.
export const FUEL = {
  perTile: 0.45, // driving one street tile
  perSecond: 0.25, // idling with the engine on
  honk: 6, // one blast of the horn
  patrolHit: 10, // a patrol car bumps your tank
  passengerFare: 6, // a picked-up passenger pays in fuel credit
};

export function routeById(id) {
  const clamped = Math.max(1, Math.min(ROUTE_COUNT, id | 0));
  return ROUTES[clamped - 1];
}

// Stars for a finished run: one for reaching the depot at all, one for
// beating par time, one for beating par steps.
export function starsFor(route, timeSeconds, steps) {
  let stars = 1;
  if (timeSeconds <= route.parTime) stars += 1;
  if (steps <= route.parSteps) stars += 1;
  return stars;
}

export function formatTime(seconds) {
  const whole = Math.max(0, Math.floor(seconds));
  const minutes = Math.floor(whole / 60);
  const rest = whole % 60;
  return minutes + ':' + String(rest).padStart(2, '0');
}
