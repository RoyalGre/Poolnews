/* =========================================================================
   agents-libres.js — the Agents libres tab: the 50 best skaters nobody owns,
   each with a "potentiel" for the rest of the season.

   Free = on no pooler's CURRENT roster (core.js replays the trades first), so
   a player dropped in a trade shows up here by himself. No goalies.

   The projected total comes from projection.js, shared with Échanges.

   The level then asks the only question that matters to a pooler: at the end,
   how many rosters would he crack the counting 10 of? scoreRoster() answers.
   Since the incoming player counts his whole season, it is his final TOTAL
   that is compared, not what he does from here on.
   ========================================================================= */

const TOP_N      = 50;
const FORM_WEEKS = 4;      // window of the "en feu" / "au ralenti" remarks

const fr = (n, d) => n.toFixed(d).replace('.', ',');

/* How many poolers would count him at the end if he replaced their weakest
   projected pick. */
function helpsHowMany(id) {
  let n = 0;
  state.poolers.forEach(pl => {
    const ids = filledIds(pl);
    if (ids.length < ROSTER_SIZE) return;
    const rows = scoreRoster(ids, projStat).rows;
    const weakest = rows[rows.length - 1].id;
    const after = scoreRoster(ids.map(x => (x === weakest ? id : x)), projStat);
    if (after.counting.some(r => r.id === id)) n++;
  });
  return n;
}

/* The level, with the icon and word that carry it -- never colour alone. */
function levelOf(helps) {
  const share = state.poolers.length ? helps / state.poolers.length : 0;
  if (share >= 0.5)  return { rank: 3, cls: 'ok',   icon: '▲', txt: 'Élevé' };
  if (share >= 0.25) return { rank: 2, cls: 'mid',  icon: '●', txt: 'Bon' };
  if (helps > 0)     return { rank: 1, cls: 'warn', icon: '◐', txt: 'Moyen' };
  return { rank: 0, cls: 'gone', icon: '▽', txt: 'Faible' };
}

/* ---- why: one or two short remarks, most telling first ------------------- */

