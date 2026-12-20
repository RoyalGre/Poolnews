/* =========================================================================
   echanges.js — the Échanges tab: every trade of the season, per pooler,
   and a race chart per trade showing whether the incoming player is on his
   way to a penalty.

   The rule (regles.txt, Ballottage): a player acquired by trade who does not
   finish among the 10 that count costs his pooler a penalty. Since
   2026-10-28 the incoming player counts his WHOLE season, as if drafted, so
   the race is run on season totals, from week one, against the pooler's
   CURRENT roster -- the one the season will end on.

   The cut line is not re-derived here: cutFor() asks scoreRoster() itself
   for the lowest total at which the player would make the counting 10, so
   the defenceman rule and the name tiebreak come along for free.

   The projection runs each player at his own pace over the last four weeks
   to the end of the regular season. Scaling everyone's season pace by one
   factor would preserve every ranking and so predict nothing; recent form
   is what actually separates a hot pickup from a slumping one. It is labelled
   as a projection everywhere it appears.
   ========================================================================= */

const RULES     = window.NHL_REGLES || null;
const PENALTY   = (RULES && RULES.cotisation && RULES.cotisation.parTrade) || 10;
const MAX_TRADE = (RULES && RULES.ballottage && RULES.ballottage.max) || null;
const FORM_WEEKS = 4;

const SVGNS = 'http://www.w3.org/2000/svg';
function svgEl(tag, attrs) {
  const e = document.createElementNS(SVGNS, tag);
  for (const k in attrs) e.setAttribute(k, attrs[k]);
  return e;
}

const MOIS = ['janv.', 'févr.', 'mars', 'avr.', 'mai', 'juin',
              'juil.', 'août', 'sept.', 'oct.', 'nov.', 'déc.'];
function frDay(iso) {
  if (!iso) return '';
  return (+iso.slice(8, 10)) + ' ' + MOIS[+iso.slice(5, 7) - 1];
}
const DAY = 86400000;
const toMs = iso => Date.parse(iso + 'T12:00:00');
const plural = (n, one, many) => n + ' ' + (Math.abs(n) > 1 ? many : one);

/* ---- season frame ------------------------------------------------------- */

const SEASON_LABEL = HISTORY ? HISTORY.label : null;
const LAST_W = WEEK_COUNT - 1;
const LAST_D = WEEK_COUNT ? WEEKS[LAST_W].d : null;

/* End of the regular season: the last game in this season's schedule.js.
   That file holds Thursday-to-Sunday games only, so a season ending on a
   weekday would come out a day or two short -- close enough for a
   projection. A schedule borrowed from another season says nothing. */
const SEASON_END = (function () {
  const S = window.NHL_SCHEDULE;
  if (!S || S.label !== SEASON_LABEL || !Array.isArray(S.games) || !S.games.length) return null;
  return S.games.reduce((m, g) => (g.d > m ? g.d : m), '');
})();

/* Projecting only makes sense while the season is still being played. */
const PROJECTING = !!(SEASON_END && LAST_D && LAST_D < SEASON_END && WEEK_COUNT >= 2);
const DAYS_LEFT  = PROJECTING ? Math.round((toMs(SEASON_END) - toMs(LAST_D)) / DAY) : 0;

const INJ = (window.NHL_INJURIES && window.NHL_INJURIES.label === SEASON_LABEL)
  ? window.NHL_INJURIES.players || {} : {};
const INJ_TXT = { IR: 'blessé (LBJ)', OUT: 'blessé', DTD: 'incertain', SUSP: 'suspendu' };

/* ---- the numbers -------------------------------------------------------- */

const ptsOf = (statOf, id) => { const s = statOf(id) || { g: 0, a: 0 }; return (s.g | 0) + (s.a | 0); };

