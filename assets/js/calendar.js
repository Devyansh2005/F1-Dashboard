/* Calendar page: every round with local session times, status, winners and .ics export. */
(function () {
  'use strict';

  const { esc, $, $$, fmt } = PW;
  const CURRENT_YEAR = new Date().getFullYear();
  let season = PW.params().get('season') || 'current';
  let filter = 'all';
  let data = { races: [], winners: {} };

  function countdownText(ms) {
    const d = Math.floor(ms / 864e5);
    const h = Math.floor((ms % 864e5) / 36e5);
    const m = Math.floor((ms % 36e5) / 6e4);
    return d > 0 ? `${d}d ${h}h` : `${h}h ${m}m`;
  }

  function render() {
    const { races, winners } = data;
    // Keep any schedule the user expanded open across re-renders.
    const opened = new Set($$('#roundGrid details').map((d) => d.closest('.round-card').id + ':' + d.open));
    const now = Date.now();
    const status = PW.seasonState(races);
    const cards = races.map((race, i) => {
      const start = PW.raceStart(race);
      const done = +start + PW.RACE_DURATION_MS < now;
      const isNext = status.state !== 'complete' && i === status.index;
      const sprint = PW.isSprintWeekend(race);
      if (filter === 'upcoming' && done) return '';
      if (filter === 'done' && !done) return '';
      if (filter === 'sprint' && !sprint) return '';
      const w = winners[race.round];
      const loc = race.Circuit.Location;
      const sessions = PW.sessions(race).map((s) => {
        const past = +s.start + 3600e3 < now;
        return `<li class="${past ? 'past' : ''}${s.key === 'Race' ? ' race' : ''}"><span>${esc(s.name)}</span><span>${esc(fmt.dayLong(s.start))} · ${esc(fmt.time(s.start))}</span></li>`;
      }).join('');
      const badge = done
        ? (w ? `<span class="badge done">🏆 ${esc(w.Driver.givenName)} ${esc(w.Driver.familyName)}</span>` : '<span class="badge done">Completed</span>')
        : isNext ? `<span class="badge next">Next · in ${esc(countdownText(+start - now))}</span>` : `<span class="badge">Upcoming</span>`;
      return `<article class="round-card${done ? ' is-done' : ''}${isNext ? ' is-next' : ''}" id="round-${race.round}">
        <div class="rc-top">
          <span class="rc-round">Round ${esc(race.round)}${sprint ? ' · Sprint' : ''}</span>
          <span class="rc-flag">${PW.flagImg(loc.country)}</span>
        </div>
        <h2 class="rc-name">${PW.raceTitleHTML(race.raceName)}</h2>
        <div class="rc-circuit">${esc(race.Circuit.circuitName)} · ${esc(loc.locality)}, ${esc(loc.country)}</div>
        <div class="rc-date mono">${esc(fmt.range(race))}</div>
        ${badge}
        <details${opened.has(`round-${race.round}:true`) || (isNext && !opened.has(`round-${race.round}:false`)) ? ' open' : ''}>
          <summary>Weekend schedule</summary>
          <ol class="rc-sessions">${sessions}</ol>
        </details>
        <div class="rc-actions">
          ${done ? `<a class="btn small" href="results.html?season=${esc(race.season)}&round=${esc(race.round)}">Results →</a>` : `<button class="btn small" type="button" data-ics="${i}">＋ Add to calendar</button>`}
          <a class="btn small ghost" href="${esc(race.url)}" target="_blank" rel="noopener noreferrer">Wiki ↗</a>
        </div>
      </article>`;
    }).join('');
    $('#roundGrid').innerHTML = cards || '<p class="state-msg">No rounds match this filter.</p>';
  }

  function fillSeasonPicker(current) {
    const sel = $('#seasonPick');
    const top = Math.max(CURRENT_YEAR, +current || CURRENT_YEAR);
    const years = [];
    for (let y = top; y >= 1950; y--) years.push(y);
    sel.innerHTML = years.map((y) => `<option value="${y}"${String(y) === String(current) ? ' selected' : ''}>${y}</option>`).join('');
  }

  async function refresh({ force }) {
    PW.setStatus('Updating…', 'loading');
    try {
      const races = await F1.schedule(season, { force });
      const winners = await F1.winners(season, { force }).catch(() => ({}));
      data = { races, winners };
      if (season === 'current') F1.setRaceWeekend(PW.inRaceWeekend(races));
      const yr = races[0] ? races[0].season : season;
      fillSeasonPicker(yr);
      $('#eyebrow').textContent = `${yr} Season · ${races.length} rounds`;
      const done = races.filter((r) => +PW.raceStart(r) + PW.RACE_DURATION_MS < Date.now()).length;
      $('#pageSub').textContent = races.length
        ? `${done} of ${races.length} rounds completed. All session times are in your time zone.`
        : `No calendar published for ${yr} yet.`;
      render();
      PW.startStatusClock();
    } catch (e) {
      console.error(e);
      PW.setStatus('Offline · retrying', 'error');
      if (!data.races.length) $('#roundGrid').innerHTML = '<p class="state-msg error">Could not reach the F1 data service. Retrying automatically.</p>';
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    $('#tzNote').textContent = `Times in ${fmt.tz().replace(/_/g, ' ')}`;
    $('#filters').addEventListener('click', (e) => {
      const b = e.target.closest('button[data-filter]');
      if (!b) return;
      filter = b.dataset.filter;
      $$('#filters button').forEach((x) => x.setAttribute('aria-selected', String(x === b)));
      render();
    });
    $('#roundGrid').addEventListener('click', (e) => {
      const b = e.target.closest('[data-ics]');
      if (!b) return;
      const race = data.races[+b.dataset.ics];
      PW.downloadICS(PW.raceEvents([race]), `${race.season}-${race.Circuit.circuitId}.ics`);
    });
    $('#icsAll').addEventListener('click', () => {
      if (!data.races.length) return;
      const upcoming = data.races.filter((r) => +PW.raceStart(r) > Date.now());
      PW.downloadICS(PW.raceEvents(upcoming.length ? upcoming : data.races), `f1-${data.races[0].season}.ics`);
    });
    $('#seasonPick').addEventListener('change', (e) => {
      season = e.target.value;
      history.replaceState(null, '', `?season=${season}`);
      data = { races: [], winners: {} };
      refresh({ force: false });
    });
    F1.autoRefresh(refresh);
    // Keep the "Next · in 3d 4h" badge ticking.
    setInterval(() => { if (data.races.length) render(); }, 60 * 1000);
  });
})();
