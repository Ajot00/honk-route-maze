// save.js — the driver's logbook between shifts.
//
// One job: remember which routes are unlocked and the best stars,
// time and steps on each, in localStorage when the browser allows it
// and in memory when it does not. Finishing a route unlocks the next;
// the route board reads this to draw its stars and padlocks.

const STORAGE_KEY = 'honk-route-logbook-v1';

function blankLogbook() {
  return { unlocked: 1, results: {} };
}

export function loadLogbook() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return blankLogbook();
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object') return blankLogbook();
    return {
      unlocked: Math.max(1, Math.min(8, parsed.unlocked | 0 || 1)),
      results: parsed.results && typeof parsed.results === 'object'
        ? parsed.results
        : {},
    };
  } catch (err) {
    return blankLogbook();
  }
}

export function storeLogbook(logbook) {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(logbook));
  } catch (err) {
    // Private mode or a full store: the shift still counts in memory.
  }
}

// Record a finished route. Returns true when this run set a new best.
export function recordFinish(logbook, routeId, stars, timeSeconds, steps) {
  const previous = logbook.results[routeId];
  const entry = {
    stars,
    time: Math.round(timeSeconds * 10) / 10,
    steps,
  };
  let improved = false;
  if (!previous) {
    logbook.results[routeId] = entry;
    improved = true;
  } else {
    if (stars > previous.stars) improved = true;
    if (entry.time < previous.time) improved = true;
    logbook.results[routeId] = {
      stars: Math.max(previous.stars, stars),
      time: Math.min(previous.time, entry.time),
      steps: Math.min(previous.steps, steps),
    };
  }
  if (routeId >= logbook.unlocked && routeId < 8) {
    logbook.unlocked = routeId + 1;
  }
  storeLogbook(logbook);
  return improved;
}

export function totalStars(logbook) {
  let total = 0;
  for (const id of Object.keys(logbook.results)) {
    total += logbook.results[id].stars || 0;
  }
  return total;
}

export function routeUnlocked(logbook, routeId) {
  return routeId <= logbook.unlocked;
}