/* Points per day over the last FORM_WEEKS weeks, or the season if shorter. */
function paceOf(id) {
  const k = Math.max(0, LAST_W - FORM_WEEKS);
  const days = (toMs(LAST_D) - toMs(WEEKS[k].d)) / DAY;
  if (days <= 0) return 0;
  return (ptsOf(statsAtWeek(LAST_W), id) - ptsOf(statsAtWeek(k), id)) / days;
}

/* Season totals projected to SEASON_END at each player's recent pace. */
const projCache = new Map();
function projectedStat(id) {
  if (!projCache.has(id)) {
    const now = ptsOf(statsAtWeek(LAST_W), id);
    projCache.set(id, Math.round(now + paceOf(id) * DAYS_LEFT));
  }
  return { g: projCache.get(id), a: 0 };
}

/* Lowest total at which pid makes the counting group of roster ids, scored
   by scoreRoster() itself. Monotonic in the player's own total (his name,
   the tiebreak, does not change), so a binary search finds it. */
function cutFor(ids, pid, statOf) {
  const counts = x => scoreRoster(ids, id => id === pid ? { g: x, a: 0 } : statOf(id))
    .counting.some(r => r.id === pid);
  if (counts(0)) return 0;
  let hi = 1 + Math.max(0, ...ids.filter(id => id != null).map(id => ptsOf(statOf, id)));
  if (!counts(hi)) return null;          // cannot happen on a legal roster
  let lo = 0;
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1;
    if (counts(mid)) hi = mid; else lo = mid;
  }
  return hi;
}

/* Everything the page shows about one trade. */
function analyse(t, pi) {
  const pl = state.poolers.find(p => p.name === t.pooler);
  const r = { t, pl, pi, color: colorFor(pi), active: false };
  if (!pl || !pl.picks.includes(t.inId)) {
    // Traded away again later (or never landed): no penalty can attach.
    const later = TRADES.find(x => x.pooler === t.pooler && x.outId === t.inId &&
                                   (x.date || '9999') >= (t.date || ''));
    r.gone = later || null;
    return r;
  }
  r.active = true;
  const ids = pl.picks.filter(id => id != null);
  r.inS = [], r.outS = [], r.cutS = [];
  for (let w = 0; w < WEEK_COUNT; w++) {
    const st = statsAtWeek(w);
    r.inS.push(ptsOf(st, t.inId));
    r.outS.push(ptsOf(st, t.outId));
    r.cutS.push(cutFor(ids, t.inId, st));
  }
  r.inNow  = WEEK_COUNT ? r.inS[LAST_W] : 0;
  r.outNow = WEEK_COUNT ? r.outS[LAST_W] : 0;
  r.cutNow = WEEK_COUNT ? r.cutS[LAST_W] : null;
  r.countsNow = r.cutNow !== null && r.inNow >= r.cutNow;
  r.margin = r.cutNow === null ? null : r.inNow - r.cutNow;
  if (PROJECTING) {
    r.inProj  = projectedStat(t.inId).g;
    r.outProj = projectedStat(t.outId).g;
    r.cutProj = cutFor(ids, t.inId, projectedStat);
    r.countsProj = r.cutProj !== null && r.inProj >= r.cutProj;
    r.pace = paceOf(t.inId) * 7;
  }
  r.inj = INJ[String(t.inId)] || null;
  return r;
}

/* Verdict, with the icon and word that carry it -- never colour alone. */
function verdict(r) {
  if (!r.active) return { cls: 'gone', icon: '↪', txt: 'Échangé de nouveau' };
  if (!PROJECTING) {
    return r.countsNow ? { cls: 'ok', icon: '✓', txt: 'Compte' }
                       : { cls: 'bad', icon: '✗', txt: 'Pénalité ' + PENALTY + ' $' };
  }
  if (r.countsNow && r.countsProj)  return { cls: 'ok',   icon: '✓', txt: 'En voie de compter' };
  if (r.countsNow && !r.countsProj) return { cls: 'warn', icon: '!', txt: 'Menacé' };
  if (!r.countsNow && r.countsProj) return { cls: 'warn', icon: '↗', txt: 'Peut s’en sortir' };
  return { cls: 'bad', icon: '✗', txt: 'Pénalité en vue' };
}

