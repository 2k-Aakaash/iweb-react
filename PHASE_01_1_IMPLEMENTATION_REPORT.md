# Phase 01.1: regional seasonal calendar and the Winter experience

25 December 2026. The work is in the working tree on `main`, on top of v3.6.1 (`8a22d1c`). It isn't committed. Everything below was checked against the source as it now stands. Measured figures are labelled as measured, with their conditions; nothing is estimated unless it says so.

## Summary

- **Six kinds of season.** The regional calendar now gives every region's seasons a kind: spring, summer, autumn, winter, monsoon or dry season (or none). The Northern Hemisphere, the Southern Hemisphere (reversed), India (with its post-monsoon months as autumn), and the tropics (wet = monsoon, dry = dry season, each tropical region with its own months) are all expressed this way.
- **Winter is a seasonal experience.** It's the season's snow, on through each region's winter: December to February in the north and in India, June to August in the south, never in the tropics. It reuses Winter Wonderland's renderer, physics, settling snow, snowman, settings and controls through the existing snow effect. There's one snow, one unit, one settings store.
- **Christmas is a festival overlay.** It no longer brings snow of its own. In December the north and India get Winter with Christmas over it, and the south gets Christmas in summer, without snow. When Christmas ends, Winter carries on without restarting.
- **Manual chooses a season.** A season chosen in Manual stands in for the calendar's; holidays still come over it on their days. A holiday chosen in Manual comes with the season it falls in where the user is. Going back to Automatic restores everything as it was.
- **Settings** shows the region's season, until when, and the next one, and its wording follows the new model.
- No engine lifecycle, effect, audio, storage or styling file changed. The other five seasons are calendar kinds only: no visuals, as the phase asked.

## Files created and modified

**Created**

