/* Results page: race / qualifying / sprint classification for any round. */
(function () {
  'use strict';

  const { esc, $, $$, fmt, team } = PW;
  const q = PW.params();
  const sel = { season: q.get('season') || 'current', round: q.get('round') ? +q.get('round') : null, kind: q.get('session') || 'race' };
  let races = [];
  let seasonYear = null;

  function updateUrl() {
    const p = new URLSearchParams({ season: seasonYear, round: sel.round });
    if (sel.kind !== 'race') p.set('session', sel.kind);
    history.replaceState(null, '', '?' + p);
  }

  function who(d, c) {
    const t = team(c.constructorId);
    return `<div class="who"><span class="team-chip" style="--team:${t.hex}"></span>${PW.natFlagImg(d.nationality)}<span>${esc(d.givenName)} ${esc(d.familyName)} <small>${esc(c.name)}</small></span></div>`;
  }

  function renderRace(race, list) {
    const fav = PW.favourites.get().driver;
    $('#resultHead').innerHTML = '<tr><th>Pos</th><th>Driver</th><th class="num hide-sm">Grid</th><th class="num">+/−</th><th class="num hide-sm">Laps</th><th class="num">Time / Status</th><th class="num">Pts</th></tr>';
    $('#resultBody').innerHTML = list.map((r) => {
      const grid = +r.grid;
      const finished = /^\d+$/.test(r.positionText);
      const delta = grid > 0 && finished ? grid - +r.position : null;
      const deltaHtml = delta === null ? '<span class="muted">—</span>'
        : delta > 0 ? `<span class="up">▲${delta}</span>` : delta < 0 ? `<span class="down">▼${-delta}</span>` : '<span class="muted">=</span>';
      const fl = r.FastestLap && r.FastestLap.rank === '1' ? ' <span class="fl" title="Fastest lap ' + esc(r.FastestLap.Time.time) + '">⏱</span>' : '';
      return `<tr class="${r.Driver.driverId === fav ? 'fav' : ''}">
        <td class="pos">${esc(finished ? r.position : r.positionText)}</td>
        <td>${who(r.Driver, r.Constructor)}</td>
        <td class="num hide-sm">${grid > 0 ? grid : 'PL'}</td>
        <td class="num">${deltaHtml}</td>
        <td class="num hide-sm">${esc(r.laps)}</td>
        <td class="num">${esc(r.Time ? r.Time.time : r.status)}${fl}</td>
        <td class="num"><b>${fmt.pts(r.points)}</b></td>
      </tr>`;
    }).join('');

    const winner = list[0];
    const pole = list.find((r) => r.grid === '1');
    const fl = list.find((r) => r.FastestLap && r.FastestLap.rank === '1');
    const gainer = list.filter((r) => +r.grid > 0 && /^\d+$/.test(r.positionText))
      .map((r) => ({ r, d: +r.grid - +r.position })).sort((a, b) => b.d - a.d)[0];
    const dnf = list.filter((r) => !/^\d+$/.test(r.positionText) || !/Finished|Lap/.test(r.status)).length;
    summary([
      ['Winner', winner && `${winner.Driver.givenName} ${winner.Driver.familyName}`, winner && winner.Constructor.name],
      ['Pole Sitter', pole && `${pole.Driver.givenName} ${pole.Driver.familyName}`, pole && `finished P${pole.positionText}`],
      ['Fastest Lap', fl && fl.FastestLap.Time.time, fl && `${fl.Driver.familyName} · lap ${fl.FastestLap.lap}`],
      ['Biggest Gainer', gainer && gainer.d > 0 && `${gainer.r.Driver.familyName} ▲${gainer.d}`, gainer && gainer.d > 0 && `P${gainer.r.grid} → P${gainer.r.position}`],
      ['Retirements', String(dnf), `${list.length} starters`],
    ]);
  }

  function renderQuali(list) {
    const fav = PW.favourites.get().driver;
    $('#resultHead').innerHTML = '<tr><th>Pos</th><th>Driver</th><th class="num">Q1</th><th class="num">Q2</th><th class="num">Q3</th></tr>';
    $('#resultBody').innerHTML = list.map((r) => `<tr class="${r.Driver.driverId === fav ? 'fav' : ''}">
      <td class="pos">${esc(r.position)}</td>
      <td>${who(r.Driver, r.Constructor)}</td>
      <td class="num">${esc(r.Q1 || '—')}</td><td class="num">${esc(r.Q2 || '—')}</td><td class="num"><b>${esc(r.Q3 || '—')}</b></td>
    </tr>`).join('');
    const pole = list[0];
    const toMs = (t) => { if (!t) return null; const [m, s] = t.includes(':') ? t.split(':') : ['0', t]; return +m * 60000 + +s * 1000; };
    const gap = list[1] && toMs(list[1].Q3) && toMs(pole.Q3) ? `+${((toMs(list[1].Q3) - toMs(pole.Q3)) / 1000).toFixed(3)}s to P2` : '';
    summary([
      ['Pole Position', pole && `${pole.Driver.givenName} ${pole.Driver.familyName}`, pole && pole.Constructor.name],
      ['Pole Time', pole && (pole.Q3 || pole.Q2 || pole.Q1), gap],
      ['Front Row', list[1] && `${list[1].Driver.familyName}`, list[1] && list[1].Constructor.name],
    ]);
  }

  function summary(items) {
    $('#summary').innerHTML = items.filter(([, v]) => v).map(([k, v, sub]) =>
      `<div class="sum"><div class="sum-k">${esc(k)}</div><div class="sum-v">${esc(v)}</div>${sub ? `<div class="sum-s">${esc(sub)}</div>` : ''}</div>`).join('');
  }

  function fillPickers() {
    const done = races.filter((r) => +PW.raceStart(r) < Date.now());
    $('#roundPick').innerHTML = races.map((r) => {
      const ran = done.includes(r);
      return `<option value="${r.round}"${+r.round === sel.round ? ' selected' : ''}${ran ? '' : ' disabled'}>R${r.round} · ${esc(r.raceName.replace(' Grand Prix', ' GP'))}${ran ? '' : ' (upcoming)'}</option>`;
    }).join('');
    const years = [];
    for (let y = Math.max(new Date().getFullYear(), +seasonYear); y >= 1950; y--) years.push(y);
    $('#seasonPick').innerHTML = years.map((y) => `<option${String(y) === String(seasonYear) ? ' selected' : ''}>${y}</option>`).join('');
    const idx = races.findIndex((r) => +r.round === sel.round);
    $('#prevRound').disabled = idx <= 0;
    $('#nextRound').disabled = idx < 0 || idx >= done.length - 1;
  }

  async function load({ force } = {}) {
    PW.setStatus('Updating…', 'loading');
    try {
      races = await F1.schedule(sel.season, { force });
      if (!races.length) { $('#resultBody').innerHTML = '<tr><td class="state-msg">No races found for this season.</td></tr>'; return; }
      seasonYear = races[0].season;
      if (sel.season === 'current') F1.setRaceWeekend(PW.inRaceWeekend(races));
      const done = races.filter((r) => +PW.raceStart(r) < Date.now());
      if (!sel.round || !races.some((r) => +r.round === sel.round)) sel.round = done.length ? +done[done.length - 1].round : 1;
      const race = races.find((r) => +r.round === sel.round);
      const sprintTab = $('#sessionTabs [data-kind="sprint"]');
      sprintTab.hidden = !PW.isSprintWeekend(race);
      if (sel.kind === 'sprint' && sprintTab.hidden) sel.kind = 'race';
      $$('#sessionTabs [role="tab"]').forEach((t) => t.setAttribute('aria-selected', String(t.dataset.kind === sel.kind)));
      fillPickers();
      updateUrl();

      $('#eyebrow').innerHTML = `${esc(seasonYear)} · Round ${esc(race.round)} ${PW.flagImg(race.Circuit.Location.country)}`;
      $('#raceTitle').innerHTML = PW.raceTitleHTML(race.raceName);
      $('#pageSub').textContent = `${race.Circuit.circuitName} · ${race.Circuit.Location.locality}, ${race.Circuit.Location.country} · ${fmt.dayLong(PW.raceStart(race))}`;
      document.title = `${race.raceName} ${seasonYear} · Results · The Pit Wall`;

      // Rounds more than a week old never change, so cache them for a long time.
      const old = Date.now() - +PW.raceStart(race) > 7 * 864e5;
      const data = await F1.session(seasonYear, race.round, sel.kind, { completedLongAgo: old, force });
      const list = data && (data.Results || data.QualifyingResults || data.SprintResults);
      if (!list || !list.length) {
        $('#summary').innerHTML = '';
        $('#resultHead').innerHTML = '';
        $('#resultBody').innerHTML = `<tr><td class="state-msg">No ${sel.kind} classification yet${+PW.raceStart(race) > Date.now() ? ': this round has not been run' : '. Results usually appear within a few hours of the session'}.</td></tr>`;
      } else if (sel.kind === 'qualifying') renderQuali(list);
      else renderRace(race, list);
      PW.startStatusClock();
    } catch (e) {
      console.error(e);
      PW.setStatus('Offline · retrying', 'error');
      $('#resultBody').innerHTML = '<tr><td class="state-msg error">Could not load results. Retrying automatically.</td></tr>';
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    $('#sessionTabs').addEventListener('click', (e) => {
      const b = e.target.closest('[data-kind]');
      if (!b) return;
      sel.kind = b.dataset.kind;
      load();
    });
    $('#roundPick').addEventListener('change', (e) => { sel.round = +e.target.value; load(); });
    $('#seasonPick').addEventListener('change', (e) => { sel.season = e.target.value; sel.round = null; load(); });
    const step = (dir) => {
      const idx = races.findIndex((r) => +r.round === sel.round);
      const next = races[idx + dir];
      if (next) { sel.round = +next.round; load(); }
    };
    $('#prevRound').addEventListener('click', () => step(-1));
    $('#nextRound').addEventListener('click', () => step(1));
    F1.autoRefresh(load);
  });
})();