function statusChip(v) {
  const s = el('span', 'ech-status ' + v.cls);
  s.append(el('span', 'ech-ico', v.icon), el('span', null, v.txt));
  return s;
}

/* ---- page state --------------------------------------------------------- */

const ANALYSED = TRADES.map(t => analyse(t, Math.max(0, state.poolers.findIndex(p => p.name === t.pooler))));
let filterPooler = null;      // null = everyone

/* ---- render ------------------------------------------------------------- */

function render() {
  const box = $('content');
  box.innerHTML = '';
  renderStamp();

  if (!TRADES.length) {
    const p = el('div', 'panel');
    p.append(el('h2', null, 'Échanges'));
    p.append(el('p', 'hint', (typeof seasonNotStarted === 'function' && seasonNotStarted())
      ? 'La saison n’a pas encore commencé : aucun échange.'
      : 'Aucun échange pour l’instant cette saison.'));
    box.append(p);
    return;
  }

  box.append(cardsPanel());
  box.append(filterRow());
  box.append(tablePanel());
  if (WEEK_COUNT >= 2) box.append(racePanel());
}

function card(k, v, s) {
  const c = el('div', 'card');
  c.append(el('div', 'k', k), el('div', 'v', v), el('div', 's', s));
  return c;
}

function cardsPanel() {
  const active = ANALYSED.filter(r => r.active);
  const pens = active.filter(r => !r.countsNow);
  const who  = new Set(TRADES.map(t => t.pooler)).size;
  const box = el('div', 'cards');
  box.append(card('Échanges', String(TRADES.length), plural(who, 'pooleur', 'pooleurs') + ' ont échangé'));
  box.append(card(PROJECTING ? 'Pénalités aujourd’hui' : 'Pénalités',
    String(pens.length), pens.length ? pens.length * PENALTY + ' $ — hors des 10 qui comptent' : 'tous comptent'));
  if (PROJECTING) {
    const risk = active.filter(r => !r.countsProj);
    box.append(card('En vue à la fin', String(risk.length),
      'au rythme des ' + FORM_WEEKS + ' dernières semaines'));
  }
  const best = active.slice().sort((a, b) => (b.inNow - b.outNow) - (a.inNow - a.outNow))[0];
  if (best) {
    const d = best.inNow - best.outNow;
    box.append(card('Meilleur échange', best.t.player || best.t.joueur,
      (d >= 0 ? '+' : '') + d + ' pts sur ' + best.t.out + ' · ' + best.t.pooler));
  }
  return box;
}

function filterRow() {
  const row = el('div', 'legend ech-filter');
  const names = state.poolers.filter(p => TRADES.some(t => t.pooler === p.name));
  const mk = (label, val, color) => {
    const it = el('div', 'item' + (filterPooler === val ? ' on' : ''));
    if (color) { const c = el('span', 'chip'); c.style.background = color; it.append(c); }
    it.append(el('span', null, label));
    it.setAttribute('role', 'button');
    it.tabIndex = 0;
    const go = () => { filterPooler = val; render(); };
    it.onclick = go;
    it.onkeydown = e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); go(); } };
    return it;
  };
  row.append(mk('Tous', null, null));
  names.forEach(p => row.append(mk(p.name, p.name, colorFor(state.poolers.indexOf(p)))));
  return row;
}

/* ---- table: every pooler, every trade ---------------------------------- */

