/*
 * Dashboard: every section is rendered from live data (Jolpica F1 API +
 * Motorsport.com RSS), so nothing on this page needs editing after a race.
 * F1.autoRefresh re-runs refresh() every few minutes (faster on race weekends)
 * and whenever the tab comes back into view.
 */
(function () {
  'use strict';

  const { esc, $, setText, fmt, team } = PW;
  const T0 = performance.now();
  // Entrance animations were choreographed against page load; once data
  // arrives late, shorten the remaining delay instead of waiting it out.
  const delay = (base) => Math.max(0, base - (performance.now() - T0) / 1000).toFixed(2);

  const state = {
    races: [], season: null, status: null, drivers: null, cons: null, winners: {}, last: null,
    news: [], prevWinner: null, nextSeason: [], cdTarget: null, firstRender: new Set(),
  };
  let refreshNow = () => {};

  /* ------------------------------------------------------------ header */
  function renderGreeting() {
    const now = new Date();
    const h = now.getHours();
    setText('#greeting', `${h < 5 ? 'Late night' : h < 12 ? 'Good morning' : h < 17 ? 'Good afternoon' : 'Good evening'}, Devyansh`);
    setText('#dateline', now.toLocaleDateString(undefined, { weekday: 'short', day: '2-digit', month: 'short', year: 'numeric' }).toUpperCase().replace(/,/g, ' ·'));
  }

  /* ------------------------------------------------------------ hero */
  function heroRaceList() {
    // Season over and next year's calendar published? Count down to that instead.
    if (state.status.state === 'complete' && state.nextSeason.length) {
      return { races: state.nextSeason, status: PW.seasonState(state.nextSeason), opener: true };
    }
    return { races: state.races, status: state.status, opener: false };
  }

  function renderHero() {
    const { races, status, opener } = heroRaceList();
    const now = new Date();
    if (status.state === 'complete') return renderChampionHero();

    const race = status.race;
    const c = race.Circuit;
    const label = opener ? 'Season Opener' : { upcoming: 'Up Next', weekend: 'This Weekend', racing: 'Race Live' }[status.state];
    setText('#raceRound', `◆ Round ${race.round} · ${label}`);
    $('#raceFlag').innerHTML = PW.flagImg(c.Location.country);
    $('#raceName').innerHTML = PW.raceTitleHTML(race.raceName);
    $('#raceCircuit').innerHTML = `<strong>${esc(c.circuitName)}</strong> · ${esc(c.Location.locality)}`;
    setText('#raceSub', `Round ${race.round} of ${races.length} · ${c.Location.country}${PW.isSprintWeekend(race) ? ' · Sprint weekend' : ''}`);

    const prev = state.prevWinner;
    $('#raceStats').innerHTML = [
      ['Dates', fmt.range(race)],
      [`Winner ${+race.season - 1}`, prev ? fmt.shortName(prev.Driver) : '—'],
      ['Your time', fmt.tz().split('/').pop().replace(/_/g, ' ')],
    ].map(([k, v]) => `<div class="race-stat"><div class="race-stat-label">${esc(k)}</div><div class="race-stat-val">${esc(v)}</div></div>`).join('');

    const sessions = PW.sessions(race);
    const nextSession = sessions.find((s) => s.start > now);
    $('#raceSessions').innerHTML = sessions.map((s) => {
      const done = +s.start + (s.key === 'Race' ? PW.RACE_DURATION_MS : 3600e3) < +now;
      const live = !done && s.start <= now;
      const cls = done ? 'done' : live ? 'live' : s === nextSession ? 'next' : '';
      return `<li class="${cls}"><span class="s-name">${esc(s.name)}</span><span class="s-when">${esc(fmt.dayLong(s.start))} · ${esc(fmt.time(s.start))}</span>${live ? '<span class="s-tag">Live</span>' : ''}</li>`;
    }).join('');

    if (status.state === 'racing') {
      setText('#cdLabel', 'Race Under Way');
      state.cdTarget = null;
    } else if (nextSession && nextSession.key !== 'Race' && status.state === 'weekend') {
      setText('#cdLabel', `${nextSession.name} In`);
      state.cdTarget = +nextSession.start;
    } else {
      setText('#cdLabel', 'Lights Out In');
      state.cdTarget = +PW.raceStart(race);
    }
    const start = PW.raceStart(race);
    $('#cdFoot').innerHTML = `<span>Lights out ${esc(fmt.dayLong(start))} · ${esc(fmt.time(start))} your time</span>
      <button type="button" class="cd-ics" id="icsWeekend">＋ Add weekend to calendar</button>`;
    $('#icsWeekend').onclick = () => PW.downloadICS(PW.raceEvents([race]), `${race.season}-${c.circuitId}.ics`);
    tick();
  }

  function renderChampionHero() {
    const champ = state.drivers && state.drivers.rows[0];
    const conChamp = state.cons && state.cons.rows[0];
    setText('#raceRound', `◆ ${state.season} Season Complete`);
    $('#raceFlag').innerHTML = champ ? PW.natFlagImg(champ.Driver.nationality) : '🏆';
    $('#raceName').innerHTML = champ
      ? `${esc(champ.Driver.givenName)} <em>${esc(champ.Driver.familyName)}</em>`
      : 'Season <em>Complete</em>';
    $('#raceCircuit').innerHTML = champ
      ? `<strong>${esc(state.season)} World Champion</strong> · ${esc(champ.Constructors[0].name)}`
      : '&nbsp;';
    setText('#raceSub', champ ? `${fmt.pts(champ.points)} points · ${champ.wins} wins · ${state.races.length} rounds` : '');
    const runnerUp = state.drivers && state.drivers.rows[1];
    $('#raceStats').innerHTML = [
      ['Constructors', conChamp ? conChamp.Constructor.name : '—'],
      ['Margin', champ && runnerUp ? `+${fmt.pts(champ.points - runnerUp.points)} pts` : '—'],
      ['Runner-up', runnerUp ? fmt.shortName(runnerUp.Driver) : '—'],
    ].map(([k, v]) => `<div class="race-stat"><div class="race-stat-label">${esc(k)}</div><div class="race-stat-val">${esc(v)}</div></div>`).join('');
    $('#raceSessions').innerHTML = '';
    setText('#cdLabel', 'Next Season');
    state.cdTarget = null;
    $('#cdFoot').innerHTML = `<span>The ${+state.season + 1} calendar isn't published in the data feed yet. This page will pick it up automatically.</span>`;
    tick();
  }

  /* ------------------------------------------------------------ countdown */
  let zeroRefreshDone = false;
  function tick() {
    const ids = ['cd-d', 'cd-h', 'cd-m', 'cd-s'];
    if (!state.cdTarget) { ids.forEach((id) => setText('#' + id, '--')); return; }
    const diff = state.cdTarget - Date.now();
    if (diff <= 0) {
      ids.forEach((id) => setText('#' + id, '00'));
      // A session just started: re-evaluate the weekend state once.
      if (!zeroRefreshDone) { zeroRefreshDone = true; setTimeout(refreshNow, 2000); }
      return;
    }
    zeroRefreshDone = false;
    const pad = (n) => String(n).padStart(2, '0');
    setText('#cd-d', pad(Math.floor(diff / 864e5)));
    setText('#cd-h', pad(Math.floor((diff % 864e5) / 36e5)));
    setText('#cd-m', pad(Math.floor((diff % 36e5) / 6e4)));
    setText('#cd-s', pad(Math.floor((diff % 6e4) / 1000)));
  }

  /* ------------------------------------------------------------ calendar */
  function renderCalendar() {
    const { races, winners, status } = state;
    const now = Date.now();
    const done = races.filter((r) => +PW.raceStart(r) + PW.RACE_DURATION_MS < now).length;
    const first = races[0] && PW.weekendStart(races[0]);
    const last = races[races.length - 1] && PW.raceStart(races[races.length - 1]);
    const month = (d) => d.toLocaleDateString(undefined, { month: 'short' });
    setText('#calMeta', races.length ? `${races.length} Rounds · ${month(first)} → ${month(last)} ${state.season} · ${done} done` : '');
    $('#calProgress').style.width = races.length ? `${(done / races.length) * 100}%` : '0%';

    const nextIdx = status.state === 'complete' ? -1 : status.index;
    $('#calStrip').innerHTML = races.map((race, i) => {
      const isDone = +PW.raceStart(race) + PW.RACE_DURATION_MS < now;
      const isNext = i === nextIdx;
      const w = winners[race.round];
      const loc = race.Circuit.Location;
      return `<div class="cal-round${isDone ? ' done' : ''}${isNext ? ' next' : ''}" role="listitem" tabindex="0" data-i="${i}"
          aria-label="Round ${race.round}, ${esc(race.raceName)}, ${esc(fmt.range(race))}${w ? ', won by ' + esc(w.Driver.familyName) : ''}">
        <div class="cal-rnum">R${String(race.round).padStart(2, '0')}${isNext ? ' · NEXT' : ''}${PW.isSprintWeekend(race) ? ' · S' : ''}<span class="cal-status-dot"></span></div>
        <div class="cal-flag-emoji" aria-hidden="true">${PW.flagImg(loc.country)}</div>
        <div class="cal-country">${esc(loc.country)}</div>
        <div class="cal-flag-name">${esc(loc.locality)}</div>
        <div class="cal-date">${esc(fmt.range(race))}</div>
        ${w ? `<div class="cal-winner">${esc(fmt.shortName(w.Driver))}</div>` : ''}
      </div>`;
    }).join('');

    if (!state.firstRender.has('cal')) {
      state.firstRender.add('cal');
      const strip = $('#calStrip');
      strip.addEventListener('click', (e) => {
        const node = e.target.closest('.cal-round');
        if (node) CircuitModal.open(state.races[node.dataset.i]);
      });
      strip.addEventListener('keydown', (e) => {
        const node = e.target.closest('.cal-round');
        if (node && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); CircuitModal.open(state.races[node.dataset.i]); }
      });
      setTimeout(() => {
        const next = $('.cal-round.next', strip) || $('.cal-round:not(.done)', strip);
        if (next) strip.scrollTo({ left: next.offsetLeft - 60, behavior: 'smooth' });
      }, 1200);
    }
  }

  /* ------------------------------------------------------------ standings */
  function animated(key) {
    // Only animate the first time a block appears; refreshes swap content silently.
    const first = !state.firstRender.has(key);
    state.firstRender.add(key);
    return first;
  }

  function driverRow(d, i, leaderPts, favId, anim) {
    const t = team(d.Constructors[0] && d.Constructors[0].constructorId);
    const gap = leaderPts - d.points;
    const isFav = d.Driver.driverId === favId;
    return `<div class="driver-row${i === 0 ? ' leader' : ''}${isFav ? ' fav-driver' : ''}${anim ? '' : ' no-anim'}"
        style="--team-color:${t.color};${anim ? `animation-delay:${delay(2.0 + i * 0.08)}s` : ''}">
      <div class="driver-top">
        <div class="driver-pos">${String(d.position || '–').padStart(2, '0')}</div>
        <div class="driver-info">
          <div class="driver-line"><span class="driver-name">${esc(fmt.shortName(d.Driver))}</span><span class="driver-code" style="background:${t.color};color:${t.dark ? '#000' : '#fff'}">${esc(d.Driver.code || d.Driver.familyName.slice(0, 3).toUpperCase())}</span></div>
          <div class="driver-team">${esc(d.Constructors[0] ? t.name : '—')} · ${esc(PW.natCode(d.Driver.nationality))}${i > 0 ? ` · <span class="gap">−${fmt.pts(gap)}</span>` : ''}</div>
        </div>
        <div class="driver-pts-wrap"><div class="driver-pts">${fmt.pts(d.points)}</div><div class="driver-pts-sub">pts</div></div>
      </div>
      <div class="driver-bar"><div class="driver-bar-fill" style="width:${Math.max(1, (d.points / (leaderPts || 1)) * 100).toFixed(1)}%;${anim ? `animation-delay:${delay(2.4 + i * 0.08)}s` : ''}"></div></div>
    </div>`;
  }

  function renderDrivers() {
    const { rows, round } = state.drivers;
    const fav = PW.favourites.get().driver;
    const anim = animated('drivers');
    if (!rows.length) { $('#driverRows').innerHTML = '<p class="empty-note">Standings appear after the first race.</p>'; return; }
    const leader = +rows[0].points;
    let html = rows.slice(0, 10).map((d, i) => driverRow(d, i, leader, fav, anim)).join('');
    const favIdx = rows.findIndex((d) => d.Driver.driverId === fav);
    if (favIdx >= 10) html += `<div class="row-sep" aria-hidden="true">···</div>` + driverRow(rows[favIdx], favIdx, leader, fav, anim);
    $('#driverRows').innerHTML = html;
    setText('#drvSub', state.status.state === 'complete' ? `Final standings · ${round} rounds` : `Top 10 · After ${round} Round${round === 1 ? '' : 's'}`);
  }

  function renderConstructors() {
    const { rows, round } = state.cons;
    const anim = animated('cons');
    if (!rows.length) { $('#conRows').innerHTML = '<p class="empty-note">Standings appear after the first race.</p>'; return; }
    const leader = +rows[0].points || 1;
    const favTeam = PW.favourites.get().team;
    $('#conRows').innerHTML = rows.map((c, i) => {
      const t = team(c.Constructor.constructorId);
      return `<div class="con-row${c.Constructor.constructorId === favTeam ? ' fav-team' : ''}${anim ? '' : ' no-anim'}" style="--team-color:${t.color};${anim ? `animation-delay:${delay(2.0 + i * 0.08)}s` : ''}">
        <div class="con-top">
          <div class="con-pos">${String(c.position || '–').padStart(2, '0')}</div>
          <div><div class="con-name">${esc(c.Constructor.name)}</div><div class="con-engine">${esc(c.Constructor.nationality)} · ${c.wins} win${c.wins === '1' ? '' : 's'}</div></div>
          <div class="con-pts">${fmt.pts(c.points)}</div>
        </div>
        <div class="con-bar"><div class="con-bar-fill" style="width:${Math.max(0.5, (c.points / leader) * 100).toFixed(1)}%;${anim ? `animation-delay:${delay(2.4 + i * 0.08)}s` : ''}"></div></div>
      </div>`;
    }).join('');
    setText('#conSub', `All ${rows.length} teams · ${state.status.state === 'complete' ? 'Final' : `After Round ${round}`}`);
  }

  /* ------------------------------------------------------------ paddock */
  function renderPodium() {
    const r = state.last;
    if (!r) { $('#podiumList').innerHTML = '<p class="empty-note">No race has been run yet this season.</p>'; return; }
    setText('#podiumHead', `${r.raceName} · ${r.Circuit.circuitName} · Result`);
    $('#podiumMore').href = `results.html?season=${r.season}&round=${r.round}`;
    $('#podiumList').innerHTML = r.Results.slice(0, 3).map((res, i) => `
      <div class="pod-row p${i + 1}">
        <div class="pod-badge">P${i + 1}</div>
        <div>
          <div class="pod-driver-name">${esc(res.Driver.givenName)} ${esc(res.Driver.familyName)}</div>
          <div class="pod-driver-team">${esc(res.Constructor.name)} · #${esc(res.number)}${res.grid ? ` · from P${esc(res.grid)}` : ''}</div>
        </div>
        <div class="pod-time">${esc(res.Time ? res.Time.time : res.status)}</div>
      </div>`).join('');
  }

  function generatedStories() {
    // Used when the news feed is unavailable: headlines built from the data itself.
    const stories = [];
    const r = state.last;
    if (r) {
      const w = r.Results[0];
      stories.push({ kicker: 'Race Report', title: `${w.Driver.givenName} ${w.Driver.familyName} wins the ${r.raceName}`,
        body: `${w.Constructor.name} take the win at ${r.Circuit.circuitName}, ahead of ${r.Results[1].Driver.familyName} and ${r.Results[2].Driver.familyName}.`,
        link: `results.html?season=${r.season}&round=${r.round}` });
    }
    const d = state.drivers && state.drivers.rows;
    if (d && d.length > 1) {
      stories.push({ kicker: 'Championship', title: `${d[0].Driver.familyName} leads ${d[1].Driver.familyName} by ${fmt.pts(d[0].points - d[1].points)} points`,
        body: `After round ${state.drivers.round}, ${d[0].Driver.givenName} ${d[0].Driver.familyName} has ${fmt.pts(d[0].points)} points and ${d[0].wins} wins.`, link: 'standings.html' });
    }
    if (state.status.state !== 'complete') {
      const n = state.status.race;
      stories.push({ kicker: 'Calendar', title: `${n.raceName} up next at ${n.Circuit.circuitName}`,
        body: `Round ${n.round} runs ${fmt.range(n)}. Lights out ${fmt.dayLong(PW.raceStart(n))} at ${fmt.time(PW.raceStart(n))} your time.`, link: 'calendar.html' });
    }
    return stories;
  }

  function renderNews() {
    const feed = state.news.slice(0, 4).map((item) => ({
      kicker: item.categories && item.categories[0] ? item.categories[0] : 'Live Feed',
      title: item.title,
      body: PW.htmlToText(item.description),
      link: item.link,
      external: true,
      when: item.pubDate ? new Date(item.pubDate.replace(' ', 'T') + 'Z') : null,
    }));
    const stories = feed.length ? feed : generatedStories();
    $('#newsBlock').innerHTML = stories.map((s, i) => `
      <article class="news-item${i === 0 ? ' lead' : ' neutral'}">
        <div class="news-meta"><span class="news-kicker">${esc(s.kicker)}</span><span class="news-num">${s.when && !isNaN(s.when) ? esc(fmt.ago(+s.when)) + ' · ' : ''}${String(i + 1).padStart(2, '0')}</span></div>
        <h3 class="news-headline"><a href="${esc(s.link)}"${s.external ? ' target="_blank" rel="noopener noreferrer"' : ''}>${esc(s.title)}</a></h3>
        <p class="news-body">${esc(s.body.length > 160 ? s.body.slice(0, 157).trimEnd() + '…' : s.body)}</p>
      </article>`).join('');
  }

  /* ------------------------------------------------------------ stats + ticker */
  function winCounts() {
    const counts = {};
    Object.values(state.winners).forEach((w) => {
      const id = w.Driver.driverId;
      counts[id] = counts[id] || { driver: w.Driver, n: 0 };
      counts[id].n++;
    });
    return Object.values(counts).sort((a, b) => b.n - a.n);
  }
  const fastestLap = (race) => race && race.Results.find((r) => r.FastestLap && r.FastestLap.rank === '1');

  function renderStats() {
    const d = state.drivers ? state.drivers.rows : [];
    const favId = PW.favourites.get().driver;
    const fav = d.find((x) => x.Driver.driverId === favId);
    const top = winCounts()[0];
    const fl = fastestLap(state.last);
    const stats = [
      d.length > 1
        ? { label: state.status.state === 'complete' ? 'Title Margin' : 'Championship Lead', big: `<em>+${fmt.pts(d[0].points - d[1].points)}</em> pts`, sub: `${d[0].Driver.familyName} over ${d[1].Driver.familyName}` }
        : { label: 'Championship Lead', big: '—', sub: 'After the first race' },
      top
        ? { label: 'Most Wins', big: `${top.n} <em>wins</em>`, sub: `${top.driver.givenName} ${top.driver.familyName}` }
        : { label: 'Most Wins', big: '—', sub: 'No races yet' },
      fl
        ? { label: 'Fastest Lap · Last Race', big: esc(fl.FastestLap.Time.time), sub: `${fl.Driver.familyName} · ${state.last.raceName.replace(' Grand Prix', ' GP')}` }
        : { label: 'Fastest Lap · Last Race', big: '—', sub: 'Not available' },
      fav
        ? { label: `★ ${fav.Driver.familyName}`, big: `P${fav.position} <em>·</em> ${+fav.position === 1 ? 'Leader' : '−' + fmt.pts(d[0].points - fav.points)}`, sub: `${fav.Constructors[0].name} · ${fmt.pts(fav.points)} pts · ${fav.wins} win${fav.wins === '1' ? '' : 's'}` }
        : { label: '★ My Driver', big: '—', sub: 'Pick one at the top of the page' },
    ];
    $('#statsGrid').innerHTML = stats.map((s) => `
      <div class="stat"><div class="stat-label">${esc(s.label)}</div><div class="stat-big">${s.big}</div><div class="stat-sub">${esc(s.sub)}</div></div>`).join('');
  }

  function renderTicker() {
    const items = [];
    const d = state.drivers ? state.drivers.rows : [];
    const c = state.cons ? state.cons.rows : [];
    const favId = PW.favourites.get().driver;
    if (d[0]) items.push({ sym: state.status.state === 'complete' ? 'CHAMPION' : 'WDC', val: d[0].Driver.familyName.toUpperCase(), pts: `${fmt.pts(d[0].points)} pts` });
    if (c[0]) items.push({ sym: 'WCC', val: c[0].Constructor.name.toUpperCase(), pts: `${fmt.pts(c[0].points)} pts` });
    const fav = d.find((x) => x.Driver.driverId === favId);
    if (fav) items.push({ sym: `★ ${fav.Driver.code || 'FAV'}`, val: `P${fav.position} · ${fmt.pts(fav.points)} PTS`, pts: +fav.position === 1 ? 'leads' : `−${fmt.pts(d[0].points - fav.points)} to lead` });
    if (state.last) items.push({ sym: 'LAST WIN', val: state.last.Results[0].Driver.familyName.toUpperCase(), pts: state.last.raceName.replace(' Grand Prix', ' GP') });
    const fl = fastestLap(state.last);
    if (fl) items.push({ sym: 'FL', val: fl.Driver.familyName.toUpperCase(), pts: fl.FastestLap.Time.time });
    const { status } = heroRaceList();
    if (status.state !== 'complete') items.push({ sym: 'NEXT', val: status.race.raceName.replace(' Grand Prix', ' GP').toUpperCase(), pts: fmt.range(status.race) });
    if (!items.length) return;
    const half = items.map((it) => `<span class="tick"><span class="sym">${esc(it.sym)}</span> <span class="val">${esc(it.val)}</span> <span class="pts">${esc(it.pts)}</span></span><span class="tick tick-dot">◆</span>`).join('');
    $('#tkTrack').innerHTML = half + half;
  }

  function renderFavPicker() {
    const sel = $('#favDriver');
    const rows = state.drivers ? state.drivers.rows : [];
    if (!rows.length) return;
    const fav = PW.favourites.get().driver;
    const sorted = [...rows].sort((a, b) => a.Driver.familyName.localeCompare(b.Driver.familyName));
    sel.innerHTML = sorted.map((d) => `<option value="${esc(d.Driver.driverId)}"${d.Driver.driverId === fav ? ' selected' : ''}>${esc(d.Driver.givenName)} ${esc(d.Driver.familyName)}</option>`).join('');
  }

  /* ------------------------------------------------------------ refresh */
  const safely = (name, fn) => { try { fn(); } catch (e) { console.error(`[Pit Wall] ${name} render failed`, e); } };

  async function refresh({ force }) {
    PW.setStatus('Updating…', 'loading');
    let failures = 0;
    const settle = (p) => p.catch((e) => { failures++; console.warn('[Pit Wall]', e.message); return null; });

    const races = await settle(F1.schedule('current', { force }));
    if (!races) {
      if (!state.races.length) {
        setText('#raceRound', '◆ Live data unavailable');
        $('#raceName').innerHTML = 'Retrying <em>shortly</em>';
        setText('#raceCircuit', 'Could not reach the F1 data service. The page retries on its own.');
      }
      PW.setStatus('Offline · retrying', 'error');
      return;
    }
    state.races = races;
    state.season = races[0] ? races[0].season : String(new Date().getFullYear());
    state.status = PW.seasonState(races);
    F1.setRaceWeekend(PW.inRaceWeekend(races));
    setText('#editionLabel', `Personal Edition · F1 ${state.season}`);

    const nextSeasonP = state.status.state === 'complete'
      ? settle(F1.schedule(String(+state.season + 1), { force })) : Promise.resolve([]);
    const [drivers, cons, winners, last, nextSeason] = await Promise.all([
      settle(F1.driverStandings('current', { force })),
      settle(F1.constructorStandings('current', { force })),
      settle(F1.winners('current', { force })),
      settle(F1.lastResults({ force })),
      nextSeasonP,
    ]);
    if (drivers) state.drivers = drivers;
    if (cons) state.cons = cons;
    if (winners) state.winners = winners;
    if (last !== null) state.last = last;
    state.nextSeason = nextSeason || [];

    const heroRace = heroRaceList();
    if (heroRace.status.state !== 'complete') {
      const r = heroRace.status.race;
      state.prevWinner = await settle(F1.previousWinnerAt(+r.season - 1, r.Circuit.circuitId));
    }

    safely('hero', renderHero);
    safely('calendar', renderCalendar);
    if (state.drivers) { safely('drivers', renderDrivers); safely('fav picker', renderFavPicker); }
    if (state.cons) safely('constructors', renderConstructors);
    safely('podium', renderPodium);
    safely('stats', renderStats);
    safely('ticker', renderTicker);
    safely('news', renderNews); // generated stories until the feed arrives

    const news = await settle(F1.news({ force }));
    if (news && news.length) { state.news = news; safely('news', renderNews); }

    if (failures) PW.setStatus('Some data offline · retrying', 'error');
    else PW.startStatusClock();
  }

  document.addEventListener('DOMContentLoaded', () => {
    renderGreeting();
    setInterval(renderGreeting, 60 * 1000);
    setInterval(tick, 1000);
    $('#favDriver').addEventListener('change', (e) => {
      PW.favourites.set({ driver: e.target.value });
      safely('drivers', renderDrivers);
      safely('stats', renderStats);
      safely('ticker', renderTicker);
    });
    refreshNow = F1.autoRefresh(refresh);
  });
})();
