# Phase 01.2: the Monsoon experience

26 December 2026. The work is in the working tree on `main`, on top of Phase 01.1, which is itself uncommitted (on v3.6.1, `8a22d1c`). Nothing here is committed. Everything below was checked against the source as it now stands. Measured figures say how and where they were measured; nothing is estimated unless it says so.

## Summary

- **Monsoon is iWeb's second season.** It's data only (`experiences/monsoon.js`): a `season` base, `{ type: 'season', season: 'monsoon' }`, on whenever the user's region is in a season of the monsoon kind, by the regional calendars Phase 01.1 built, which are its only source of dates. There are no dates in the experience, no weather API and no state-level calendar.
- **The rain is a new effect provider** (`rain`), drawing four effects in one canvas and one loop: `rainfall`, `overcast`, `drops-on-glass` and `distant-lightning`. It's fetched only while something that's on asks for it (a 30 kB lazy chunk) and given back entirely when nothing does.
- **It draws with WebGL**, falling back to Canvas 2D where WebGL isn't available, if another seasonal effect's WebGL layer is still on the page, or if the GPU drops the context. WebGL was chosen by measurement: at the same scene it cost half the GPU process time of Canvas 2D, and its cost stayed flat as drops grew.
- **It runs in the Seasonal Engine's shared frame and shared frame budget**, at Low, Balanced, High, Ultra or Automatic, asks for no frames while it's paused, held still (Reduce Motion, Animations off) or hidden, and holds no React state per frame.
- **Settings, the Dynamic Island and Control Center** get the rain's parts through the existing registries: a Rain card (rainfall, wind, overcast, drops on the glass, distant lightning, pause), a line and a Pause button on the island, a Control Center section, and a rain glyph.
- **No audio.** Nothing was added that plays, decodes or schedules sound.
- **One engine bug fixed.** A fade's handover started the arriving effect on a timer, while a real effect finishes leaving in its last drawn frame, a little later. With two base effects (the snow and the rain), both canvases could be on the page together for a moment at a switch, and the rain could start on Canvas 2D because the snow’s WebGL layer was still there. `units.js` now waits for the leaving units themselves, capped at 6 s.
- **Results:** 95 test files and 1295 tests pass. ESLint finds nothing new in the changed files (7 errors already at HEAD remain). The production build works. 40 of 40 browser checks pass in one run with the real GPU, and the overlap stress probe shows no frame with both canvases.
- **Performance, measured against Phase 01.1** (headless Chrome, real GPU, n = 4):
  - **Monsoon** took 4.7% of a core on the main thread and 17.1% in the GPU process.
  - **Winter's snow** took 5.2% and 19.2%. Monsoon cost less than the snow in every round, with and without widgets.
  - **Off, Winter and Christmas with Winter** showed no measurable change from Phase 01.1.

## Architecture decisions