| File | What |
| --- | --- |
| `src/libs/seasonal/experiences/winter.js` | The Winter experience: data only (a `season` category base, `{ type: 'season', season: 'winter' }`, every region, the snow's effects and interactions, gentle phases, its own transitions, the snowflake on the island). |
| `PHASE_01_1_IMPLEMENTATION_REPORT.md` | This report. |

**Modified**

| File | Change |
| --- | --- |
| `src/libs/seasonal/regions.js` | `SEASON_KINDS` and `kindName`; every built-in season given its kind; `seasonsFrom` (a year from the day each season starts); `registerRegion` with `countries`, `subdivisions` and `{ replace }`; `checkRegion` checking kinds, codes and each season's schedule; occurrences that follow a kind (two seasons of one kind in a row are one occurrence); `seasonOn` with the kind, `seasonAfter`, `nextSeason`, `seasonSamples`, `hasSeason`; `regionForCountry` preferring a registered country calendar; `detectRegion` taking a `subdivision`. The seven built-in calendars have exactly the dates they had: their seasons were compared, as JSON, before and after. |
| `src/libs/seasonal/schema.js` | A `season` schedule's day references are checked against `seasonSamples`, so a kind (`'winter'`) is checked in every region that has one. |
| `src/libs/seasonal/resolver.js` | What the user chose (switched on, chosen in Manual, previewed) sorts before what the calendar brings; Manual and Preview pin an experience with what comes with it (`pinnedWith`). |
| `src/libs/seasonal/engine.js` | The published `season` has its `kind`, `kindName` and the `next` season; `overlapping` entries have their `role`. |
| `src/libs/seasonal/experiences/christmas.js` | No `effects` or `interactions` of its own; its description and header say so. Its lights, days, countdown, Santa hat (`visual.snowman`), soundscape, options and transitions are unchanged. |
| `src/libs/seasonal/experiences/index.js` | Registers Winter: Christmas, Winter, Winter Wonderland. |
| `src/components/settings/SeasonsPane.jsx` | A **Season** row (now and until when, then the next); a calendar card that handles a season (its dates in the user's region, or that the region has none); the overlap status by role; the Automatic, Manual and Winter Wonderland hints. |
| `src/components/settings/seasonsText.js` | The summary for a season with a holiday, for what Manual and a preview picked and brought, and for a season shown in place of another; `seasonText` for the Season row. |
| Tests | `resolver.test.js`, `regions.test.js`, `engine.test.js`, `composition.test.js`, `homepage.test.js`, `island.test.js` (see Tests). |
| `docs/SEASONAL.md` | The engine's documentation, brought up to date (sections 1, 2, 4, 5, 8, 10, 11, 13, 14, Settings, Testing, Performance). |

**Unchanged** (checked with `git diff`): the snow (`src/libs/winter`, `src/components/winter`), Christmas's lights module and every stylesheet, Atmosphere (`src/libs/ambience`), and the engine's `units.js`, `frames.js`, `budget.js`, `clock.js`, `calendar.js`, `registry.js`, `prefs.js` and `index.js`.

## Calendar models

**Schedules** are as before (`annual`, `range`, `movable`, `manual`, `season`). What changed is what a `season` schedule names:

- **A kind of season:** `{ type: 'season', season: 'winter' }` is on in any region's winter, whatever that region calls it. That's how Winter is one definition for every region.
- **Or one region's season by its id:** `{ season: 'post-monsoon' }` follows just that one.

**Kinds** (`SEASON_KINDS`): `spring`, `summer`, `autumn`, `winter`, `monsoon`, `dry` (named "Dry Season"). A season can have none (`kind: null`), and then no seasonal experience claims its months. A season named after a kind is that kind, and a region that says otherwise is refused.

**Occurrences.** A season's occurrence runs from its first day to its last, across the new year when it crosses it (one winter is 1 December to 28 February, or 29 February in a leap year). Its key is its first day (`'2026-12-01'`), so turning Winter off turns off this winter to its end, and next winter comes by itself. Two seasons of the same kind in a row make one occurrence. Unchanged from before: dates are calendar dates (day numbers, never milliseconds), today is read from the user's own clock and time zone, and the engine looks again just after local midnight and whenever the tab is shown.

**Resolution** (`resolver.js`), the one resolver, extended:

| Mode | What's shown |
| --- | --- |
| Automatic | Today's experiences from the calendar and the user's switches. One base (the season, or snow the user switched on, which comes first) and one occasion (a holiday) over it. |
| Manual, a season | That season, whatever the date and the region, with today's holidays over it. |
| Manual, a holiday | That holiday, whatever the date, over the base it has on its own day where the user is (today's while it's on). |
| Off | Nothing. |
| Preview | A Manual choice for the session. |

What comes with a Manual choice follows the user's own switches (an experience turned off doesn't come). A Manual choice changes only `mode` and `manual` in the stored settings, so nothing the calendar goes by is touched (tested).

## Regional profiles

| Region | Seasons, with kinds | Winter |
| --- | --- | --- |
| Northern Hemisphere | winter Dec–Feb, spring Mar–May, summer Jun–Aug, autumn Sep–Nov | Dec–Feb |
| Southern Hemisphere | summer Dec–Feb, autumn Mar–May, winter Jun–Aug, spring Sep–Nov | Jun–Aug |
| India and South Asia (national baseline) | winter Dec–Feb, summer Mar–May, monsoon Jun–Sep, post-monsoon Oct–Nov (**autumn**) | Dec–Feb |
| Northern Tropics | dry Nov–Apr (dry), wet May–Oct (monsoon) | none |
| Southern Tropics | wet Nov–Apr (monsoon), dry May–Oct (dry) | none |
| Equatorial Monsoon | NE monsoon Dec–Feb (monsoon), inter-monsoon Mar–Apr (none), SW monsoon May–Sep (monsoon), inter-monsoon Oct–Nov (none) | none |
| East Africa | dry Jan–Feb (dry), long rains Mar–May (monsoon), cool dry Jun–Sep (dry), short rains Oct–Dec (monsoon) | none |

- **India's post-monsoon is autumn** (Sharad, in India's six seasons), not the dry season. The phase allowed either. For the national baseline, autumn is closer to the months' meaning across most of the country. A state whose year differs (Tamil Nadu's north-east monsoon, from October) can say so for its own places without changing the national calendar.
- **The tropics don't share one wet season.** The Northern and Southern Tropics are wet in opposite halves of the year, the equatorial regions have two monsoons, and East Africa has two rainy seasons.
- **Detection is unchanged** (a Weather city, the Calendar's holiday country, or the Weather widget's location, with the Northern Hemisphere as the fallback; never the browser's location, language or time zone). A registered state calendar comes first, then a registered country calendar, then the built-in tables.

**Extending it, with no change to the engine** (all tested):

| To add | How |
| --- | --- |
| A regional profile | `registerRegion({ id, name, seasons })`; it appears in Settings' Region list |
| A country's calendar | `countries: ['LK']` |
| A state's or province's | `subdivisions: ['IN-TN']` |
| The user's own dates | `seasonsFrom([{ id, name, kind?, start: 'MM-DD' }])`, and `registerRegion(def, { replace: true })` when they change |

Each is checked like the built-ins: the year covered once, 29 February included; real kinds; well-formed codes, each in one region at a time. There is no geography database: a region is its four or so season start dates.

## Winter integration

- **The definition** (`experiences/winter.js`) is data:
  - `category: 'season'`, so it's a base, priority 40;
  - `schedule: { type: 'season', season: 'winter' }` and `regions: ['all']`;
  - the snow's effects and interactions (`SNOW_EFFECTS`, `SNOW_INTERACTIONS`);
  - phases: 0.3 on its first day, 0.6 from its 15th day to its 8th-last, 0.3 on its last day (snow density is 0.55 + 0.45 × level);
  - its own gentle transitions (6 s in, 4 s out, no decorations);
  - the snowflake on the Dynamic Island.
- **It has no module.** Everything it shows is the existing snow effect provider (`snow`): the same WebGL renderer (Canvas 2D fallback), the same physics, settling snow, snowball rolling, snowman building, snowball throwing, quality levels, Reduce Motion and Animations handling, and the same `winter_settings` and `winter_world`. Nothing about the snow was copied or forked.
- **Lifecycle:** the engine's own. Winter arrives at local midnight on its first day and leaves at midnight after its last, with its own transitions. While it's on, the engine holds one unit for it (`effect:snow`). Christmas arriving or leaving updates that unit and never restarts it. A hidden tab pauses it, and a region change or a switch turns it off and gives everything back.
- **With Christmas:** Christmas brings its lights, greeting, countdown and Fireside offer; its `visual.snowman` puts the Santa hat on the snowman; the snow falls as thick as the fuller of the two levels (Winter's 0.6 in mid-December, 1 on Christmas Eve). Christmas never makes Winter come: in the south's December, it's Christmas alone.
- **With Winter Wonderland:** Winter Wonderland, switched on, shows in Winter's place (the user's choice comes first), and Settings says so. They use the same snow, so switching between them changes its level, not its instance.
- **Its own switch:** Settings → Seasons → Winter turns it off (Christmas still comes, without snow) and back on, independently. Control Center's switch turns off what's on ("Turn off Christmas and Winter"), each for this occurrence only.

## Preserved functionality

- **Stored settings:** no migration was needed, and none was added. `seasonal_settings` (mode, Manual's choice, region, switches, quality, per-experience settings, what's turned off), `winter_settings` (the snow's settings and Winter Wonderland's switch) and `winter_world` (the snowman and lying snow) are read and written exactly as before.
- **The snow and its controls:** every snow setting, interaction, the snowman, quality levels, Pause, Remove Snowman, Clear Snow and Reset. The code is unchanged.
- **Christmas:** its dates, phases, Dock lights and their 8-per-second twinkle (v3.6.1), the Lights on the Dock option, Christmas Eve and Christmas Day with their greetings, the countdown, the island and Control Center, the Fireside offer.
- **Winter Wonderland:** on whenever the user switches it on, any time of year, with a holiday's touches on top.
- **Startup with nothing on:** nothing seasonal is fetched or drawn, and the engine holds only its daily timer and its visibility and Reduce Motion listeners (tested, and checked in the browser).
- **Themes, appearance and accents:** untouched; the engine adds only `html[data-season]`.

**What existing users will see differently** (deliberate, from the phase's model):

- **Snow all winter by default.** In the Northern Hemisphere and India it falls from 1 December to the end of February, not only from 15 to 26 December. Settings → Seasons → Winter turns it off.
- **A user who turned Christmas off (its switch)** no longer turns off the snow, which is now Winter's. Their setting is kept as it was; Winter has its own switch.
- **A Christmas turned off this December before updating** (Control Center) stays off, but this winter's snow comes back once, because then it was Christmas's. Turning it off again turns off both, for this winter.
- **Christmas in the Southern Hemisphere and the tropics has no snow** in Automatic, Manual and Preview. Snow at Christmas there is Winter Wonderland's (switched on, it shows under Christmas).
- **Manual Winter Wonderland now has Christmas over it** from 15 to 26 December, as holidays come over a season chosen in Manual.
- **The Dynamic Island shows Winter** through the winter, when Seasons → Show in the Dynamic Island is on and nothing else is on the island, as it did for Winter Wonderland.

## Tests

**Full suite:** `npx vitest run`: **88 files, 1150 tests, all passing** (v3.6.1: 88 files, 1122).

**The seasonal suites** (`src/libs/seasonal`, `src/components/seasonal`, `src/libs/winter`): 17 files, 289 tests (261 before). New or rewritten for this phase:

| Area | Covered |
| --- | --- |
| Calendar (`regions.test.js`, 23) | The six kinds and every region's seasons' kinds; following a kind or a season's own id; India's autumn (October–November, not September); each tropical region's own wet months; the equatorial inter-monsoon claimed by none; two seasons of one kind as one occurrence; the next season and the next time a kind comes; year boundaries; samples with a 29 February; `seasonsFrom` (leap and common years); a state calendar used for its places only, and not for another country's; a country calendar first, changed and moved with `replace`; malformed calendars refused. |
| Resolver (`resolver.test.js`, 28) | Christmas over Winter in the north and India; Christmas without snow in the south and in all four tropical regions; Winter carrying on after Christmas, the same occurrence; Winter Wonderland in Winter's place; each experience off on its own; a winter turned off across the new year, and back next December; Manual: a season standing in, with holidays over it; a holiday over its own day's season, north and south; the automatic state untouched by Manual and a preview; previews; what's next in each hemisphere; Winter on its first and last days in each region, across the new year, on 29 February 2028, never in the tropics on any day of a year, its phases; a region change; the extensibility fixtures (Autumn by each region's autumn). |
| Winter's lifecycle (`engine.test.js`, 28) | Arriving at midnight on 1 December (one unit, gentle density, no Santa hat); Christmas arriving over the falling snow, never restarting it, the hat on; Christmas leaving, the snow carrying on, the hat off; Winter leaving on 1 March, everything given back; a region change taking the snow away and back, the lights staying up, one snow; a winter beginning in a hidden tab (paused, then resumed); Winter turned off on its own; the snow failing to load (the lights carry on); Manual in December and July, and back to Automatic with the Manual choice kept; dismiss and restore over both; the region's season in the state. |
| Homepage and Settings (`homepage.test.js` 9, `island.test.js` 11, `composition.test.js` 14) | What's registered; the island (Winter's after Christmas, nothing in the south's summer, Christmas's countdown in the south); which effects run where, and who uses the snow; where Winter stands in each region; Settings' words for what's on, Manual, previews and the season; `html[data-season]` with a season and a holiday. |

