/* =========================================================================
   projection.js — where a player's season total is heading. Shared by
   Échanges and Agents libres, so a player never shows two different totals.

   Load it after core.js and before the page's script. It reads history,
   schedule and injuries, plus advanced.js of this season and the previous one
   (poolSeason.loadPrevAdvanced()).

   Projected season total = points so far +
   weekly rate x weeks left, where the rate blends this season with last:

       rate = REGRESS * (points + PRIOR_WEEKS * last year's rate)
                      / (weeks played + PRIOR_WEEKS)

   The weights were measured, not guessed: on 2024-25 and 2025-26, for the 300
   top skaters at week 11, that misses the points of the REST of the season by
   ~9.7 (RMS), against ~11.8 for "same pace as this season" and ~15.5 for
   "same pace as the last four weeks". Recent form barely predicts, so it
   never enters the number. _selftest-agents-libres.js
   replays that comparison.
   ========================================================================= */

const PRIOR_WEEKS  = 12;     // how many weeks last season's rate is worth
const REGRESS      = 0.93;   // injuries and cold spells to come, on average
const NEW_WEEKS    = 4;      // same idea for a player with no last season...
const NEW_RATE     = 0.8;    // ...pulled toward a depth player's pts/week
const PREV_MIN_GP  = 20;     // fewer games than that last year says nothing
const SEASON_WEEKS = 27;     // an 82-game season
const ERR_PTS      = 10;     // the measured error above, as shown to readers

const DAY  = 86400000;
const toMs = iso => Date.parse(iso + 'T12:00:00');
const LAST_W = WEEK_COUNT - 1;

/* Last game of the season; null when the schedule is borrowed or missing,
   which is also how an archived season ends up with no projection. */
const SEASON_END = (function () {
  const S = window.NHL_SCHEDULE;
  if (!S || !HISTORY || S.label !== HISTORY.label || !(S.games || []).length) return null;
  return S.games.reduce((m, g) => (g.d > m ? g.d : m), '');
})();
const PROJECTING = !!(SEASON_END && WEEK_COUNT >= 2 && WEEKS[LAST_W].d < SEASON_END &&
                      !(window.poolSeason && poolSeason.isPast()));
const WEEKS_LEFT = PROJECTING ? (toMs(SEASON_END) - toMs(WEEKS[LAST_W].d)) / DAY / 7 : 0;

const INJ = (HISTORY && window.NHL_INJURIES && window.NHL_INJURIES.label === HISTORY.label)
  ? window.NHL_INJURIES.players || {} : {};
const INJ_TXT = { IR: 'blessé (LBJ)', OUT: 'blessé', DTD: 'incertain', SUSP: 'suspendu' };

/* id -> column lookups into the two advanced.js files. */
function indexAdvanced(A) {
  const m = new Map();
  if (A) A.ids.forEach((id, k) => m.set(id, { gp: A.gp[k], pts: A.pts[k], toi: A.toi[k], sh: A.sh[k], ppp: A.ppp[k] }));
  return m;
}
const ADV  = indexAdvanced(HISTORY && window.NHL_ADVANCED && window.NHL_ADVANCED.label === HISTORY.label
  ? window.NHL_ADVANCED : null);
const PREV = indexAdvanced(window.NHL_ADVANCED_PREV);
const PREV_LABEL = window.NHL_ADVANCED_PREV ? window.NHL_ADVANCED_PREV.label : '';

/* ---- the projection ----------------------------------------------------- */

const ptsAt = (w, id) => { const s = statsAtWeek(w)(id); return s.g + s.a; };

/* Weeks played by the end of week w. Week 1 is itself about a week long. */
const weeksPlayed = w => (toMs(WEEKS[w].d) - toMs(WEEKS[0].d)) / DAY / 7 + 6 / 7;

/* Did he play enough last season for it to say anything? When not, the
   projection leans on a depth player's rate, which undersells a star back from
   a lost year (Barkov, 2026-27). Reaching back two seasons was tried on
   2025-26: slightly worse (7.7 pts of error against 6.7, 13 players). So the
   pages say "plus incertaine" instead. */
const hasLastSeason = id => PREV.has(id) && PREV.get(id).gp >= PREV_MIN_GP;

/* Expected points per week after week w, knowing only what was known then. */
function rateAfter(w, id) {
  const t = weeksPlayed(w), pts = ptsAt(w, id), p = PREV.get(id);
  if (!hasLastSeason(id)) return (pts + NEW_WEEKS * NEW_RATE) / (t + NEW_WEEKS);
  const last = p.pts / p.gp * 82 / SEASON_WEEKS;
  return REGRESS * (pts + PRIOR_WEEKS * last) / (t + PRIOR_WEEKS);
}

const projCache = new Map();
function projected(id) {
  if (!projCache.has(id)) {
    projCache.set(id, Math.round(ptsAt(LAST_W, id) + rateAfter(LAST_W, id) * WEEKS_LEFT));
  }
  return projCache.get(id);
}
const projStat = id => ({ g: projected(id), a: 0 });
