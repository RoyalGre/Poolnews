/* Self-test harness for echanges.html — injected into a throwaway copy and
   run in headless Chrome on a finished season. Results land in #TESTOUT.

   The page's central claim is "this player will / will not count". Two
   independent implementations make it: build-trades.ps1 wrote a `counted`
   flag into trades.js from players.js in PowerShell, and the page derives it
   from scoreRoster() over history.js in JavaScript. On a finished season they
   must agree on every trade -- the strongest check available, since they
   share no code. */
(function () {
  const out = [];
  let fails = 0;
  function ok(cond, msg) {
    if (!cond) fails++;
    out.push((cond ? 'PASS ' : 'FAIL ') + msg);
  }
  const text = () => document.getElementById('content').textContent;

  try {
    /* ---- 1. the season under test ---- */
    ok(TRADES.length > 0, 'trades loaded (' + TRADES.length + ')');
    ok(WEEK_COUNT > 20, 'a full season of weekly history (' + WEEK_COUNT + ' weeks)');
    ok(!PROJECTING, 'a finished season is not projected');
    ok(!/Fin de saison\*/.test(text()), 'no projection column on a finished season');

    /* ---- 2. the verdicts agree with build-trades.ps1 ---- */
    const flagged = (window.NHL_TRADES.trades || []).filter(t => typeof t.counted === 'boolean');
    ok(flagged.length > 0, flagged.length + ' trades carry a counted flag from build-trades.ps1');
    let agree = 0;
    const disagree = [];
    flagged.forEach(t => {
      const r = ANALYSED.find(a => a.t.pooler === t.pooler && a.t.inId === t.inId && a.t.outId === t.outId);
      if (r && r.active && r.countsNow === t.counted && r.inNow === t.pts) agree++;
      else disagree.push(t.pooler + ' ' + (t.player || t.joueur) +
        (r ? ' page=' + r.countsNow + '/' + r.inNow : ' missing') + ' ps1=' + t.counted + '/' + t.pts);
    });
    ok(agree === flagged.length,
       'page and build-trades.ps1 agree on every verdict and total (' + agree + '/' + flagged.length + ')' +
       (disagree.length ? ' — ' + disagree.slice(0, 3).join(' ; ') : ''));

    const pens = flagged.filter(t => !t.counted).length;
    const shown = document.querySelectorAll('.ech-tbl .ech-status.bad').length;
    ok(shown === pens, 'the table flags exactly the ' + pens + ' penalties (' + shown + ' shown)');

    /* ---- 3. the cut line is exact, at its boundary ---- */
    let exact = 0, checked = 0;
    ANALYSED.filter(r => r.active).forEach(r => {
      const pl = state.poolers.find(p => p.name === r.t.pooler);
      const ids = pl.picks.filter(id => id != null);
      [0, Math.floor(WEEK_COUNT / 2), WEEK_COUNT - 1].forEach(w => {
        const st = statsAtWeek(w);
        const cut = r.cutS[w];
        const counts = x => scoreRoster(ids, id => id === r.t.inId ? { g: x, a: 0 } : st(id))
          .counting.some(c => c.id === r.t.inId);
        checked++;
        if (cut !== null && counts(cut) && (cut === 0 || !counts(cut - 1))) exact++;
      });
    });
    ok(checked > 0 && exact === checked,
       'at the cut he counts, one point under he does not (' + exact + '/' + checked + ' checks)');

    /* ---- 4. a player traded away again carries no verdict ---- */
    const gone = ANALYSED.filter(r => !r.active);
    ok(gone.every(r => !('countsNow' in r)), 'players traded away again get no penalty verdict (' + gone.length + ')');

    /* ---- 5. one race chart per player still on a roster ---- */
    const cards = document.querySelectorAll('.ech-card').length;
    const active = ANALYSED.filter(r => r.active).length;
    ok(cards === active, 'one race chart per acquired player still on a roster (' + cards + '/' + active + ')');
    ok(document.querySelectorAll('.ech-card svg.ech-chart').length === cards, 'every card draws its chart');

    /* ---- 6. every pooler appears, traded or not ---- */
    const rowsWho = new Set([...document.querySelectorAll('.ech-tbl .ech-who span:nth-child(2)')].map(s => s.textContent));
    ok(state.poolers.every(p => rowsWho.has(p.name)), 'every pooler has a row (' + rowsWho.size + '/' + state.poolers.length + ')');

    /* ---- 7. the filter narrows to one pooler and back ---- */
    const one = state.poolers.find(p => TRADES.some(t => t.pooler === p.name));
    filterPooler = one.name;
    render();
    const mine = ANALYSED.filter(r => r.active && r.t.pooler === one.name).length;
    ok(document.querySelectorAll('.ech-card').length === mine,
       'filtering on ' + one.name + ' leaves only their ' + mine + ' chart(s)');
    filterPooler = null;
    render();
    ok(document.querySelectorAll('.ech-card').length === cards, '« Tous » brings every chart back');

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