1. **Monsoon is a registration, not engine code.** Its definition, its effect's registration (`seasonal/index.js`), its UI parts and an island icon (`'rain'` in `schema.js`'s `ICONS`, with its glyph) are all it needed. `resolver.js`, `calendar.js`, `registry.js`, `regions.js`, `frames.js` and `budget.js` are byte for byte as in Phase 01.1.
2. **One provider, one canvas, one loop.** The rain's four effects share one canvas at z-index 1 (under the homepage, like the snow's sky), one renderer and one frame callback. There's no canvas per effect and no full-screen layer besides it.
3. **The shared frame and budget, not new ones.** It draws in `requestFrame(cb, 'rain')` (`frames.js`), marks its drawn frames (`markDrawn`, so the Dock lights' twinkle rides on them, as it does on the snow's), and takes a seat in the shared frame budget (`budget.js`) with its own frame rates and Automatic ceiling. No second coordinator, quality manager or `requestAnimationFrame` loop.
4. **WebGL primary, Canvas 2D fallback, by measurement** (see Rendering approach). The two renderers draw the same scene object, which the engine builds once and reuses every frame.
5. **Never two seasonal WebGL contexts.** The rain asks for WebGL only if no other seasonal WebGL layer (`canvas[data-renderer="webgl"]`) is on the page. Otherwise it uses Canvas 2D and says why in Settings.
6. **Frame pacing on a schedule.** The rain draws at its level's rate whatever the display's: each frame is due a fixed interval after the last due time, not after the last drawn frame. The snow's literal gate (draw when a full interval has passed) gives 25 frames a second on a 100 Hz display for a 30 fps target. The rain's schedule measured 29.9 drawn frames a second there in the real browser. The snow's own gate wasn't changed.
7. **Quality profiles per renderer.** Canvas 2D gets fewer drops, at the screen's CSS pixels, and never 60 frames a second, because it costs more per drop and per pixel. The budget hears each frame's time against the rate it expects for the level, scaled when the rain draws more slowly on purpose (a sky alone at 12 fps), so a slow-by-design frame isn't mistaken for a slow device.
8. **A status store written on change only** (`libs/rain/status.js`: running, renderer, why it isn't WebGL, quality, still, paused). The island, Control Center and Settings read it with `useSyncExternalStore`. The rain writes it when something changes, never per frame.
9. **The handover fix lives in the engine**, because it's about any two effects in a row, not about rain (see Regressions and the engine fix).
10. **No new dependencies.** No Three.js, physics engine, fluid simulation, framework or worker. The simulation (drops, wind, glass) is pure, seeded and stepped in place in typed arrays sized once.

## Files created and modified

**Created**

| File | What |
| --- | --- |
| `src/libs/seasonal/experiences/monsoon.js` | The Monsoon experience: data only (a base, every region's monsoon kind, the rain's four effects, gentle phases (0.4 on its first day, 0.75 from day 10, easing from 15 days before its end to 0.45 on its last), an 800 ms fade with the rain arriving over 6 s and leaving over 4 s, the rain icon on the island). |
| `src/libs/rain/effectConfig.js` | The rain as an effect: its effect ids, frame rates (24/30/30/60), Automatic ceiling (High) and `rainConfig`, the pure function from the engine's context to its config. Main bundle. |
| `src/libs/rain/prefs.js` | Its settings (`rain_settings`, mirror `iweb:rain`): intensity, wind, overcast, drops, lightning, paused; normalized field by field. Main bundle, in backups. |
| `src/libs/rain/status.js` | Its status store and `rendererText` (what Settings says it draws with, and why). Main bundle. |
| `src/libs/rain/engine.js` | The engine: its canvas, renderer choice and fallback, quality, the frame, arriving and leaving, holding still, a hidden tab, giving everything back. Lazy. |
| `src/libs/rain/webgl.js` | The WebGL renderer: three passes (the sky, clouds and lightning in one full-screen triangle; one instanced quad per drop; one per drop on the glass), buffers and textures made once. Lazy. |
| `src/libs/rain/draw.js` | The Canvas 2D renderer: the same scene with cached gradients and sprites, two strokes per depth. Lazy. |
| `src/libs/rain/sprites.js` | The sprites, colours and packing both renderers share (the cloud texture, the glass drop, the lightning glow). Lazy. |
| `src/libs/rain/quality.js` | The quality profiles for each renderer, Automatic's starting level, the pixel ratio and drop counts. Lazy. |
| `src/libs/rain/rainfall.js`, `glass.js`, `weather.js` | The pure simulation: the falling drops at three depths, the drops on the glass, the wind, spells and lightning. Lazy. |
| `src/components/rain/rainEffect.js` | The provider's module: `create` → `activate`/`update`/`pause`/`resume`/`deactivate`/`dispose`. Lazy. |
| `src/components/rain/rainHome.jsx`, `RainControls.jsx`, `RainSettings.jsx`, `rainIcons.jsx` | Its UI parts: the island line and Pause button (`rainHomeParts`, pure), Control Center's section, the Settings card, its glyph. |
| `src/styles/rain.css` | The canvas's placement (0.15 kB, with the lazy chunk). |
| Tests | `src/libs/seasonal/__tests__/monsoon.test.js`; `src/libs/rain/__tests__/` (`engine`, `webgl`, `draw`, `rain` tests, and `fakeGL.js`, a fake WebGL context); `src/components/rain/__tests__/` (`rainEffect`, `rainHome`). |
| `PHASE_01_2_IMPLEMENTATION_REPORT.md` | This report. |

**Modified in this phase** (several were already modified by Phase 01.1; only this phase's changes are listed)

| File | Change |
| --- | --- |
| `src/libs/seasonal/units.js` | The fade's handover: an arriving unit waits for the units on their way out (`after`) to be gone, at most `HANDOVER_MS` (6 s). |
| `src/libs/seasonal/engine.js` | Gives arriving units `after` under a fade: every unit then on its way out. |
| `src/libs/seasonal/index.js` | Registers the rain; `calendarWindows` (when an experience comes in a year, both windows where a region has two). |
| `src/libs/seasonal/schema.js` | The `'rain'` island icon. |
| `src/libs/seasonal/experiences/index.js` | Registers Monsoon. |
| `src/components/seasonal/icons.js`, `homeParts.js`, `controlParts.js`, `settingsParts.js` | The rain glyph and the rain's parts, one line in each registry. |
| `src/components/settings/SeasonsPane.jsx`, `seasonsText.js` | A season card lists both windows where the region has two (`windowsText`). |
| `src/components/SettingsModal.jsx` | Search keywords for the rain's settings. |
| `src/libs/backupService.js` | Imports the rain's prefs, so they're in backups. |
| Tests | `units.test.js` (the handover tests added), `island.test.js` (Monsoon's island added), `resolver.test.js` and `homepage.test.js` (expectations updated where Monsoon now comes; see Regressions). |
| `docs/SEASONAL.md` | Monsoon, the rain, the handover, settings, sizes, tests. |

This list was checked file by file against Phase 01.1’s source. Nothing under `src/libs/winter/` or `src/components/winter/` changed, and nothing in Atmosphere or audio.

## Activation: the calendar, and nothing else

Monsoon follows the monsoon kind in each region's calendar (`regions.js`, Phase 01.1):

| Region | Monsoon | Checked |
| --- | --- | --- |
| India and South Asia | 1 June – 30 September (the national baseline) | unit tests, browser (15 July 2026 on; 10 October 2027 off) |
| Northern Tropics | 1 May – 31 October (wet season) | unit tests |
| Southern Tropics | 1 November – 30 April (wet season) | unit tests, browser (today) |
| Equatorial Monsoon | north-east 1 December – end of February, south-west 1 May – 30 September; the inter-monsoon months (March–April, October–November) off | unit tests, browser (10 April 2027 off, 10 July 2027 on; the Settings card lists both windows) |
| East Africa | long rains 1 March – 31 May, short rains 1 October – 31 December | unit tests, browser (10 April 2027 on, 10 July 2027 off) |
| Northern and Southern Hemispheres | never by itself (Manual can show it) | unit tests; browser (the north) |

**Tamil Nadu.** iWeb has no calendar for Tamil Nadu. The India region is a **national baseline**: the south-west monsoon, June to September. Tamil Nadu gets most of its rain from the **north-east monsoon, roughly October to December**, which this baseline doesn't represent. A user in Tamil Nadu sees Monsoon from June to September and not during their own main rainy season. This phase didn't assume the national calendar fits Tamil Nadu, and it didn't invent state-level dates. `regions.js` can register a calendar for a state (`subdivisions: ['IN-TN']`) for places there without changing the national one, but that needs sourced dates, which this phase didn't have.

## Visual effects

A calm rainy day, not a storm. Every element is drawn on the one canvas:

- **Rainfall.** Thin streaks at three depths: the far ones shorter, fainter and slower, the near ones longer and brighter, as motion blur would make them. Each depth is two strokes, a faint tail and a brighter head, so a drop reads as moving without a gradient per drop. Drops start at random positions and speeds each time (seeded), so no pattern repeats, and they start where the wind will carry them into view, so a windy screen stays covered. The rainfall setting (Drizzle, Light, Moderate, Heavy) sets how many fall. Now and then a heavier spell or a lull passes, eased over several seconds. When the rain thins, drops past the count finish their fall instead of vanishing mid-air.
- **Wind.** The rain slants by a wind that drifts towards a new direction every several seconds, swells with gusts and turns round slowly, through calm. The Wind setting scales it, from still to gusty.
- **Overcast sky.** One vertical gradient, darkest at the very top and lightest where the Dock is, and two soft cloud bands drifting with the wind. When the wind turns, the clouds slow and turn over a few seconds. It stays subtle: the Dock, widgets and search bar are glass showing the wallpaper as it is, and a dark sky would make them look like bright windows. There's no blur filter. The clouds are one small texture drawn once and stretched, and there's no full-screen layer besides the canvas.
- **Drops on the glass.** These were investigated and **are implemented**. A handful of drops form near the left and right edges (never in the middle), sit a while, and either dry away or, once heavy enough, run slowly down, wavering, leaving a trail of tiny drops that dry. There's no water physics: a drop is a position, a size and a life.
- **Distant lightning.** Off by default, with its own switch. Now and then (35 to 110 s apart) there's a soft, cool glow high in the clouds, at most two pulses and never brighter than 13% of its sprite's alpha (tested for both renderers). It never comes while the rain holds still, and a flash under way ends when it starts holding still. No thunder.

Arriving, the rain begins at the top and fills in under a darkening sky. Leaving, no new drops start and the sky clears. Held still (paused, Reduce Motion or Animations off), it's drawn once, as if it had been raining a while, and fades in or out as one CSS opacity transition.

## Rendering approach and justification

**Measured** before building the renderer, with a standalone page: a wallpaper, four frosted widgets (`backdrop-filter: blur(20px)`), and one full-screen canvas of rain at 30 drawn frames a second. Chrome with the real GPU (Intel UHD 770, ANGLE/D3D11), headless, 1536 × 725 at 125%, 3 interleaved rounds, medians [range], as % of one core:

| Variant | JS ms per frame | Main thread % | GPU process % | GPU 3D % |
| --- | --- | --- | --- | --- |
| No canvas (the page alone) | – | 0.0 | 0.0 | 0.0 |
| Canvas 2D, rain only, 300 / 700 / 1200 drops | 0.06 / 0.09 / 0.13 | 2.5 / 2.5 / 2.5 | 29.4 / 37.2 / 44.0 | 15.8 / 16.1 / 16.4 |
| Canvas 2D, the full scene (overcast, rain, glass), 700 drops | 0.16 [0.14–0.18] | 2.7 | 37.2 [32.5–38.5] | 19.7 |
| Canvas 2D, a gradient per drop, 700 drops | 2.18 [2.05–2.27] | 9.1 | 47.0 | 9.5 |
| WebGL, rain only, 300 / 700 / 1200 / 3000 drops | 0.05 / 0.05 / 0.05 / 0.05 | 2.5 / 2.4 / 2.4 / 2.5 | 20.1 / 20.0 / 18.6 / 19.7 | 9.6 / 9.4 / 9.9 / 10.1 |
| WebGL, the full scene, 700 drops | 0.07 [0.05–0.07] | 2.2 | 18.5 [16.5–20.0] | 12.2 |

- **WebGL costs about half the GPU process time** of Canvas 2D for the same scene (18.5% against 37.2%), and less JavaScript per frame (0.07 ms against 0.16 ms).
- **WebGL's cost stays flat from 300 drops to 3000; Canvas 2D's rises** with the drops (29% to 44% from 300 to 1200) and with the pixels. A gradient per drop was ruled out (2.2 ms of JavaScript per frame).
- The main thread cost is about the same either way: it's mostly the frame itself, not the drawing.

So the rain draws with WebGL, and Canvas 2D is a working fallback with fewer drops at CSS pixels. Both were checked in the real app (screenshots in the scratchpad: WebGL, and Canvas 2D after a forced context loss).

## Performance and quality

| Level | WebGL: drops (heavy rain, 1440 × 900) / cloud bands / glass drops / pixel ratio / fps | Canvas 2D |
| --- | --- | --- |
| Low | 420 / 1 / 0 / 1 / 24 | 260 / 1 / 0 / 1 / 24 |
| Balanced | 760 / 2 / 6 / 1 / 30 | 480 / 2 / 6 / 1 / 30 |
| High | 1000 / 2 / 10 / 1.25 / 30 | 640 / 2 / 10 / 1 / 30 |
| Ultra (chosen only) | 1300 / 2 / 14 / 1.5 / 60 | 760 / 2 / 14 / 1.25 / 30 |

- **How the numbers were set.** With WebGL the measured cost was flat across drop counts, so its counts are chosen for the look, within that measured range. With Canvas 2D the cost grew with drops and pixels, so its counts are lower and its pixel ratio is 1 below Ultra. The drop counts scale with the screen's area (0.5–1.6× of 1440 × 900) and the rainfall setting (Drizzle 24% … Heavy 100%). The pixel ratio is never above the screen's.
- **Automatic** starts at High with WebGL (Balanced beyond 4K's worth of device pixels), Balanced with Canvas 2D, and never goes above High by itself. The shared budget steps it down when its frames run long and back up when there's room, like the snow. A test runs both: slow frames step it down, and a sky drawn at 12 fps on purpose doesn't.
- **No frames** while paused, held still, hidden, suspended (a hidden tab pauses every unit) or inactive. In the browser, 0 rain frame callbacks in each of those states.
- **No per-frame DOM work or React updates.** The status store changes only on events. No CSS filters, no `backdrop-filter`, no extra full-screen layers.
- **No per-frame allocation by its code.** The drops, glass and weather live in typed arrays sized once, the scene and the option objects a frame passes on are made once, and WebGL uploads go through the same views of one buffer (tested). Measured in Node only, a warm frame still grows the heap by about 283 bytes (see Performance measurements). That remainder wasn't traced to its source.
- **A new quality level is drawn in the frame it's taken.** Resizing the canvas clears it, so drawing a frame later would show one blank frame.

## Lifecycle

| Case | What happens | Where checked |
| --- | --- | --- |
| Automatic | on and off by the calendar at midnight, settling in day by day without a restart | `monsoon.test.js`; browser (today in the north and the Southern Tropics, India in July, five dates in 2027) |
| Manual | Monsoon in place of the season (Winter in the north), holidays over it; back to Automatic restores Winter | `monsoon.test.js`; browser |
| Off | everything leaves and is given back | `monsoon.test.js`; browser |
| Preview | Monsoon for the session; ending it brings back the season | browser |
| Region change | the snow leaves before the rain comes, and back; quick changes leave one effect | `monsoon.test.js`; browser, stress probe |
| Date change | midnight on its first and last days | `monsoon.test.js` |
| Hidden tab | no frames; carries on when shown again | `engine.test.js` (rain); browser |
| Reduce Motion | holds still, drawn once; moves again when it's off | `engine.test.js`; browser |
| Failed loading | the unit is `failed`, Christmas and the homepage carry on, no canvas left | `monsoon.test.js`; browser |
| Monsoon disabled | the rain is given back entirely: no canvas, seat, status or frames | `monsoon.test.js`; browser |
| Monsoon ↔ another season | out, then in, never both; the handover waits for the leaving effect | `monsoon.test.js`, `units.test.js`; browser, stress probe |
| A start that fails part-way | gives back its canvas, context, listeners, seat and status | `engine.test.js` |
| The GPU drops the context | Canvas 2D on a new canvas in the old one’s place; Settings says why | `engine.test.js`; browser |

Two base experiences never render at once: the resolver shows one base, and the handover keeps the leaving effect's canvas and the arriving one's apart. In the browser, 10 quick Monsoon toggles and 4 full cycles left one rain canvas, never two. The heap was within 124 KB of where it started and DOM nodes were back to their count.

## Settings, the Dynamic Island and Control Center

- **Settings → Seasons:** Monsoon's card (switch, its dates in the user's region, both windows where there are two, Preview) and the Rain card: Rainfall, Wind, Overcast sky, Drops on the glass, Distant lightning (with what it does), Pause rain. While it rains, the card says what it draws with ("Drawing with WebGL", or Canvas with the reason: no WebGL here, WebGL still in use as it started, or the GPU dropped WebGL), the quality now, and whether it holds still. Quality is the shared one under Performance. There are no options for effects that don't exist.
- **Persistence:** `rain_settings`, a stored pref like the snow's: kept across reloads (checked in the browser: paused stays paused) and in backups. Winter's and Christmas's settings are untouched.
- **The island:** "Monsoon" with the rain glyph. Its line is "Raining" with "Rain is falling" (or the rainfall's own words: "A drizzle is falling", "Heavy rain is falling"), or "Rain paused" first while paused, and a Pause rain / Resume rain button. With Christmas on, Christmas's countdown is on top, as with the snow.
- **Control Center:** the Seasons tile ("Paused" while paused) and a Rain section: Rainfall (four choices), Wind, Pause Rain. Checked in the browser: choosing Heavy reaches the rain and is kept; Pause Rain shows on the island.

## Audio

None. No `AudioContext`, generator, rain loop, autoplay or new audio caller was added. Christmas's Fireside offer is unchanged (checked in the browser with Monsoon on). The `applyScene()` overwrite noted in `AUDIO_ARCHITECTURE_AUDIT.md` is untouched and remains a requirement for any future seasonal soundscape.

## Tests and results

- **The full suite** (`npx vitest run`): **95 files, 1295 tests, all passing.**
- **The rain and the seasonal engine** (`npx vitest run src/libs/rain src/components/rain src/libs/seasonal src/components/seasonal`): 22 files, 381 tests, all passing.
- **ESLint** on the 49 files this phase and Phase 01.1 changed: no new problems. The only errors are the 7 already at HEAD in `SettingsModal.jsx` (3) and `backupService.js` (4), left alone as unrelated.
- **Production build:** works (see Performance measurements for sizes).

What the new tests cover:

- **Registration:** Monsoon's definition and schedule, the rain provider and its effects, frame rates and ceiling, its settings in backups.
- **The calendar:** every region's monsoon windows, first and last days and the day either side, phases, the inter-monsoon and dry months off, Manual and Christmas over it, Settings' words, and both yearly windows (`calendarWindows`, `windowsText`).
- **The engine lifecycle with the rain:** arriving at midnight, settling in without restarts, leaving, Christmas over it, region changes both ways, a leaving effect that finishes late, Monsoon switched off mid-change, Manual both ways, a failed load, a hidden tab, settings followed live. The handover assertions go by the log's order, not fake timestamps.
- **The rain's engine:** its canvas and status, arriving and leaving, 30 fps at 60, 100, 120 and 144 Hz, quality and pixel ratio, the rainfall and wind settings, holding still for each reason, Reduce Motion live, a hidden tab, suspend, pause and resume, leaving while held still, lightning (faint at its brightest, ending when it holds still), the switches for the glass and the overcast, no resize per frame, a new level drawn at once, a redraw after a resize or a context loss while held still, the fade carried across a canvas swap, failed starts (before and after its listeners), Automatic stepping down only for really slow frames, the clouds turning slowly, what it says it draws with and why, and nothing to draw with at all.
- **The renderers:** WebGL's three passes, drawing only what the scene has, faint lightning, no resize per frame, no allocation per frame, context loss, disposal; Canvas 2D's lightning, what it draws, no resize per frame.
- **The units' handover:** waiting until gone, waiting for one from an earlier change, the 6 s cap, wanted again, dropped while waiting, never waiting for one never on the page.
- **The island parts:** `rainHomeParts` for each state.

The tests for the review's engine findings were checked against the old behaviour: with the five old behaviours put back in `engine.js`, six tests fail (a new level drawn at once, the mid-fade swap, Automatic, the drift, saying why, the 'none' renderer), and they pass on the current code.

**Regression coverage** (all passing, in the full suite): the Seasonal Engine's earlier tests (calendar, regions, resolver, composition, units, budget, frames, the engine, the homepage, the island, the Dock lights' twinkle), Winter's (`winter.test.js`, `engineStart.test.js`) and the rest of iWeb's. In the browser: Winter with Christmas in the north, Christmas's Fireside offer, and starting with nothing seasonal on.

## Browser verification

Playwright driving Chrome with the real GPU (ANGLE/D3D11), 1536 × 725 at 125%, against a dev server, through the app's own modules. Other dates use a shim of `Date` only (the frame clock stays real). **40 of 40 checks passed in one run:**

- **The north today (Christmas):** Winter with Christmas; the rain's code not even fetched.
- **Manual Monsoon:** the rain in Winter's place with Christmas over it, with WebGL. It draws in the shared frame as "rain" at **29.9 drawn frames a second on a 100.3 Hz display**. Back to Automatic gives Winter, the rain given back. A preview, and its end.
- **Twelve quick region switches** between north and the Southern Tropics: exactly one rain and no snow at the end, **never both on the page** (a mutation observer watched throughout: 0), and the rain still drew with **WebGL** (the snow was gone before it started).
- **Live settings:** heavy rain 696 drops against a drizzle's 178. Paused: still, 0 frames, still paused after a reload. Resumed. Hidden: 0 frames, then on again. Reduce Motion: 0 frames, still showing; off, moving again.
- **10 quick toggles, then 4 full cycles:** one rain canvas throughout; heap +124 KB, DOM nodes as they were.
- **Monsoon switched off:** Christmas alone, with no rain canvas, seat, status or frames. **Off:** everything given back. No page errors or warnings.
- **The Southern Tropics today:** Monsoon with Christmas's lights over it, the snow never fetched, Christmas's island, and Christmas's Fireside offer unchanged.
- **India, 15 July:** Monsoon alone, the rain's line on the island; Control Center's Rain section (four rainfall choices, wind, Pause Rain); Heavy chosen there reaches the rain and is kept; Pause Rain shows "Rain paused" on the island; Settings' Rain card says "Drawing with WebGL", "Quality now: High".
- **The GPU drops the context** (`WEBGL_lose_context`): Canvas 2D rains on in one canvas (252 frame callbacks in 2.5 s, 303 drops falling), and Settings says "Drawing with Canvas (the GPU dropped WebGL)".
- **The rain's chunk fails to load:** `failed`, the homepage and Christmas carry on, no canvas left. **Off from the start:** nothing fetched or drawn.
- **Equatorial, Monsoon off:** its card says "comes by itself every year, from May 1 to September 30, and from December 1 to February 29" (2027–28).
- **Regional dates** (2027): equatorial 10 April nothing, 10 July Monsoon; East Africa 10 April Monsoon, 10 July nothing; India 10 October nothing.

**The overlap stress probe** (7 plans of rapid base switches, a mutation observer and a per-frame poll): **0 overlaps, 0 frames with both canvases.** The overlap the handover fix closes was first seen in the browser, before the fix.

## Performance measurements

Everything in this section was measured; nothing is estimated.

**Conditions**

- **Machine and browser:** Chrome 159 with the real GPU (Intel UHD 770, ANGLE/D3D11), headless, on an i5-13500, at 1536 × 725 and 125% (the rain's canvas is 1920 × 906 at High).
- **Builds:** this phase's production build against Phase 01.1's, each served locally. External network was blocked.
- **Dates:** 26 December, with the real date and clock.
- **Each case:** a load, a reload, a 15 s settle, then a 20 s passive window, a 5 s frame probe and a 5 s trace. The nine cases were interleaved, with the order rotated each round.
- **Cases:** Monsoon in the Southern Tropics (its wet season) with Christmas off; Winter in the north with Christmas off; Christmas with Winter in the north, the defaults. "Widgets" puts five widgets on the desktop as glass cards (News, Weather, Currency, Metals and Markets), instead of two.
- **Figures** are % of one core: the median [range] of rounds 1–4, so n = 4 for every case.
- **Round 0 was excluded for every case.** I ran a 542 MB file search by mistake during it, from about 12:29 to 12:31. It overlapped four of round 0's runs, so a fifth round replaced it.
- **Raw data:** `out/p012/bench.jsonl` and `bench-r4.jsonl` in the session's temporary scratchpad. It's not in the repo and may be cleared.

| Case | Main thread % | Layout + style % | Renderer CPU % | GPU process % | GPU 3D % | Compositor frames/s | Style recalcs/s |
| --- | --- | --- | --- | --- | --- | --- | --- |
| Off, Phase 01.1 | 3.12 [2.93–3.55] | 0.01 | 7.1 | 3.1 [3.0–3.8] | 0.0 | 0 | 0 |
| Off, this phase | 3.19 [2.16–3.40] | 0.01 | 7.4 | 3.3 [2.5–3.5] | 0.0 | 0 | 0 |
| Winter, Phase 01.1 | 5.37 [3.23–6.09] | 0.00 | 12.0 | 20.3 [10.9–21.1] | 11.5 | 25.1 | 0 |
| Winter, this phase | 5.19 [4.73–5.70] | 0.00 | 11.5 | 19.2 [17.5–22.7] | 11.5 | 25.0 | 0 |
| Christmas with Winter, Phase 01.1 | 6.42 [3.86–6.80] | 0.20 | 14.0 | 22.4 [12.9–25.2] | 11.8 | 25.1 | 8.4 |
| Christmas with Winter, this phase | 5.46 [5.02–6.36] | 0.17 | 12.2 | 20.5 [17.2–21.9] | 11.7 | 25.3 | 8.5 |
| **Monsoon** (WebGL, High; the rain drew 30.0 frames/s) | 4.70 [4.36–5.09] | 0.00 | 11.8 | 17.1 [15.7–17.6] | 10.8 | 30.2 | 0 |
| **Monsoon with widgets** | 4.83 [3.94–5.25] | 0.00 | 12.5 | 21.0 [16.9–22.1] | 12.5 | 30.1 | 0 |
| Winter with widgets (for reference) | 5.82 [5.10–6.35] | 0.00 | 12.4 | 26.1 [24.1–27.6] | 12.9 | 25.0 | 0 |

**Differences within the same round** (rounds 1–4, in points), the better comparison here because the machine drifted (below):

| Comparison | Main thread | GPU process |
| --- | --- | --- |
| Off: this phase − Phase 01.1 | −0.87, −0.04, −0.15, +0.28 | −0.59, +0.30, −0.28, 0.00 |
| Winter: this phase − Phase 01.1 | +1.50, −0.57, −0.39, +0.21 | +6.55, −3.23, −0.58, +3.17 |
| Christmas with Winter: this phase − Phase 01.1 | +1.23, −0.79, −0.44, −1.20 | +4.38, −2.02, −1.02, −4.03 |
| Monsoon − Winter | −0.22, −0.39, −0.61, −0.74 | −1.81, −0.82, −2.85, −5.53 |
| Monsoon with widgets − Winter with widgets | −2.03, −0.42, −1.32, −0.48 | −8.55, −2.03, −5.77, −6.65 |

- **Monsoon costs less than Winter's snow.** It used less main thread and GPU process time in every round, with and without the widgets. Its GPU 3D time is about the same, and its renderer CPU is about the same or a little more, as the page is composited 30 times a second against the snow's 25. Over Off, Monsoon adds about 1.5 points of main thread and 14 of GPU process time; Winter adds about 2.0 and 16.
- **No change to Off, Winter or Christmas with Winter was measured.** Their differences from Phase 01.1 change sign from round to round, and each median is within the other build's spread. The measurement can't resolve a difference smaller than about 1.5 points of main thread or 6 of GPU process time.
- **The widgets** add about 1.5 points of GPU 3D time to either season, and 1–5 points of GPU process time to Monsoon's (5–8 to Winter's).
- **In every run:** no long tasks and no page errors. Automatic stayed at High from start to end, for the rain and the snow alike. With Monsoon: one rain canvas, no snow. With Winter: the snow's three canvases, no rain. Style recalculation stayed at 0, apart from the Christmas lights' 8 a second.
- **The machine drifted during the run:**
  - Off itself rose from 2.0% to 3.6% main thread over the half hour, with a step at about 12:40.
  - In round 4, every case from Winter on ran at about 92 frames a second in the frame probe instead of 100.
  - One Phase 01.1 Christmas with Winter run had a 507 ms frame. That fits the snow's known stall, which wasn't investigated.

  The cause of the drift is unknown. In rounds 1–4 I ran nothing else beyond editing text and a few small file reads.

**Bundle** (production build, gzip -9):

| Chunk | Phase 01.1 | This phase |
| --- | --- | --- |
| Main (`index`) | 947,410 B / 301,191 B | 951,787 B / 302,492 B (+4,377 / +1,301) |
| `rainEffect` (lazy) | – | 29,981 B / 11,621 B, and 0.15 kB of CSS |
| `snowEffect` (lazy) | 73,827 B / 29,248 B | 73,822 B / 29,248 B (only its import names) |
| `SettingsModal` (lazy) | 133,466 B / 38,632 B | 135,706 B / 39,225 B |
| Main CSS | 242,975 B | unchanged |

**Allocation, in Node only:**

- **Setup:** the rain's engine on its Canvas 2D path (Node has no WebGL), with a stand-in 2D context that draws nothing, at High.
- **Method:** 30,000 warm-up frames, two forced collections, then the heap's growth over 5,000 frames.
- **Result:** 283 bytes per frame, about 8.5 kB a second at 30 frames a second.
- **Not measured:** the browser and the WebGL path.

**Memory and resources in the browser** (from Browser verification): heap +124 KB and DOM nodes back to their count after 10 quick toggles and 4 full cycles. No rain canvas, budget seat, status or frame request is left after Monsoon is switched off or everything is Off.

**Not measured:** a discrete GPU, a 4K or high-refresh screen, a low-end device, a headed (visible) browser, battery or power draw, and Canvas 2D in the real app beyond the context-loss check.

## Known limitations

- **Tamil Nadu's north-east monsoon isn't represented** (see Activation). iWeb uses India's national June–September baseline for all of India.
- **The snow's occasional frame stall** (about 0.5 s, noted since 3.6) is **not fixed and wasn't investigated.** Winter's snow rendering wasn't modified.
- **The display's brightness setting doesn't dim the rain,** as it doesn't dim the snow.
- **Christmas raises the rain on its two biggest days.** The composed level is the highest of what's on (`resolver.js`), as for the snow. In the Southern Tropics, Christmas's 1 on the 24th and 25th lifts Monsoon's mid-season 0.75, so the rain falls at its fullest on those two days. From the 26th, Christmas's 0.5 is lower and the rain is Monsoon's own (seen in the browser: 0.9 of its full amount, which is what 0.75 gives). This was read from the code, not checked in the browser on the 24th or 25th.
- **The 6 s handover cap.** If a leaving effect hasn't finished within 6 s, the arriving one starts anyway. If the snow is still on the page then, the rain draws with Canvas 2D for that run and doesn't switch to WebGL later.
- **Allocation.** The rain's code makes no objects or arrays per frame, but a warm frame still grew the heap by about 283 bytes in Node (Canvas 2D path). Where that comes from wasn't traced, and nothing was profiled in the browser or on the WebGL path.
- **The glass widgets don't show the rain behind them.** They show the wallpaper, so the rain falls behind them as if behind glass, and the overcast stays light to match.
- **Headless measurement.** Every browser figure here is from headless Chrome on one machine with an integrated GPU. A discrete GPU, a 4K screen or a low-end device wasn't measured.
- **Test harness quirk (not iWeb):** a Playwright route doesn't always intercept a module fetched again after a reload, so the failed-load check uses a single load.
- **Pre-existing lint errors** in `SettingsModal.jsx` and `backupService.js` remain (unrelated).
- **Phase 01.1 is uncommitted underneath.** This phase can't be committed on its own without it.

## Regressions

None found.

- **Winter and the snow:** no file under `src/libs/winter/` or `src/components/winter/` changed, nor the shared frame (`frames.js`) or budget (`budget.js`). Each was compared with Phase 01.1's source. The built snow chunk differs from Phase 01.1's by 5 bytes, all in the minified names of what it imports from the main bundle (which now exports more). Winter, Winter Wonderland and Christmas over Winter behave as before in every test and browser check, and cost the same within the run-to-run spread (Performance measurements).
- **Christmas:** its lights, twinkle (riding on the rain's drawn frames as on the snow's), island countdown, Fireside offer and settings are unchanged.
- **The engine:** the handover fix changes only when an arriving unit loads under a fade. The earlier engine and composition tests are unchanged and pass; `units.test.js` only gained tests.
- **Expectations that changed on purpose,** because Monsoon now comes where they said nothing would:
  - **The tropics at Christmas:** where it's the wet season (the Southern Tropics, the equator's north-east monsoon, East Africa's short rains), Christmas now comes over Monsoon, with rain. Previously Christmas came alone. The Northern Tropics, in their dry season, still have Christmas alone.
  - **India on 15 September** now has Monsoon. Previously it had nothing.
  - **The tropics on 1 October:** Monsoon in the Northern Tropics and East Africa, nothing elsewhere.
  - **What comes next in India after New Year:** Monsoon (1 June), then the festival.
  - **The homepage's experience list** now includes Monsoon.

  No expectation about Winter, the snow or Christmas's own behaviour changed.
- **Startup with nothing seasonal on:** no rain code fetched, no canvas, no frames (browser).

## Review

An adversarial review of this phase (four dimensions: the rendering, lifecycle, integration and tests, each reviewer's findings checked by a second agent) confirmed these findings, all fixed:

- Winter → Monsoon could leave the rain on Canvas 2D, because the snow's WebGL layer was still there as it started. Fixed by the handover; checked in the browser.
- Settings said "no WebGL here" whatever the reason. It now gives the reason.
- A season card gave one window for regions with two. It now lists both.
- The engine made small option objects every frame. They're now made once.
- The clouds' drift reversed instantly when the wind passed through calm. It now eases over about 4 s.
- A quality change cleared the canvas in a frame that wasn't drawn. The new level is now drawn at once.
- Automatic counted deliberately slower frames (a sky alone) as slow. Samples are now scaled to the rate expected.
- A canvas swap mid-fade popped. The new canvas now fades on from where the old one was.
- Eleven test gaps were closed (the new tests above), including Monsoon's handover checks, which compared fake timestamps that couldn't show the order and now compare positions in the log.

## Recommended next phase

**Phase 01.3: close the open issues before a third season.**

1. Investigate the snow's occasional frame stall, now that the rain gives a second effect to compare it against in the same frame and budget.
2. Add sourced state calendars where the national baseline is wrong, starting with Tamil Nadu's north-east monsoon (`subdivisions: ['IN-TN']`), without changing the national one.
3. Fix Atmosphere's `applyScene()` overwrite, the prerequisite for any seasonal soundscape (a rain ambience would be the first).