function tablePanel() {
  const panel = el('div', 'panel');
  const h = el('h2', null, 'Par pooleur ');
  h.append(el('span', 'note', '— le joueur acquis compte toute sa saison, comme s’il avait été repêché'));
  panel.append(h);

  const wrap = el('div', 'tablewrap');
  const tbl = el('table', 'standings ech-tbl');
  const hr = el('tr');
  const cols = [['Pooleur', ''], ['Date', ''], ['Sort', ''], ['Entre', ''],
                ['Écart', 'right'], ['Seuil', 'right'], ['Marge', 'right'], ['Aujourd’hui', '']];
  if (PROJECTING) cols.push(['Fin de saison*', '']);
  cols.forEach(([c, k]) => hr.append(el('th', k, c)));
  const thead = el('thead'); thead.append(hr); tbl.append(thead);

  const tb = el('tbody');
  const poolers = state.poolers.filter(p => !filterPooler || p.name === filterPooler);
  poolers.forEach(pl => {
    const mine = ANALYSED.filter(r => r.t.pooler === pl.name);
    const nameCell = () => {
      const td = el('td', 'ech-who');
      const c = el('span', 'chip'); c.style.background = colorFor(state.poolers.indexOf(pl));
      td.append(c, el('span', null, pl.name));
      td.append(el('span', 'ech-count', mine.length + (MAX_TRADE ? ' / ' + MAX_TRADE : '')));
      return td;
    };
    if (!mine.length) {
      const tr = el('tr', 'ech-none');
      tr.append(nameCell());
      const td = el('td', 'hint', 'Aucun échange');
      td.colSpan = cols.length - 1;
      tr.append(td);
      tb.append(tr);
      return;
    }
    mine.forEach((r, k) => {
      const tr = el('tr', k ? 'ech-more' : '');
      tr.append(k ? el('td', 'ech-who') : nameCell());
      tr.append(el('td', 'ech-date', r.t.date ? frDay(r.t.date) : (r.t.dateTxt || '—')));
      const outTd = el('td'); outTd.append(el('span', null, r.t.out));
      const inTd  = el('td'); inTd.append(el('b', null, r.t.player || r.t.joueur));
      if (r.active) {
        outTd.append(el('span', 'ech-pts', ' ' + r.outNow));
        inTd.append(el('span', 'ech-pts', ' ' + r.inNow));
        if (r.inj) inTd.append(el('span', 'ech-inj', INJ_TXT[r.inj.s] || 'blessé'));
      }
      tr.append(outTd, inTd);
      if (!r.active) {
        const td = el('td', 'hint');
        td.colSpan = cols.length - 4;
        td.textContent = r.gone
          ? 'Reparti le ' + frDay(r.gone.date) + ' contre ' + (r.gone.player || r.gone.joueur) + ' — aucune pénalité possible'
          : 'N’est plus dans l’alignement';
        tr.append(td);
      } else {
        const d = r.inNow - r.outNow;
        tr.append(el('td', 'right ' + (d > 0 ? 'ech-up' : d < 0 ? 'ech-down' : ''), (d > 0 ? '+' : '') + d));
        tr.append(el('td', 'right', r.cutNow === null ? '—' : String(r.cutNow)));
        tr.append(el('td', 'right', r.margin === null ? '—' : (r.margin >= 0 ? '+' : '') + r.margin));
        const now = el('td');
        now.append(statusChip(r.countsNow ? { cls: 'ok', icon: '✓', txt: 'Dans les 10' }
                                          : { cls: 'bad', icon: '✗', txt: PENALTY + ' $' }));
        tr.append(now);
        if (PROJECTING) {
          const pr = el('td');
          pr.append(statusChip(r.countsProj ? { cls: 'ok', icon: '✓', txt: r.inProj + ' vs ' + r.cutProj }
                                            : { cls: 'bad', icon: '✗', txt: r.inProj + ' vs ' + r.cutProj }));
          tr.append(pr);
        }
      }
      tb.append(tr);
    });
  });
  tbl.append(tb);
  wrap.append(tbl);
  panel.append(wrap);

  const notes = el('p', 'hint');
  notes.innerHTML = '<b>Seuil</b> : le total qu’il faut au joueur acquis pour être dans les 10 qui comptent ' +
    'de son pooleur, défenseur obligatoire compris. <b>Marge</b> : son avance sur ce seuil, ou son retard. ' +
    'Sous le seuil à la fin de la saison, c’est <b>' + PENALTY + ' $</b>.' +
    (PROJECTING ? ' <b>*</b> Projection : chaque joueur garde son rythme des ' + FORM_WEEKS +
      ' dernières semaines jusqu’au ' + frDay(SEASON_END).replace(/\.$/, '') + '. Une estimation, pas une promesse : ' +
      'elle ignore les blessures et les slumps à venir.' : '');
  panel.append(notes);
  const finLink = el('p', 'hint');
  finLink.innerHTML = 'Ce que coûtent les échanges et qui paie quoi : voir <a href="finances.html">Finances</a>.';
  panel.append(finLink);
  return panel;
}

