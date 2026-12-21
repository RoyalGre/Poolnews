# Poolnews — a fantasy hockey pool site

Static site for Yanick's ~11-pooler hockey pool. **No server, no database, no
build step for the pages themselves.** It works opened straight from disk *and*
published to GitHub Pages.

- Live: https://royalgre.github.io/Poolnews/ · Repo: `RoyalGre/Poolnews` (public)
- The interface is **French**. Match it — new UI strings, page titles, commit
  messages. The README and code comments are English.

## Pool rules (encoded in `assets/core.js`, `scoreRoster()`)

- 12 picks per pooler, a player belongs to exactly one pooler.
- Goals + assists = 1 pt. **Best 10 of the 12 count.**
- **At least one defenceman among the counting 10.** If the natural top 10 is
  all forwards, drop the 10th and promote the best D on the bench — the
  cheapest legal swap.

## The pages

| Page | Tab | Code |
|---|---|---|
| `pool.html` | Repêchage | `assets/draft.js` |
| `standings.html` | Classement | `assets/standings.js` |
| `poolers.html` | Pooleurs | `assets/poolers.js` |
| `echanges.html` | Échanges | `assets/echanges.js` |
| `agents-libres.html` | Agents libres | `assets/agents-libres.js` |
| `funfacts.html` | Faits saillants | `assets/funfacts.js` |
| `defi.html` | Défi de la semaine — **hidden** | `assets/defi.js` |
| `defis.html` | Qui va gagner ? — **hidden** | `assets/defis.js` |
| `reglements.html` | Règlements | `assets/rules.js` |
| `finances.html` | Finances | `assets/finances.js` |
| `pool-records.html` | Livre des records | generated — see below |

**Règlements et Finances sont deux pages**, pas une. Règlements décrit la
saison qui commence — 12 pooleurs, cotisation 103 $, bourses 600/240/120 ;
Finances fait le bilan de celle qui finit — 11 pooleurs, 102 $, 540/220/120.
Les mélanger rendait chaque montant ambigu. `assets/pool-common.js` porte les
quelques helpers partagés (`euro`, `bloc`, `ligne`, `pizzaSVG`).

**Échanges** lists every trade per pooler and races each incoming player
against his **cut**: the lowest total at which he would make the pooler's
counting 10, found by binary search over `scoreRoster()` itself (so the D
rule comes along). The projection runs each player at his last-four-weeks
pace to the last date in `schedule.js`: scaling everyone's season pace by one
factor would preserve every rank and predict nothing. Its self-test checks
the page's verdicts against the `counted` flags `build-trades.ps1` wrote —
two implementations, no shared code.

**The two mini-games are hidden since 2026-12-21**, not deleted: no tab and no
home card links to `defi.html` or `defis.html`, but the pages, their code and
their Firestore rules are untouched. `run-selftest.ps1` fails if a visible page
links to one (`$hidden`). To bring them back: empty that list, restore the nav
links and the two home cards. `schedule.js` must keep building — Échanges and
Agents libres read the end of the season from it.