**In the browser** (Chrome with the real GPU, my own dev server on port 5303, today's date, the app's own modules): 16 checks, all passed. They covered:

- Winter with Christmas in the north: one snow unit, the lights, `data-season="winter christmas"`, and the Fireside soundscape offered.
- The region changed live to the south: the snow went and the same light string stayed up. Changed back: the same number of snow canvases returned.
- Twelve quick region changes left one snow and the same lights.
- Winter turned off and back on.
- Manual Winter Wonderland with Christmas over it, then back to Automatic.
- A preview of Winter.
- A hidden tab drew no seasonal frames, then resumed. The hidden state was simulated by overriding `document.visibilityState`, since headless Chrome can't hide a tab.
- Off gave everything back.
- Starting in the south: the snow's code was never fetched.
- Starting with seasonal experiences off: nothing seasonal was fetched or drawn.
- With the snow's chunk failing to load, the homepage and the lights carried on.
- No page errors in any of it.

## Build and lint

- **Build** (`npm run build`): succeeds. Its four warnings (a direct `eval` in a dependency, the chunk-size notice, an ineffective dynamic import, `import.meta` in a dependency) are the same four the v3.6.1 build gives.
- **Bundle** (measured, gzip -9): the main bundle grew by 5,323 bytes raw, 1,585 gzipped (942,087 → 947,410). The lazy chunks are the same size: the snow 73,827 bytes, Christmas's module 5,729.
- **ESLint:** no problems in any file this phase created or changed. `npx eslint .` over the whole project reports 63 problems (60 errors, 3 warnings) in 15 other files, none touched here (`Music.jsx`, `vibrant.js`, the service workers, the search components…). They're the same as before this phase.