function remarks(p) {
  const out = [], a = ADV.get(p.i), pv = PREV.get(p.i);
  const pts = ptsAt(LAST_W, p.i);

  if (a && a.gp >= 10) {
    const now = a.pts / a.gp;
    if (pv && pv.gp >= PREV_MIN_GP) {
      const was = pv.pts / pv.gp;
      const cmp = fr(now, 2) + ' pt/match contre ' + fr(was, 2) + ' en ' + PREV_LABEL;
      if (was >= now * 1.2)      out.push('Sous son niveau, peut rebondir (' + cmp + ')');
      else if (now >= was * 1.2) out.push('Au-dessus de son niveau, un recul est possible (' + cmp + ')');
      else                       out.push('Fidèle à son niveau (' + cmp + ')');
    } else {
      out.push('Peu ou pas joué en ' + (PREV_LABEL || 'saison précédente') + ' : projection plus incertaine');
    }
  }

  if (WEEK_COUNT > FORM_WEEKS) {
    const recent = pts - ptsAt(LAST_W - FORM_WEEKS, p.i);
    const usual  = pts / weeksPlayed(LAST_W) * FORM_WEEKS;
    if (recent >= usual * 1.35 && recent >= 9)  out.push('En feu : ' + recent + ' pts en ' + FORM_WEEKS + ' semaines');
    else if (recent <= usual * 0.6 && !INJ[p.i]) out.push('Au ralenti : ' + recent + ' pt' + (recent > 1 ? 's' : '') + ' en ' + FORM_WEEKS + ' semaines');
  }

  if (a && a.gp >= 10) {
    const pct = a.sh ? 100 * p.g / a.sh : 0, perGame = a.sh / a.gp, toi = a.toi / a.gp / 60;
    if (p.p !== 'D' && perGame >= 2.2 && pct < 8) {
      out.push('Malchanceux : ' + fr(perGame, 1) + ' tirs par match, ' + Math.round(pct) + ' % au fond');
    } else if (p.g >= 8 && pct >= 19) {
      out.push('Marque sur ' + Math.round(pct) + ' % de ses tirs, difficile à soutenir');
    }
    if (a.ppp >= 9) out.push(a.ppp + ' pts en avantage numérique');
    if (toi >= (p.p === 'D' ? 23 : 18.5)) {
      const s = Math.round(a.toi / a.gp);
      out.push('Très utilisé : ' + Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0') + ' par match');
    }
  }
  return out.slice(0, 3);
}

/* ---- the rows ----------------------------------------------------------- */

function buildRows() {
  const owned = ownerMap();
  const free = PLAYERS.filter(p => p.p !== 'G' && !owned.has(p.i));
  free.sort((x, y) => y._pts - x._pts || (y.g || 0) - (x.g || 0) || x.n.localeCompare(y.n));

  const row = (p, k) => {
    const a = ADV.get(p.i);
    const r = { p, rank: k + 1, name: p.n, pos: p.p, team: p.t || '', g: p.g || 0, a: p.a || 0, pts: p._pts,
                gp: a ? a.gp : null, inj: INJ[String(p.i)] || null };
    if (PROJECTING) {
      r.proj  = projected(p.i);
      r.helps = helpsHowMany(p.i);
      r.level = levelOf(r.helps);
      r.why   = remarks(p);
    }
    return r;
  };
  const top = free.slice(0, TOP_N).map(row);
  // Hurt or slow starters who miss the 50 on points but project like the best
  // of them: leaving them out in silence would hide the best pickups.
  const sleepers = PROJECTING
    ? free.slice(TOP_N, TOP_N * 4).map((p, k) => row(p, TOP_N + k))
        .filter(r => r.level.rank >= 2).sort((x, y) => y.proj - x.proj).slice(0, 5)
    : [];
  return { top, sleepers };
}

/* ---- render ------------------------------------------------------------- */

let sortKey = 'pts', sortDir = -1, posFilter = 'all';
let ROWS = null;

function sortRows(rows) {
  const val = r => r[sortKey];
  return rows.slice().sort((x, y) => {
    const a = val(x), b = val(y);
    const c = typeof a === 'string' ? a.localeCompare(b) : (a === null ? -1 : a) - (b === null ? -1 : b);
    return c * sortDir || x.rank - y.rank;
  });
}

function render() {
  const box = $('content');
  box.innerHTML = '';
  renderStamp();

  if (seasonNotStarted()) {
    box.append(seasonPendingPanel('Les agents libres apparaîtront ici dès le premier match. ' +
      'En attendant, tous les joueurs sont dans l’onglet <a href="pool.html">Repêchage</a>.'));
    return;
  }
  if (!ROWS) ROWS = buildRows();

  const panel = el('div', 'panel');
  const h = el('h2', null, 'Agents libres ');
  h.append(el('span', 'note', '— les ' + ROWS.top.length + ' meilleurs patineurs dans l’alignement de personne' +
    (window.poolSeason && poolSeason.isPast() ? ' à la fin de la saison ' + poolSeason.label : '')));
  panel.append(h, filterRow(), table());

  if (ROWS.sleepers.length) {
    const s = el('p', 'hint al-sleepers');
    s.append(el('b', null, 'Hors du top ' + TOP_N + ', mais à surveiller : '));
    ROWS.sleepers.forEach((r, i) => {
      s.append((i ? ' · ' : '') + r.name + ' (' + r.team + ', ' + r.pts + ' pts, projeté à ' + r.proj +
        (r.inj ? ', ' + (INJ_TXT[r.inj.s] || 'blessé') : '') + ')');
    });
    panel.append(s);
  }
  if (PROJECTING) panel.append(notes());
  box.append(panel);
}

function filterRow() {
  const row = el('div', 'legend ech-filter');
  [['all', 'Tous'], ['F', 'Attaquants'], ['D', 'Défenseurs']].forEach(([v, t]) => {
    const it = el('div', 'item' + (posFilter === v ? ' on' : ''));
    it.append(el('span', null, t));
    it.setAttribute('role', 'button');
    it.tabIndex = 0;
    const go = () => { posFilter = v; render(); };
    it.onclick = go;
    it.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } };
    row.append(it);
  });
  return row;
}

