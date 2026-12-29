/* =========================================================================
   standings.js — the standings page.

   Everything on this page is derived; nothing here writes to the pool. The
   numbers come from two places:
     - data/players.js  season totals, used when there is no history
     - data/history.js  season-to-date goals/assists at the end of each week,
                        which is what makes "as of week N" and the progression
                        charts possible

   Scoring itself lives in core.js (scoreRoster), so the draft page, this page
   and the tests all apply the league rule the same way.
   ========================================================================= */

/* ---- View state --------------------------------------------------------- */
let weekIdx    = WEEK_COUNT ? WEEK_COUNT - 1 : -1;  // -1 = no history, season totals
let openPooler = null;              // pooler id whose roster is expanded
const hidden   = new Set();         // poolers toggled off in the chart legend
let hotPooler  = null;              // pooler highlighted by hovering the legend
let sortKey    = 'pts';
let sortDir    = -1;                // -1 desc, 1 asc

/* SERIES.get(poolerId)[w] = score for that pooler at the end of week w. */
let SERIES = new Map();
/* RANKS[w].get(poolerId) = 1-based rank that week (ties share a rank). */
let RANKS  = [];

const SVGNS = 'http://www.w3.org/2000/svg';
function svgEl(tag, attrs) {
  const e = document.createElementNS(SVGNS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  return e;
}

function weekLabel(w) {
  if (w < 0 || !WEEKS[w]) return DATA.statsSeason ? DATA.statsSeason + ' (fin de saison)' : 'totaux de la saison';
  return 'Semaine ' + WEEKS[w].w + ' · ' + WEEKS[w].d;
}
function shortDate(d) { return d.slice(5).replace('-', '/'); }   // 2026-01-12 -> 01/12

function statsFor(w) { return w < 0 ? statsSeason() : statsAtWeek(w); }

function poolerColor(pl) { return colorFor(state.poolers.indexOf(pl)); }

/* =========================================================================
   Derived data
   ========================================================================= */
function computeSeries() {
  SERIES = new Map();
  RANKS  = [];

  const nWeeks = WEEK_COUNT || 1;

  for (const pl of state.poolers) {
    const arr = [];
    for (let w = 0; w < nWeeks; w++) {
      arr.push(scoreRoster(pl.picks, statsFor(WEEK_COUNT ? w : -1)));
    }
    SERIES.set(pl.id, arr);
  }

  for (let w = 0; w < nWeeks; w++) {
    const sorted = state.poolers
      .map(pl => {
        const sc = SERIES.get(pl.id)[w];
        return { id: pl.id, pts: sc.pts, p11: sc.p11, p12: sc.p12 };
      })
      // Le règlement : à égalité de points, c'est le 11e choix qui
      // départage, puis le 12e.
      .sort((a, b) => b.pts - a.pts || b.p11 - a.p11 || b.p12 - a.p12);

    const m = new Map();
    sorted.forEach((row, i) => {
      // Competition ranking: a TRUE tie shares the better rank (1,1,3...) --
      // true meaning the 11th and 12th picks could not separate them either.
      const prev = i > 0 ? sorted[i - 1] : null;
      const tied = prev && prev.pts === row.pts &&
                   prev.p11 === row.p11 && prev.p12 === row.p12;
      m.set(row.id, tied ? m.get(prev.id) : i + 1);
    });
    RANKS.push(m);
  }
}

function scoreAt(pl, w) {
  const arr = SERIES.get(pl.id);
  if (!arr) return null;
  return arr[Math.max(0, Math.min(w, arr.length - 1))];
}

/* Points added between the previous snapshot and this one. */
function weekGain(pl, w) {
  if (w <= 0) return scoreAt(pl, w) ? scoreAt(pl, w).pts : 0;
  return scoreAt(pl, w).pts - scoreAt(pl, w - 1).pts;
}

function rankAt(pl, w) {
  const m = RANKS[Math.max(0, Math.min(w, RANKS.length - 1))];
  return m ? m.get(pl.id) : 1;
}

/* Table rows for the currently selected week, in the current sort order. */
function tableRows() {
  const w = Math.max(0, weekIdx);
  const rows = state.poolers.map(pl => {
    const sc = scoreAt(pl, w);
    return {
      pl, sc,
      rank:  rankAt(pl, w),
      prev:  weekIdx > 0 ? rankAt(pl, w - 1) : null,
      gain:  weekGain(pl, w),
      best:  sc.rows[0] || null
    };
  });

  const key = {
    rank:  r => r.rank,
    pts:   r => r.sc.pts,
    g:     r => r.sc.g,
    a:     r => r.sc.a,
    bench: r => r.sc.total12 - r.sc.pts,
    gain:  r => r.gain,
    name:  r => r.pl.name.toLowerCase()
  }[sortKey] || (r => r.sc.pts);

  rows.sort((x, y) => {
    const a = key(x), b = key(y);
    const c = typeof a === 'string' ? a.localeCompare(b) : a - b;
    // Ties fall back to name so the order never wobbles between renders.
    if (c === 0) return x.pl.name.localeCompare(y.pl.name);
    return sortDir === -1 ? -c : c;
  });
  return rows;
}

/* =========================================================================
   Render
   ========================================================================= */
function render() {
  renderStamp(WEEK_COUNT ? WEEK_COUNT + ' semaines d’historique' : null);

  // Avant le premier match il n'y a pas de classement -- douze pooleurs a
  // zero point ne se classent pas. On le dit au lieu d'afficher le tableau
  // de l'an dernier sous le titre de cette saison.
  if (seasonNotStarted()) {
    const box = $('content');
    box.innerHTML = '';
    box.append(seasonPendingPanel(
      'Le classement apparaîtra dès les premiers points de la saison. ' +
      'Pour revoir une saison terminée, choisissez-la sur la ' +
      '<a href="index.html">page d’accueil</a>.'));
    $('toolbar').style.display = 'none';
    return;
  }

  if (!state.poolers.length) {
    $('content').innerHTML =
      '<div class="panel"><div class="empty-state">Aucun pooler.<br><br>' +
      'Ajoutez-les dans l’onglet <a href="pool.html">Repêchage</a>, ou utilisez ' +
      '<b>Données ▸ Importer JSON</b> ci-dessus pour charger un pool sauvegardé.</div></div>';
    $('toolbar').style.display = 'none';
    return;
  }

  computeSeries();
  $('toolbar').style.display = '';
  renderToolbar();

  $('content').innerHTML = '';
  $('content').append(cardsPanel(), tablePanel(), chartPanel(
    'Points au fil de la saison',
    'Total des 10 qui comptent après chaque semaine. Cliquez un nom pour l’isoler.',
    lineChart()
  ), chartPanel(
    'Position au fil de la saison',
    'La place de chaque pooler au classement, semaine par semaine. Plus haut est mieux.',
    bumpChart()
  ), chartPanel(
    'La course au classement',
    'Les pooleurs empilés selon leur rang. La case s’allonge avec les points ; ceux qui changent de place sortent de la pile et vont se replacer.',
    raceChart()
  ), chartPanel(
    'Points gagnés — ' + weekLabel(Math.max(0, weekIdx)),
    'Ce que chaque pooler a ajouté durant la semaine choisie seulement.',
    gainChart()
  ));
}

function onPoolImported() {
  openPooler = null;
  hidden.clear();
  weekIdx = WEEK_COUNT ? WEEK_COUNT - 1 : -1;
  render();
}

/* ---- Toolbar: the week selector ---------------------------------------- */
function renderToolbar() {
  const bar = $('toolbar');
  bar.innerHTML = '';

  if (!WEEK_COUNT) {
    bar.append(el('div', 'hint',
      'Aucun historique hebdomadaire — affichage des totaux de la saison. Exécutez build-history.ps1 pour les graphiques de progression.'));
    return;
  }

  bar.append(el('label', null, 'En date de'));

  const slider = document.createElement('input');
  slider.type = 'range';
  slider.min = 0;
  slider.max = WEEK_COUNT - 1;
  slider.value = Math.max(0, weekIdx);
  slider.style.width = '260px';
  slider.oninput = () => { weekIdx = +slider.value; render(); };
  bar.append(slider);

  const lab = el('b', null, weekLabel(Math.max(0, weekIdx)));
  lab.style.minWidth = '190px';
  bar.append(lab);

  const prev = el('button', null, '‹');
  prev.title = 'Semaine précédente';
  prev.disabled = weekIdx <= 0;
  prev.onclick = () => { weekIdx = Math.max(0, weekIdx - 1); render(); };

  const next = el('button', null, '›');
  next.title = 'Semaine suivante';
  next.disabled = weekIdx >= WEEK_COUNT - 1;
  next.onclick = () => { weekIdx = Math.min(WEEK_COUNT - 1, weekIdx + 1); render(); };

  const last = el('button', null, 'Dernière');
  last.disabled = weekIdx >= WEEK_COUNT - 1;
  last.onclick = () => { weekIdx = WEEK_COUNT - 1; render(); };

  bar.append(prev, next, last);
  bar.append(el('span', 'grow'));
  bar.append(el('span', 'hint', state.poolers.length + ' poolers · les ' +
    COUNTING_SIZE + ' meilleurs de ' + ROSTER_SIZE + ' comptent, au moins un D'));
}

/* ---- Summary cards ------------------------------------------------------ */
function cardsPanel() {
  const w    = Math.max(0, weekIdx);
  const rows = state.poolers.map(pl => ({ pl, sc: scoreAt(pl, w), gain: weekGain(pl, w) }));
  const lead = rows.slice().sort((a, b) => b.sc.pts - a.sc.pts);
  const hot  = rows.slice().sort((a, b) => b.gain - a.gain)[0];

  // Best single player owned by anyone, at this point in the season.
  let star = null;
  for (const r of rows) {
    for (const p of r.sc.rows) {
      if (!star || p.pts > star.p.pts) star = { p, owner: r.pl };
    }
  }

  const box = el('div', 'cards');

  const gap = lead.length > 1 ? lead[0].sc.pts - lead[1].sc.pts : 0;
  box.append(card('Meneur', lead[0].pl.name,
    lead[0].sc.pts + ' pts' + (lead.length > 1 ? ' · +' + gap + ' sur ' + lead[1].pl.name : '')));

  if (WEEK_COUNT && weekIdx > 0) {
    box.append(card('Meilleure semaine', hot.pl.name, '+' + hot.gain + ' pts cette semaine'));
  }

  if (star) {
    box.append(card('Meilleur joueur', star.p.name,
      star.p.pts + ' pts · ' + star.p.pos + ' ' + star.p.team + ' · ' + star.owner.name));
  }

  const spread = lead.length ? lead[0].sc.pts - lead[lead.length - 1].sc.pts : 0;
  box.append(card('Écart', spread + ' pts', 'du premier au dernier'));

  return box;
}

function card(k, v, s) {
  const c = el('div', 'card');
  c.append(el('div', 'k', k), el('div', 'v', v), el('div', 's', s));
  return c;
}

/* ---- The standings table ------------------------------------------------ */
function tablePanel() {
  const panel = el('div', 'panel');
  const h = el('h2', null, 'Classement ');
  h.append(el('span', 'note', '— ' + weekLabel(Math.max(0, weekIdx)) + ' · cliquez une ligne pour l’alignement'));
  panel.append(h);

  const table = el('table', 'standings');
  const thead = el('thead');
  const tr    = el('tr');

  // tip : l'infobulle de l'en-tête. Les colonnes sont abrégées pour tenir
  // sur un téléphone ; « Sur le banc » surtout ne s'explique pas tout seul.
  const cols = [
    { k: 'rank',  t: '#',        cls: '',
      tip: 'Rang au classement. La flèche compare à la semaine précédente.' },
    { k: 'name',  t: 'Pooler',   cls: '',
      tip: 'Le pooleur. Cliquez une ligne pour voir son alignement.' },
    { k: 'pts',   t: 'Points',   cls: 'right',
      tip: 'Total des ' + COUNTING_SIZE + ' meilleurs joueurs sur ' + ROSTER_SIZE +
           ' (buts + passes), dont au moins un défenseur. C’est ce qui décide du classement.' },
    { k: 'g',     t: 'B',        cls: 'right',
      tip: 'Buts des ' + COUNTING_SIZE + ' joueurs qui comptent.' },
    { k: 'a',     t: 'A',        cls: 'right',
      tip: 'Passes (aides) des ' + COUNTING_SIZE + ' joueurs qui comptent.' },
    { k: 'gain',  t: 'Δ semaine', cls: 'right',
      tip: 'Points gagnés pendant la semaine affichée.' },
    { k: 'bench', t: 'Sur le banc', cls: 'right',
      tip: 'Points marqués par les joueurs qui ne comptent pas — ceux qui restent ' +
           'hors des ' + COUNTING_SIZE + ' meilleurs. Des points perdus : plus le ' +
           'chiffre est gros, plus le banc est fort.' },
    { k: null,    t: 'Meilleur joueur', cls: '',
      tip: 'Le joueur de l’alignement qui a le plus de points.' }
  ];

  for (const c of cols) {
    const th = el('th', c.cls + (c.k ? ' sortable' : ''), c.t + (sortKey === c.k ? (sortDir === -1 ? ' ▾' : ' ▴') : ''));
    th.title = c.tip + (c.k ? ' Cliquez pour trier.' : '');
    if (c.k) th.onclick = () => {
      if (sortKey === c.k) sortDir = -sortDir;
      else { sortKey = c.k; sortDir = c.k === 'name' ? 1 : -1; }
      render();
    };
    tr.append(th);
  }
  thead.append(tr);
  table.append(thead);

  const tbody = el('tbody');
  const rows  = tableRows();
  const max   = Math.max(1, ...rows.map(r => r.sc.pts));

  for (const r of rows) {
    const tr = el('tr', openPooler === r.pl.id ? 'open' : '');
    tr.onclick = () => { openPooler = openPooler === r.pl.id ? null : r.pl.id; render(); };

    /* rank + movement */
    const tdRank = el('td');
    const rk = el('span', 'rank' + (r.rank <= 3 ? ' r' + r.rank : ''), String(r.rank));
    tdRank.append(rk);
    if (r.prev !== null) {
      const d = r.prev - r.rank;
      const mv = el('span', 'move ' + (d > 0 ? 'up' : d < 0 ? 'down' : 'flat'),
        d > 0 ? ' ▲' + d : d < 0 ? ' ▼' + (-d) : ' –');
      mv.title = d === 0 ? 'Aucun changement depuis la semaine dernière' : 'Était ' + r.prev + ' la semaine dernière';
      tdRank.append(mv);
    }
    tr.append(tdRank);

    /* name */
    const tdName = el('td');
    const who = el('div', 'who-cell');
    const chip = el('span', 'chip');
    chip.style.background = poolerColor(r.pl);
    const nm = el('div');
    nm.append(el('div', 'nm', r.pl.name));
    const notes = [];
    if (!r.sc.complete) notes.push(r.sc.rows.length + '/' + ROSTER_SIZE + ' choix');
    if (!r.sc.legal)    notes.push('aucun défenseur — non pointable');
    else if (r.sc.forcedD) notes.push('la règle du D coûte ' + r.sc.forcedD.cost + ' pts');
    if (notes.length) nm.append(el('div', 'sub', notes.join(' · ')));
    who.append(chip, nm);
    tdName.append(who);
    tr.append(tdName);

    /* points, with a bar showing the gap to the leader */
    const tdPts = el('td', 'right');
    const bar = el('div', 'ptsbar');
    const fill = el('div', 'fill');
    fill.style.width = Math.round((r.sc.pts / max) * 100) + '%';
    fill.style.background = poolerColor(r.pl);
    fill.style.opacity = '.30';
    bar.append(fill, el('span', 'val', String(r.sc.pts)));
    tdPts.append(bar);
    tr.append(tdPts);

    tr.append(el('td', 'right', String(r.sc.g)));
    tr.append(el('td', 'right', String(r.sc.a)));
    // "up", not "pos": .pos is the position-badge style and would paint a grey
    // chip background across the whole cell.
    tr.append(el('td', 'right delta' + (r.gain > 0 ? ' up' : ''), r.gain > 0 ? '+' + r.gain : String(r.gain)));
    tr.append(el('td', 'right', String(r.sc.total12 - r.sc.pts)));

    const bestTxt = r.best ? r.best.name + '  ' + r.best.pts : '—';
    const tdBest = el('td', null, bestTxt);
    if (r.best) tdBest.title = r.best.pos + ' · ' + r.best.team;
    tr.append(tdBest);

    tbody.append(tr);

    if (openPooler === r.pl.id) tbody.append(rosterDetail(r));
  }

  table.append(tbody);
  const wrap = el('div', 'tablewrap');
  wrap.append(table);
  panel.append(wrap);
  return panel;
}

/* The expanded roster under a clicked row. */
function rosterDetail(r) {
  const tr = el('tr', 'detail');
  const td = el('td');
  td.colSpan = 8;
  const inner = el('div', 'inner');

  const head = el('div', 'hint');
  head.style.marginBottom = '8px';
  head.textContent = 'Les ' + r.sc.counting.length + ' qui comptent · ' +
    r.sc.pts + ' pts (' + r.sc.g + 'G ' + r.sc.a + 'A) · ' +
    (r.sc.total12 - r.sc.pts) + ' pts laissés sur le banc';
  inner.append(head);

  if (r.sc.forcedD) {
    inner.append(banner('Les 10 meilleurs étaient tous des avants, donc ' + r.sc.forcedD.in.name +
      ' (D, ' + r.sc.forcedD.in.pts + ') prend la dernière place à ' +
      r.sc.forcedD.out.name + ' (' + r.sc.forcedD.out.pts + '). Coût : ' +
      r.sc.forcedD.cost + ' pts.'));
  } else if (!r.sc.legal) {
    inner.append(banner('⚠ Aucun défenseur dans cet alignement : il ne peut pas être pointé légalement.'));
  }

  const grid = el('div', 'rosterGrid');
  const line = (p, counts) => {
    const d = el('div', 'rline ' + (counts ? 'counts' : 'benched'));
    d.append(el('span', 'pos ' + p.pos, p.pos), el('span', 'nm', p.name));
    // Only the D the rule dragged in gets the tag. A defenseman who made the
    // top 10 on points alone is there on merit and needs no explanation.
    if (counts && r.sc.forcedD && r.sc.forcedD.in.id === p.id) {
      const t = el('span', 'tag', 'case D');
      t.title = 'Dans les 10 qui comptent uniquement parce qu’au moins un D est exigé';
      d.append(t);
    }
    const via = acquiredBy(r.pl, p.id);
    if (via) {
      const t = el('span', 'tag trade', '⇄ ' + tradeDate(via));
      t.title = 'Acquis le ' + tradeDate(via) + ' en échange de ' + via.out +
        ' — ses points de toute la saison comptent';
      d.append(t);
    }
    const pts = el('span', 'pts', String(p.pts));
    pts.title = p.g + 'G + ' + p.a + 'A';
    d.append(pts);
    return d;
  };
  r.sc.counting.forEach(p => grid.append(line(p, true)));
  r.sc.bench.forEach(p => grid.append(line(p, false)));
  inner.append(grid);

  const foot = el('div', 'hint');
  foot.style.marginTop = '8px';
  foot.textContent = 'Les lignes en surbrillance sont les ' + COUNTING_SIZE + ' qui comptent ; les lignes pâles sont laissées de côté.';
  inner.append(foot);

  const done = tradesOf(r.pl);
  if (done.length) {
    const h = el('div', 'hint', done.length === 1 ? '1 échange' : done.length + ' échanges');
    h.style.marginTop = '12px';
    inner.append(h, tradeList(done));
  }

  td.append(inner);
  tr.append(td);
  return tr;
}

function banner(text, ok) {
  return el('div', 'banner' + (ok ? ' ok' : ''), text);
}

/* =========================================================================
   Charts

   Hand-rolled SVG rather than a charting library: a file:// page cannot pull
   a CDN bundle, and vendoring one in would dwarf everything else here.
   ========================================================================= */
function chartPanel(title, note, body) {
  const panel = el('div', 'panel');
  const h = el('h2', null, title + ' ');
  if (note) h.append(el('span', 'note', '— ' + note));
  panel.append(h);
  if (body) panel.append(body);
  return panel;
}

/* Shared: which poolers are drawn, in table order. */
function shownPoolers() {
  return state.poolers.filter(pl => !hidden.has(pl.id));
}

function legend() {
  const box = el('div', 'legend');
  for (const pl of state.poolers) {
    const item = el('div', 'item' + (hidden.has(pl.id) ? ' off' : ''));
    const chip = el('span', 'chip');
    chip.style.background = poolerColor(pl);
    item.append(chip, el('span', null, pl.name));
    item.title = 'Cliquez pour afficher/masquer · double-cliquez pour isoler';
    item.onclick = () => {
      if (hidden.has(pl.id)) hidden.delete(pl.id); else hidden.add(pl.id);
      render();
    };
    item.ondblclick = () => {
      // Isolate this pooler; double-clicking the isolated one brings everyone back.
      const shown = shownPoolers();
      const alreadyAlone = shown.length === 1 && shown[0].id === pl.id;
      hidden.clear();
      if (!alreadyAlone) state.poolers.forEach(o => { if (o.id !== pl.id) hidden.add(o.id); });
      render();
    };
    item.onmouseenter = () => { hotPooler = pl.id; repaintHighlight(); };
    item.onmouseleave = () => { hotPooler = null;  repaintHighlight(); };
    box.append(item);
  }
  return box;
}

/* Dim every line except the hovered one, without rebuilding the SVG. */
function repaintHighlight() {
  document.querySelectorAll('svg.chart .line, svg.chart .dot').forEach(e => {
    const id = e.getAttribute('data-pooler');
    e.classList.toggle('dim', !!hotPooler && id !== hotPooler);
    e.classList.toggle('hot', !!hotPooler && id === hotPooler);
  });
}

/* ---- 1. Cumulative points, week by week -------------------------------- */
function lineChart() {
  if (!WEEK_COUNT) return el('div', 'hint', 'Aucun historique hebdomadaire.');

  const wrap = el('div', 'chartwrap');
  const W = 920, H = 360, m = { l: 46, r: 18, t: 14, b: 30 };
  const iw = W - m.l - m.r, ih = H - m.t - m.b;

  const poolers = shownPoolers();
  const maxPts = Math.max(10, ...poolers.map(pl => scoreAt(pl, WEEK_COUNT - 1).pts));
  const yMax = Math.ceil(maxPts / 100) * 100;

  const x = i => m.l + (WEEK_COUNT === 1 ? iw / 2 : (i * iw) / (WEEK_COUNT - 1));
  const y = v => m.t + ih - (v / yMax) * ih;

  const svg = svgEl('svg', { class: 'chart', viewBox: '0 0 ' + W + ' ' + H, preserveAspectRatio: 'xMidYMid meet' });

  /* grid + y labels */
  for (let i = 0; i <= 5; i++) {
    const v = (yMax / 5) * i;
    svg.append(svgEl('line', { class: 'grid', x1: m.l, x2: W - m.r, y1: y(v), y2: y(v) }));
    const t = svgEl('text', { x: m.l - 8, y: y(v) + 4, 'text-anchor': 'end' });
    t.textContent = v;
    svg.append(t);
  }

  /* x labels: every 4th week, plus the last */
  WEEKS.forEach((w, i) => {
    if (i % 4 !== 0 && i !== WEEK_COUNT - 1) return;
    const t = svgEl('text', { x: x(i), y: H - 10, 'text-anchor': 'middle' });
    t.textContent = shortDate(w.d);
    svg.append(t);
  });

  /* one path per pooler */
  for (const pl of poolers) {
    const pts = [];
    for (let i = 0; i < WEEK_COUNT; i++) pts.push(x(i) + ',' + y(scoreAt(pl, i).pts));
    svg.append(svgEl('path', {
      class: 'line', d: 'M' + pts.join('L'),
      stroke: poolerColor(pl), 'data-pooler': pl.id
    }));
  }

  /* the selected week gets a marker line */
  if (weekIdx >= 0) {
    svg.append(svgEl('line', {
      class: 'cursor-line', x1: x(weekIdx), x2: x(weekIdx), y1: m.t, y2: m.t + ih
    }));
    for (const pl of poolers) {
      svg.append(svgEl('circle', {
        class: 'dot', cx: x(weekIdx), cy: y(scoreAt(pl, weekIdx).pts), r: 3.5,
        fill: poolerColor(pl), 'data-pooler': pl.id
      }));
    }
  }

  /* invisible bands: hovering one shows every pooler's standing that week */
  const tip = el('div', 'tooltip');
  tip.style.display = 'none';
  const bandW = iw / Math.max(1, WEEK_COUNT - 1);
  WEEKS.forEach((w, i) => {
    const band = svgEl('rect', {
      class: 'hover-band', x: x(i) - bandW / 2, y: m.t, width: bandW, height: ih
    });
    band.addEventListener('mousemove', ev => showTip(ev, i));
    band.addEventListener('mouseleave', () => { tip.style.display = 'none'; });
    band.addEventListener('click', () => { weekIdx = i; render(); });
    svg.append(band);
  });

  function showTip(ev, i) {
    const rows = shownPoolers()
      .map(pl => ({ pl, pts: scoreAt(pl, i).pts, gain: weekGain(pl, i) }))
      .sort((a, b) => b.pts - a.pts)
      .slice(0, 12);

    tip.innerHTML = '';
    tip.append(el('div', 't-head', weekLabel(i)));
    for (const r of rows) {
      const line = el('div', 't-row');
      const chip = el('span', 'chip');
      chip.style.background = poolerColor(r.pl);
      line.append(chip, el('span', null, r.pl.name),
                  el('span', 'v', r.pts + (r.gain ? '  (+' + r.gain + ')' : '')));
      tip.append(line);
    }

    const box = wrap.getBoundingClientRect();
    tip.style.display = '';
    const left = ev.clientX - box.left + 14;
    tip.style.left = Math.min(left, box.width - 210) + 'px';
    tip.style.top  = Math.max(4, ev.clientY - box.top - 20) + 'px';
  }

  wrap.append(svg, tip);

  const holder = el('div');
  holder.append(wrap, legend());
  return holder;
}

/* ---- 2. Rank over time (bump chart) ------------------------------------ */
function bumpChart() {
  if (!WEEK_COUNT) return el('div', 'hint', 'Aucun historique hebdomadaire.');

  const poolers = shownPoolers();
  const n = state.poolers.length;
  const W = 920, rowH = 24;
  const m = { l: 46, r: 120, t: 14, b: 30 };
  const H = m.t + m.b + rowH * n;
  const iw = W - m.l - m.r, ih = rowH * n;

  const x = i => m.l + (WEEK_COUNT === 1 ? iw / 2 : (i * iw) / (WEEK_COUNT - 1));
  const y = r => m.t + (r - 0.5) * rowH;      // rank 1 at the top

  const svg = svgEl('svg', { class: 'chart', viewBox: '0 0 ' + W + ' ' + H, preserveAspectRatio: 'xMidYMid meet' });

  for (let r = 1; r <= n; r++) {
    svg.append(svgEl('line', { class: 'grid', x1: m.l, x2: W - m.r, y1: y(r), y2: y(r) }));
    const t = svgEl('text', { x: m.l - 8, y: y(r) + 4, 'text-anchor': 'end' });
    t.textContent = r;
    svg.append(t);
  }

  WEEKS.forEach((w, i) => {
    if (i % 4 !== 0 && i !== WEEK_COUNT - 1) return;
    const t = svgEl('text', { x: x(i), y: H - 10, 'text-anchor': 'middle' });
    t.textContent = shortDate(w.d);
    svg.append(t);
  });

  /* The lines sit in a clipped group so the replay can reveal them left to
     right. At rest the clip covers the whole chart and changes nothing. */
  const clip = svgEl('clipPath', { id: 'bumpClip' });
  const clipRect = svgEl('rect', { x: 0, y: 0, width: W, height: H });
  clip.append(clipRect);
  const defs = svgEl('defs', {});
  defs.append(clip);
  svg.append(defs);
  const linesG = svgEl('g', { 'clip-path': 'url(#bumpClip)' });
  svg.append(linesG);

  const labels = [];
  for (const pl of poolers) {
    const pts = [];
    for (let i = 0; i < WEEK_COUNT; i++) pts.push(x(i) + ',' + y(rankAt(pl, i)));
    linesG.append(svgEl('path', {
      class: 'line', d: 'M' + pts.join('L'),
      stroke: poolerColor(pl), 'data-pooler': pl.id
    }));

    // Name at the right edge, at that pooler's final position.
    const last = rankAt(pl, WEEK_COUNT - 1);
    const t = svgEl('text', { class: 'lbl', x: W - m.r + 10, y: y(last) + 4, 'data-pooler': pl.id });
    t.setAttribute('fill', poolerColor(pl));
    t.textContent = pl.name;
    svg.append(t);
    labels.push({ pl, t });
  }

  // The week marker and its dots, hidden while the replay runs.
  const cursorG = svgEl('g', {});
  if (weekIdx >= 0) {
    cursorG.append(svgEl('line', { class: 'cursor-line', x1: x(weekIdx), x2: x(weekIdx), y1: m.t, y2: m.t + ih }));
    for (const pl of poolers) {
      cursorG.append(svgEl('circle', {
        class: 'dot', cx: x(weekIdx), cy: y(rankAt(pl, weekIdx)), r: 4,
        fill: poolerColor(pl), 'data-pooler': pl.id
      }));
    }
  }
  svg.append(cursorG);

  const wrap = el('div', 'chartwrap');
  wrap.append(svg);
  if (WEEK_COUNT < 2) return wrap;

  /* ---- Replay: draw the season from week 1 to the latest one ----------
     t runs from 0 to WEEK_COUNT-1 in fractional weeks. Each name rides the
     tip of its own line; because the lines are straight segments between
     weeks, interpolating the rank linearly keeps the dot exactly on the line.
     Any render() (slider, legend) replaces this SVG, and the loop notices it
     is detached and stops by itself. */
  const heads = svgEl('g', {});
  svg.append(heads);

  const msPerWeek = Math.min(1200, Math.max(500, 18000 / WEEK_COUNT));
  const btn = el('button', null, '▶ Rejouer la saison');
  btn.className = 'replay-btn';
  const readout = el('span', 'hint replay-week', '');
  let t = WEEK_COUNT - 1, playing = false, lastTs = 0, frame = 0;

  // The timeline: fractional weeks, so dragging glides between weeks the
  // same way the replay does instead of jumping a whole week at a time.
  const scrub = document.createElement('input');
  scrub.type = 'range';
  scrub.className = 'replay-scrub';
  scrub.min = 0;
  scrub.max = WEEK_COUNT - 1;
  scrub.step = 0.01;
  scrub.value = WEEK_COUNT - 1;
  scrub.title = 'Glissez pour parcourir la saison';
  scrub.oninput = () => {
    if (playing) { playing = false; cancelAnimationFrame(frame); }
    t = +scrub.value;
    if (t >= WEEK_COUNT - 1) { finish(); return; }
    cursorG.style.display = 'none';
    btn.textContent = '▶ Reprendre';
    draw();
  };

  function draw() {
    const i0 = Math.floor(t), i1 = Math.min(WEEK_COUNT - 1, i0 + 1), f = t - i0;
    const xt = x(i0) + (x(i1) - x(i0)) * f;
    clipRect.setAttribute('width', xt + 2);
    heads.innerHTML = '';
    for (const { pl, t: lbl } of labels) {
      const yt = y(rankAt(pl, i0)) + (y(rankAt(pl, i1)) - y(rankAt(pl, i0))) * f;
      lbl.setAttribute('x', xt + 10);
      lbl.setAttribute('y', yt + 4);
      heads.append(svgEl('circle', {
        class: 'dot', cx: xt, cy: yt, r: 4, fill: poolerColor(pl), 'data-pooler': pl.id
      }));
    }
    readout.textContent = weekLabel(Math.round(t));
    scrub.value = t;
  }

  function finish() {
    playing = false;
    t = WEEK_COUNT - 1;
    clipRect.setAttribute('width', W);
    heads.innerHTML = '';
    for (const { pl, t: lbl } of labels) {
      lbl.setAttribute('x', W - m.r + 10);
      lbl.setAttribute('y', y(rankAt(pl, WEEK_COUNT - 1)) + 4);
    }
    cursorG.style.display = '';
    btn.textContent = '▶ Rejouer la saison';
    readout.textContent = '';
    scrub.value = WEEK_COUNT - 1;
  }

  function step(ts) {
    if (!playing || !svg.isConnected) return;
    // The first frame's timestamp can predate the performance.now() taken at
    // the click; a negative step would ask for week -1.
    if (lastTs === null) lastTs = ts;
    t = Math.min(WEEK_COUNT - 1, Math.max(0, t + (ts - lastTs) / msPerWeek));
    lastTs = ts;
    draw();
    if (t >= WEEK_COUNT - 1) { finish(); return; }
    frame = requestAnimationFrame(step);
  }

  btn.onclick = () => {
    if (playing) {                       // pause
      playing = false;
      cancelAnimationFrame(frame);
      btn.textContent = '▶ Reprendre';
      return;
    }
    if (t >= WEEK_COUNT - 1) t = 0;      // finished or never started: from the top
    playing = true;
    cursorG.style.display = 'none';
    btn.textContent = '❚❚ Pause';
    draw();
    lastTs = null;
    frame = requestAnimationFrame(step);
  };

  const bar = el('div', 'replay-bar');
  bar.append(btn, scrub, readout);
  const holder = el('div');
  holder.append(bar, wrap);
  return holder;
}

/* ---- 3. The moving stack (bar race) ------------------------------------
   One row per pooler, stacked in ranking order and as wide as its points. The
   season flows without stopping: whoever passes another is lifted out of the
   stack, carried to the new slot and put back, while the others close ranks.

   Plain HTML rows rather than SVG, so names keep their size on a phone. */

/* RACE order for every week: pooler ids, best first. A true tie has no order
   of its own, so tied poolers keep last week's -- nobody moves for nothing. */
function raceOrders() {
  const orders = [];
  let prev = state.poolers.map(pl => pl.id);
  for (let w = 0; w < WEEK_COUNT; w++) {
    const before = prev;
    prev = before.slice().sort((a, b) =>
      RANKS[w].get(a) - RANKS[w].get(b) || before.indexOf(a) - before.indexOf(b));
    orders.push(prev);
  }
  return orders;
}

/* The fewest names to lift out so the rest can stay stacked in the order they
   already have: everybody outside the longest run whose order is unchanged.
   When two just swap, either would do; the one going up is lifted. */
function raceLifted(from, to) {
  const old  = to.map(id => from.indexOf(id));
  const best = [], back = [];
  let end = -1;
  for (let i = 0; i < to.length; i++) {
    best[i] = 0; back[i] = -1;
    for (let j = 0; j < i; j++) {
      if (old[j] < old[i] && best[j] > best[i]) { best[i] = best[j]; back[i] = j; }
    }
    best[i] += old[i] > i ? 100 : 101;
    if (end < 0 || best[i] > best[end]) end = i;
  }
  const stay = new Set();
  for (let i = end; i >= 0; i = back[i]) stay.add(to[i]);
  return new Set(to.filter(id => !stay.has(id)));
}

function raceChart() {
  if (!WEEK_COUNT) return el('div', 'hint', 'Aucun historique hebdomadaire.');

  const ROW = 36, LIFT_X = 22, MS_PER_WEEK = 1750;
  const still = window.matchMedia &&
                window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const orders = raceOrders();
  const lastW  = WEEK_COUNT - 1;
  // One scale for the whole season, so a row only ever grows.
  const maxPts = Math.max(1, ...state.poolers.map(pl => scoreAt(pl, lastW).pts));

  const stack = el('div', 'race');
  stack.style.height = ROW * state.poolers.length + 'px';

  const rows = new Map();
  for (const pl of state.poolers) {
    const row = el('div', 'race-row');
    row.setAttribute('data-pooler', pl.id);
    // The dark skin's hues are bright and the light skin's deep, so the text
    // on them goes the other way round.
    row.style.background = poolerColor(pl);
    row.style.color = poolerColors() === POOLER_COLORS_DARK ? '#0B1117' : '#FFFFFF';
    const pts = el('span', 'race-pts');
    row.append(el('span', 'race-name', pl.name), pts);
    stack.append(row);
    // x, y: where the row is drawn. slot: where it belongs.
    rows.set(pl.id, { pl, row, pts, now: 0, slot: 0, x: 0, y: 0, lifted: false });
  }

  /* t is the season clock, in fractional weeks. Points run in a straight line
     between two weekly snapshots, and a name moves at the moment it passes
     another rather than at the end of the week. */
  let t = 0, order = null, playing = false, looping = false, lastTs = null;

  function draw(snap) {
    const at = still ? Math.floor(t) : t;
    const i0 = Math.floor(at), i1 = Math.min(lastW, i0 + 1), f = at - i0;
    rows.forEach(r => {
      const a = scoreAt(r.pl, i0).pts, b = scoreAt(r.pl, i1).pts;
      r.now = a + (b - a) * f;
      r.pts.textContent = Math.round(r.now);
      // The base width is the room the name and the total need.
      r.row.style.width = 'calc(150px + (100% - 150px) * ' + (r.now / maxPts).toFixed(5) + ')';
    });

    // On a snapshot the official order applies, tiebreaks included. Between
    // two, equal points change nothing: one has to be ahead to pass.
    const from = order || orders[i0];
    const to = f === 0 ? orders[i0] : from.slice().sort((a, b) =>
      rows.get(b).now - rows.get(a).now || from.indexOf(a) - from.indexOf(b));
    const lifted = raceLifted(from, to);
    order = to;
    to.forEach((id, i) => {
      const r = rows.get(id);
      r.slot = i;
      r.row.setAttribute('data-slot', i);
      if (lifted.has(id)) r.lifted = true;
      if (snap || still) { r.x = 0; r.y = i * ROW; r.lifted = false; place(r); }
    });

    scrub.value = t;
    readout.textContent = weekLabel(Math.round(at));
  }

  function place(r) {
    r.row.style.transform = 'translate(' + r.x.toFixed(2) + 'px, ' + r.y.toFixed(2) + 'px)';
    r.row.classList.toggle('lifted', r.lifted);
  }

  /* Each row closes a share of the remaining distance every frame, so a new
     target mid-move just bends the path: no restart, no jump. A lifted row
     goes out quickly, then comes back in once it reaches its slot. */
  function glide(dt) {
    let moving = false;
    rows.forEach(r => {
      const ty = r.slot * ROW;
      if (r.lifted && Math.abs(ty - r.y) < 3) r.lifted = false;
      const tx = r.lifted ? LIFT_X : 0;
      if (r.x === tx && r.y === ty) { place(r); return; }
      r.x += (tx - r.x) * (1 - Math.exp(-dt / 80));
      r.y += (ty - r.y) * (1 - Math.exp(-dt / 170));
      if (Math.abs(tx - r.x) < 0.3) r.x = tx;
      if (Math.abs(ty - r.y) < 0.3) r.y = ty;
      place(r);
      moving = true;
    });
    return moving;
  }

  /* Runs while the season plays or a row is still on its way. Any render()
     replaces this panel; the detached one stops by itself. */
  function step(ts) {
    if (!stack.isConnected) { looping = false; return; }
    // Capped, so coming back from another tab resumes instead of leaping.
    const dt = lastTs === null ? 0 : Math.min(100, Math.max(0, ts - lastTs));
    lastTs = ts;
    if (playing) {
      t = Math.min(lastW, t + dt / MS_PER_WEEK);
      draw(false);
      if (t >= lastW) { playing = false; relabel(); }
    }
    const moving = glide(dt);
    if (playing || moving) requestAnimationFrame(step);
    else looping = false;
  }
  function run() {
    if (looping) return;
    looping = true;
    lastTs = null;
    requestAnimationFrame(step);
  }

  const btn = el('button', 'replay-btn race-btn');
  const readout = el('span', 'hint replay-week');
  const scrub = document.createElement('input');
  scrub.type = 'range';
  scrub.className = 'replay-scrub race-scrub';
  scrub.min = 0;
  scrub.max = lastW;
  scrub.step = 0.01;
  scrub.title = 'Glissez pour parcourir la saison';
  scrub.setAttribute('aria-label', 'Semaine affichée');

  function relabel() {
    btn.textContent = playing ? '❚❚ Pause'
      : t >= lastW || t === 0 ? '▶ Rejouer la saison' : '▶ Reprendre';
  }

  btn.onclick = () => {
    playing = !playing;
    if (playing) {
      if (t >= lastW) { t = 0; order = null; draw(true); }   // from the top
      run();
    }
    relabel();
  };
  scrub.oninput = () => {
    playing = false;
    t = +scrub.value;
    draw(false);
    run();
    relabel();
  };

  t = Math.max(0, weekIdx);
  draw(true);
  relabel();

  const holder = el('div');
  if (WEEK_COUNT > 1) {
    const bar = el('div', 'replay-bar');
    bar.append(btn, scrub, readout);
    holder.append(bar);
  }
  holder.append(stack);
  return holder;
}

/* ---- 4. Points gained in the selected week ----------------------------- */
function gainChart() {
  const w = Math.max(0, weekIdx);
  if (!WEEK_COUNT) return el('div', 'hint', 'Aucun historique hebdomadaire.');
  if (w === 0) return el('div', 'hint', 'La semaine 1 est le premier relève — il n’y a pas de semaine précédente à comparer.');

  const rows = state.poolers
    .map(pl => ({ pl, gain: weekGain(pl, w) }))
    .sort((a, b) => b.gain - a.gain);

  const rowH = 26, W = 920, m = { l: 110, r: 40, t: 8, b: 8 };
  const H = m.t + m.b + rows.length * rowH;
  const iw = W - m.l - m.r;
  const max = Math.max(1, ...rows.map(r => r.gain));

  const svg = svgEl('svg', { class: 'chart', viewBox: '0 0 ' + W + ' ' + H, preserveAspectRatio: 'xMidYMid meet' });

  rows.forEach((r, i) => {
    const yy = m.t + i * rowH;
    const nameT = svgEl('text', { x: m.l - 10, y: yy + rowH / 2 + 4, 'text-anchor': 'end', class: 'lbl' });
    nameT.textContent = r.pl.name;
    svg.append(nameT);

    const bw = Math.max(1, (r.gain / max) * iw);
    svg.append(svgEl('rect', {
      class: 'bar', x: m.l, y: yy + 4, width: bw, height: rowH - 10,
      fill: poolerColor(r.pl), opacity: .8, 'data-pooler': r.pl.id
    }));

    const v = svgEl('text', { x: m.l + bw + 8, y: yy + rowH / 2 + 4 });
    v.textContent = '+' + r.gain;
    svg.append(v);
  });

  const wrap = el('div', 'chartwrap');
  wrap.append(svg);
  return wrap;
}

/* ---- Go ---------------------------------------------------------------- */
wireImportExport();   /* the hidden file input behind Data > Import */
wireDataMenu();
wireSeasonBadge();
wireRecordsLink();
wireThemeToggle();
wireAutoRefresh();
wirePublishedBadge();
render();
