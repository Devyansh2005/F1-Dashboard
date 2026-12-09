/*
 * Minimal SVG line chart for cumulative points.
 * Series colours are fixed per entity (passed in), lines are 2px, each line is
 * labelled at its end, and a crosshair + tooltip shows every value for a round.
 */
(function () {
  'use strict';

  // Categorical palette (validated on the paper surface; see README).
  const PALETTE = ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17'];
  const NS = 'http://www.w3.org/2000/svg';
  const esc = (v) => String(v).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const W = 900, H = 380, M = { top: 16, right: 96, bottom: 34, left: 44 };

  function niceMax(v) {
    if (v <= 0) return 10;
    const p = Math.pow(10, Math.floor(Math.log10(v)));
    const n = v / p;
    return (n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10) * p;
  }

  /**
   * render(host, { rounds: ['R1', ...], roundNames: [...], series: [{ id, label, values: [cumulative...] }], unit })
   */
  function render(host, cfg) {
    const { rounds, roundNames = [], series, unit = 'pts' } = cfg;
    host.innerHTML = '';
    host.classList.add('chart');
    if (!rounds.length || !series.length) {
      host.innerHTML = '<p class="state-msg">The chart appears after the first race.</p>';
      return;
    }
    const iw = W - M.left - M.right;
    const ih = H - M.top - M.bottom;
    const max = niceMax(Math.max(...series.flatMap((s) => s.values)));
    const x = (i) => M.left + (rounds.length === 1 ? iw / 2 : (i / (rounds.length - 1)) * iw);
    const y = (v) => M.top + ih - (v / max) * ih;

    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.setAttribute('role', 'img');
    svg.setAttribute('aria-label', `Cumulative ${unit} by round for ${series.map((s) => s.label).join(', ')}`);
    const el = (name, attrs, parent = svg) => {
      const n = document.createElementNS(NS, name);
      Object.entries(attrs).forEach(([k, v]) => n.setAttribute(k, v));
      parent.appendChild(n);
      return n;
    };

    // grid + y axis
    for (let i = 0; i <= 4; i++) {
      const v = (max / 4) * i;
      el('line', { x1: M.left, x2: M.left + iw, y1: y(v), y2: y(v), class: 'grid' });
      el('text', { x: M.left - 8, y: y(v) + 4, class: 'axis', 'text-anchor': 'end' }).textContent = Math.round(v);
    }
    // x axis labels (thin out when crowded)
    const step = rounds.length > 16 ? 2 : 1;
    rounds.forEach((r, i) => {
      if (i % step && i !== rounds.length - 1) return;
      el('text', { x: x(i), y: H - 10, class: 'axis', 'text-anchor': 'middle' }).textContent = r;
    });

    // lines, drawn in reverse so series 1 sits on top
    [...series].reverse().forEach((s) => {
      const color = PALETTE[series.indexOf(s) % PALETTE.length];
      const d = s.values.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(v).toFixed(1)}`).join('');
      el('path', { d, class: 'line', stroke: color, 'data-id': s.id });
    });

    // end labels, nudged apart so they don't overlap
    const ends = series.map((s, i) => ({ s, color: PALETTE[i % PALETTE.length], y: y(s.values[s.values.length - 1]) }))
      .sort((a, b) => a.y - b.y);
    for (let i = 1; i < ends.length; i++) if (ends[i].y - ends[i - 1].y < 14) ends[i].y = ends[i - 1].y + 14;
    ends.forEach((e) => {
      const lastX = x(rounds.length - 1);
      el('circle', { cx: lastX, cy: y(e.s.values[e.s.values.length - 1]), r: 4, fill: e.color, class: 'end-dot' });
      const t = el('text', { x: lastX + 10, y: e.y + 4, class: 'end-label' });
      t.textContent = `${e.s.label} ${e.s.values[e.s.values.length - 1]}`;
    });

    // crosshair + tooltip
    const cross = el('line', { y1: M.top, y2: M.top + ih, class: 'crosshair', visibility: 'hidden' });
    const dots = series.map((s, i) => el('circle', { r: 5, fill: PALETTE[i % PALETTE.length], class: 'hover-dot', visibility: 'hidden' }));
    const overlay = el('rect', { x: M.left, y: M.top, width: iw, height: ih, fill: 'transparent' });
    host.appendChild(svg);
    const tip = document.createElement('div');
    tip.className = 'chart-tip';
    tip.hidden = true;
    host.appendChild(tip);

    function show(evt) {
      const pt = svg.createSVGPoint();
      pt.x = evt.clientX; pt.y = evt.clientY;
      const p = pt.matrixTransform(svg.getScreenCTM().inverse());
      const i = Math.max(0, Math.min(rounds.length - 1, Math.round(((p.x - M.left) / iw) * (rounds.length - 1))));
      cross.setAttribute('x1', x(i)); cross.setAttribute('x2', x(i));
      cross.setAttribute('visibility', 'visible');
      dots.forEach((d, k) => { d.setAttribute('cx', x(i)); d.setAttribute('cy', y(series[k].values[i])); d.setAttribute('visibility', 'visible'); });
      const rows = series.map((s, k) => ({ s, v: s.values[i], c: PALETTE[k % PALETTE.length] })).sort((a, b) => b.v - a.v);
      tip.innerHTML = `<div class="tip-head">${esc(rounds[i])}${roundNames[i] ? ' · ' + esc(roundNames[i]) : ''}</div>` +
        rows.map((r) => `<div class="tip-row"><span class="sw" style="background:${r.c}"></span><span>${esc(r.s.label)}</span><b>${r.v}</b></div>`).join('');
      tip.hidden = false;
      const box = host.getBoundingClientRect();
      const left = evt.clientX - box.left;
      tip.style.left = `${left > box.width / 2 ? left - tip.offsetWidth - 14 : left + 14}px`;
      tip.style.top = `${Math.max(0, evt.clientY - box.top - tip.offsetHeight / 2)}px`;
    }
    function hide() {
      tip.hidden = true;
      cross.setAttribute('visibility', 'hidden');
      dots.forEach((d) => d.setAttribute('visibility', 'hidden'));
    }
    overlay.addEventListener('pointermove', show);
    overlay.addEventListener('pointerdown', show);
    overlay.addEventListener('pointerleave', hide);

    // legend
    const legend = document.createElement('div');
    legend.className = 'chart-legend';
    legend.innerHTML = series.map((s, i) => `<span><i style="background:${PALETTE[i % PALETTE.length]}"></i>${esc(s.label)}${s.note ? ` <small>${esc(s.note)}</small>` : ''}</span>`).join('');
    host.prepend(legend);
  }

  window.PWChart = { render, PALETTE };
})();