/* ---- race charts -------------------------------------------------------- */

function racePanel() {
  const panel = el('div', 'panel');
  const h = el('h2', null, 'La course ');
  h.append(el('span', 'note', PROJECTING
    ? '— le joueur acquis contre le seuil des 10 qui comptent, et contre celui qu’il remplace'
    : '— le joueur acquis contre le seuil des 10 qui comptent'));
  panel.append(h);

  const list = ANALYSED.filter(r => r.active && (!filterPooler || r.t.pooler === filterPooler));
  if (!list.length) {
    panel.append(el('p', 'hint', 'Aucun joueur acquis encore dans un alignement.'));
    return panel;
  }
  // Most at risk first: the ones a pooler needs to watch.
  const rank = r => (PROJECTING ? (r.countsProj ? 1 : 0) * 2 : 0) + (r.countsNow ? 1 : 0);
  list.sort((a, b) => rank(a) - rank(b) ||
    ((PROJECTING ? a.inProj - a.cutProj : a.margin) - (PROJECTING ? b.inProj - b.cutProj : b.margin)));

  const grid = el('div', 'ech-grid');
  list.forEach(r => grid.append(raceCard(r)));
  panel.append(grid);

  const key = el('p', 'hint ech-key');
  key.innerHTML = 'Trait plein : points cumulés de la saison. Tireté gris : le <b>seuil</b>. ' +
    'Zone teintée : sous le seuil, la pénalité.' +
    (PROJECTING ? ' Pointillé : projection jusqu’au ' + frDay(SEASON_END).replace(/\.$/, '') + '.' : '') +
    ' Le trait vertical marque la date de l’échange.';
  panel.append(key);
  return panel;
}

function raceCard(r) {
  const c = el('div', 'ech-card');
  const head = el('div', 'ech-head');
  const who = el('div', 'ech-title');
  const chip = el('span', 'chip'); chip.style.background = r.color;
  who.append(chip, el('span', 'ech-pooler', r.t.pooler + ' · '),
             el('span', 'ech-outname', r.t.out), el('span', 'ech-arrow', ' → '),
             el('b', null, r.t.player || r.t.joueur));
  head.append(who, statusChip(verdict(r)));
  c.append(head);
  c.append(raceChart(r));

  const p = el('p', 'ech-sum');
  const name = r.t.player || r.t.joueur;
  let s = name + ' a <b>' + r.inNow + '</b> pts ; le seuil est à <b>' + r.cutNow + '</b> — ' +
    (r.margin >= 0 ? plural(r.margin, 'point', 'points') + ' d’avance.'
                   : plural(-r.margin, 'point', 'points') + ' de retard.');
  if (PROJECTING) {
    s += ' Au rythme récent (' + r.pace.toFixed(1).replace('.', ',') + ' pt/sem.), il finirait à <b>' +
         r.inProj + '</b> contre un seuil de <b>' + r.cutProj + '</b>.';
  }
  if (r.inj) s += ' <span class="ech-inj">' + (INJ_TXT[r.inj.s] || 'blessé') + '</span> — la projection suppose qu’il joue.';
  p.innerHTML = s;
  c.append(p);
  return c;
}