**Agents libres** lists the 50 best unowned skaters (no goalies) and projects
each one's final total by blending this season's rate with last season's
points per game (`loadPrevAdvanced()` in `season.js`). The weights were
back-tested: recent form barely predicts, last season does — the self-test
replays that comparison. *Potentiel* is how many poolers would count him in
their 10 at the end, asked of `scoreRoster()`. Échanges projects differently
(last four weeks' pace), so the same player can show two totals.

`index.html` redirects to the standings. `assets/core.js` is shared by all the
app pages: player index, search, saved state, **scoring**, weekly history.

**Theme:** `assets/theme.css` holds the only palette and the three faces;
`assets/theme.js` stamps the light/dark choice in `<head>` before paint.
`site.css` styles components and keeps old token names as aliases
(`--bg: var(--ground)`). Chart colours can't be CSS vars — `core.js` carries two
12-hue sets and `colorFor()` picks per theme.

## Data files — all generated, none hand-edited

**Season data lives in `data/<label>/`** — `data/2025-26/players.js`,
`data/2026-27/players.js`. It used to sit flat in `data/` with one file per
kind, so starting a new season **overwrote the previous one in place**. Nothing
is lost now: each build writes into its own season's folder.

| File | Contents | Built by |
|---|---|---|
| `data/<season>/players.js` | every player + season G/A | `refresh-players.ps1` |
| `data/<season>/history.js` | weekly cumulative snapshots | `build-history.ps1` |
| `data/<season>/advanced.js` | ice time, shots, PIM, streaks | `build-advanced.ps1` |
| `data/<season>/goals.js` | every goal + ice coordinates (~1.7 MB) | `build-goals.ps1` |
| `data/<season>/pool.js` | the published pool everyone sees | `publish-pool.ps1` |
| `data/<season>/schedule.js` | Thu–Sun games + winners | `build-schedule.ps1` |
| `data/<season>/trades.js` | the season's trades + penalty flags | `build-trades.ps1` |
| `data/seasons.js` | which seasons exist, which is current | rebuilt by every run |
| `data/defi.js` | zone-game offline fallback | **hand-written** |
| `data/defis.js` | winner-game offline fallback | **hand-written** |

`build-rules.ps1` lit `regles.txt` et accepte **deux dialectes**, parce que
les fichiers ont été écrits à des moments différents et que réécrire
l'histoire serait pire que l'analyser : `1re position  $500 + 1/4 Ballotage`
comme `1re position = 600$`, et le barème des pénalités en prose
(« La 6e position devra payer 10$ ») comme en `6e = 10$`. Ce que le fichier
ne dit pas est absent du résultat, et la page masque le bloc plutôt que
d'inventer un montant.

`build-trades.ps1` reads a hand-written `data/<season>/trades.txt` — one
indented block per pooler, `Out X In Y (12 jan 2026)` — resolves both players
to ids, replays the swaps on the drafted rosters, and flags the 10 $
penalties. **`pool.js` stays the draft**; the pages replay `trades.js` on top
of it (`applyTrades()` in `core.js`), so Classement, Pooleurs, Faits
saillants and Repêchage all score the current roster. **Rule settled
2026-10-28: the incoming player counts his whole season**, as if drafted —
a plain id swap, no date split. Replaying is idempotent, so the archived
seasons, whose `pool.js` already holds final rosters, come out unchanged.
It
matches pooler names **accent-insensitively**: the file says `Francois C.`
while the pool says `François C.`, and an exact match silently loses two
trades.

The two mini-game fallbacks stay at the root on purpose: their picks are keyed
by weekend date, so they span seasons.

**Pages load their season through `assets/season.js`**, which runs in `<head>`
before `core.js` and emits the data `<script>` tags with `document.write`.
That looks archaic on purpose: `core.js` reads `window.NHL_DATA` on its very
first lines, so the globals must exist *before* it executes. A `fetch()` would
resolve after, leaving `DATA` permanently empty, and deferring the indexing
would mean rewriting every page and the self-test. `document.write` keeps the
exact synchronous order the site already depends on, and works from `file://`.
Each page declares what it needs: `poolSeason.load(['players','history','pool'])`.

**A season need not hold every file.** 2026-27 has only `schedule` until the
season starts, so the loader falls back per file to the newest season that has
it, and records that in `poolSeason.borrowed`. The header badge then says so —
*"chiffres de 2025-26 — la saison 2026-27 n'a pas encore commencé"* — because
silently showing last season's standings under this season's name is the one
genuinely misleading outcome. On an archived season it instead offers the way
back to the current one.

**The picker lives on the home page only** (`#seasonPick`, built by
`renderSeasons()` in `landing.js`): one pill per season, newest first, the
current one tagged *en cours* and inert. It builds itself from
`data/seasons.js`, so adding a season never means editing `index.html`. With
only one season it hides itself rather than offering a choice of one. From any
other tab the way back is the header badge's *revenir à …* button.

The reader's choice lives in `localStorage` under `hockeyPool.season`, beside
the theme, so it follows them from tab to tab. `poolSeason.set()` reloads, since
data is loaded at parse time.

**A link can carry the season**: `finances.html?saison=2023-24` opens that
season for whoever follows it, whatever they had chosen before — which is what
makes a link shareable at all, since the choice otherwise lives in each
reader's own browser. `season` works as well as `saison`, and `20232024` or
plain `2023` as well as `2023-24`; an unknown season falls back to the current
one rather than stranding the reader. The parameter wins over the stored choice
but does not overwrite it, so the reader finds their own season again on the
next tab. `poolSeason.set()` strips the parameter before reloading — otherwise
"revenir à 2026-27" would reload straight back into the linked season.
The Finances page offers a *Copier le lien* button (`seasonLinkButton()` in
`core.js`) so nobody has to remember the syntax.

## Ce qu'une nouvelle saison demande

Trois fichiers écrits à la main dans `data/<saison>/`, toujours les mêmes noms :

| Fichier | Contenu | Devient |
|---|---|---|
| `regles.txt` | tarifs, bourses, pénalités, ballottage, repas | `regles.js` via `build-rules.ps1` |
| `trades.txt` | les échanges, un bloc par pooleur | `trades.js` via `build-trades.ps1` |
| `poolers.json` | les participants + leurs choix | `pool.js` via `publish-pool.ps1` |

Tout le reste se construit : `players`, `history`, `advanced`, `goals`,
`schedule` viennent de l'API et sont rebâtis par `update.ps1`.

**Ordre pour ouvrir une saison :**

```powershell
# 1. la liste des joueurs de la nouvelle saison
powershell -File refresh-players.ps1 -StatsSeason 20272028
# 2. le calendrier du défi des vainqueurs
powershell -File build-schedule.ps1 -Season 20272028
# 3. le repêchage se fait dans pool.html ; Données ▸ Exporter JSON,
#    déposer le fichier sous data/2027-28/poolers.json, puis :
powershell -File publish-pool.ps1 -PoolFile data/2027-28/poolers.json -Season 20272028
```

`regles.txt` et `trades.txt` se copient du dossier de l'année précédente et se
vident. `build-trades.ps1` tolère un fichier sans aucun échange — c'est l'état
normal en septembre — et saute les lignes commençant par `#`.

`season-path.ps1` holds the shared helpers — `Get-SeasonPath` builds the path,
`Update-SeasonIndex` rewrites `data/seasons.js` from what is really on disk.
**Resolve `$OutPath` only AFTER the season is known**: four scripts used to
default it near the top of the file, long before they probe the API, and doing
that now bakes in the wrong folder. `-StatsOnly` in `refresh-players.ps1` reads
`$OutPath` early, so that one resolves before the branch.

Two seasons are not the same thing: **the season with finished stats** (what
`update.ps1` detects) and **the season being played** (the calendar one). Before
opening night they differ, so `update.ps1` builds the schedule for the latter
and marks it `current` in the index.

## Routine tasks

```powershell
# stats refresh — the one to schedule. Exits in ~1s if no games were played.
powershell -ExecutionPolicy Bypass -File Y:\HockeyPool\update.ps1

# picks changed (draft day, a trade) — bakes localStorage into data/pool.js
powershell -ExecutionPolicy Bypass -File Y:\HockeyPool\publish-pool.ps1

# ALWAYS before pushing
powershell -ExecutionPolicy Bypass -File Y:\HockeyPool\run-selftest.ps1
```

`update.ps1` picks a gear itself: **light** (~40 requests) most runs, **full**
(~160) every 24h or with `-Full`. Other flags: `-Force`, `-WithAdvanced`,
`-Quiet`. It finishes by restamping cache tags.

## Hard-won rules — breaking these has caused real bugs

**Data ships as `.js`, never `.json`.** A `file://` page may load a sibling
`<script src>` but `fetch()` of a local `.json` is CORS-blocked. Each data file
assigns a `window.NHL_*` global.

**PowerShell scripts must be UTF-8 *with BOM*.** Windows PowerShell 5.1 reads a
BOM-less `.ps1` as ANSI: accents and em-dashes become mojibake and blocks can
silently fail to run. This once made a self-test print PASS on a deliberately
broken input. If a tool strips the BOM, put it back.

**Every local asset link carries a content hash** (`site.css?v=7eb348fc`),
written by `stamp-assets.ps1`. Without it a returning visitor loads today's page
against yesterday's cached stylesheet — that is what once rendered the rink
black with no roster panel. It runs automatically inside `update.ps1` and
`publish-pool.ps1`; run it by hand after editing anything in `assets/`.
`run-selftest.ps1` fails on a stale tag.

**Never edit `pool-records.html` directly.** It is generated by
`build-report.py` from `pool-history.json` + `pool-records.template.html`. Edit
the template — including the nav, or the next rebuild drops the site's tab bar.

**Pooler names are `First L.`** Two Martins collide, stored as `Martin Pe.` and
`Martin Pr.`; careers are keyed on the exact string, so merging fuses two
careers. Canon lives in the `poolers` block of `pool-history.json`.

### Windows PowerShell 5.1 traps (all guarded in the scripts)

- `Invoke-RestMethod` decodes as ISO-8859-1 when the response has no charset,
  mangling `Fransén`. Use `Invoke-WebRequest -UseBasicParsing` plus
  `[Text.Encoding]::UTF8.GetString($resp.RawContentStream.ToArray())`.
- `ConvertTo-Json` turns an array from `New-Object type[] n` into
  `{"value":[...],"Count":n}`. Wrap it in `[int[]]@(...)`. Silent, and it breaks
  the browser.
- The stats API returns rows in an **unstable order without an explicit `sort`**,
  so paging silently skips and duplicates. **Since November 2026 every response
  holds at most 100 rows** — `limit=-1` was silently ignored while `total` still
  reported the true count; since December a larger limit is a 400. Always go through
  `Get-AllStatsRows` in `season-path.ps1`: it pages under a unique sort and
  throws unless rows == total. `start=10000` still returns nothing.

## NHL API notes (public, no key)

- **Since 2026-12-18 the stats API refuses any request not shaped exactly like
  nhl.com's own** — HTTP 400 `Unsupported request (SEASON | CANONICAL_ORDER |
  SORT | GAME_DATE | GAME_OR_PLAYER_ID …)`. The nightly run failed three nights
  running before it was fixed. Parameter order `isAggregate, isGame, sort,
  start, limit, cayenneExp`; sort a JSON list ending on `playerId`; season as
  `gameTypeId=2 and seasonId<=X and seasonId>=X`; dates as
  `gameDate<="D 23:59:59" and gameDate>="D" and gameTypeId=2`; `limit` > 100 is
  an error. **Never hand-write a stats URL** — `New-StatsUri`,
  `Get-SeasonFilter`, `Get-DateFilter` in `season-path.ps1` own the shape.
- A date window with `isAggregate=true&isGame=true` gives **season-to-date
  totals as of any date** — that is how the weekly snapshots get backfilled.
  The window starts at the season's `startDate` (from `/season`), since season
  and date can no longer be combined.
- **Player and game filters are refused outright.** Per-game rows for the
  whole league come in weekly date windows (~2,300 rows each, ~300 requests a
  season) — `build-advanced.ps1`.
- **Coordinates exist only in the per-game play-by-play**
  (`api-web.nhle.com/v1/gamecenter/<id>/play-by-play`) — one request per game.
  `build-goals.ps1` therefore banks finished games and refetches only new ones;
  a full season is ~1,300 requests once, then ~10 a night.

## Testing

`run-selftest.ps1` injects a suite into a throwaway copy of each page, runs
headless Chrome with `--dump-dom`, and scrapes a `#TESTOUT` div. Four suites,
plus navigation and cache-tag checks. Exit code 1 gates a bad change.

