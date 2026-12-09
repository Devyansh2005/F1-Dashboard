/*
 * Drivers page. The grid used to need the local Express/SQLite backend
 * (localhost:3000), so on the deployed site it always fell back to stale
 * hard-coded data. It now comes straight from the F1 data API, merged with
 * the bio details in driver-bios.js; season and career numbers are live.
 */
(function () {
  'use strict';

  const { esc, $, fmt, team } = PW;
  const BIOS = window.DRIVER_BIOS || {};
  // Local photos (public/images/drivers) keyed by driverId where the file name differs.
  const IMAGE_ALIASES = { max_verstappen: 'verstappen', arvid_lindblad: 'lindblad', jack_doohan: 'doohan' };
  const LOCAL_IMAGES = new Set(['albon', 'alonso', 'antonelli', 'bearman', 'bortoleto', 'bottas', 'colapinto', 'doohan', 'gasly',
    'hadjar', 'hamilton', 'hulkenberg', 'lawson', 'leclerc', 'lindblad', 'norris', 'ocon', 'perez', 'piastri', 'russell', 'sainz',
    'stroll', 'verstappen']);

  let drivers = []; // standings rows
  let season = '';

  const hexToRgb = (hex) => {
    const n = parseInt(hex.slice(1), 16);
    return `${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}`;
  };
  function imageFor(id) {
    if (BIOS[id] && BIOS[id].image) return BIOS[id].image;
    const file = IMAGE_ALIASES[id] || id;
    return LOCAL_IMAGES.has(file) ? `public/images/drivers/${file}.jpg` : null;
  }
  const initials = (d) => esc(d.givenName[0] + d.familyName[0]);

  /* ---------- grid ---------- */
  function cardHTML(row) {
    const d = row.Driver;
    const c = row.Constructors[row.Constructors.length - 1] || {};
    const t = team(c.constructorId);
    const img = imageFor(d.driverId);
    const avatar = img
      ? `<img src="${esc(img)}" alt="${esc(d.givenName)} ${esc(d.familyName)}" class="driver-img" loading="lazy" decoding="async"
           onerror="this.style.display='none'; this.nextElementSibling.style.display='flex';">
         <div class="driver-placeholder-avatar" style="display:none;">${initials(d)}</div>`
      : `<div class="driver-placeholder-avatar">${initials(d)}</div>`;
    return `<button class="driver-card" type="button" data-id="${esc(d.driverId)}" style="--team-color:${t.hex};--team-color-rgb:${hexToRgb(t.hex)}"
        aria-label="${esc(d.givenName)} ${esc(d.familyName)}, ${esc(c.name || '')}, P${esc(row.position || '–')} in the championship">
      <div class="card-top">
        <span class="team-badge">${esc(c.name || '—')}</span>
        <span class="driver-num-badge">${d.permanentNumber ? esc(String(d.permanentNumber).padStart(2, '0')) : ''}</span>
      </div>
      <div class="card-image-wrap">${avatar}</div>
      <div class="card-bottom">
        <div>
          <div class="driver-title-name">${esc(d.givenName)} <span class="driver-title-surname">${esc(d.familyName)}</span></div>
          <div class="driver-nationality-text">${PW.natFlagImg(d.nationality)} ${esc(d.nationality)} · P${esc(row.position || '–')} · ${fmt.pts(row.points)} pts</div>
        </div>
        <div class="driver-code-badge" style="background:${t.hex};color:${t.dark ? '#000' : '#fff'}">${esc(d.code || 'DRV')}</div>
      </div>
    </button>`;
  }

  function filtered() {
    const search = $('#searchInput').value.trim().toLowerCase();
    const teamId = $('#teamFilter').value;
    const sort = $('#sortBy').value;
    const list = drivers.filter((r) => {
      const d = r.Driver;
      const hay = `${d.givenName} ${d.familyName} ${d.code || ''} ${d.nationality} ${r.Constructors.map((c) => c.name).join(' ')}`.toLowerCase();
      return (!search || hay.includes(search)) && (!teamId || r.Constructors.some((c) => c.constructorId === teamId));
    });
    if (sort === 'name') list.sort((a, b) => a.Driver.familyName.localeCompare(b.Driver.familyName));
    if (sort === 'number') list.sort((a, b) => (+a.Driver.permanentNumber || 999) - (+b.Driver.permanentNumber || 999));
    return list;
  }

  function renderGrid() {
    const list = filtered();
    $('#driverGrid').innerHTML = list.length
      ? list.map(cardHTML).join('')
      : `<div style="grid-column: 1/-1; text-align: center; color: var(--ink-3); padding: 60px; font-family: 'JetBrains Mono', monospace;">No drivers match the criteria.</div>`;
  }

  function fillTeamFilter() {
    const sel = $('#teamFilter');
    const current = sel.value;
    const teams = new Map();
    drivers.forEach((r) => r.Constructors.forEach((c) => teams.set(c.constructorId, c.name)));
    sel.innerHTML = '<option value="">All Teams</option>' + [...teams].sort((a, b) => a[1].localeCompare(b[1]))
      .map(([id, name]) => `<option value="${esc(id)}"${id === current ? ' selected' : ''}>${esc(name)}</option>`).join('');
  }

  /* ---------- profile drawer ---------- */
  let lastFocus = null;
  async function showProfile(id) {
    const row = drivers.find((r) => r.Driver.driverId === id);
    if (!row) return;
    const d = row.Driver;
    const c = row.Constructors[row.Constructors.length - 1] || {};
    const t = team(c.constructorId);
    const bio = BIOS[id] || {};
    const img = imageFor(id);

    const hero = $('#drawerHero');
    hero.style.setProperty('--team-color', t.hex);
    hero.style.setProperty('--team-color-alpha', `rgba(${hexToRgb(t.hex)}, 0.25)`);
    hero.innerHTML = `
      <div class="hero-img-wrap" style="border-color:${t.hex}">
        ${img ? `<img src="${esc(img)}" alt="${esc(d.givenName)} ${esc(d.familyName)}">` : `<div style="font-size:48px; color:rgba(255,255,255,0.2); text-align:center; padding-top:40px;">${initials(d)}</div>`}
      </div>
      <div class="hero-text-wrap">
        <div class="hero-number" style="color:${t.hex}">#${esc(d.permanentNumber || '00')} · ${esc(d.code || 'DRV')}</div>
        <div class="hero-name">${esc(d.givenName)} <span style="text-transform:uppercase">${esc(d.familyName)}</span></div>
        <div class="hero-team">${esc(c.name || '')}</div>
      </div>`;

    const dob = d.dateOfBirth ? new Date(d.dateOfBirth + 'T00:00:00') : null;
    const age = dob ? Math.floor((Date.now() - dob) / (365.25 * 864e5)) : null;
    const set = (sel, v) => { $(sel).textContent = v === undefined || v === null || v === '' ? '—' : v; };
    set('#profileDob', dob ? `${dob.toLocaleDateString(undefined, { day: 'numeric', month: 'long', year: 'numeric' })} (age ${age})` : null);
    set('#profilePob', bio.placeOfBirth);
    set('#profileNationality', d.nationality);
    set('#profileLanguages', bio.languages);
    set('#profileHeight', bio.height);
    set('#profileWeight', bio.weight);
    set('#profileFirstRace', bio.firstRace);
    set('#profileHelmet', bio.helmetBrand);
    set('#profileManager', bio.manager);
    set('#profileTrainer', bio.trainer);
    set('#profileWins', '…');
    set('#profilePodiums', '…');
    set('#profilePos', `P${row.position || '–'}`);
    set('#profilePts', fmt.pts(row.points));
    set('#profileSeasonWins', row.wins);
    set('#profileBest', '…');
    $('#seasonTitle').textContent = `${season} Season`;
    $('#seasonStrip').innerHTML = '<div class="skeleton-line"></div>';
    $('#profileWiki').href = d.url || 'https://en.wikipedia.org';

    lastFocus = document.activeElement;
    const overlay = $('#profileOverlay');
    overlay.classList.add('active');
    overlay.setAttribute('aria-hidden', 'false');
    $('#closeProfile').focus();

    // Live numbers (cached for hours, so reopening is instant).
    try {
      const [wins, p2, p3] = await Promise.all([1, 2, 3].map((p) => F1.driverCareerCount(id, p)));
      if ($('#profileOverlay').classList.contains('active')) { set('#profileWins', wins); set('#profilePodiums', wins + p2 + p3); }
    } catch { set('#profileWins', '—'); set('#profilePodiums', '—'); }
    try {
      const races = await F1.driverSeason(id, season);
      const results = races.map((r) => ({ round: r.round, name: r.raceName, res: r.Results[0] }));
      const finishes = results.filter((r) => /^\d+$/.test(r.res.positionText)).map((r) => +r.res.position);
      set('#profileBest', finishes.length ? `P${Math.min(...finishes)}` : '—');
      $('#seasonStrip').innerHTML = results.map(({ round, name, res }) => {
        const pos = res.positionText;
        const n = +res.position;
        const cls = !/^\d+$/.test(pos) ? 'dnf' : n === 1 ? 'p1' : n <= 3 ? 'podium' : n <= 10 ? 'points' : '';
        const label = /^\d+$/.test(pos) ? pos : 'DNF';
        return `<a class="ss-cell ${cls}" href="results.html?season=${esc(season)}&round=${esc(round)}" title="R${esc(round)} ${esc(name)}: ${/^\d+$/.test(pos) ? 'P' + esc(pos) : esc(res.status)} · ${esc(res.points)} pts">
          <span class="ss-r">R${esc(round)}</span><span class="ss-p">${esc(label)}</span></a>`;
      }).join('') || '<span class="info-label">No races yet this season.</span>';
      const last = results[results.length - 1];
      if (last) $('#profileResults').href = `results.html?season=${season}&round=${last.round}`;
    } catch {
      $('#seasonStrip').innerHTML = '<span class="info-label">Could not load race results.</span>';
    }
  }

  function closeProfile() {
    const overlay = $('#profileOverlay');
    if (!overlay.classList.contains('active')) return;
    overlay.classList.remove('active');
    overlay.setAttribute('aria-hidden', 'true');
    if (lastFocus) lastFocus.focus();
  }

  /* ---------- load + refresh ---------- */
  async function refresh({ force }) {
    PW.setStatus('Updating…', 'loading');
    try {
      const standings = await F1.driverStandings('current', { force });
      drivers = standings.rows;
      season = standings.season || String(new Date().getFullYear());
      $('#statusBanner').style.display = 'none';
      fillTeamFilter();
      renderGrid();
      PW.startStatusClock();
    } catch (e) {
      console.error(e);
      PW.setStatus('Offline · retrying', 'error');
      $('#statusBanner').style.display = 'flex';
    }
  }

  document.addEventListener('DOMContentLoaded', () => {
    $('#searchInput').addEventListener('input', renderGrid);
    $('#teamFilter').addEventListener('change', renderGrid);
    $('#sortBy').addEventListener('change', renderGrid);
    $('#driverGrid').addEventListener('click', (e) => {
      const card = e.target.closest('.driver-card');
      if (card) showProfile(card.dataset.id);
    });
    $('#profileOverlay').addEventListener('click', (e) => { if (e.target.id === 'profileOverlay') closeProfile(); });
    $('#closeProfile').addEventListener('click', closeProfile);
    document.addEventListener('keydown', (e) => { if (e.key === 'Escape') closeProfile(); });
    F1.autoRefresh(refresh);
  });
})();
