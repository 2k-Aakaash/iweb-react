# Seasonal Engine: experiences that come and go with the calendar

iWeb changes with the year. An **experience** is something seasonal on the desktop. The Seasonal Engine decides which experiences are on today, and runs what they need. It doesn't draw any of it itself.

There are four:

- **Winter**, a season: snow on the wallpaper through the user's winter months, by their region's calendar (December to February in the north and in India, June to August in the south, never in the tropics).
- **Monsoon**, a season: a calm rainy day over the wallpaper (rain, an overcast sky, a few drops on the glass) through the region's monsoon or wet season, by the same calendars (June to September in India, May to October in the Northern Tropics, November to April in the Southern Tropics, both monsoons in the equatorial region and both rainy seasons in East Africa; never in the temperate north or south).
- **Christmas**, a holiday laid over whatever season it is: lights on the Dock, a countdown, greetings, and a Santa hat for the snowman wherever it's snowing. It brings no snow or rain of its own.
- **Winter Wonderland** (3.5's snow, on whenever the user switches it on), which takes the season's place while it's on.

Winter and Winter Wonderland share one snow, which Christmas only dresses. So in December, the Northern Hemisphere and India get Winter with Christmas over it, the Southern Tropics get Christmas over the Monsoon's rain, and the temperate south gets Christmas in summer, with neither. When Christmas ends, the season carries on.

The year has six kinds of season (spring, summer, autumn, winter, the monsoon and the dry season), and each region's calendar says which is when (see 13). Winter and Monsoon are built; the others are kinds a future experience can follow. Only one season shows at a time, so the snow and the rain are never on the page together.

The design rules:

- **An experience is data.** Its definition is checked when it's registered. Its only code is an optional module loader, held by the registry beside it.
- **The engine never names an experience or an effect.** It asks the registries. The next season is a registration, not a change to the engine.
- **The homepage never names one either.** The Dynamic Island, Control Center and Settings show what the experience's data says (its days, its countdown, its own settings) and what each running effect adds through its registered UI parts (see 14).
- **Only what's on is loaded.** With nothing seasonal on, the engine fetches no effect code and creates no canvas or WebGL context. It asks for no animation frames.
- **One instance of each effect, ever.** Two experiences asking for snow get one snow.
- **The user's choices win.** The calendar never overrides Off, or the season chosen in Manual. Turning Christmas off in Control Center turns off this year's Christmas only.

## Where things are

| Part | Files |
| --- | --- |
| Dates, schedules, day references, date rules, phases | `src/libs/seasonal/calendar.js` |
| Astronomical date calculators (new and full moons, solstices and equinoxes), for future date rules; not loaded by iWeb today | `src/libs/seasonal/astro.js` |
| Regional calendars, countries and places, the automatic region | `src/libs/seasonal/regions.js` |
| What an experience is: schema, defaults, validation | `src/libs/seasonal/schema.js` |
| The experience and effect registries | `src/libs/seasonal/registry.js` |
| Which experiences are on, priority, composition (pure) | `src/libs/seasonal/resolver.js` |
| Lifecycle of effects and decorations, transitions | `src/libs/seasonal/units.js` |
| Looking at the calendar again (midnight, tab shown) | `src/libs/seasonal/clock.js` |
| One animation frame for every effect, and what each costs | `src/libs/seasonal/frames.js` |
| The frame budget the effects share (quality levels) | `src/libs/seasonal/budget.js` |
| The engine | `src/libs/seasonal/engine.js` |
| The user's choices (a stored pref) | `src/libs/seasonal/prefs.js` |
| iWeb's engine: registrations, settings adapter, region signals, soundscape offer, hooks | `src/libs/seasonal/index.js` |
| The experiences | `src/libs/seasonal/experiences/` (`christmas.js`, `winter.js`, `monsoon.js`, `winterWonderland.js`, `index.js`) |
| The snow effect | `src/libs/winter/effectConfig.js` (config, main bundle); `src/components/winter/snowEffect.js` (provider, lazy); `src/libs/winter/` (the simulation: [WINTER.md](WINTER.md)) |
| The rain effect | `src/libs/rain/effectConfig.js`, `prefs.js`, `status.js` (config, settings and status, main bundle); `src/components/rain/rainEffect.js` (provider, lazy); `src/libs/rain/` (lazy: `engine.js`, the renderers `webgl.js` and `draw.js`, `sprites.js`, `quality.js`, and the pure simulation `rainfall.js`, `glass.js`, `weather.js`); `src/styles/rain.css` |
| Christmas's decorations | `src/components/seasonal/christmas/` (`module.js`, `lights.js`), `src/styles/seasonal-christmas.css` (lazy) |
| Mounting | `src/components/seasonal/SeasonalHost.jsx` (in `App.jsx`) |
| The homepage's seasonal surfaces (any experience) | the greeting (`Quote.jsx`); the Dynamic Island (`Music.jsx`, `seasonal/SeasonalIsland.jsx`, `seasonal/island.js`); Control Center's Seasons tile and module (`controlcenter/ControlTiles.jsx`, `seasonal/SeasonalControlView.jsx`); glyphs (`seasonal/icons.js`, `seasonal/seasonalIcons.jsx`) |
| Each effect's UI parts, by provider id | `src/components/seasonal/homeParts.js`, `controlParts.js`, `settingsParts.js`; the snow's: `src/components/winter/snowHome.jsx`, `SnowControls.jsx`, `SnowSettings.jsx`; the rain's: `src/components/rain/rainHome.jsx`, `RainControls.jsx`, `RainSettings.jsx`, `rainIcons.jsx` |
| Settings → Seasons, and the row in Appearance | `src/components/settings/SeasonsPane.jsx`, `seasonsControls.jsx`, `seasonsText.js` |
| Tests | `src/libs/seasonal/__tests__/` (14 files), `src/components/seasonal/__tests__/` (`island.test.js`, `lights.test.js`); the snow's config in `src/libs/winter/__tests__/winter.test.js`; the rain's in `src/libs/rain/__tests__/` (4 files, and `fakeGL.js`, a fake WebGL context) and `src/components/rain/__tests__/` (2 files) (see Testing) |

## 1. Architecture

```
 seasonal_settings ─┐        holiday country, Weather's place ─┐
 winter_settings ───┤                                          │
                    ▼                                          ▼
              prefs adapter                               signals()
                    │                                          │
                    └──────────────► engine.js ◄───────────────┘
                                      │   │
            calendar.js: today ───────┘   │
                                          ▼
                      resolver.js: which experiences, composed (pure)
                                          │
                                          ▼
                 demand: one unit per shown experience's module,
                         one per effect provider the composed effects need
                                          │
                                          ▼
                 units.js: load, activate, update, pause, deactivate, dispose
                     │                                     │
                     ▼                                     ▼
  effect providers (snow: libs/winter,     experience modules (Christmas's lights)
                    rain: libs/rain)
                                          │
              state (useSeasonal) ────────┴──► greeting, island, Control Center, Settings
```

**Each evaluation:**

1. Takes today's local date.
2. Takes the region: the user's choice, or one worked out from what they've told iWeb (and, either way, what Automatic would find, for Settings).
3. Resolves which experiences are shown and what they come to together.
4. Turns that into demand: what should be running, with what config. Each experience's module gets its own settings (`config.settings`, from its `options`) and whether anything may move (`config.animations`: the user's Animations switch and the system's Reduce Motion).
5. Hands it to the units, which start, update or stop things, with their transitions. Every unit is also given the shared `services` (the frame budget).
6. Marks the page: `html[data-season]` lists the experiences on it (see 7).
7. Publishes the state for React (`useSeasonal`, through `useSyncExternalStore`): what's shown, today's greeting, each shown experience's named day and countdown, its island data, the region and season, and what overlaps.

**The engine evaluates:**

- at load, synchronously, so the controls are right on the first frame; nothing is loaded or started then;
- at `start()`, which `SeasonalHost` calls once the desktop is idle (`requestIdleCallback`, at most 1.5 s);
- a second after local midnight, and whenever the tab is shown again;
- whenever a setting changes: its own, the snow's, or the Calendar's holiday country;
- on preview, dismiss and restore.

**The spec's suggested modules, and where they are:**

| Suggested | Here |
| --- | --- |
| SeasonalEngine, ExperienceManager | `engine.js` |
| ExperienceResolver | `resolver.js` |
| ExperienceRegistry, EffectRegistry | `registry.js` |
| ExperienceLifecycle, EffectLifecycle, AtmosphereManager | `units.js`, driven by `engine.js` |
| SeasonalConfiguration | `schema.js` |
| SeasonalCalendar, DateEvaluator, RecurrenceResolver, CalendarRules | `calendar.js` |
| RegionalCalendar | `regions.js` |
| TimezoneManager | `calendar.js` (`localDate`), `clock.js` |
| RenderCoordinator | `frames.js`, `budget.js` |
| TransitionManager | `transitions` in `schema.js`; their order in `engine.js` and `units.js`; each instance's `activate` and `deactivate` |
| SeasonalPreferences, ExperienceOverrides, SeasonalStorage, SeasonalState | `prefs.js`, on iWeb's `createStoredPref` |
| HomepageIntegration, SettingsIntegration | `index.js`, `SeasonalHost.jsx`, `components/seasonal/` (the island, Control Center, the parts registries), `SeasonsPane.jsx` |

The suggested tree had more files than the work needed. Modules were merged where splitting them would only have added indirection.

## 2. The calendar (`calendar.js`)

- **Dates are calendar dates,** `{ y, m, d }`. Dates are compared as day numbers, never by milliseconds, so a daylight-saving change or a UTC offset can't move a day.
- **`localDate(now, timeZone?)`** is today in the user's own calendar. It defaults to the system's time zone. Each evaluation reads it afresh, so a new time zone (travel, a changed system setting) is simply followed.
- **Schedules:**

| Type | Fields | Example |
| --- | --- | --- |
| `annual` | `start`, `end`: `{ month, day }`; `leapDay`: `'feb28'` or `'mar1'` | Christmas: 15–26 December. An end before the start crosses the new year (`12-20` to `01-05`). |
| `range` | `start`, `end`: `'YYYY-MM-DD'` | A one-off event. |
| `movable` | `rule`, `params`, `before`, `after` (days) | Easter (`rule: 'easter'`); "the last Monday in May" (`'nth-weekday'`, `{ month: 5, weekday: 1, n: -1 }`); any rule added with `registerRule`. |
| `season` | `season`: a kind of season, or one region's season by its id | `'winter'`: the user's winter, whatever their region calls it (see 13). `'post-monsoon'`: India's post-monsoon months only. |
| `manual` | none | Never on by itself. Winter Wonderland is on while the user has it switched on. |

- **An occurrence** is `{ start, end, main, key }`.
  - The key is its start date (`'2026-12-15'`). It names this year's Christmas apart from next year's: a Christmas turned off is this occurrence, and the soundscape is offered once per occurrence.
  - `main` is its main day, if it has one: a movable festival's own date (Easter Sunday, inside its `before`/`after` days), or an optional `main` given to an `annual` (`{ month, day }`) or `range` (`'YYYY-MM-DD'`) schedule. Validation checks it falls inside the schedule.
- **`occurrenceOn(schedule, date)`** and **`nextOccurrence(schedule, date)`** answer "is it on today?" and "when next?".
- **Day references** name a day inside an occurrence. Named days, countdowns and phase keyframes all use them:

| Reference | Means | Example |
| --- | --- | --- |
| `'MM-DD'` | that date, in whichever of the occurrence's years it falls | `'01-01'` in a 28 December–2 January occurrence is the 1 January after the 28th |
| an integer | days from the start; negative counts from the end (`-1` is the last day) | `0` is the first day |
| `'main'`, `'main-1'`, `'main+2'` | the main day, or days before or after it | `'main-1'`: the eve of a movable festival |

  `dayIn(at, occurrence)` resolves one to a full date, so a countdown on 30 December to `'01-01'` is to next year's 1 January (2 days), and `'02-29'` is simply absent in a year without one. Validation refuses a reference that can't be in the schedule. It checks each reference against sample occurrences (three years of an annual or movable schedule; for a `season` schedule, that season in every region that has it):
  - a `'MM-DD'`, an integer or a `'main±n'` that falls outside an occurrence (`'01-10'` in a 15 December–6 January schedule, day `30` of a 12-day one);
  - a `'MM-DD'` on a movable schedule (its dates move);
  - `'main'` without a main day;
  - `'02-29'` in a schedule that never contains 29 February;
  - any day reference on a `manual` schedule;
  - a `season` schedule naming a season no region (or none of its regions) has.

  Phase keyframes are checked the same way, except that integers and `'main±n'` may reach outside the occurrence, so a fade can start before it.
- **Phases** set how far an experience has come each day, from 0 to 1:
  - They are keyframes, `{ at, level }`, `at` being a day reference.
  - The level is interpolated between keyframes.
  - Christmas uses 0.4 on the 15th, 1 on the 24th and 25th, and 0.5 on the 26th. Its level sets how many of the Dock's lights are lit.
  - Winter uses 0.3 on its first day, 0.6 from its 15th day to its 8th-last, and 0.3 on its last: a light snow as it begins and ends.
  - The snow falls as thick as the fuller of the two (see 5): Winter's 0.6 in mid-December, rising with Christmas to 1 on Christmas Eve.
- **Date rules** give a movable schedule its date each year.
  - `registerRule(name, { find(year, params), check?(params), kind?, accuracy?, years?, note? })` adds one. It's checked, and the name must be new.
  - `kind`: `'computed'` (an algorithm) or `'table'` (a list of dates). `accuracy`: `'exact'` (always the day it's kept) or `'approximate'` (can be a day off in some years). `years`: `[from, to]`, the years it can answer for. `note`: what it is, in words. `ruleInfo(name)` reports all four.
  - **A rule never guesses.** Outside its years, or for a year a table doesn't list, `find` gives nothing, and the experience simply isn't on.
  - `tableRule(['2026-11-08', '2027-10-29', …], { accuracy, note })` makes a rule from published dates. Its years are the ones it lists.
  - Built in: `easter` (computed, exact, 1583–4099: the Gregorian algorithm's range) and `nth-weekday` (computed, exact, any year).
  - Nothing needs a server or an API, so every rule works offline.
- **Festivals on a lunar or lunisolar calendar** (Diwali, Holi, Pongal, Onam, Lunar New Year) aren't in this release, and no rule for them ships. What a future rule can build on, and its limits:
  - `astro.js` computes the instants of new and full moons (Meeus, *Astronomical Algorithms*, ch. 49: within a minute or so for years near 2000) and of the solstices and equinoxes (ch. 27: within a minute for 1000–3000; it refuses other years), with ΔT from NASA's polynomials. Its tests check published instants for 2023–2026 to within five minutes, and the Lunar New Year dates for 2020–2033.
  - **An instant isn't a festival date.** The day a festival is kept depends on rules an algorithm alone doesn't settle: the lunar day (tithi) in force at local sunrise, where in the country that is, leap months, and regional conventions (a month that ends at the new moon or at the full moon). A rule built on `astro.js` must say `accuracy: 'approximate'` unless it implements those. Its test (`astro.test.js`) shows the gap: Holi falls on the full moon's day or the day after, Diwali on the new moon's day or the day before, against the published dates.
  - For an exact date, a `tableRule` of published dates is the safe choice. It must name its years: a table runs out, and then the festival isn't on rather than on the wrong day.
  - `src/libs/calendar/india-holidays.json` (the Calendar's Indian holidays, 2025–2028) is used only to test `astro.js`. It isn't a rule: four years of dates aren't a calendar, and the engine never reads it.
- **Validation:** `checkSchedule` and `checkPhases` list everything wrong. A missing 30 February, an end before its start and an unknown rule are all caught at registration.
- **Looking again (`clock.js`):**
  - One timer, set for a second past the next local midnight, never more than an hour ahead. A changed time zone or a sleeping computer is caught within the hour.
  - The tab being shown again checks at once, because a hidden tab's timers are throttled.
  - There's no polling. Its tests cover a midnight, a time zone change, the visibility check and stopping.

## 3. The experience registry (`schema.js`, `registry.js`)

`seasonalExperiences.register(definition, { load })` checks the definition (`defineExperience`) and fills in its defaults. It throws an `ExperienceConfigError` that lists every problem, rather than registering half of one. `load` is optional: a function that imports the experience's own module (its decorations). It's called only while the experience is on.

| Field | What it is | Default |
| --- | --- | --- |
| `id` | lower-case letters, digits, hyphens | required |
| `name`, `description` | shown in Settings | required, `''` |
| `category` | `holiday`, `occasion`, `regional`, `season`, `ambient` | required |
| `role` | `base` or `occasion` | from the category |
| `enabled` | on by default? (the user can turn it off) | `true` |
| `schedule` | see 2 | required |
| `recurrence` | derived from the schedule (`yearly`, `once`, …) | |
| `phases` | see 2 | none: always at 1 |
| `regions` | `['all']` or region ids | `['all']` |
| `priority` | 0–1000 | from the category |
| `effects` | effect ids (see 6) | `[]` |
| `effectsMode` | `add` to the base's effects, or `replace` them | `add` |
| `interactions` | interaction ids | `[]` |
| `visual` | plain data its module and the desktop read | `{}` |
| `soundscape` | `{ scene, title, body }`: an Atmosphere scene to offer | `null` |
| `transitions` | `{ enter, exit }` (see 7) | `DEFAULT_TRANSITIONS` |
| `days` | named days: `[{ at, name?, greeting? }]`, up to 16; `at` is a day reference (see 2) | `[]` |
| `island` | what it shows in the Dynamic Island: `{ title?, icon?, countdown? }`; `countdown` is a day reference | `null`: not on the island |
| `options` | its own settings, drawn by Settings from this data: up to 8 of `{ id, label, type: 'select' \| 'switch', choices?, default }` | `[]` |

| Category | Role | Priority |
| --- | --- | --- |
| `holiday` (a major holiday) | occasion | 100 |
| `occasion` (a special occasion) | occasion | 80 |
| `regional` (a regional season) | base | 60 |
| `season` (a general season) | base | 40 |
| `ambient` (chosen by the user) | base | 20 |
| the homepage with nothing on | | 0 |

- **Data only:** every field is checked with `isPlainData`. A function, class instance, `NaN` or cycle anywhere in a definition is refused. That's the Theme Store's rule for themes too.
- **Only known fields.** A field the schema doesn't know is an error (`unknown field “assets”`), so a definition can't carry something nothing reads. `performance` and `assets` were removed in this release for that reason: nothing implemented them. What an effect needs from the frame budget is its provider's to say (see 6).
- **`days`:** each `{ at, name, greeting }` (a name up to 40 characters, a greeting up to 60, at least one of them; no day twice). On that day, its `name` is what the island and Control Center call the day ('Christmas Eve'), and its `greeting` is the desktop's greeting ('Merry Christmas'). The occasion's greeting comes before the base's.
- **`island`:** `title` defaults to the name; `icon` is one of the glyphs iWeb has (`ICONS`: `snowflake`; every one is tested to have a glyph); without one the island shows the title's initial. `countdown` counts the days to that day while the calendar has the experience on, and stops on the day itself. A preview and a Manual choice don't count down: the calendar didn't bring them.
- **`options`:** an id in camelCase (not `enabled` or `on`, which the engine uses); a `select` has 2–8 `{ value, label }` choices and a default among them; a `switch` has a `true` or `false` default. The user's values are kept in `experiences[id]` (see 9); `optionValues(config, own)` gives each option the user's value if it's still allowed, else its default. The experience's module receives them as `config.settings`. Christmas has one: **Lights on the Dock** (`lights`: Colourful, Warm White, Off).
- **Definitions are deep-frozen** after registration. Nothing at runtime can change one.
- **Registration order** is the order Settings lists them in. Christmas is registered first.

## 4. Priority resolution (`resolver.js`)

`resolveExperiences({ registry, date, prefs, region, preview })` is pure: the same inputs always give the same answer, so it's tested without a browser or a clock.

- **Automatic:**
  - The candidates are every experience that's enabled and fits the region, and that is either:
    - on by the calendar today, and not turned off for this occurrence, or
    - on a `manual` schedule and switched on by the user.
  - They're sorted with what the user chose first (switched on by hand, chosen in Manual, previewed), then by priority, then by the occurrence that began most recently (a one-day occasion inside a longer one wins), then by id, so the answer never depends on registration order. So Winter Wonderland, switched on, shows in Winter's place, and Winter is reported as overlapping.
- **One base and one occasion are shown,** each the first of its role. The base is the season (or the snow the user asked for); the occasion is a holiday laid over it.
- **The rest are reported** as `overlapping` (with their role, in the engine's state), so two holidays never fight over the homepage.
- **Manual** shows the experience the user chose in place of the calendar's choice of its kind:
  - **A season** (or Winter Wonderland) stands in for today's season, whatever the date or the region; today's holidays still come over it on their days. Manual Winter in July is snow in July; on 25 December, it's Winter with Christmas.
  - **A holiday** is shown whatever the date, over the season it comes in where the user is: today's while it's on, else the one on its next first day (or main day), chosen as Automatic would choose it then. Manual Christmas in July is Winter's snow with Christmas's lights in the north, and Christmas's lights alone in the south. What it brings follows the user's own choices: with Winter turned off, no snow; with Winter Wonderland on, theirs.
  - It changes nothing the calendar goes by: back in Automatic, everything is as it was.
- **Off** shows nothing.
- **Preview** is a Manual choice for the session, whatever the mode and the date.

**Seasons and holidays, in December:**

| Where | Shown | Snow |
| --- | --- | --- |
| Northern Hemisphere | Winter (from 1 December) + Christmas (15–26 December) | yes; it carries on after Christmas, to 28 February |
| Southern Hemisphere | Christmas (it's summer: no seasonal experience is built for summer) | no |
| India and South Asia | Winter + Christmas | yes |
| The tropics | Christmas | no |

Christmas never makes Winter come: a holiday is an occasion, and an occasion never brings a base in Automatic. Winter never needs Christmas either: it's on all winter, and stays when Christmas goes.

## 5. Composition (`compose`)

The occasion is laid over the base:

| | Result |
| --- | --- |
| `effects`, `interactions` | the base's and the occasion's together, no duplicates (`effectsMode: 'replace'`: the occasion's only) |
| `visual` | deep-merged; the occasion's values win |
| `soundscape`, `transitions` | the occasion's (else the base's) |
| `level` | the highest of the two |
| `from` | which experiences it came from |

**Example:** Winter (base) and Christmas (occasion) give:

- Winter's snow (Christmas has no effects of its own);
- Christmas's lights, greeting, countdown and soundscape;
- the snowman's Santa hat (Christmas's `visual.snowman`, which the snow reads);
- the snow as thick as the fuller of the two levels.

Christmas ends on the 27th, and Winter's snow carries on, never restarted, with the snowman in his own hat. Winter Wonderland under Christmas works the same way. In the south's summer there's no base, so the same Christmas is its lights alone: its `visual.snowman` is there, and nothing reads it.

## 6. The Atmosphere Engine: effects (`registry.js`, `frames.js`)

iWeb already has a feature called **Atmosphere**: ambient soundscapes ([ATMOSPHERE.md](ATMOSPHERE.md)). So the spec's Atmosphere Engine is called **effects** in the code: the effect registry, its providers, the shared frame and the units that run them. Experiences use Atmosphere only to offer a soundscape.

- **An effect** is a thing an experience asks for by id: the snow's `snowfall` and `snow-accumulation`, the rain's `rainfall`, `overcast`, `drops-on-glass` and `distant-lightning`. Future ones would be ids like `falling-leaves`.
- **A provider draws effects.** Each effect has exactly one provider. One provider may draw several effects in one renderer and one loop: the snow draws the snowfall, the lying snow and the pointer's wind; the rain draws its four in one canvas.

```js
seasonalEffects.register({
  id: 'snow',
  name: 'Snow',
  provides: ['snowfall', 'snow-accumulation'],
  interactions: ['snow-parting', 'cursor-wind', 'snow-brushing', 'snowball-rolling', 'snowman-building', 'snowball-throwing'],
  frameRates: { low: 24, balanced: 30, high: 30, ultra: 60 }, // its frames a second at each quality level (optional)
  autoCeiling: 'high',               // the highest level Automatic may take it to (optional; Ultra is only by choice)
  settings: winterPref,              // its own stored settings, followed while it runs (optional)
  load: () => import('../../components/winter/snowEffect.js'),
  configure: snowConfig,             // what the experiences ask for → its config (optional)
});
```

`frameRates` and `autoCeiling` are what the effect asks of the frame budget (below). They're checked at registration: `frameRates` must give all four levels, each 1–120. A provider has only the fields above (`id`, `name`, `provides`, `interactions`, `frameRates`, `autoCeiling`, `load`, `settings`, `configure`); any other is refused, so a definition can't promise something nothing reads. What it draws with (the snow and the rain: WebGL, and Canvas 2D when WebGL isn't available) is its own module's business.

The rain registers the same way, with no interactions:

```js
seasonalEffects.register({
  id: 'rain',
  name: 'Rain',
  provides: ['rainfall', 'overcast', 'drops-on-glass', 'distant-lightning'],
  frameRates: { low: 24, balanced: 30, high: 30, ultra: 60 },
  autoCeiling: 'high',
  settings: rainPref,                // rain_settings: intensity, wind, overcast, drops, lightning, paused
  load: () => import('../../components/rain/rainEffect.js'),
  configure: rainConfig,
});
```

- **`plan(effects)`** says which providers the composed effects need. An effect nobody draws yet is skipped, never fatal, so a definition can name an effect before it exists.
- **`configure(context)`** turns the engine's context into the provider's config. The context:
  - `effects`: which of its effects are wanted;
  - `interactions`: the composed ones it offers, or none when the user has turned Interactions off;
  - `visual`, `level`, `quality`, `animations`;
  - its own `settings`.
- **One frame for everything (`frames.js`):** effects call `requestFrame(cb, owner)` and `cancelFrame(id)` instead of `requestAnimationFrame`.
  - However many effects run, the browser is asked once per frame.
  - Nothing is asked while nothing needs a frame.
  - `frameStats()` measures the effects' work per frame, in all and by owner.
  - `ownerCost(owner)` is an effect's work in milliseconds per second of time (a smoothed one-second window). An effect that hasn't drawn for two seconds (paused, still) costs 0, and its measuring starts afresh when it draws again.
  - **Followers:** something that needs an update now and then, not every frame (Christmas's twinkle), calls `requestDrawnFrame(cb, owner, { minIntervalMs = 100, maxWaitMs = 250 })` and `cancelDrawnFrame(id)`. It runs once, in the first frame at least `minIntervalMs` away in which something was drawn: an effect that draws calls `markDrawn()` (the snow does, each time it renders). Riding on a drawn frame adds no frame of its own, so the screen is redrawn only as often as the snow draws. With nothing drawing (no snow, paused, or a stall), it gets a frame of its own: after `maxWaitMs`, or every `minIntervalMs` once nothing has drawn for that long.
- **The frame budget (`budget.js`)** decides each effect's quality level. iWeb has one, `seasonalBudget`, given to every unit as `services.budget`.
  - An effect that draws in frames takes a seat (`budget.join(owner, { profile, auto })`) and reports each frame's time (`seat.sample(ms)`); it gives the seat back (`seat.leave()`) when it stops.
  - **A chosen quality** (Settings → Seasons → Quality: Low, Balanced, High, Ultra) holds every seat there.
  - **Automatic** starts each effect where it suits the device. When its frames run well past their budget for about two seconds, quality steps down; when there's room for about twenty, it steps back up, never past the effect's `autoCeiling`. The thresholds are the snow's own from 3.5 (1.6× and 1.15× the frame budget, a cooldown of 60 frames after a change), so the snow alone behaves exactly as it did, frame for frame. A test runs both on the same 12,000 frame times and compares every step.
  - **With several effects,** it's the one that costs the most (`ownerCost`) that steps down first, whichever effect's frames ran long, so one expensive effect can't keep the others starved. A quality the user chose is never lowered.
  - **Never silent:** every change is logged to the console (`[seasonal] snow: quality high → balanced (frames ran long)`) and kept (the last 20, `state().changes`); Settings → Seasons → Performance shows each running effect's level and the last change.
  - The budget is a few comparisons per frame and holds nothing while no effect runs.
- **Renderers:**
  - The snow uses one WebGL context for its whole sky (two programs), with a Canvas 2D fallback.
  - The rain uses one canvas at z-index 1 (under everything, like the snow's sky), drawn with WebGL in three passes a frame: the overcast sky, its clouds and any lightning in one full-screen triangle; one instanced quad per falling drop; one per drop on the glass. Without WebGL (or `ANGLE_instanced_arrays`), it draws the same scene with Canvas 2D at fewer drops, and if the GPU drops the context, it carries on with Canvas 2D on a new canvas in the old one's place. WebGL was chosen by measurement: its cost stayed flat as drops and pixels grew, while Canvas 2D's rose (`PHASE_01_2_IMPLEMENTATION_REPORT.md`). It draws at its level's frame rate on a schedule, so a 100 Hz display still gets 30 frames a second, and it asks for no frames while it's paused, held still or hidden. Settings says which it draws with, and why when it isn't WebGL: none here, WebGL still in use by another seasonal effect as it started, or the GPU dropped it.
  - Christmas's lights are plain elements, with no canvas. Lighting up and going out are CSS transitions. The twinkle is a paused Web Animation on each lit bulb's glow, its time set about 8 times a second as a follower (above). It isn't a CSS animation: an endless one makes the compositor redraw the whole page at the display's rate (see Performance, measured).
  - A future effect picks whichever is cheapest for it. There's no renderer per experience.

## 7. The lifecycle (`units.js`)

Everything the engine runs is a **unit**: each effect provider (`effect:snow`) and each shown experience's module (`experience:christmas`).

**Its module** exports `create(context)`, which returns an instance. `context` is `{ id, config, services }`: `services` is what every unit shares (the frame budget, `services.budget`). The instance has:

| | |
| --- | --- |
| `activate({ duration })` → promise | comes in; resolves once fully there |
| `update(config)` | new config while it runs |
| `pause()`, `resume()` | the tab was hidden / is shown again |
| `deactivate({ duration })` → promise | goes out; resolves once it's gone from the screen |
| `dispose()` | gives back everything: contexts, canvases, nodes, listeners, observers, frames, timers |

Everything but `create` and `dispose` is optional.

**The lifecycle:** register → load (`import()`) → initialize (`create`) → activate → pause/resume → update → deactivate → dispose.

**States:** `waiting` (its delay) → `loading` → `entering` → `active` → `exiting` → gone, or `failed`.

**Safety:**

- **One instance per unit, ever.** Asking for a running one only updates it.
- **Every step carries a generation number,** so interrupting any step is safe:
  - dropped before loading, it's never fetched;
  - dropped while loading, its module is ignored when it arrives;
  - asked for again while leaving, it comes back without a second instance.
- **A module that fails** to load, or throws while starting, leaves that unit `failed` and off. The rest carries on. Asking for it afresh later tries again.
- **Hiding the tab** pauses every instance; showing it resumes them.

**Transitions** (`transitions` in a definition):

- **In:** decorations first, over `enter.duration`. An effect arriving with them waits `enter.effectsDelay`, then builds up over `enter.effectsDuration`: the snow starts gently and thickens.
- **The snow becomes touchable last.** It begins to settle, and can be played with, only once it's all there.
- **Out, in reverse:** the snow stops settling and can't be touched; a held snowball is let go where it is.
  - Then the snowfall dies away over `exit.effectsDuration`.
  - The decorations follow `exit.decorationsDelay` later, over `exit.duration`.
- **The type** sets how an experience arrives while another leaves (a Manual switch, or one season giving way to the next):
  - `fade` (the default): what arrives waits until what's leaving has gone, out and then in. It waits for the leaving units themselves, not only the clock: an arriving unit is given `after` (every unit then on its way out, including one still leaving from an earlier change) and loads only once those are gone, or after 6 s at most (`HANDOVER_MS`), so a unit that never finishes can't hold the next one back. A real effect finishes leaving in its last drawn frame, a little after its time; before Phase 01.2 the next one started on the timer alone, and the snow and the rain could share the page for a frame (found in the browser, see `PHASE_01_2_IMPLEMENTATION_REPORT.md`);
  - `crossfade`: the two overlap;
  - `none`: instant, with no durations and no delays.

  An effect both experiences use (the snow, from Winter Wonderland to Christmas) never leaves at all. It's updated in place.
- **Christmas:** in, 1.2 s; the snow 0.7 s later, over 4.5 s. Out, the snow over 2.6 s; the lights 2.2 s later, over 1.6 s.
- **Monsoon:** the rain arrives over 6 s (it begins at the top and fills in under a darkening sky) and leaves over 4 s (no new drops start, the sky clears). With Christmas on, the composed transitions are Christmas's, as with the snow.
- **The page itself never changes abruptly:** no layout shift, and the wallpaper and themes are untouched.

**The snow's instance** (`snowEffect.js`):

- `activate` fades the snow in (`show`), then lets it settle and be touched.
- `deactivate` reverses that (`hide`).
- `dispose` saves the snowman and the lying snow, then gives back the WebGL context (`WEBGL_lose_context`), its canvases, listeners and timers.

**The rain's instance** (`rainEffect.js`):

- `activate` shows the rain (`show`), `update` passes it new config, `pause` and `resume` stop and restart it entirely (a hidden tab), `deactivate` lets it die away (`hide`).
- Held still (paused, Reduce Motion or Animations off), it's drawn once and asks for no frames; arriving or leaving is then one CSS opacity transition.
- `dispose` gives back its canvas, its WebGL context (`WEBGL_lose_context`), sprites, listeners, timers, frames and its seat in the frame budget. It saves nothing: there's nothing of the rain to keep.

**Christmas's instance** (`christmas/module.js`):

- It hangs the lights, in the style the user chose (`config.settings.lights`), still when nothing may move (`config.animations` false).
- It removes them on `dispose`.
- Nothing in the theme, appearance or accent changes.

**`html[data-season]` is the engine's** (`markPage` in `engine.js`), not any module's:

- It lists the experiences on the page, space-separated (`"winter-wonderland christmas"`): those shown, except one whose module failed, and those whose decorations are still leaving.
- It's set while the engine runs, updated on every change of state, and removed when nothing is on the page and when the engine stops.
- Style against it with `~=`: `html[data-season~="christmas"] …`, since more than one can be on.
- `[data-iw="dock"]` is unchanged: the Dock's own marker, which Christmas's lights find the Dock by.

## 8. Manual overrides

- **Modes** (Settings → Seasons): **Automatic** (the calendar), **Manual** (the experience the user chose, whatever the date: see 4) and **Off**.
- **The calendar never overrides Off, or the season chosen in Manual.** Holidays still come over a season chosen in Manual, on their own days. Back on Automatic, the calendar is evaluated again at once.
- **Manual keeps the automatic state.** Choosing Manual changes only `mode` and `manual`: the region, each experience's switch, what's turned off for now and Winter Wonderland's switch are all as they were when the user goes back to Automatic. Their Manual choice is kept for next time.
- **Preview** shows an experience now, for this session: Christmas in July (over Winter's snow in the north). It's never saved and doesn't change the clock. It ends with **End Preview** or a reload.
- **Each experience** can be turned off in its own card (`experiences[id].enabled`) and has its own settings, drawn from its `options` (Christmas: **Lights on the Dock**).
- **Control Center's Seasons switch and the island's** (`dismiss()`; their labels name what they turn off: "Turn off Christmas and Winter", or "End the preview"):
  - A preview just ends.
  - Otherwise, each calendar experience on today is turned off **for this occurrence only** (`snoozed[id]` = its key): this year's Christmas, not next year's, and this winter, to its end (a season's key is its first day, so one winter is one occurrence across the new year).
  - Anything the user switched on is switched off.
  - Manual goes back to Automatic.
- **Turning it back on** (`restore(fallback)`):
  - Off becomes Automatic, and today's turned-off occurrences come back.
  - If the calendar has nothing on, Winter Wonderland is switched on.

## 9. Persistence (`prefs.js`)

Everything is kept with iWeb's own stored prefs (`createStoredPref`): a row in iWebDB, with a localStorage copy for the first frame. Every pref is in backups (`backupService.js` imports them). No new storage layer.

```
seasonal_settings (mirror iweb:seasonal)
  { v: 1,
    mode: 'auto' | 'manual' | 'off',
    manual: experience id,
    region: 'auto' | region id,
    animations, interactions, soundscapes, island: booleans,
    quality: 'auto' | 'low' | 'balanced' | 'high' | 'ultra',
    experiences: { [id]: { enabled?, on?, …its own settings } },
    snoozed: { [id]: 'YYYY-MM-DD' } }
```

- **Every field is checked on its own.** A broken or unknown value takes its default and the rest is kept.
  - An experience's own settings are limited to 16 simple values.
  - An unknown experience id is kept, so a backup from a later iWeb loses nothing.
- **Versions:**
  - `MIGRATIONS[n]` turns version n into n + 1, so older data is brought up to date step by step.
  - A newer version keeps what this one understands.
  - Missing data, invalid and corrupted values, old versions and hand-edited backups are tested.
  - **A failed write** (storage full, or iWebDB unavailable) is logged and never thrown. The setting stays in effect for the session and in its localStorage copy, and the next change writes the whole value again. This is how all of iWeb's prefs behave (`storedPref.js`).
- **The snow's own prefs:** `winter_settings` (its settings, and Winter Wonderland's switch, as in 3.5) and `winter_world` (the snowman and the lying snow).
  - **The snowman is never deleted** because Christmas ended. He's there the next time snow falls: next Christmas, Winter Wonderland, or a preview.
- **The rain's own prefs:** `rain_settings` (mirror `iweb:rain`): `{ paused, intensity: 'drizzle' | 'light' | 'moderate' | 'heavy', wind: 0–100, overcast, drops, lightning }`, each field checked on its own like the rest (`normalizeRain`). Nothing of the rain's scene is saved.
- **Never saved:** flakes, particles, clumps or a preview. They're made again on start.
- **Writes:**
  - Settings are written only when the user changes one.
  - The scene is saved at most every 2 s, and when the tab is hidden.
- **Two settings moved** from the snow's settings to the engine's, since they apply to every experience: Quality, and Show in the Dynamic Island (`island`). On the first start a quality chosen in 3.5 carries over, and a Dynamic Island turned off in 3.5 stays off (`carriedOver` / `carryOver` in `index.js`, tested). "First start" is a stored row that's missing or still exactly the defaults: the Music island reads the seasonal settings as the page mounts, which saves the defaults before the carry-over runs, and that mustn't count as the user having set them. The old fields stay in `winter_settings`, read only for that, so a backup round-trips. Nothing carries over once the user has set them in Seasons.
- **Themes are untouched:**
  - Nothing here writes `data-theme`, `data-appearance`, `data-accent` or the Theme Store's prefs.
  - Christmas adds only `data-season`, which is removed when it ends.

## 10. Performance architecture

- **What's in the main bundle:**
  - the calendar, regions, schema, registries, resolver, units, clock, frame budget and engine;
  - the experience definitions (data), the prefs, the snow's config function, `SeasonalHost`, the island and the Seasons tile with the snow's line for them.
  - None of it touches the GPU. Phase 00.5 added 5.5 kB to the main bundle (2.4 kB gzipped): the generic island and tile, the regions' tables, day references and the budget. Phase 01.1 added 5.3 kB (1.6 kB with gzip -9): Winter's definition, the kinds of season, the regions' new registrations and the resolver's Manual rules. Phase 01.2 added 4.4 kB (1.3 kB with gzip -9): Monsoon's definition, the rain's config, settings and status, its island line, Control Center controls and icon, and the handover in `units.js`. `astro.js` isn't imported, so it isn't in any bundle.
- **What's fetched only while it's needed:**
  - Christmas's module and its CSS (4.9 kB and 2.4 kB);
  - the snow effect: the snow engine, its physics, renderer and controls (73 kB, 29 kB gzipped);
  - the rain effect: its engine, both renderers, sprites and simulation (30 kB, 11.6 kB gzipped, and 0.15 kB of CSS);
  - Control Center's Seasons module (3.4 kB and 2.9 kB of CSS), the first time it's opened;
  - Settings → Seasons, with Settings.
- **Starting costs nothing:**
  - The first evaluation is synchronous and cheap (a few date comparisons).
  - `start()` waits until the desktop is idle.
- **With nothing on**, the engine holds:
  - one timer (at most one an hour), one `visibilitychange` listener and one Reduce Motion listener;
  - no canvas, no WebGL context, no animation frame, no seat in the frame budget.
- **One instance per effect,** one frame for all effects (`frames.js`), and nothing runs while the tab is hidden.
- **One budget for all effects** (`budget.js`, see 6): each effect states what it needs when it's registered (its frame rate per level, how high Automatic may take it), takes a seat while it draws, and gives it back when it stops. With several running, the costliest steps down first; every change is logged and shown in Settings.
- **Each effect owns its resources and gives them back** in `dispose`. Leaving no WebGL context behind is verified by the activation cycles (see Performance, measured).
- **Quality** (Settings → Seasons → Performance) is shared by every effect:
  - Automatic, Low, Balanced, High or Ultra (Ultra is kept from 3.5).
  - Automatic starts from the screen's size and what WebGL offers, steps down when frames run long, and back up, more cautiously, when there's room.
- **Reduce Motion** (the system's) and the Animations switch both reach every experience and effect as `animations: false`: the snow and the rain hold still (the rain drawn once, with no lightning) and the lights stop twinkling. The engine follows the system's setting live.
- **Interactions are pointer listeners on the window.** They act only on presses that land on the desktop itself, so the homepage's own controls never pay for them.
- **No React state per frame.** Effects draw on their own canvases and elements; React re-renders only when the engine's state changes (an experience arrives or leaves, a day turns, a setting changes) or an effect's status does (a snowman finished).

## 11. Registering a future seasonal experience: Autumn

Autumn isn't in this release. These are the steps a future developer would take. **No file in the engine changes:** not `engine.js`, `resolver.js`, `units.js`, `calendar.js` or `registry.js`. Monsoon was added exactly this way: its definition, its effect's registration and its UI parts, plus its island icon (`'rain'` in `schema.js`'s `ICONS`, with its glyph in `icons.js`). (Phase 01.2 did change `units.js` and `engine.js`, but to fix the fade's handover for any two effects, which two base effects in a row first exposed; see section 7.)

**1. Write its definition** (data), in `src/libs/seasonal/experiences/autumn.js`:

```js
export const AUTUMN = {
  id: 'autumn',
  name: 'Autumn',
  description: 'Leaves drift across your wallpaper through the autumn months.',
  category: 'season',                                   // a base, priority 40
  schedule: { type: 'season', season: 'autumn' },       // the user's own autumn: Sep–Nov in the north, Mar–May in the south,
                                                        // India's post-monsoon Oct–Nov; the tropics have none: nothing there
  regions: ['all'],
  phases: [{ at: 0, level: 0.5 }, { at: 14, level: 1 }, { at: -7, level: 1 }, { at: -1, level: 0.4 }],
  effects: ['falling-leaves', 'wind'],
  interactions: ['leaf-kicking'],
  visual: { palette: 'amber' },
  transitions: { enter: { type: 'fade', duration: 1000, effectsDelay: 0, effectsDuration: 5000 } },
  island: { title: 'Autumn' },                          // on the Dynamic Island (an icon needs a glyph in icons.js)
};
```

**2. Register its effect,** if no provider draws it yet (see 12).

**3. Register the experience:** add it to `BUILT_IN_EXPERIENCES` in `experiences/index.js`. If it has decorations of its own (its own module), give its loader in `index.js`:

```js
registerExperiences(seasonalExperiences, {
  christmas: () => import('../../components/seasonal/christmas/module.js'),
  autumn: () => import('../../components/seasonal/autumn/module.js'), // only if it has one
});
```

**4. What follows by itself:**

- the engine turns Autumn on in the user's autumn, and off after it, every year, in any region with one;
- Settings → Seasons lists it, with its switch, its status (the dates of the user's autumn, or that their region has none) and a **Preview Autumn** button; Manual can choose it;
- Halloween (an occasion) would compose over it. Winter is built exactly this way (`experiences/winter.js`), with the snow as its effect, and Monsoon (`experiences/monsoon.js`) with the rain.

**5. Test it** the way `resolver.test.js` tests its fixtures:

- **Autumn** registers with its own effect, and follows each region's autumn (India's post-monsoon included, the tropics' none).
- **Halloween** composes over it.
- **A festival of lights** on a movable date rule resolves on its dates in India.

Those fixtures are registered only in tests. iWeb ships no Autumn, so it shows nothing for it.

## 12. Implementing a new atmospheric effect

**1. Write the provider's module**, fetched only when an experience needs the effect. For example, `src/components/seasonal/leaves/leavesEffect.js`:

```js
import { cancelFrame, requestFrame } from '../../../libs/seasonal/frames.js';

function create({ config }) {
  let cfg = config;
  let frame = 0;
  let paused = false;
  const canvas = Object.assign(document.createElement('canvas'), { className: 'leaves-layer' });
  canvas.setAttribute('aria-hidden', 'true');
  document.body.append(canvas);
  const g = canvas.getContext('2d');

  const tick = (time) => {
    frame = 0;
    // …move and draw the leaves, cfg.density of them, at cfg.quality…
    if (!paused && cfg.animations) frame = requestFrame(tick); // ask only while something moves
  };

  return {
    async activate({ duration }) { /* fade the canvas in over `duration` */ frame = requestFrame(tick); },
    update(next) { cfg = next; },
    pause() { paused = true; cancelFrame(frame); frame = 0; },
    resume() { paused = false; if (!frame) frame = requestFrame(tick); },
    async deactivate({ duration }) { /* fade out over `duration` */ },
    dispose() { cancelFrame(frame); canvas.remove(); /* and every listener, observer and timer it added */ },
  };
}

export default { create };
```

**2. Register it,** beside the snow in `src/libs/seasonal/index.js`:

```js
seasonalEffects.register({
  id: 'leaves',
  provides: ['falling-leaves'],
  interactions: ['leaf-kicking'],
  frameRates: { low: 20, balanced: 24, high: 30, ultra: 30 }, // leaves need fewer frames than snow
  load: () => import('../../components/seasonal/leaves/leavesEffect.js'),
  configure: ({ level, quality, animations, interactions }) => ({ density: level, quality, animations, kicking: interactions.includes('leaf-kicking') }),
});
```

**The rules:**

- **Draw in `requestFrame`, never `requestAnimationFrame`.** Stop asking when nothing moves, when `animations` is off (Reduce Motion, or the user's switch), and while paused.
- **Something that only changes now and then** (a twinkle, a flicker) is a follower (`requestDrawnFrame`), and never an endless CSS animation: one of those, however small, has the compositor redraw the page at the display's full rate (Christmas's lights did, in 3.6.0). If your effect draws, call `markDrawn()` when it does.
- **Own everything you create, and give all of it back in `dispose`.** That includes a WebGL context: call `WEBGL_lose_context`, don't wait for garbage collection. The engine calls `dispose` once the effect is no longer needed.
- **No React state per frame.** Draw on your own canvas or elements. React only renders an optional `Overlay` component, which the instance can expose for controls (`SeasonalHost` renders it).
- **`configure` is pure and returns plain data,** so it can be tested without a browser (see `snowConfig` in `winter.test.js`).
- **Never hold a second seasonal WebGL context.** Seasonal effects hold at most one at a time. The rain draws with Canvas 2D if another seasonal effect's WebGL layer (`canvas[data-renderer="webgl"]`) is still on the page as it starts; since a fade now waits for what's leaving to be gone (section 7), that happens only if the leaving effect overruns the 6 s handover. If a new effect needs WebGL alongside the snow, consider drawing it in the existing provider.

## 13. Defining a regional calendar (`regions.js`)

A region is data: its seasons, each an `annual` range, together covering every day of the year exactly once, 29 February included. `registerRegion` checks that and throws otherwise. `seasonsFrom` builds the seasons from the day each one starts, each running to the day before the next, so the year is always whole:

```js
registerRegion({
  id: 'tropical-wet-dry',
  name: 'Wet and dry seasons',
  description: 'The wet season from May to October, the dry season from November to April.',
  seasons: seasonsFrom([
    { id: 'wet', name: 'Wet season', kind: 'monsoon', start: '05-01' },
    { id: 'dry', name: 'Dry season', kind: 'dry', start: '11-01' },
  ]),
});
```

**Kinds of season.** Every season is one of iWeb's six kinds (`SEASON_KINDS`: `spring`, `summer`, `autumn`, `winter`, `monsoon`, `dry`), or of none (`kind: null`). The kind is what a seasonal experience follows: `{ type: 'season', season: 'winter' }` is on in any region's winter, whatever that region calls it, so Winter is defined once for every region. A season named after a kind (`id: 'winter'`) is that kind; `registerRegion` refuses one that says otherwise. Two seasons of the same kind in a row are one occurrence (an early and a deep winter make one winter); naming a season by its own id (`'post-monsoon'`) follows just that one.

- **Built in** (each season an `annual` range; together they cover every day once):

| Region | Seasons (kind) | Where |
| --- | --- | --- |
| Northern Hemisphere | winter Dec–Feb, spring Mar–May, summer Jun–Aug, autumn Sep–Nov | the temperate north, and any country not listed below |
| Southern Hemisphere | summer Dec–Feb, autumn Mar–May, winter Jun–Aug, spring Sep–Nov | Argentina, Australia, Chile, New Zealand, South Africa, Uruguay… |
| India and South Asia | winter Dec–Feb, summer Mar–May, monsoon Jun–Sep, post-monsoon Oct–Nov (autumn) | India, Pakistan, Nepal, Bhutan, Bangladesh |
| Northern Tropics | dry Nov–Apr (dry), wet May–Oct (monsoon) | Mexico, Central America and the Caribbean, West Africa, mainland South-east Asia, the Philippines |
| Southern Tropics | wet Nov–Apr (monsoon), dry May–Oct (dry) | Brazil, Indonesia, Bolivia, northern Australia, southern Africa's tropics, the South Pacific |
| Equatorial Monsoon | north-east monsoon Dec–Feb (monsoon), inter-monsoon Mar–Apr (none), south-west monsoon May–Sep (monsoon), inter-monsoon Oct–Nov (none) | Sri Lanka, the Maldives, Malaysia, Singapore, Brunei |
| East Africa | dry Jan–Feb (dry), long rains Mar–May (monsoon), cool dry Jun–Sep (dry), short rains Oct–Dec (monsoon) | Kenya, Uganda, Tanzania, Rwanda, Burundi, Somalia |

- **India's post-monsoon months are its autumn** (Sharad, in India's six seasons), on a national baseline. Tamil Nadu's own rains come with the north-east monsoon from October; a state calendar can say so for its places (below) without changing the national one.
- **Not every tropical country has the same wet months:** the Northern and Southern Tropics are wet in opposite halves of the year, the equatorial regions have two monsoons, and East Africa two rainy seasons. Between the equatorial monsoons, the months are of no kind, so no seasonal experience claims them.

**More calendars** are registrations, not changes to the engine:

| To add | How |
| --- | --- |
| A region | `registerRegion({ id, name, seasons })`; it's in Settings' Region list at once |
| A country's calendar | `countries: ['LK']` (ISO 3166-1): `detectRegion` and `regionForCountry` use it there before the built-in tables |
| A state's or province's | `subdivisions: ['IN-TN']` (ISO 3166-2): used for places in it before their country's, given a `subdivision` signal (see Limits) |
| The user's own dates | `seasonsFrom([{ id, name, kind?, start: 'MM-DD' }, …])` for the seasons; `registerRegion(def, { replace: true })` when they change them |

A code can belong to one registered region at a time; `replace` releases the old ones. Everything is checked as the built-ins are: the kinds, the codes, and that the year is covered once.

- **These are calendar seasons, not weather.** Winter is the months a region calls winter, whatever the forecast says. The tropical regions were added because four seasons are wrong there, and wet and dry seasons are what people keep. They follow the climate's usual months; a region's actual rains vary from year to year, and the engine doesn't follow them.
- **Holidays don't depend on the region.** Christmas is on the same dates everywhere. A region only decides which season it is, and so which seasonal experiences fit.
- **Where the user is** comes from what they've already told iWeb, never from the browser's location, the language or the time zone (which don't say where someone is). `signals()` in `index.js` gives the engine one signal, most deliberate first:
  1. **a city searched in the Weather widget** (its coordinates and its country);
  2. **the Calendar's holiday country** (a country code);
  3. **the Weather widget's own location** (from the browser or the network, when the widget found one, with its country), but never its stand-in, New York, used when it found none (`isFallbackPlace`);
  4. otherwise, nothing: the Northern Hemisphere.
- **A Weather place carries its country.** The lookups the Weather widget already makes return one: OpenStreetMap's search (`addressdetails=1`), BigDataCloud's reverse geocoding and ipapi.co. `weatherData.js` keeps it as `country` (ISO 3166, upper case) with the saved city and the cached forecast's place. There are no new requests. Cities saved before 3.6 have none.
- **A place is read by its country** (`detectRegion`), so a country chosen in Calendar and a Weather city in that country agree:
  - `COUNTRY_REGIONS` lists the countries and territories outside the temperate north by the seasons most of their people live with; any other is Northern Hemisphere.
  - `ZONES` lists, for a few large countries, the *other* regions parts of them have. Where those parts are, the map below decides; any other answer from the map is ignored, so an outline's error near a border can't reach a country it doesn't apply to.

    | Country | Its region | Parts with another |
    | --- | --- | --- |
    | Australia | Southern Hemisphere | the tropical north: Southern Tropics |
    | Brazil | Southern Tropics | the south beyond São Paulo: Southern Hemisphere; north of the equator (Roraima, Amapá): Northern Tropics |
    | China | Northern Hemisphere | Hainan and southern Yunnan: Northern Tropics |
    | Mexico | Northern Tropics | north of the tropic: Northern Hemisphere |
    | Peru | Southern Hemisphere (the coast) | the Andes and the Amazon: Southern Tropics |
    | Tanzania | East Africa | south of 7°S, with one rainy season: Southern Tropics |
    | DR Congo | Southern Tropics | the east: East Africa; north of the equator: Northern Tropics |
    | Congo | Southern Tropics | the far north: Northern Tropics |
    | Colombia | Northern Tropics | the Amazon south of the equator: Southern Tropics |
    | Argentina, Botswana, Paraguay, South Africa | Southern Hemisphere | north of the Tropic of Capricorn: Southern Tropics |
    | Madagascar, Mozambique, Namibia | Southern Tropics | south of the Tropic of Capricorn: Southern Hemisphere |

  - `HOME` is where a country's own region applies, for the countries with territories elsewhere (France, the United States, the Netherlands, the UK, Australia, New Zealand, Norway, Denmark). Some lookups give a territory its country's code (Réunion as `FR`, Puerto Rico as `US`), so a place of theirs outside it goes by the map.
- **The map** (`regionAt(latitude, longitude)`) is for a place whose country isn't known. `PLACE_RULES` draw the same lines as the countries and zones: outlines of South Asia (the Durand Line, the Himalaya with Mustang, the Chumbi valley and the McMahon line), East Africa, the Malay Peninsula and northern Borneo, Indonesia north of the equator, Ecuador north of it, coastal Peru, northern Chile and others. Then latitude decides: beyond 23.44° north or south, the temperate regions; between them, the tropics of that side.
- **Checked against real places.** Over GeoNames' 34,304 cities of 15,000 people or more (used as test data only, not shipped), the map gives every city the same region as its country does. A test keeps a table of cities, overseas territories (with their own and their country's codes) and the border towns from the audit.
- **Limits.**
  - A country spanning several climates gets, by its code alone, the one most of its people live in; a city is more precise and can differ (Darwin, Monterrey). Only one signal is used at a time, so these never contradict each other at once.
  - No state calendar ships, and `signals()` doesn't pass a `subdivision` yet: the Weather lookups would need to keep the state they already return. `detectRegion` takes one, and it's tested.
  - There's no Settings UI for the user's own dates yet; the engine side (`seasonsFrom`, `replace`) is in place and tested.
  - The map is an outline, not a survey: for a city saved without a country, a town right on a border (Goma and Gisenyi, Moyale, Pedro Juan Caballero and Ponta Porã) can land on either side. Searching the city again saves its country.
  - The user can always choose a region instead, and Settings shows what Automatic went by and what it found, even with a region chosen ("Automatic would use India and South Asia, by your holiday country in Calendar (India)").

## 14. The homepage's seasonal surfaces

The greeting, the Dynamic Island, Control Center and Settings show any experience the same way. They read the engine's state and the experience's data, and each running effect adds its own part through a small registry in `src/components/seasonal/`, keyed by its provider id. No component names Christmas or Winter Wonderland, and no combination of a base and a festival is written into one.

| Surface | From the experience's data | From each running effect (its part) |
| --- | --- | --- |
| Greeting (`Quote.jsx`) | today's `greeting`: the occasion's, else the base's | |
| Dynamic Island (`SeasonalIsland.jsx`, `island.js`) | `island.title` and `island.icon`; today's named day; the countdown; "Preview" | `homeParts.js`: a line ('Snowing', 'Snowfall paused', 'Building a snowman'; 'Raining' with 'Rain is falling' or 'Heavy rain is falling', 'Rain paused') and buttons (Pause snowfall, Wave hello; Pause rain or Resume rain) |
| Control Center: the Seasons tile (`ControlTiles.jsx`) | the experience's name and icon | `homeParts.js`: a word for the tile ('Paused') |
| Control Center: the Seasons module (`SeasonalControlView.jsx`) | its name, its line, its soundscape (Play) | `controlParts.js`: its controls (the snow's: how hard it snows, the wind, Pause; the rain's: Rainfall (Drizzle, Light, Moderate, Heavy), the wind, Pause Rain) |
| Settings → Seasons (`SeasonsPane.jsx`) | its card: switch, status, its `options`, its soundscape | `settingsParts.js`: its settings, for every registered effect (the snow's four cards; the rain's one) |

- **The island** shows the experience on top that has `island` data (the occasion's, else the base's) while Seasons → Show in the Dynamic Island is on, no song plays and Atmosphere isn't on it. Its line is, in order: an effect's urgent line (paused, a snowman going up), the experience's own (its day, the days until its countdown day, "Preview"), an effect's ordinary line ('Snowing'), and otherwise "On until 26 December" or "On". It waits until what's on has loaded, so the line doesn't change a moment after it appears. Its buttons: the experience's controls (Control Center's module), the effects' own, and turning it off.
- **An experience with no effects** still gets the island, the tile, the module and its Settings card, from its data alone. `island.test.js` checks this with one.
- **The tile and the module** are on while any experience is. Their switch says what it does ("Turn off Christmas and Winter"; off, "Turn on Christmas and Winter", or Winter Wonderland when the calendar has nothing on). The tile keeps the id it had as Snow (`winter`), so a Control Center arrangement saved in 3.5 keeps it.
- **A part is a hook or a component, never per-frame state.** The snow's parts read its settings and its status store, which the snow writes only when something changes (a snowman finished), never per frame.
- **Adding an effect's parts:** write them beside the effect, and add one line to each registry it has something for. A part it doesn't have is simply absent: no empty card, no empty button.

## Settings

**Settings → Seasons.** **Settings → Appearance → Seasonal Experiences** shows what's on and opens it. An old link to the `winter` pane opens Seasons.

| Card | Controls |
| --- | --- |
| Seasonal experiences | Automatic / Manual / Off; what's on now ("On now: Christmas, until 26 December, and Winter, until 28 February."; also a holiday on today that isn't shown, or a season the user's snow shows in place of); Manual's choice ("Showing Winter Wonderland, as you chose, with Christmas."; its hint says holidays still come on their days, and a holiday chosen comes with its season); Preview (one button per calendar experience: Christmas, Winter) and End Preview |
| General (every experience and effect) | Region (Automatic, naming the region it found; the hint says what it went by, and with a region chosen, what Automatic would use); **Season**: the region's season now and until when ("Winter, until 28 February"), and the next ("Then Spring, from 1 March."); Animations, Interactions, Show in the Dynamic Island, Show in Control Center, Suggest soundscapes |
| One card per experience (from the registry) | Calendar ones (Christmas, Winter, Monsoon): on or off, its status (a season's gives its dates in the user's region, both of them where the region has the season twice a year, as the equatorial monsoons and East Africa's rains; or says the region has none), its own settings from `options` (Lights on the Dock), Play its soundscape. Ones switched on by hand (Winter Wonderland): on or off (it shows in place of the season's own), its own settings |
| One section per registered effect that has settings (`settingsParts.js`) | The snow's: **Snow** (while something on has snow, "For Winter and Winter Wonderland." and what each control does; otherwise "Nothing that's on now has snow. These are for …, and take effect the next time one of them is on." and no descriptions of snow that isn't there), Snowfall, Wind, Snow settling, Depth of field, Close flakes in front, Pause; **Where Snow Settles**; **Playing in the Snow**; **Your Snow Scene** (Remove Snowman, Clear Snow, Reset). The rain's: **Rain** (the same rule for its description; while it falls, what it draws with and why when it isn't WebGL, the quality now, and whether it holds still), Rainfall (Drizzle, Light, Moderate, Heavy), Wind, Overcast sky, Drops on the glass, Distant lightning (off by default), Pause rain |
| Performance | Quality: Automatic, Low, Balanced, High, Ultra, for every effect; what the frame budget is doing now (each running effect's level, the last change and why) |

**Why the cards are arranged this way:**

- **Global settings first, then each experience, then each effect.** A setting that applies to everything is in General; a setting of one experience is on its card; a setting of one effect is in that effect's section, which comes from its registration.
- **The rain's settings are kept in `rain_settings`** (mirror `iweb:rain`), a stored pref like the snow's, and are in backups. Pausing the rain is one of them, so it stays paused across reloads.
- **The snow's controls are shared, not Christmas's own.** The spec's Christmas controls (intensity, accumulation, interactive snow, the snowman, wind, reset) are the snow's. The snow is one effect, brought by Winter and Winter Wonderland and dressed by Christmas, so its controls appear once. They're the same settings as before (`winter_settings`), so nothing the user set changes.
- **Every control works.** No card exists for a season that isn't built.

## Performance, measured

**Conditions:** Chrome 159 with the real GPU (Intel UHD 770, ANGLE/D3D11), headless, on an i5-13500, at 1536 × 725 and 125%. Production builds were served locally: v3.5 and v3.6 as built *before* the audit's fixes (the fixes since don't touch the drawing path). Each figure is the median of the runs shown (n). Nothing here is estimated unless it says so.

**Load** (new tab, cache warm), compared with v3.5:

| Condition | n | Desktop ready | Main thread, first 10 s |
| --- | --- | --- | --- |
| v3.5 | 5 | 160 ms | 577 ms |
| v3.6, nothing seasonal on | 5 | 164 ms | 576 ms |
| v3.6, Seasonal off | 5 | 163 ms | 596 ms |
| v3.6, Christmas | 5 | 165 ms | 1270 ms (snow and lights load after the desktop: lights at 338 ms, snow at 968 ms) |
| v3.5 / v3.6, Winter Wonderland | 3 | 161 / 163 ms | 835 / 960 ms |

Nothing seasonal loads unless something is on: the lazy chunks (`snowEffect`, the Christmas module) appear only with an experience on.

**Running** (settled, 20 s):

| Condition | n | Main thread | Layout + style | Renderer CPU | GPU process CPU |
| --- | --- | --- | --- | --- | --- |
| v3.5, nothing on | 3 | 1.9% | 0.01% | 4.7% | 2.8% |
| v3.6, nothing seasonal on | 3 | 2.0% | 0.01% | 4.9% | 3.1% |
| v3.6, Seasonal off | 3 | 1.8% | 0.00% | 4.6% | 2.8% |
| v3.5 / v3.6, Winter Wonderland | 2 | 3.6 / 4.6% | 0.00% | 7.9 / 9.7% | 12.0 / 13.9% |
| v3.6, Christmas | 3 | 7.9% | 2.05% | 18.8% | 34.4% |

- **With nothing on, v3.6 costs what v3.5 did** (within noise).
- **In 3.6.0, Christmas cost more than Winter Wonderland, and all of the difference was the lights' twinkle.** Measured in a separate experiment (interleaved, n = 4):
  - Christmas: 8.7% main thread, 37.4% GPU process.
  - Christmas with only the twinkle animation turned off: 4.8% / 17.0%.
  - Christmas without the lights: 4.4% / 14.7%.
  - Winter Wonderland: 4.6% / 16.0%.

  The endless CSS twinkle made the compositor redraw the page at the display rate (about 95–100 frames a second, against the snow's 25–28). The snow's per-frame requests then made Blink restyle the animated elements in every frame.
- **3.6.1 fixes it.** The twinkle is now a paused Web Animation on each lit bulb's glow, its time set about 8 times a second in frames the snow draws anyway (`requestDrawnFrame`, section 6). Measured on 25 December (every bulb lit: 10 on this Dock), 3.6.0 as released against 3.6.1, both built from the same tree apart from this fix, the same conditions as above, interleaved, n = 4, median [range]:

  | Condition | Main thread | Layout + style | Renderer CPU | GPU process CPU | Compositor frames/s | Style recalcs/s |
  | --- | --- | --- | --- | --- | --- | --- |
  | 3.6.0, Christmas | 7.2% [6.5–7.6] | 1.86% | 17.5% | 29.1% [26.0–31.2] | 100 | 100 |
  | 3.6.1, Christmas | 5.2% [5.0–5.4] | 0.21% | 11.3% | 17.4% [17.0–18.6] | 25 | 8.3 |
  | 3.6.1, Winter Wonderland | 4.1% [3.5–5.7] | 0.00% | 9.2% | 14.3% [11.7–20.1] | 25 | 0 |

  - The page is now redrawn only when the snow draws, as with Winter Wonderland, and restyled 8 times a second instead of 100. Christmas's GPU process work fell by about 40% and its main thread by about 30%.
  - **What's left** over Winter Wonderland is about 1 point of main thread and 3 of the GPU process, by the medians. Winter Wonderland's own runs spread widely (11.7–20.1% GPU process). That remainder is the 8 updates a second.
  - **Unchanged:** the twinkle still spans 0.38–1 on every lit bulb, and it rests at 0.7 on hover over the Dock and with Reduce Motion. Both were checked in the browser, against 3.6.0.
  - In every run: no long tasks, no console errors, and the frame probe at 100 fps (its longest frame 10–20 ms in 5 s, in all three conditions).
  - Compositor frames are `Display::DrawAndSwap` events in a 5 s trace. Style recalcs are `RecalcStyleCount` over the 20 s window.
- **Frames:** about 98–99 fps with the snow running. The longest frame in a 10 s probe was 60 ms with Christmas and 110 ms with Winter Wonderland (the snow occasionally stalls for about 0.5 s; its cause wasn't investigated).

**On and off, 30 times** (Preview Christmas, then End Preview) and **20 mode changes** (Automatic, then Off):

- One WebGL context live throughout. No snow canvas or light string left after Off. Listeners flat (622 → 627, a one-time rise). Heap 6.5 → 7.9 MB after 30 (it rises over the first cycles, then stops).
- **DOM nodes** rose by about 8 per cycle in that run. That is **the benchmark harness, not iWeb.** Its wait returned the snow's canvas element, and Playwright keeps every returned element alive for the page's lifetime: the disposed sky canvas plus its 7 attribute nodes, 8 in all. Heap snapshots show the retained nodes held only by Playwright's handles. With a wait that returns a boolean: 0 nodes per cycle (n = 4), 2348 nodes from cycle 5 to cycle 30, on a blank page as well as in iWeb.
- No console errors.

**Not measured:** the frame hitches beyond the probe above, and a side-by-side snow comparison of v3.5 and v3.6 under load (the experiments were cut short). Nothing from them is claimed here.

### Phase 01.1 (Winter and the regional calendar), against v3.6.1

**Conditions:** the same machine and settings as above. The production builds were this phase and v3.6.1 (`8a22d1c`). Each case was loaded on 25 December, interleaved in 4 rounds with the order rotated each round. Each figure is the median of a ~50 s passive window after a 15 s settle, as % of one core.

- **n:** 4, except Winter on its own, which has 3. Its first run overlapped with a build in the served folder and was excluded.

| Case | Main thread % | GPU process % | Draws/s |
| --- | --- | --- | --- |
| North, Christmas day: v3.6.1 / this phase | 5.27 / 5.52 | 16.5 / 16.6 | 25 / 25 |
| Winter Wonderland: v3.6.1 / this phase | 4.64 / 4.78 | 15.2 / 16.0 | 25 / 25 |
| Winter alone (this phase) | 5.01 | 15.2 | 25 |
| South, Christmas day: v3.6.1 (snow) / this phase (no snow) | 5.90 / 3.29 | 18.3 / 4.3 | 25 / 9 |
| Off: v3.6.1 / this phase | 2.54 / 2.52 | 2.4 / 2.3 | 0 / 0.3 |

- **Snow costs the same as before:** every snow case is within the run-to-run spread.
- **The south's December no longer loads snow.**
- **No long tasks or page errors** in any run. The full table is in `PHASE_01_1_IMPLEMENTATION_REPORT.md`.

### Phase 01.2 (Monsoon), against Phase 01.1

**Conditions:** the same machine and settings as above, on 26 December, with the real date and clock. The production builds were this phase and Phase 01.1, served locally. Each case: a load, a reload, a 15 s settle, then a 20 s passive window, a 5 s frame probe and a 5 s trace. The nine cases were interleaved, with the order rotated each round. Monsoon was measured in the Southern Tropics (its wet season), with Christmas off; Winter in the north, with Christmas off. "Widgets" puts five widgets on the desktop as glass cards, instead of two. Figures are % of one core: the median [range] of rounds 1–4, so n = 4 for every case. Round 0 was excluded for every case, because a large file search of mine overlapped four of its runs.

| Case | Main thread % | Renderer CPU % | GPU process % | GPU 3D % | Compositor frames/s |
| --- | --- | --- | --- | --- | --- |
| Off: Phase 01.1 / this phase | 3.12 / 3.19 | 7.1 / 7.4 | 3.1 / 3.3 | 0 / 0 | – |
| Winter: Phase 01.1 / this phase | 5.37 [3.23–6.09] / 5.19 [4.73–5.70] | 12.0 / 11.5 | 20.3 [10.9–21.1] / 19.2 [17.5–22.7] | 11.5 / 11.5 | 25.1 / 25.0 |
| Christmas with Winter: Phase 01.1 / this phase | 6.42 [3.86–6.80] / 5.46 [5.02–6.36] | 14.0 / 12.2 | 22.4 [12.9–25.2] / 20.5 [17.2–21.9] | 11.8 / 11.7 | 25.1 / 25.3 |
| Monsoon (WebGL, High, 1920 × 906) | 4.70 [4.36–5.09] | 11.8 | 17.1 [15.7–17.6] | 10.8 | 30.2 (the rain drew 30.0) |
| Monsoon with widgets | 4.83 [3.94–5.25] | 12.5 | 21.0 [16.9–22.1] | 12.5 | 30.1 (30.0) |
| Winter with widgets (for reference) | 5.82 [5.10–6.35] | 12.4 | 26.1 [24.1–27.6] | 12.9 | 25.0 |

Differences within the same round (rounds 1–4), in points:

| Comparison | Main thread | GPU process |
| --- | --- | --- |
| Off, this phase − Phase 01.1 | −0.87, −0.04, −0.15, +0.28 | −0.59, +0.30, −0.28, 0.00 |
| Winter, this phase − Phase 01.1 | +1.50, −0.57, −0.39, +0.21 | +6.55, −3.23, −0.58, +3.17 |
| Christmas with Winter, this phase − Phase 01.1 | +1.23, −0.79, −0.44, −1.20 | +4.38, −2.02, −1.02, −4.03 |
| Monsoon − Winter (this phase) | −0.22, −0.39, −0.61, −0.74 | −1.81, −0.82, −2.85, −5.53 |
| Monsoon with widgets − Winter with widgets | −2.03, −0.42, −1.32, −0.48 | −8.55, −2.03, −5.77, −6.65 |

- **Monsoon costs less than Winter's snow:** less main thread and GPU process time in every round, with and without the widgets. Its GPU 3D time is about the same (10.8% against 11.5%). Its renderer CPU is about the same or a little more, as the page is composited 30 times a second against the snow's 25.
- **No change to Off, Winter or Christmas with Winter was measured.** Their differences from Phase 01.1 change sign from round to round, and the medians are within each case's spread.
- **The widgets** add about 1.5 points of GPU 3D time to either season.
- **In every run:** no long tasks and no page errors. Automatic stayed at High throughout, for the rain and the snow alike. With Monsoon: one rain canvas (WebGL, High), no snow. With Winter: the snow's three canvases, no rain.
- **The machine drifted during the run.** Off itself rose from 2.0% to 3.6% main thread over the half hour, with a step at about 12:40. In round 4 every case from Winter on ran at about 92 frames a second, not 100, and one Phase 01.1 Christmas with Winter run had a 507 ms frame. That fits the snow’s known stall (Frames, above), but it wasn’t investigated. Because of the drift, the differences within a round are the better comparison.

**Bundle:** the main chunk grew by 4.4 kB (1.3 kB gzip -9). The rain's lazy chunk is 30.0 kB (11.6 kB gzip), with 0.15 kB of CSS, fetched only while something that's on asks for rain. The snow's chunk is 5 bytes smaller, all in the minified names of what it imports.

**The renderer:** chosen by a separate measurement before it was built, of a standalone page with four frosted widgets and one full-screen canvas at 30 frames a second. For the same full scene, WebGL took 18.5% GPU process time against Canvas 2D's 37.2%, and 0.07 ms of JavaScript per frame against 0.16 ms. WebGL's cost stayed flat from 300 to 3000 drops, while Canvas 2D's grew with the drops. The full table is in `PHASE_01_2_IMPLEMENTATION_REPORT.md`.

**Allocation**, measured in Node only: the rain's engine on the Canvas 2D path, with a stand-in context that draws nothing, at High. After 30,000 warm-up frames and two collections, the heap grew by 283 bytes per frame over 5,000 frames, about 8.5 kB a second at 30 frames a second. The rain's code makes no objects or arrays per frame; what's left wasn't traced to its source. Not measured in the browser or on the WebGL path.


## Testing

**`npx vitest run src/libs/seasonal src/components/seasonal src/libs/winter src/libs/rain src/components/rain`:** 24 files, 434 tests, with no browser:

| File | Covers |
| --- | --- |
| `calendar.test.js` (32) | Christmas on the 15th, 24th and 25th; off on the 14th and after the 26th; next year; ranges across the new year; leap years and 29 February; time zones (the same instant on different dates); local midnight; Easter and nth weekdays; day references (`'MM-DD'` in either year, offsets, `'main±N'`); date rules' kind, accuracy and years (none outside them), tables; phases; invalid schedules |
| `astro.test.js` (15) | new and full moons, solstices and equinoxes against published instants; ΔT; the ranges refused; Lunar New Year 2020–2033; the gap between an astronomical instant and the Indian holidays' published dates |
| `regions.test.js` (23) | the seven calendars cover the year once; a new region; invalid regions; countries; places, including the tropics' exceptions; a Weather place by its own country; territories by where they are; a country and its cities agreeing, for every country the Calendar offers; South Asia's neighbours and borders; detection never from nothing; the six kinds and every region's seasons' kinds (India's post-monsoon its autumn, the inter-monsoon none); following a kind or one season by id; two seasons of one kind as one occurrence; the next season and the next time a kind comes; samples with a 29 February; `seasonsFrom`; a state's calendar for its places only; a country's calendar first, changed and moved with `replace`; malformed calendars refused |
| `registry.test.js` (18) | validation errors listed together; code and unknown fields refused; defaults; named days, the island and options checked against the schedule; duplicates; effect providers, one per effect, and what they need from the budget; `plan` skipping unknown effects |
| `resolver.test.js` (28) | nothing on; Christmas over Winter in the north and India, without snow in the south and the tropics; Winter carrying on after Christmas; Winter Wonderland in Winter's place; overlapping experiences and priority; `replace`; each experience off on its own; turned off for this occurrence (a winter across the new year); Manual: a season standing in for today's with holidays over it, a holiday over its own day's season, the automatic state untouched; Off; previews; what's next in each hemisphere; Winter in each region, across the new year, on 29 February, never in the tropics, its phases, following a region change; the extensibility fixtures (Autumn by each region's autumn, India's post-monsoon included; Halloween over Autumn; a festival of lights on a movable rule in India) |
| `composition.test.js` (14) | with experiences made up for it: countdowns and greetings across the new year and in a leap year; the user's midnight; a movable festival's countdown across the new year; a base and an occasion together; overlapping occasions; options reaching the module; services; `html[data-season]` through arrival, leaving, a failure and stop; Reduce Motion |
| `units.test.js` (18) | first start; leaving; asked again while leaving; dropped while waiting or loading; a failed load or start; pause and resume; dispose; one instance only; the fade's handover: an arriving unit waits until the leaving ones are gone (one from an earlier change too), at most 6 s, wanted again or dropped while waiting, never for one that was never on the page |
| `budget.test.js` (10) | one effect: the snow's own manager, frame for frame, over 12,000 frame times; several: the costliest steps down first, and says so; an idle effect never lowered for another's frames; a chosen quality never lowered; the ceiling; each effect's frame rates; leaving |
| `frames.test.js` (11) | one browser frame for every effect; withdrawing the request; a failing callback; each effect's cost; an idle effect costing nothing; followers: only in drawn frames and no more often than asked, no frames of their own while the snow draws, a frame of their own with no snow or a stalled one, withdrawn, failing |
| `clock.test.js` (4) | the midnight check, a time zone change, the tab shown again, stop |
| `prefs.test.js` (13) | defaults; a reload; the first frame before iWebDB answers; invalid and corrupted values, field by field; a hand-edited backup; versions; per-experience overrides; a failed write; backups; what carries over from 3.5 |
| `engine.test.js` (28) | nothing loaded before start, and only one daily timer on an ordinary day; the season and the next in the state; Christmas Eve (lights first, then the snow); day-by-day updates without restarts; Winter arriving at midnight on 1 December (one unit) and leaving on 1 March; Christmas arriving over the falling snow and leaving it falling, the snow never restarted; a region change taking the snow away and back, the lights staying up; a winter beginning in a hidden tab; Winter turned off on its own; the snow failing to load, the lights carrying on; Christmas over Winter Wonderland (one snow); Manual, in December and in July, and back to Automatic; preview in July; turning off mid-Christmas; many quick on/offs leaving one of each, or none; dismiss and restore; the snow following its settings; a hidden tab; transition types; a failed module; stop giving everything back; the region, chosen or detected |
| `homepage.test.js` (9) | iWeb's own engine: what's registered (Christmas with no snow of its own), the greeting, the island's data (Winter's after Christmas, nothing in the south's summer), which effects are running and who uses them, where a calendar experience stands (Winter's dates by region), and Settings' words: what's on, what Manual and a preview show, the season and the next |
| `lights.test.js` (8) | the Dock lights' twinkle: one paused animation per lit bulb (0.38 to 1, no inline style), about 8 times a second in the snow's drawn frames, every 100 ms with no snow; resting when still, aside, hidden, going out and disposed; still where Web Animations aren't there |
| `island.test.js` (13) | the island for an experience with no effects; its named day; waiting while loading; Winter's after Christmas; Christmas in the south's summer, with no snow; an effect's urgent and ordinary lines; a preview; nothing without island data; the words; a glyph for every icon; Monsoon's, with the rain's line and button |
| `engineStart.test.js` (1) | a snow start that fails part-way gives back its seat in the frame budget and its canvases |
| `winter.test.js` (52) | the snow's own: its config, physics, quality profiles and prefs ([WINTER.md](WINTER.md)) |
| `monsoon.test.js` (39) | Monsoon's definition and the rain's registration; its calendar in every region (India's June–September baseline, both tropics, both equatorial monsoons with the inter-monsoon months off, East Africa's two rains, never in the hemispheres), first and last days, phases; Manual and Christmas over it; the engine with a stand-in rain: arriving at midnight, settling in day by day, leaving, region changes both ways (the snow out before the rain comes, by the log's order), a leaving effect that finishes late, Monsoon off mid-change, a failed load, a hidden tab, settings followed live; Settings' words, with both windows a year where a region has two |
| `rain.test.js` (33) | the rain as an effect (its four effects, its config, lighter while settling in, the switches, holding still); its settings; the quality profiles (four levels per renderer, lighter for Canvas 2D, Automatic's start, the pixel ratio, drop counts within its arrays); the drops (three depths in their shares, thinning without vanishing mid-air, near ones longer, the wind's slant, starting upwind, no repeats, a still frame, a resize, arrays that never grow); the weather (a slant within the wind's, gentle turns through calm, spells and lulls, lightning faint, at most two pulses and half a minute apart, forgotten when switched off); the drops on the glass (only near the edges, a cap, running down with trails, forming and drying gently) |
| `engine.test.js`, rain (46) | the rain's engine: its canvas and status, arriving and leaving, 30 frames a second at 60–144 Hz, quality and pixel ratio, holding still for each reason, a hidden tab, suspend, pause and resume, lightning (faint, ending when it holds still), the switches, no resize per frame, a new level drawn at once, redraws after a resize or a lost context, a fade carried across a canvas swap, failed starts, Automatic only for really slow frames, the clouds turning slowly, what it says it draws with and why, nothing to draw with |
| `webgl.test.js` (11) | the WebGL renderer, on a stand-in context: packing the drops and the glass, only where instancing is, a light context, three passes, drawing only what the scene has, faint lightning, no resize or allocation per frame, a lost context, giving everything back |
| `draw.test.js` (3) | the Canvas 2D renderer: faint lightning, drawing only what the scene has, no resize per frame |
| `rainEffect.test.js` (2), `rainHome.test.js` (3) | the provider's lifecycle; the island's line and Pause button in each state |

**In the browser** (Playwright on Chrome with the real GPU, at 1536 × 725 and 125%; not in the repo). These were checked:

- Christmas Eve: snow, the lights and the greeting; the island collapsed, hovered and expanded; the Seasons tile and module; Settings → Seasons.
- Winter Wonderland in July; snowfall paused; the island turned off; Seasonal experiences off; Lights on the Dock set to Warm White, Off and Colourful from Settings.
- Every date from the 14th to the 27th, and a year later; three time zones at one instant; midnight on the 26th, on a running clock; a preview in July; the snowman kept across a reload and after Christmas; themes untouched.
- Phase 01.1, on 25 December in a dev server, driving the app's own modules (16 checks, all passed): Winter with Christmas in the north (one snow unit, the lights, `data-season="winter christmas"`, the Fireside offer); the region changed live to the south (the snow gone, the same light string still up) and back (the same number of snow canvases); twelve quick region changes (one snow, the same lights); Winter turned off and on; Manual Winter Wonderland with Christmas over it, and back to Automatic; a preview of Winter; a hidden tab drawing no seasonal frames, then resuming; Off giving everything back; starting in the south (the snow's code never fetched); starting with Off (nothing seasonal fetched or drawn); the snow's chunk failing to load (the homepage and the lights carry on). No page errors.
- Phase 01.2, in a dev server with the real GPU, driving the app's own modules, other dates by a shim of `Date` only (40 checks, all passed in one run): Monsoon by Manual in the north (the rain in Winter's place, Christmas over it, WebGL, 29.9 drawn frames a second on a 100 Hz display, in the shared frame as `rain`); back to Automatic; a preview and its end; twelve quick region changes (one rain, no snow, never both on the page by a mutation observer, and the rain still on WebGL); the rainfall setting live (heavy 696 drops, drizzle 178); paused (no frames, still paused after a reload), resumed; a hidden tab and Reduce Motion (no frames, then moving again); 10 quick toggles and 4 full cycles (one rain canvas; heap +124 KB, DOM nodes as they were); Monsoon off and Off giving everything back; the Southern Tropics today (Monsoon with Christmas, the snow never fetched, the Fireside offer unchanged); India on 15 July (the island's line, Control Center's Rain section, Heavy chosen there kept, Pause shown on the island, Settings' "Drawing with WebGL"); a real context loss (Canvas 2D on, and Settings says the GPU dropped WebGL); the rain's chunk failing to load (Christmas carries on); Off from the start (nothing fetched); the equatorial card listing both monsoons; five regional dates in 2027. No page errors. A stress probe of rapid base changes (7 plans, a mutation observer and a per-frame poll): no frame with both canvases.
- The benchmarks: see Performance, measured, above.