Chrome: `C:\Program Files (x86)\Google\Chrome\Application\chrome.exe`. The
throwaway copies must sit **next to** the originals — the pages load `assets/`
and `data/` by relative path. No Node on this machine.

The strongest check: the Pooleurs page counts individual goals while
`history.js` sums weekly deltas — **no shared code** — and the suite asserts all
11 poolers × 28 weeks agree.

## Open questions

- **Whether goalies should be draftable at all.** Under pure G+A a goalie scores
  ~0. They are currently in the pickable list. Unanswered since 2026-09-05.
- **Cumulative standings across weekends.** Both mini-games score one weekend
  at a time; nothing yet adds them up over a season, so a pooler who misses two
  weeks has nothing to come back to. The wide right column of `defis.html` was
  laid out with this in mind. Undecided: whether a missed week counts as zero or
  is skipped.
## La mise à jour de la nuit

`nightly.ps1` enchaîne les trois gestes qu'il fallait faire à la main :
`update.ps1`, puis `run-selftest.ps1`, puis commit et push — **et il ne
publie que si les tests passent**. Une nuit où l'API renvoie n'importe quoi,
rien ne part et le site en ligne reste sur sa dernière version saine. C'est
toute la différence avec un `git push` automatique.

Les nuits sans match, `update.ps1` sort en une seconde, le dépôt reste propre
et le script s'arrête sans rien publier.

