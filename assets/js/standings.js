/* Standings page: full tables + cumulative points chart, refreshed automatically. */
(function () {
  'use strict';

  const { esc, $, $$, fmt, team } = PW;
  const progressionDrawn = { drivers: false, constructors: false };
  let cache = null; // { races, results, sprints }

  /* ---------- tabs ---------- */
  function selectTab(name) {
    $$('[role="tab"]').forEach((t) => t.setAttribute('aria-selected', String(t.getAttribute('aria-controls') === name)));
    $$('[role="tabpanel"]').forEach((p) => { p.hidden = p.id !== name; });
    history.replaceState(null, '', name === 'drivers' ? location.pathname : '#constructors');
    if (cache && !progressionDrawn[name]) drawChart(name);
  }

  /* ---------- tables ---------- */
  function codeChip(t, code) {
    return `<span class="code-chip${t.dark ? ' dark' : ''}">${esc(code)}</span>`;
  }

  function renderDriverTable(rows) {
    const fav = PW.favourites.get().driver;
    const leader = +(rows[0] && rows[0].points) || 1;
    $('#driverTable').innerHTML = rows.map((d) => {
      const t = team(d.Constructors[0] && d.Constructors[0].constructorId);
      return `<tr class="${d.Driver.driverId === fav ? 'fav' : ''}" style="--team:${t.hex}">
        <td class="pos">${esc(d.position || '–')}</td>
        <td><div class="who"><span class="team-chip"></span>${PW.natFlagImg(d.Driver.nationality)}<span>${esc(d.Driver.givenName)} ${esc(d.Driver.familyName)}</span>${codeChip(t, d.Driver.code || '')}</div></td>
        <td class="hide-sm">${esc(d.Constructors.map((c) => c.name).join(' / '))}</td>
        <td class="num">${esc(d.wins)}</td>
        <td class="num"><b>${fmt.pts(d.points)}</b></td>
        <td class="num hide-sm muted">${d.position === '1' ? '—' : '−' + fmt.pts(leader - d.points)}</td>
        <td class="hide-sm"><div class="bar"><span style="width:${((d.points / leader) * 100).toFixed(1)}%"></span></div></td>
      </tr>`;
    }).join('') || '<tr><td colspan="7" class="state-msg">Standings appear after the first race.</td></tr>';
  }

  function renderConTable(rows) {
    const fav = PW.favourites.get().team;
    const leader = +(rows[0] && rows[0].points) || 1;
    $('#conTable').innerHTML = rows.map((c) => {
      const t = team(c.Constructor.constructorId);
      return `<tr class="${c.Constructor.constructorId === fav ? 'fav' : ''}" style="--team:${t.hex}">
        <td class="pos">${esc(c.position || '–')}</td>
        <td><div class="who"><span class="team-chip"></span>${PW.natFlagImg(c.Constructor.nationality)}<span>${esc(c.Constructor.name)}</span></div></td>
        <td class="num">${esc(c.wins)}</td>
        <td class="num"><b>${fmt.pts(c.points)}</b></td>
        <td class="num hide-sm muted">${c.position === '1' ? '—' : '−' + fmt.pts(leader - c.points)}</td>
        <td class="hide-sm"><div class="bar"><span style="width:${((c.points / leader) * 100).toFixed(1)}%"></span></div></td>
      </tr>`;
    }).join('') || '<tr><td colspan="6" class="state-msg">Standings appear after the first race.</td></tr>';
  }

  /* ---------- progression chart ---------- */
  /** Cumulative points per entity per completed round, from race + sprint results. */
  function cumulative(keyOf, labelOf) {
    const { results, sprints } = cache;
    const rounds = results.map((r) => r.round);
    const perRound = new Map(); // id -> { label, pts: [] }
    const add = (race, list) => {
      const idx = rounds.indexOf(race.round);
      if (idx < 0) return;
      list.forEach((res) => {
        const id = keyOf(res);
        if (!perRound.has(id)) perRound.set(id, { label: labelOf(res), pts: new Array(rounds.length).fill(0) });
        perRound.get(id).pts[idx] += +res.points;
      });
    };
    results.forEach((r) => add(r, r.Results));
    sprints.forEach((r) => add(r, r.SprintResults));
    perRound.forEach((v) => { for (let i = 1; i < v.pts.length; i++) v.pts[i] += v.pts[i - 1]; });
    return { rounds, perRound, names: results.map((r) => r.raceName.replace(' Grand Prix', ' GP')) };
  }

  function drawChart(kind) {
    if (!cache) return;
    progressionDrawn[kind] = true;
    const isDrivers = kind === 'drivers';
    const standings = isDrivers ? cache.drivers.rows : cache.cons.rows;
    const { rounds, perRound, names } = isDrivers
      ? cumulative((r) => r.Driver.driverId, (r) => r.Driver.code || r.Driver.familyName)
      : cumulative((r) => r.Constructor.constructorId, (r) => team(r.Constructor.constructorId).name);
    const ids = standings.slice(0, 5).map((s) => (isDrivers ? s.Driver.driverId : s.Constructor.constructorId));
    const fav = isDrivers ? PW.favourites.get().driver : PW.favourites.get().team;
    if (fav && !ids.includes(fav) && perRound.has(fav)) ids.push(fav);
    const series = ids.filter((id) => perRound.has(id)).map((id) => ({
      id, label: perRound.get(id).label, values: perRound.get(id).pts, note: id === fav ? '★' : '',
    }));
    PWChart.render($(isDrivers ? '#driverChart' : '#conChart'), {
      rounds: rounds.map((r) => 'R' + r), roundNames: names, series,
    });
  }

  /* ---------- refresh ---------- */
  async function refresh({ force }) {
    PW.setStatus('Updating…', 'loading');
    try {
      const [races, drivers, cons] = await Promise.all([
        F1.schedule('current', { force }), F1.driverStandings('current', { force }), F1.constructorStandings('current', { force }),
      ]);
      F1.setRaceWeekend(PW.inRaceWeekend(races));
      const season = drivers.season || (races[0] && races[0].season);
      $('#eyebrow').textContent = `${season} Season`;
      const complete = PW.seasonState(races).state === 'complete';
      $('#pageSub').textContent = complete
        ? `Final standings after all ${races.length} rounds.`
        : `After round ${drivers.round} of ${races.length}. Updates on its own: every few minutes on race weekends.`;
      renderDriverTable(drivers.rows);
      renderConTable(cons.rows);

      const [results, sprints] = await Promise.all([F1.seasonResults('current', { force }), F1.seasonSprints('current', { force })]);
      cache = { races, drivers, cons, results, sprints };
      progressionDrawn.drivers = progressionDrawn.constructors = false;
      drawChart($('#drivers').hidden ? 'constructors' : 'drivers');
      PW.startStatusClock();
    } catch (e) {
      console.error(e);
      PW.setStatus('Offline · retrying', 'error');
      if (!cache) $('#pageSub').textContent = 'Could not reach the F1 data service. Retrying automatically.';
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    $$('[role="tab"]').forEach((t) => t.addEventListener('click', () => selectTab(t.getAttribute('aria-controls'))));
    if (location.hash === '#constructors') selectTab('constructors');
    F1.autoRefresh(refresh);
  });
})();