function table() {
  const cols = [
    { k: 'rank', t: '#',      cls: '',      tip: 'Rang parmi les agents libres, selon les points.' },
    { k: 'name', t: 'Joueur', cls: '',      tip: 'Nom, équipe et état de santé.' },
    { k: 'pos',  t: 'Pos',    cls: '',      tip: 'Position : C, L, R (attaquants) ou D.' },
    { k: 'gp',   t: 'MJ',     cls: 'right', tip: 'Matchs joués.' },
    { k: 'g',    t: 'B',      cls: 'right', tip: 'Buts.' },
    { k: 'a',    t: 'A',      cls: 'right', tip: 'Passes (aides).' },
    { k: 'pts',  t: 'Pts',    cls: 'right', tip: 'Buts + passes.' }
  ];
  if (PROJECTING) cols.push(
    { k: 'proj', t: 'Fin de saison', cls: 'right', tip: 'Total projeté à la fin de la saison, à ' + ERR_PTS + ' points près environ.' },
    { k: 'helps', t: 'Potentiel', cls: '', tip: 'Combien de pooleurs le compteraient dans leurs ' + COUNTING_SIZE + ' à la fin de la saison.' },
    { k: null,   t: 'Analyse', cls: '',     tip: '' });

  const wrap = el('div', 'tablewrap'), tbl = el('table', 'standings al-tbl');
  const hr = el('tr');
  cols.forEach(c => {
    const th = el('th', c.cls + (c.k ? ' sortable' : ''),
      c.t + (c.k && sortKey === c.k ? (sortDir === -1 ? ' ▾' : ' ▴') : ''));
    if (c.tip) th.title = c.tip + ' Cliquez pour trier.';
    if (c.k) th.onclick = () => {
      if (sortKey === c.k) sortDir = -sortDir;
      else { sortKey = c.k; sortDir = ['rank', 'name', 'pos'].includes(c.k) ? 1 : -1; }
      render();
    };
    hr.append(th);
  });
  const thead = el('thead'); thead.append(hr); tbl.append(thead);

  const tb = el('tbody');
  const shown = ROWS.top.filter(r => posFilter === 'all' || (posFilter === 'D') === (r.pos === 'D'));
  sortRows(shown).forEach(r => {
    const tr = el('tr');
    tr.append(el('td', 'al-rank', String(r.rank)));
    const nm = el('td', 'al-name');
    nm.append(el('b', null, r.name), el('span', 'al-team', r.team));
    if (r.inj) nm.append(el('span', 'ech-inj', INJ_TXT[r.inj.s] || 'blessé'));
    tr.append(nm, el('td', null, r.pos), el('td', 'right', r.gp === null ? '—' : String(r.gp)),
      el('td', 'right', String(r.g)), el('td', 'right', String(r.a)));
    const pts = el('td', 'right'); pts.append(el('b', null, String(r.pts))); tr.append(pts);
    if (PROJECTING) {
      tr.append(el('td', 'right', String(r.proj)));
      const pot = el('td', 'al-pot');
      const chip = el('span', 'ech-status ' + r.level.cls);
      chip.append(el('span', 'ech-ico', r.level.icon), el('span', null, r.level.txt));
      pot.append(chip, el('span', 'al-helps', r.helps + ' / ' + state.poolers.length));
      tr.append(pot, el('td', 'al-why', r.why.join(' · ')));
    }
    tb.append(tr);
  });
  tbl.append(tb);
  wrap.append(tbl);
  return wrap;
}

function notes() {
  const p = el('p', 'hint');
  p.innerHTML = '<b>Fin de saison</b> : ses points actuels, plus un rythme qui combine cette saison et la précédente. ' +
    'Une estimation, à environ ' + ERR_PTS + ' points près, qui suppose qu’un blessé revient au jeu. ' +
    '<b>Potentiel</b> : le nombre de pooleurs qui le compteraient dans leurs ' + COUNTING_SIZE +
    ' à la fin de la saison, s’il remplaçait leur choix le plus faible. ' +
    'Élevé : au moins la moitié ; Bon : au moins le quart ; Moyen : au moins un ; Faible : aucun. ' +
    'Le joueur acquis compte toute sa saison.';
  return p;
}

/* ---- Go ----------------------------------------------------------------- */
wireSeasonBadge();
wireRecordsLink();
wireThemeToggle();
render();