## Performance

**Measured**, 25 December 2026: Chrome (headless, real GPU: Intel UHD 770, ANGLE D3D11), 1536×725 at 125%, production builds served locally. This phase was built from the working tree and v3.6.1 from `8a22d1c`. The cases were interleaved in 4 rounds, the order rotated each round. Each figure is the median [min–max] of a ~50 s passive window after a 15 s settle.

- **n:** 4 per case, except Winter on its own, which has 3. Its first run happened while I was running builds in the folder being served, so it was excluded.
- **CPU and GPU:** percentages of one core.

| Case | Main thread % | Renderer % | GPU process % | Compositor draws/s | Style recalcs/s | fps | Long tasks |
| --- | --- | --- | --- | --- | --- | --- | --- |
| North, 25 Dec: v3.6.1 (Christmas with snow) | 5.27 [4.81–5.95] | 11.0 [10.2–12.4] | 16.5 [14.6–18.5] | 25.0 | 8.4 | 100 | 0 |
| North, 25 Dec: this phase (Winter + Christmas) | 5.52 [4.85–6.09] | 11.3 [10.7–12.9] | 16.6 [14.9–19.4] | 25.1 | 8.4 | 100 | 0 |
| Winter Wonderland: v3.6.1 | 4.64 [3.26–5.68] | 10.0 [7.1–12.2] | 15.2 [11.0–17.7] | 25.0 | 0 | 100 | 0 |
| Winter Wonderland: this phase | 4.78 [4.44–5.25] | 10.5 [9.4–11.2] | 16.0 [14.0–16.5] | 25.0 | 0 | 100 | 0 |
| Winter alone: this phase | 5.01 [3.71–5.36] | 10.6 [8.0–11.6] | 15.2 [11.7–17.1] | 25.2 | 0 | 100 | 0 |
| South, 25 Dec: v3.6.1 (Christmas with snow) | 5.90 [5.21–6.72] | 12.3 [10.6–14.3] | 18.3 [15.1–23.2] | 25.0 | 8.4 | 100 | 0 |
| South, 25 Dec: this phase (Christmas, no snow) | 3.29 [3.19–3.60] | 7.2 [6.2–7.9] | 4.3 [4.1–4.5] | 9.0 | 9.0 | 100 | 0 |
| Off: v3.6.1 | 2.54 [2.22–3.41] | 5.8 [4.9–7.5] | 2.4 [2.3–2.8] | 0.0 | 0.0 | 99.3 | 0 |
| Off: this phase | 2.52 [2.22–3.05] | 5.7 [4.9–6.8] | 2.3 [2.1–2.7] | 0.3 | 0.1 | 100 | 0 |

