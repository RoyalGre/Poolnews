/* Self-test harness for agents-libres.html — injected into a throwaway copy
   and run in headless Chrome on a finished season. Results in #TESTOUT.

   A finished season shows no projection, but it is the only place where one
   can be CHECKED: the model is asked what it would have said at week 11, and
   compared with what really happened. */
(function () {
  const out = [];
  let fails = 0;
  function ok(cond, msg) {
    if (!cond) fails++;
    out.push((cond ? 'PASS ' : 'FAIL ') + msg);
  }
  const trs = () => [...document.querySelectorAll('.al-tbl tbody tr')];

  try {
    /* ---- 1. the list ---- */
    ok(trs().length === TOP_N, 'the table lists ' + TOP_N + ' players (' + trs().length + ')');
    const owned = new Set();
    state.poolers.forEach(pl => pl.picks.forEach(id => owned.add(id)));
    ok(owned.size > 100, 'rosters are loaded (' + owned.size + ' owned players)');
    ok(ROWS.top.every(r => !owned.has(r.p.i)), 'nobody listed belongs to a pooler');
    ok(ROWS.top.every(r => r.pos !== 'G'), 'no goalies');
    const floor = Math.min(...ROWS.top.map(r => r.pts)), listed = new Set(ROWS.top.map(r => r.p.i));
    const missed = PLAYERS.filter(p => p.p !== 'G' && !owned.has(p.i) && !listed.has(p.i) && p.g + p.a > floor);
    ok(missed.length === 0, 'no free skater above ' + floor + ' pts was left out (' + missed.length + ')');
    ok(TRADES.length > 0 && TRADES.every(t => !listed.has(t.inId) || !owned.has(t.inId)), 'trades are taken into account');

    /* ---- 2. a finished season is not projected ---- */
    ok(!PROJECTING && !document.querySelector('.al-pot'), 'a finished season shows no potential');

    /* ---- 3. sorting and filtering ---- */
    const th = t => [...document.querySelectorAll('.al-tbl th')].find(e => e.textContent.startsWith(t));
    th('B').onclick();
    const goals = trs().map(tr => +tr.children[4].textContent);
    ok(goals.every((g, i) => !i || goals[i - 1] >= g), 'clicking B sorts by goals');
    posFilter = 'D'; render();
    ok(trs().length > 0 && trs().every(tr => tr.children[2].textContent === 'D'), 'the filter keeps only defencemen (' + trs().length + ')');
    posFilter = 'all'; render();
    ok(trs().length === TOP_N, '« Tous » brings everyone back');

    /* ---- 4. the projection beats the naive ones on what really happened ---- */
    ok(PREV.size > 500 && PREV_LABEL !== HISTORY.label, 'last season loaded for the projection (' + PREV_LABEL + ')');
    ok(window.NHL_ADVANCED.label === HISTORY.label, 'and it did not replace this season\'s file');
    const w = 10, left = (toMs(WEEKS[LAST_W].d) - toMs(WEEKS[w].d)) / DAY / 7;
    const pop = PLAYERS.filter(p => p.p !== 'G').sort((x, y) => ptsAt(w, y.i) - ptsAt(w, x.i)).slice(0, 300);
    const rms = f => Math.sqrt(pop.reduce((s, p) =>
      s + Math.pow(f(p.i) * left - (ptsAt(LAST_W, p.i) - ptsAt(w, p.i)), 2), 0) / pop.length);
    const model  = rms(id => rateAfter(w, id));
    const pace   = rms(id => ptsAt(w, id) / weeksPlayed(w));
    const recent = rms(id => (ptsAt(w, id) - ptsAt(w - FORM_WEEKS, id)) / FORM_WEEKS);
    ok(model < pace && model < recent, 'at week 11 the projection missed by ' + model.toFixed(1) +
       ' pts, season pace by ' + pace.toFixed(1) + ', recent form by ' + recent.toFixed(1));
    ok(model < ERR_PTS * 1.15, 'the error announced on the page (' + ERR_PTS + ' pts) is honest');

    /* ---- 5. levels follow the number of poolers helped ---- */
    const n = state.poolers.length;
    ok(levelOf(n).txt === 'Élevé' && levelOf(1).txt === 'Moyen' && levelOf(0).txt === 'Faible', 'levels: Élevé, Moyen, Faible at the ends');
  } catch (e) {
    fails++;
    out.push('FAIL threw: ' + (e && e.stack ? e.stack : e));
  }

  out.push('---');
  out.push(fails === 0 ? 'ALL TESTS PASSED (' + (out.length - 1) + ' lines)' : fails + ' FAILURE(S)');
  const div = document.createElement('div');
  div.id = 'TESTOUT';
  div.textContent = '\n' + out.join('\n') + '\n';
  document.body.appendChild(div);
})();