```powershell
# essayer la chaîne complète sans publier
powershell -ExecutionPolicy Bypass -File Y:\HockeyPool
ightly.ps1 -DryRun

# installer la tâche planifiée (UNE FOIS, en administrateur)
powershell -ExecutionPolicy Bypass -File Y:\HockeyPool\install-tache.ps1
```

La tâche tourne **tous les jours à 4 h 30** : les matchs de la côte ouest
finissent vers 1 h 30 heure de l'Est et la LNH met un moment à publier les
feuilles de match.

**`-WakeToRun` sort la machine de veille** pour l'occasion. Vérifié sur ce
poste avant de s'y fier : `powercfg /query SCHEME_CURRENT SUB_SLEEP RTCWAKE`
rend `0x1` sur secteur et sur batterie, et la veille S3 comme l'hibernation
sont disponibles — sans ces deux conditions l'option serait acceptée sans
effet. Un poste **vraiment éteint** ne se réveille pas pour autant ;
`-StartWhenAvailable` rattrape alors au démarrage suivant. C'est ce qui s'est
passé les 5 et 6 octobre 2026, où la tâche a tourné le 6 à 20 h au lieu de
4 h 30, sans rien perdre : `update.ps1` repart de l'API, pas du dernier jour.

`-RandomDelay` de deux minutes, **sur le déclencheur et non les paramètres** :
Windows ne réveille pas à la seconde près et le lecteur réseau `Y:` met un
instant à répondre. `-LogonType S4U` évite de stocker un mot de passe tout en
gardant accès aux identifiants git de Windows.