- **Snow-for-snow, no measurable change.** The north's Christmas and Winter Wonderland differ from v3.6.1 by less than the run-to-run spread, with the same three snow canvases and the same draw rates. Winter alone costs the same as Winter Wonderland.
- **The Southern Hemisphere's December is much cheaper:** no snow is loaded, so its GPU process drops from about 18% to about 4%.
- **Off is unchanged:** nothing extra runs.
- **No page errors, and no long tasks** in any run.
- **Load:** DOMContentLoaded and load are within the same range for both builds (medians 78–97 ms).
- **No new loops or canvases:** Winter adds no animation loop, canvas or React state of its own. It's the existing snow unit. This is checked in the tests and the browser checks, not inferred from the figures.

## Audio

- **No audio was added or changed.** No new AudioContext, no autoplay, nothing generated. Winter has no soundscape; Christmas keeps its Fireside offer, which plays only when the user clicks it.
- **A known issue, not introduced here.** Playing a seasonal soundscape goes through `ATMOSPHERE_SCENE_EVENT` to Atmosphere's `applyScene(id, { play: true })`, which **saves the scene as the user's Atmosphere mix**, replacing what they had. Phase 00.5 didn't add a temporary-scene path. This phase adds no new caller, so nothing changes, but the soundscape phase should add a way to play a scene without saving it (for example `applyScene(id, { play: true, persist: false })`) before seasons offer more soundscapes.

