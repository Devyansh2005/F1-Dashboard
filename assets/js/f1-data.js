/*
 * Pit Wall data layer.
 *
 * Every page gets its data through window.F1 so that:
 *  - requests to the Jolpica (Ergast) API are queued and spaced out, staying
 *    well inside its rate limit (a few requests per second, a few hundred per hour);
 *  - responses are cached in localStorage, so a reload paints instantly from
 *    cache and only goes to the network once the cached copy is older than its TTL;
 *  - a failed request falls back to the last cached copy instead of blanking a section.
 *
 * Plain script (no modules) so the site still works when index.html is opened from disk.
 */
(function () {
  'use strict';

  const API = 'https://api.jolpi.ca/ergast/f1/';
  const NEWS_URL = 'https://api.rss2json.com/v1/api.json?rss_url=' +
    encodeURIComponent('https://www.motorsport.com/rss/f1/news/');
  const CACHE_PREFIX = 'pitwall:v2:';
  const PAGE_LIMIT = 100; // Jolpica's maximum page size

  const MIN = 60 * 1000;
  const HOUR = 60 * MIN;
  const DAY = 24 * HOUR;

  // TTLs. "live" data (standings, latest results) gets a short TTL during a
  // race weekend and a longer one otherwise; see F1.setRaceWeekend().
  const TTL = {
    schedule: 6 * HOUR,
    liveWeekend: 3 * MIN,
    liveQuiet: 20 * MIN,
    news: 15 * MIN,
    history: 7 * DAY,
  };
  let raceWeekend = false;
  const liveTTL = () => (raceWeekend ? TTL.liveWeekend : TTL.liveQuiet);

  /* ---------- request queue: at most 2 in flight, 250 ms apart ---------- */
  const queue = [];
  let active = 0;
  let lastStart = 0;
  const MAX_ACTIVE = 2;
  const GAP_MS = 250;

  function pump() {
    if (active >= MAX_ACTIVE || queue.length === 0) return;
    const wait = Math.max(0, lastStart + GAP_MS - Date.now());
    if (wait > 0) { setTimeout(pump, wait); return; }
    const job = queue.shift();
    active++;
    lastStart = Date.now();
    job.run().then(job.resolve, job.reject).finally(() => { active--; pump(); });
    pump();
  }
  function enqueue(run) {
    return new Promise((resolve, reject) => { queue.push({ run, resolve, reject }); pump(); });
  }

  async function fetchJSON(url, timeoutMs = 12000) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetch(url, { signal: ctrl.signal });
      if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
      return await res.json();
    } finally {
      clearTimeout(timer);
    }
  }

  /* ---------- localStorage cache ---------- */
  function readCache(key) {
    try { return JSON.parse(localStorage.getItem(CACHE_PREFIX + key)); } catch { return null; }
  }
  function writeCache(key, data) {
    const value = JSON.stringify({ t: Date.now(), data });
    try {
      localStorage.setItem(CACHE_PREFIX + key, value);
    } catch {
      // Storage full: drop our older entries (and any old-version keys) and retry once.
      Object.keys(localStorage)
        .filter((k) => k.startsWith('pitwall:'))
        .forEach((k) => localStorage.removeItem(k));
      try { localStorage.setItem(CACHE_PREFIX + key, value); } catch { /* give up quietly */ }
    }
  }

  // Track when we last got fresh data from the network, for the "updated x ago" label.
  let lastNetworkUpdate = 0;
  const inflight = new Map();

  /**
   * Cached GET. Returns cached data while it is younger than ttl; otherwise
   * fetches, caches and returns fresh data. On network failure returns the
   * stale cached copy if there is one.
   */
  async function cached(key, url, ttl, { force = false } = {}) {
    const hit = readCache(key);
    if (hit && !force && Date.now() - hit.t < ttl) {
      lastNetworkUpdate = Math.max(lastNetworkUpdate, hit.t); // age of the data on screen
      return hit.data;
    }
    if (inflight.has(key)) return inflight.get(key);
    const p = enqueue(() => fetchJSON(url))
      .then((data) => { writeCache(key, data); lastNetworkUpdate = Date.now(); return data; })
      .catch((err) => {
        if (hit) { console.warn('[Pit Wall] using cached copy:', err.message); return hit.data; }
        throw err;
      })
      .finally(() => inflight.delete(key));
    inflight.set(key, p);
    return p;
  }

  const api = (path, ttl, opts) => cached(path, API + path, ttl, opts);

  /**
   * Fetch every page of a paginated Ergast endpoint and merge the races.
   * A race can be split across two pages, so results are merged by round.
   */
  async function apiAll(path, listKey, ttl, opts) {
    const hit = readCache('all:' + path);
    if (hit && !(opts && opts.force) && Date.now() - hit.t < ttl) return hit.data;
    try {
      const sep = path.includes('?') ? '&' : '?';
      const first = await api(`${path}${sep}limit=${PAGE_LIMIT}&offset=0`, 0, { force: true });
      const total = +first.MRData.total;
      const pages = [first];
      for (let offset = PAGE_LIMIT; offset < total; offset += PAGE_LIMIT) {
        pages.push(await api(`${path}${sep}limit=${PAGE_LIMIT}&offset=${offset}`, 0, { force: true }));
      }
      const byRound = new Map();
      pages.forEach((page) => page.MRData.RaceTable.Races.forEach((race) => {
        const existing = byRound.get(race.round);
        if (existing) existing[listKey].push(...race[listKey]);
        else byRound.set(race.round, { ...race, [listKey]: [...race[listKey]] });
      }));
      const races = [...byRound.values()].sort((a, b) => a.round - b.round);
      writeCache('all:' + path, races);
      // Drop the per-page copies; the merged list is what we keep.
      pages.forEach((_, i) => localStorage.removeItem(`${CACHE_PREFIX}${path}${sep}limit=${PAGE_LIMIT}&offset=${i * PAGE_LIMIT}`));
      return races;
    } catch (err) {
      if (hit) return hit.data;
      throw err;
    }
  }

  const races = (d) => d.MRData.RaceTable.Races;
  const standingsList = (d) => d.MRData.StandingsTable.StandingsLists[0] || null;

  /* ---------- public API ---------- */
  const F1 = {
    TTL,
    get lastNetworkUpdate() { return lastNetworkUpdate; },

    /** Shorten live TTLs while a race weekend is under way. */
    setRaceWeekend(on) { raceWeekend = !!on; },
    isRaceWeekend: () => raceWeekend,

    async schedule(season = 'current', opts) {
      return races(await api(`${season}.json`, TTL.schedule, opts));
    },

    async driverStandings(season = 'current', opts) {
      const list = standingsList(await api(`${season}/driverStandings.json`, liveTTL(), opts));
      return list ? { round: +list.round, season: list.season, rows: list.DriverStandings } : { round: 0, rows: [] };
    },

    async constructorStandings(season = 'current', opts) {
      const list = standingsList(await api(`${season}/constructorStandings.json`, liveTTL(), opts));
      return list ? { round: +list.round, season: list.season, rows: list.ConstructorStandings } : { round: 0, rows: [] };
    },

    /** Map of round -> winning Result for the season. */
    async winners(season = 'current', opts) {
      const data = await api(`${season}/results/1.json?limit=${PAGE_LIMIT}`, liveTTL(), opts);
      const map = {};
      races(data).forEach((r) => { if (r.Results && r.Results[0]) map[r.round] = r.Results[0]; });
      return map;
    },

    async lastResults(opts) {
      return races(await api('current/last/results.json', liveTTL(), opts))[0] || null;
    },

    /** Race, qualifying or sprint classification for one round. */
    async session(season, round, kind, { completedLongAgo = false, ...opts } = {}) {
      const file = { race: 'results', qualifying: 'qualifying', sprint: 'sprint' }[kind];
      const ttl = completedLongAgo ? TTL.history : liveTTL();
      return races(await api(`${season}/${round}/${file}.json`, ttl, opts))[0] || null;
    },

    /** Every race result of a season (several pages). */
    seasonResults(season = 'current', opts) {
      return apiAll(`${season}/results.json`, 'Results', liveTTL(), opts);
    },
    seasonSprints(season = 'current', opts) {
      return apiAll(`${season}/sprint.json`, 'SprintResults', liveTTL(), opts);
    },

    async previousWinnerAt(season, circuitId) {
      const r = races(await api(`${season}/circuits/${circuitId}/results/1.json`, TTL.history))[0];
      return r && r.Results ? r.Results[0] : null;
    },

    /** One driver's results for a season, plus career wins/podiums counts. */
    async driverSeason(driverId, season = 'current') {
      return races(await api(`${season}/drivers/${driverId}/results.json?limit=${PAGE_LIMIT}`, liveTTL()));
    },
    async driverCareerCount(driverId, position) {
      const d = await api(`drivers/${driverId}/results/${position}.json?limit=1`, 12 * HOUR);
      return +d.MRData.total;
    },

    async news(opts) {
      const data = await cached('news', NEWS_URL, TTL.news, opts);
      return Array.isArray(data && data.items) ? data.items : [];
    },

    /**
     * Run `fn` now and keep re-running it: every 3 minutes during a race
     * weekend, every 20 minutes otherwise, and whenever the tab becomes
     * visible again. `fn` receives { force } – true on scheduled refreshes so
     * stale live data is re-fetched. Returns a function that triggers a refresh.
     */
    autoRefresh(fn) {
      let timer = null;
      let running = false;
      const run = async (force) => {
        if (running) return;
        running = true;
        try { await fn({ force }); } catch (e) { console.error('[Pit Wall] refresh failed', e); }
        finally {
          running = false;
          clearTimeout(timer);
          // A few seconds past the TTL so the cached copy has expired by then.
          timer = setTimeout(() => run(false), liveTTL() + 5000);
        }
      };
      document.addEventListener('visibilitychange', () => {
        if (document.visibilityState === 'visible') run(false);
      });
      window.addEventListener('online', () => run(false));
      run(false);
      return () => run(true);
    },
  };

  window.F1 = F1;
})();