**`git` écrit ses messages normaux sur stderr** — « Everything up-to-date »,
« To https://github.com/… ». Avec `2>&1` et `$ErrorActionPreference = 'Stop'`,
PowerShell 5.1 en fait une exception : le push réussissait et `nightly.ps1`
annonçait un échec. Les appels à git et à `powershell.exe` ne redirigent donc
plus stderr, et le script juge sur le code de sortie, puis compare le commit
local à `origin/main` avant de dire « publié ».

Le journal vit dans `logs/nightly-AAAA-MM.log`, un fichier par mois, hors du
dépôt. C'est ce qu'on lit le matin où quelque chose a cloché.

## Les jetons — qui a le droit d'écrire

Chaque pooleur a un jeton personnel. La page n'envoie jamais le jeton : elle
envoie `sha256(jeton + '|' + nom)` dans le champ `preuve`, et les règles
comparent cette empreinte à celle rangée dans `/secrets/<nom>`. Le document
écrit s'appelant `picks/<nom>`, la règle lit le secret **du document qu'on
écrit** — l'empreinte de Pascal ne peut donc pas autoriser une écriture sous
le nom de Steve.

**Pourquoi une empreinte et non le jeton.** Firestore ne permet pas d'envoyer
une donnée visible des règles sans qu'elle soit écrite : un champ hors
`updateMask` est ignoré avant même l'évaluation — mesuré sur la vraie base.
Le jeton finirait donc stocké dans `/picks`, qui est public.

**Ce que ça n'arrête pas** : l'empreinte étant stockée, un pooleur peut lire
celle d'un autre et la rejouer pour écraser ses choix. Seule une vraie
authentification (Firebase Auth) fermerait cette porte. Accepté en
connaissance de cause.

```powershell
# genere les 12 jetons + les empreintes a deposer dans Firestore
powershell -ExecutionPolicy Bypass -File Y:\HockeyPooluild-jetons.ps1
```

Deux fichiers en sortent : `jetons-a-distribuer.txt` (les codes en clair, dans
`.gitignore`, à transmettre en privé) et `jetons-firestore.json` (les
empreintes, à recopier dans la collection `secrets` de la console Firebase —
un document par pooleur, un seul champ `preuve`).

Le pooleur tape son jeton **une fois par appareil** ; `localStorage` le retient
ensuite sous `hockeyPool.jeton`. Un lien *changer de jeton* permet d'en poser
un autre.

- **Firestore is open with no guard, until 2026-12-31.** `firestore.rules` in
  this repo is the source of truth. The repo is public, so anyone who finds the
  project id can read or overwrite every pick. Deliberate and temporary — the
  expiry date is there so it cannot stay open by forgetting. The file's comments
  carry the two-line change that swaps it for a shared passphrase.

## The weekend mini-game — settled 2026-09-13

Poolers predict the **percentage** split of goals scored **Thursday through
Sunday** across three zones: left slot / right slot / everywhere else. Scoring is
the **sum of the three absolute errors**; lowest total wins.

Saturday was excluded at first — it is the big hockey night, and 2025-26 bears
that out: 1947 goals on Saturdays against 2996 for Thursday, Friday and Sunday
together, so 65 % more to predict. It was added on 2026-10-04 to match
« Qui va gagner ? », which already runs Thursday to Sunday: a pooler now fills
both forms over the same window. Measured consequence: the targets barely move
(37.8 → 37.6 and 43.4 → 43.2) but the **standard deviation drops from 7.0 to
5.6** — more goals, less week-to-week noise, so scores cluster closer together.