## Known limitations

- **Only Winter is built.** Spring, summer, autumn, monsoon and the dry season are kinds in the calendar, resolved for every region and shown in Settings' Season row, but they have no experience. An experience with no visuals would put switches, island entries and Control Center tiles on screen that do nothing. Adding one is a definition file like `winter.js` (docs/SEASONAL.md, section 11).
- **No state calendar ships, and nothing passes a state yet.** `detectRegion` takes a `subdivision` and it's tested, but the Weather lookups don't keep the state they already return, so `signals()` doesn't pass one.
- **No Settings UI for the user's own dates.** The engine side (`seasonsFrom`, `replace`) is there and tested; nothing stores or edits such a calendar yet.
- **India's winter snows like the north's.** These are calendar seasons, not weather, and the phase asked for Winter with Christmas in India. A lighter Indian winter would be a regional variant of Winter, or a `level` adjustment by region.
- **`html[data-season]` keeps `winter` when the snow fails to load.** Winter has no decorations of its own to fail, and the attribute lists experiences whose decorations failed out, not effects. Winter Wonderland behaves the same. No CSS reads `winter` today.
- **Measurements are from one machine** (below), headless, on a real GPU; the GPU process's figures spread widely between runs.

## Recommended next phase

1. **Atmosphere's temporary scenes** (`persist: false`), small and self-contained, before any new soundscape. It's the one known way the seasonal code can change a user's saved settings.
2. **The second season:** monsoon rain or autumn leaves, as a new effect provider and a definition, on the kinds this phase added. It's the first test of "a new season is a registration", with a visual that isn't snow.
3. **State signals and a first state calendar:** keep the Weather lookups' state, pass it as `subdivision`, and add Tamil Nadu's north-east monsoon as the first.
4. **Not done in Phase 00.5, still open:** the snow's occasional 0.5 s stall, and the frame-hitch measurements that were cut short.
