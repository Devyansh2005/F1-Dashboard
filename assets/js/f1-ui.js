/*
 * Shared helpers for every Pit Wall page: team colours, flags, date
 * formatting, race-weekend logic, favourites and the site navigation.
 */
(function () {
  'use strict';

  /* ---------- teams (keyed by Ergast constructorId) ---------- */
  const TEAMS = {
    mercedes:     { name: 'Mercedes',      color: 'var(--mercedes)',    hex: '#27F4D2', dark: true },
    ferrari:      { name: 'Ferrari',       color: 'var(--ferrari)',     hex: '#E8002D' },
    mclaren:      { name: 'McLaren',       color: 'var(--mclaren)',     hex: '#FF8000', dark: true },
    red_bull:     { name: 'Red Bull',      color: 'var(--redbull)',     hex: '#3671C6' },
    rb:           { name: 'Racing Bulls',  color: 'var(--racingbulls)', hex: '#6692FF' },
    williams:     { name: 'Williams',      color: 'var(--williams)',    hex: '#64C4FF', dark: true },
    haas:         { name: 'Haas',          color: 'var(--haas)',        hex: '#B6BABD', dark: true },
    alpine:       { name: 'Alpine',        color: 'var(--alpine)',      hex: '#0093CC' },
    aston_martin: { name: 'Aston Martin',  color: 'var(--aston)',       hex: '#229971' },
    audi:         { name: 'Audi',          color: 'var(--audi)',        hex: '#00877C' },
    sauber:       { name: 'Sauber',        color: '#00e701',            hex: '#00e701', dark: true },
    cadillac:     { name: 'Cadillac',      color: 'var(--cadillac)',    hex: '#8A9099', dark: true },
  };
  const team = (id) => TEAMS[id] || { name: id || '—', color: 'var(--ink-3)', hex: '#8a8172' };

  /* ---------- flags ---------- */
  const COUNTRY_ISO = {
    Australia: 'AU', China: 'CN', Japan: 'JP', USA: 'US', 'United States': 'US', Canada: 'CA',
    Monaco: 'MC', Spain: 'ES', Austria: 'AT', UK: 'GB', 'United Kingdom': 'GB', Belgium: 'BE',
    Hungary: 'HU', Netherlands: 'NL', Italy: 'IT', Azerbaijan: 'AZ', Singapore: 'SG', Mexico: 'MX',
    Brazil: 'BR', Qatar: 'QA', UAE: 'AE', 'United Arab Emirates': 'AE', Bahrain: 'BH',
    'Saudi Arabia': 'SA', Malaysia: 'MY', Portugal: 'PT', France: 'FR', Germany: 'DE',
    Turkey: 'TR', Russia: 'RU', 'South Africa': 'ZA', Argentina: 'AR', Korea: 'KR', India: 'IN',
    Vietnam: 'VN', Thailand: 'TH', Finland: 'FI', Switzerland: 'CH', Denmark: 'DK', Sweden: 'SE',
    'New Zealand': 'NZ', Poland: 'PL', Ireland: 'IE',
  };
  const NATIONALITY_COUNTRY = {
    Italian: 'Italy', Dutch: 'Netherlands', British: 'UK', Monegasque: 'Monaco', Australian: 'Australia',
    French: 'France', 'New Zealander': 'New Zealand', Argentine: 'Argentina', Argentinian: 'Argentina',
    Brazilian: 'Brazil', German: 'Germany', Spanish: 'Spain', Thai: 'Thailand', Japanese: 'Japan',
    Canadian: 'Canada', Finnish: 'Finland', Mexican: 'Mexico', American: 'USA', Danish: 'Denmark',
    Chinese: 'China', Swiss: 'Switzerland', Austrian: 'Austria', Belgian: 'Belgium', Swedish: 'Sweden',
    Polish: 'Poland', Irish: 'Ireland', Russian: 'Russia',
  };
  const isoFlag = (iso) => iso ? String.fromCodePoint(...[...iso].map((c) => 0x1f1a5 + c.charCodeAt(0))) : '🏁';
  const flag = (country) => isoFlag(COUNTRY_ISO[country]);
  const natFlag = (nationality) => flag(NATIONALITY_COUNTRY[nationality]);
  // Windows doesn't draw flag emoji (you get "IT"), so pages use small images.
  const flagImgISO = (iso, label) => iso
    ? `<img class="flag-img" src="https://flagcdn.com/w80/${iso.toLowerCase()}.png" alt="${label || iso}" title="${label || iso}" width="40" height="30" loading="lazy" decoding="async">`
    : '';
  const flagImg = (country) => flagImgISO(COUNTRY_ISO[country], country);
  const natFlagImg = (nationality) => flagImgISO(COUNTRY_ISO[NATIONALITY_COUNTRY[nationality]], nationality);
  const natCode = (nationality) => {
    const iso = COUNTRY_ISO[NATIONALITY_COUNTRY[nationality]];
    const three = { GB: 'GBR', NL: 'NED', MC: 'MON', DE: 'GER', ES: 'ESP', IT: 'ITA', FR: 'FRA', AU: 'AUS',
      NZ: 'NZL', AR: 'ARG', BR: 'BRA', TH: 'THA', JP: 'JPN', CA: 'CAN', FI: 'FIN', MX: 'MEX', US: 'USA',
      DK: 'DEN', CN: 'CHN', CH: 'SUI', AT: 'AUT', BE: 'BEL', SE: 'SWE', PL: 'POL', IE: 'IRL' };
    return three[iso] || (nationality || '').slice(0, 3).toUpperCase();
  };

  /* ---------- dates & race weekends ---------- */
  const at = (s) => (s && s.date ? new Date(`${s.date}T${s.time || '12:00:00Z'}`) : null);
  const raceStart = (race) => at(race);
  const RACE_DURATION_MS = 3 * 60 * 60 * 1000; // generous: race + podium

  const SESSION_KEYS = [
    ['FirstPractice', 'Practice 1'],
    ['SecondPractice', 'Practice 2'],
    ['ThirdPractice', 'Practice 3'],
    ['SprintQualifying', 'Sprint Qualifying'],
    ['SprintShootout', 'Sprint Shootout'],
    ['Sprint', 'Sprint'],
    ['Qualifying', 'Qualifying'],
  ];
  /** All sessions of a weekend, in order, as { key, name, start }. */
  function sessions(race) {
    const list = SESSION_KEYS.filter(([k]) => race[k]).map(([k, name]) => ({ key: k, name, start: at(race[k]) }));
    list.push({ key: 'Race', name: 'Grand Prix', start: raceStart(race) });
    return list.sort((a, b) => a.start - b.start);
  }
  const weekendStart = (race) => sessions(race)[0].start;
  const isSprintWeekend = (race) => !!race.Sprint;

  /**
   * Where the season stands at `now`:
   *  { state: 'upcoming' | 'weekend' | 'racing' | 'complete', race, index }
   * 'weekend' = first session has started, race not yet; 'racing' = race under way.
   */
  function seasonState(races, now = new Date()) {
    for (let i = 0; i < races.length; i++) {
      const race = races[i];
      const start = raceStart(race);
      if (+start + RACE_DURATION_MS < +now) continue;
      if (now >= start) return { state: 'racing', race, index: i };
      if (now >= weekendStart(race)) return { state: 'weekend', race, index: i };
      return { state: 'upcoming', race, index: i };
    }
    return { state: 'complete', race: races[races.length - 1] || null, index: races.length - 1 };
  }
  /** Race weekend = from 12 h before first session until the race has finished. */
  function inRaceWeekend(races, now = new Date()) {
    return races.some((r) => now >= +weekendStart(r) - 12 * 3600e3 && now <= +raceStart(r) + RACE_DURATION_MS);
  }

  const fmt = {
    day: (d) => d.toLocaleDateString(undefined, { month: 'short', day: '2-digit' }),
    dayLong: (d) => d.toLocaleDateString(undefined, { weekday: 'short', day: 'numeric', month: 'short' }),
    time: (d) => d.toLocaleTimeString(undefined, { hour: '2-digit', minute: '2-digit' }),
    range(race) {
      const a = weekendStart(race); const b = raceStart(race);
      const sameMonth = a.getMonth() === b.getMonth();
      const m = (d) => d.toLocaleDateString(undefined, { month: 'short' });
      return sameMonth
        ? `${m(a)} ${String(a.getDate()).padStart(2, '0')}–${String(b.getDate()).padStart(2, '0')}`
        : `${m(a)} ${String(a.getDate()).padStart(2, '0')}–${m(b)} ${b.getDate()}`;
    },
    ago(ts) {
      if (!ts) return 'never';
      const s = Math.round((Date.now() - ts) / 1000);
      if (s < 45) return 'just now';
      const m = Math.round(s / 60);
      if (m < 60) return `${m} min ago`;
      const h = Math.round(m / 60);
      return h < 24 ? `${h} h ago` : `${Math.round(h / 24)} d ago`;
    },
    shortName: (d) => `${d.givenName.charAt(0)}. ${d.familyName}`,
    pts: (p) => (Number.isInteger(+p) ? String(+p) : (+p).toFixed(1)),
    tz: () => Intl.DateTimeFormat().resolvedOptions().timeZone,
  };

  /** "Azerbaijan Grand Prix" -> "Azerbaijan <em>Grand Prix</em>" (escaped). */
  function raceTitleHTML(name) {
    const i = name.indexOf('Grand Prix');
    if (i <= 0) return esc(name);
    return `${esc(name.slice(0, i).trim())} <em>${esc(name.slice(i))}</em>`;
  }

  /* ---------- DOM helpers ---------- */
  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }
  const $ = (sel, root = document) => root.querySelector(sel);
  const $$ = (sel, root = document) => [...root.querySelectorAll(sel)];
  const setText = (sel, text) => { const el = typeof sel === 'string' ? $(sel) : sel; if (el) el.textContent = text; };

  /* ---------- favourites (stored per browser) ---------- */
  const FAV_KEY = 'pitwall:favourites';
  const DEFAULT_FAVS = { driver: 'hamilton', team: 'ferrari' };
  const favourites = {
    get() {
      try { return { ...DEFAULT_FAVS, ...JSON.parse(localStorage.getItem(FAV_KEY)) }; } catch { return { ...DEFAULT_FAVS }; }
    },
    set(patch) {
      const next = { ...favourites.get(), ...patch };
      localStorage.setItem(FAV_KEY, JSON.stringify(next));
      window.dispatchEvent(new CustomEvent('pitwall:favourites', { detail: next }));
      return next;
    },
  };

  /* ---------- site navigation ---------- */
  const NAV = [
    ['index.html', 'Dashboard'],
    ['standings.html', 'Standings'],
    ['calendar.html', 'Calendar'],
    ['results.html', 'Results'],
    ['drivers.html', 'Drivers'],
  ];
  function renderNav() {
    const host = document.getElementById('site-nav');
    if (!host) return;
    const here = (location.pathname.split('/').pop() || 'index.html').replace(/\.html$/, '') || 'index';
    host.className = 'site-nav';
    host.setAttribute('aria-label', 'Main');
    host.innerHTML = `
      <a class="site-nav-brand" href="index.html">The <em>Pit Wall</em></a>
      <div class="site-nav-links">
        ${NAV.map(([href, label]) => {
          const active = href.replace(/\.html$/, '') === here;
          return `<a href="${href}"${active ? ' aria-current="page"' : ''}>${label}</a>`;
        }).join('')}
      </div>
      <span class="site-nav-status" id="site-nav-status" aria-live="polite"></span>`;
  }
  /** Small "Live · updated 2 min ago" label in the nav. */
  function setStatus(text, state = 'ok') {
    const el = document.getElementById('site-nav-status');
    if (!el) return;
    el.textContent = text;
    el.dataset.state = state;
  }
  let statusClock = null;
  function startStatusClock() {
    const tick = () => {
      const t = window.F1 && window.F1.lastNetworkUpdate;
      if (!t) return;
      const live = window.F1.isRaceWeekend();
      setStatus(`${live ? 'Race weekend · ' : ''}Updated ${fmt.ago(t)}`, 'ok');
    };
    tick();
    if (!statusClock) statusClock = setInterval(tick, 30 * 1000);
  }

  document.addEventListener('DOMContentLoaded', renderNav);

  /* ---------- calendar export (.ics) ---------- */
  const icsDate = (d) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');
  const icsText = (s) => String(s).replace(/\\/g, '\\\\').replace(/[,;]/g, (c) => '\\' + c).replace(/\n/g, '\\n');
  const SESSION_MINUTES = { 'Grand Prix': 120, Sprint: 60, Qualifying: 60, 'Sprint Qualifying': 45, 'Sprint Shootout': 45 };
  /** Calendar events for the given races' sessions (all sessions, or races only). */
  function raceEvents(races, { racesOnly = false } = {}) {
    const events = [];
    races.forEach((race) => {
      const loc = `${race.Circuit.circuitName}, ${race.Circuit.Location.locality}, ${race.Circuit.Location.country}`;
      sessions(race)
        .filter((s) => !racesOnly || s.key === 'Race')
        .forEach((s) => events.push({
          uid: `${race.season}-${race.round}-${s.key}@pitwall`,
          title: s.key === 'Race' ? `🏁 ${race.raceName}` : `${race.raceName} · ${s.name}`,
          start: s.start,
          minutes: SESSION_MINUTES[s.name] || 60,
          location: loc,
        }));
    });
    return events;
  }
  function downloadICS(events, filename) {
    const now = icsDate(new Date());
    const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//The Pit Wall//F1//EN', 'CALSCALE:GREGORIAN'];
    events.forEach((e) => {
      lines.push('BEGIN:VEVENT', `UID:${e.uid}`, `DTSTAMP:${now}`, `DTSTART:${icsDate(e.start)}`,
        `DTEND:${icsDate(new Date(+e.start + e.minutes * 60000))}`, `SUMMARY:${icsText(e.title)}`,
        `LOCATION:${icsText(e.location)}`, 'END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    const url = URL.createObjectURL(new Blob([lines.join('\r\n')], { type: 'text/calendar' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: filename });
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  /** Plain text from an HTML snippet (e.g. an RSS description), without running it. */
  function htmlToText(html) {
    return new DOMParser().parseFromString(String(html || ''), 'text/html').body.textContent.replace(/\s+/g, ' ').trim();
  }

  /** Query-string helper. */
  const params = () => new URLSearchParams(location.search);

  window.PW = {
    TEAMS, team, flag, natFlag, flagImg, natFlagImg, natCode, sessions, weekendStart, raceStart, isSprintWeekend,
    seasonState, inRaceWeekend, fmt, raceTitleHTML, esc, $, $$, setText, favourites,
    setStatus, startStatusClock, RACE_DURATION_MS, raceEvents, downloadICS, htmlToText, params,
  };
})();