A slot is within **34 ft of the goal line** (x ≥ 55, net at 89) and within
**±22 ft** of the centre axis. Re-validated against all 8,086 goals in
`goals.js`: 37.6 / 42.1 / 20.3 overall, and across the 26 Thu/Fri/Sun weekends
the means are 37.4 / 43.3 / 19.3 with standard deviations 6.2 / 6.8 / 3.7.
Stable enough to reason about, variable enough that guessing the season average
rarely wins — which is the point.

A weekend is keyed by **backing up to its Thursday**, not by ISO week. Verified:
no bucket spans past Sunday, and the three month-crossing weekends group
correctly.

Predictions close **Wednesday at 23:59**, the night before the first games — so
the key's own date minus one day (`lockOf()` in `defi.js`). The page states it
in three places, all fed from the single `LOCK_TXT` constant. Nothing enforces
it server-side yet: the Firestore rules are open, so the deadline is currently
an honour-based convention.

## The second mini-game: « Qui va gagner ? » — added 2026-09-13

`defis.html` + `assets/defis.js`. Poolers pick the winner of **every** game from
**Thursday to Sunday**; one point each, most correct wins, **ties share a rank**
(no tiebreak), and **all games must be picked** before the form submits. OT and
shootout winners count normally. Same Wednesday 23:59 deadline as the zone game.

Saturday was excluded at first — it is the big hockey night and nearly doubles
the form, **18 games a weekend without it against 31 with** — but it is the night
poolers actually watch, so it was added on 2026-09-13. That is why each team is
just a crest and a three-letter code: thirty rows have to fit without drowning
the page, and the full city name lives in the tooltip. The match list sits in a
narrow **left** column (`.sc-split`, the mirror of the zone game's `.df-split`)
so results and week-over-week standings get the wide side.

`build-schedule.ps1` writes `data/schedule.js`: one request **per week** (not per
day), ~28 for a season, and finished games are banked so a nightly run costs one
or two. 2026-27 holds **839** Thu–Sun games over 27 weekends. It runs inside
`update.ps1` right after the goal locations. Changing which weekdays count means
rerunning it with **`-Full`** — the bank is keyed to the old day set.

**Two traps this build hit, both now guarded:**

- **`$home` is a read-only automatic variable in PowerShell**, and variable names
  are case-insensitive — `$home = $g.homeTeam.abbrev` aborts the whole script
  with "Cannot overwrite variable HOME". The builder uses `$hAb`/`$aAb`.
- **Never derive a game's day from `startTimeUTC`.** Measured: 46 of 51 games in
  a sample week carry a UTC date one day *later* than their real schedule day, so
  bucketing on it scatters nearly every Thursday game into Friday. The API's own
  `gameWeek[].date` is the local day — key on that. The builder throws if any
  game lands outside Thu–Sun.

**Les choix se dévoilent après la limite.** Avant le mercredi 23 h 59, le
classement ne montre que les pointages : afficher les choix donnerait la
réponse aux retardataires, qui n'auraient qu'à recopier le meneur. Après, un
clic sur un nom déplie ses pronostics match par match — l'équipe choisie en
gras, ✓ ou ✗ avec le pointage et la prolongation. `schLocked()` décide, en
lisant la limite en heure **locale** : un pooleur de Montréal pense à son
mercredi soir. Avant la limite, rien ne part dans le HTML — vérifié : aucun
choix n'est lisible dans la source.

**`[hidden]` doit cacher, toujours.** Le navigateur applique
`[hidden] { display: none }` avec la spécificité la plus faible, donc tout
`display: flex` ou `display: grid` posé ensuite l'emporte et l'élément reste
visible alors que le code le croit caché. Ça a mordu deux fois — le champ du
jeton visible avant qu'un nom soit choisi, puis tous les détails dépliés d'un
coup. `site.css` porte maintenant une règle globale `[hidden] { display: none
!important; }` plutôt qu'une exception par classe.

Firestore uses a **separate top-level collection**, `defis/{weekend}/picks/{name}`.
A rule on `/defi` does **not** cover `/defis`; they are unrelated collections and
each needs its own `match` block, or the tab sits permanently at "hors ligne".