function raceChart(r) {
  const W = 460, H = 210, m = { l: 34, r: 96, t: 10, b: 24 };
  const iw = W - m.l - m.r, ih = H - m.t - m.b;

  const d0 = toMs(WEEKS[0].d);
  const d1 = toMs(PROJECTING ? SEASON_END : LAST_D);
  const x = ms => m.l + ((ms - d0) / Math.max(DAY, d1 - d0)) * iw;
  const xw = w => x(toMs(WEEKS[w].d));

  const vals = r.inS.concat(r.outS, r.cutS.filter(v => v !== null));
  if (PROJECTING) vals.push(r.inProj, r.outProj, r.cutProj || 0);
  const top = Math.max(10, ...vals);
  const step = top > 60 ? 20 : top > 30 ? 10 : 5;
  const yMax = Math.ceil(top / step) * step;
  const y = v => m.t + ih - (v / yMax) * ih;

  const svg = svgEl('svg', { class: 'chart ech-chart', viewBox: '0 0 ' + W + ' ' + H,
    preserveAspectRatio: 'xMidYMid meet', role: 'img',
    'aria-label': (r.t.player || r.t.joueur) + ' : ' + r.inNow + ' points, seuil ' + r.cutNow });

  for (let v = 0; v <= yMax; v += step) {
    svg.append(svgEl('line', { class: 'grid', x1: m.l, x2: m.l + iw, y1: y(v), y2: y(v) }));
    const t = svgEl('text', { x: m.l - 6, y: y(v) + 4, 'text-anchor': 'end' });
    t.textContent = v;
    svg.append(t);
  }
  // Month ticks along the bottom.
  const start = new Date(d0);
  for (let d = new Date(start.getFullYear(), start.getMonth() + 1, 1); d.getTime() <= d1; d.setMonth(d.getMonth() + 1)) {
    const t = svgEl('text', { x: x(d.getTime()), y: H - 6, 'text-anchor': 'middle' });
    t.textContent = MOIS[d.getMonth()];
    svg.append(t);
  }

  const path = pts => 'M' + pts.map(p => p[0].toFixed(1) + ',' + p[1].toFixed(1)).join('L');
  const weeks = r.inS.map((_, w) => w);

  // Penalty zone: everything under the cut line, tinted.
  const cutPts = weeks.filter(w => r.cutS[w] !== null).map(w => [xw(w), y(r.cutS[w])]);
  if (PROJECTING && r.cutProj !== null) cutPts.push([x(d1), y(r.cutProj)]);
  if (cutPts.length) {
    svg.append(svgEl('path', { class: 'ech-zone',
      d: path(cutPts) + 'L' + cutPts[cutPts.length - 1][0].toFixed(1) + ',' + y(0) +
         'L' + cutPts[0][0].toFixed(1) + ',' + y(0) + 'Z' }));
  }

  // Trade date marker.
  if (r.t.date) {
    const tx = x(toMs(r.t.date));
    if (tx >= m.l && tx <= m.l + iw) {
      svg.append(svgEl('line', { class: 'ech-trade', x1: tx, x2: tx, y1: m.t, y2: m.t + ih }));
      const t = svgEl('text', { x: tx + 3, y: m.t + 9, class: 'ech-trade-lbl' });
      t.textContent = 'échange';
      svg.append(t);
    }
  }

  const series = [
    { key: 'cut', cls: 'ech-cut',  vals: r.cutS, proj: r.cutProj, label: 'seuil' },
    { key: 'out', cls: 'ech-out',  vals: r.outS, proj: r.outProj, label: r.t.out },
    { key: 'in',  cls: 'ech-in',   vals: r.inS,  proj: r.inProj,  label: r.t.player || r.t.joueur }
  ];
  const ends = [];
  series.forEach(s => {
    const pts = weeks.filter(w => s.vals[w] !== null).map(w => [xw(w), y(s.vals[w])]);
    if (!pts.length) return;
    const attrs = { class: 'line ' + s.cls, d: path(pts) };
    svg.append(svgEl('path', attrs));
    let endV = s.vals[LAST_W], endX = pts[pts.length - 1][0];
    if (PROJECTING && s.proj !== null && s.proj !== undefined) {
      const pa = { class: 'line ech-proj ' + s.cls, d: path([pts[pts.length - 1], [x(d1), y(s.proj)]]) };
      svg.append(svgEl('path', pa));
      endV = s.proj; endX = x(d1);
    }
    ends.push({ s, v: endV, x: endX, y: y(endV) });
  });
  // The in-player's current position, a marker on the line.
  svg.append(svgEl('circle', { class: 'ech-dot', cx: xw(LAST_W), cy: y(r.inNow), r: 4 }));

  // Direct labels at the line ends, nudged apart so they never collide.
  ends.sort((a, b) => a.y - b.y);
  for (let i = 1; i < ends.length; i++) {
    if (ends[i].y - ends[i - 1].y < 13) ends[i].y = ends[i - 1].y + 13;
  }
  const overflow = ends.length ? ends[ends.length - 1].y - (m.t + ih + 4) : 0;
  if (overflow > 0) ends.forEach(e => { e.y -= overflow; });
  ends.forEach(e => {
    const t = svgEl('text', { x: m.l + iw + 6, y: e.y + 4, class: 'lbl ech-endlbl' + (e.s.key === 'in' ? ' strong' : '') });
    const nm = e.s.label.length > 11 ? e.s.label.split(' ').slice(-1)[0] : e.s.label;
    t.textContent = nm + ' ' + e.v;
    svg.append(t);
  });

  // Hover: crosshair + tooltip per week.
  const wrap = el('div', 'chartwrap');
  const tip = el('div', 'tooltip');
  tip.style.display = 'none';
  const cross = svgEl('line', { class: 'cursor-line', x1: 0, x2: 0, y1: m.t, y2: m.t + ih, visibility: 'hidden' });
  svg.append(cross);
  const marks = weeks.map(w => xw(w));
  if (PROJECTING) marks.push(x(d1));
  marks.forEach((mx, i) => {
    const prev = i ? marks[i - 1] : m.l, next = i < marks.length - 1 ? marks[i + 1] : m.l + iw;
    const band = svgEl('rect', { class: 'hover-band', x: (prev + mx) / 2, y: m.t,
      width: Math.max(4, (next - prev) / 2), height: ih });
    band.addEventListener('mousemove', ev => {
      cross.setAttribute('x1', mx); cross.setAttribute('x2', mx); cross.setAttribute('visibility', 'visible');
      const isProj = i >= WEEK_COUNT;
      tip.innerHTML = '';
      tip.append(el('div', 't-head', isProj ? 'Projection · ' + frDay(SEASON_END) : 'Au ' + frDay(WEEKS[i].d)));
      const row = (label, v, kind) => {
        const line = el('div', 't-row');
        const ch = el('span', 'chip');
        ch.classList.add(kind === 'in' ? 'ech-in-chip' : 'neutral');
        line.append(ch, el('span', null, label), el('span', 'v', v === null || v === undefined ? '—' : String(v)));
        tip.append(line);
      };
      row(r.t.player || r.t.joueur, isProj ? r.inProj : r.inS[i], 'in');
      row(r.t.out + ' (cédé)', isProj ? r.outProj : r.outS[i], null);
      row('Seuil des 10', isProj ? r.cutProj : r.cutS[i], null);
      const box = wrap.getBoundingClientRect();
      tip.style.display = '';
      tip.style.left = Math.min(ev.clientX - box.left + 14, box.width - 200) + 'px';
      tip.style.top = Math.max(4, ev.clientY - box.top - 20) + 'px';
    });
    band.addEventListener('mouseleave', () => { tip.style.display = 'none'; cross.setAttribute('visibility', 'hidden'); });
    svg.append(band);
  });

  wrap.append(svg, tip);
  return wrap;
}

/* ---- Go ----------------------------------------------------------------- */
wireSeasonBadge();
wireRecordsLink();
wireThemeToggle();
render();
