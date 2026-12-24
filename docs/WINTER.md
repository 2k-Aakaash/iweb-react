# Winter Wonderland: snow in the wallpaper, snowballs and a snowman

Snow falls through the wallpaper, lit by it, and settles on what is in it: hilltops, branches, a hat brim. It also gathers on the Dock and widgets and falls off when the pointer brushes past. The user can roll snowballs by hand, stack them into a snowman, and throw snowballs at it. Day to day the snowfall is run from Control Center's **Snow** module; Settings has the rest. Play with the snow is hands-on only: there are no buttons for it.

The design rule: **the snow belongs to the photo.** Nothing is painted over the picture as a separate band or panel. Everything takes its shape and light from the wallpaper:

- snow settles on the photo's own upward-facing edges;
- flakes are lit by what is behind them;
- the snowman is lit by the sky, with a rim from the sun when there is one.

It is drawn on three canvases. It uses no libraries: raw WebGL for the snowfall and the snow on the wallpaper, Canvas 2D for the rest, and its own small physics. It costs nothing until it is turned on. When it is turned off it gives back everything: the WebGL context, listeners, timers and canvases.

## Where things are

| Part | Files |
| --- | --- |
| Settings and the saved scene (iWebDB, in backups) | `src/libs/winter/prefs.js` |
| The engine: layers, loop, light, saving, commands | `src/libs/winter/engine.js` |
| Reading the wallpaper: the cover field, the light, the sun | `src/libs/winter/scene.js` |
| Snowfall and snow cover: shaders, WebGL renderer, Canvas 2D fallback | `src/libs/winter/snowfall.js` |
| The ground snowballs roll on | `src/libs/winter/terrain.js` |
| Snow on the ground: depth, digging, saving | `src/libs/winter/snowpack.js` |
| Snow on the Dock and widgets, falling clumps, close flakes | `src/libs/winter/front.js` |
| Snowballs, snowman, projectiles | `src/libs/winter/physics.js` |
| Drawing balls, accessories, debris | `src/libs/winter/draw.js` |
| Wind | `src/libs/winter/wind.js` |
| Pointer gestures | `src/libs/winter/interactions.js` |
| Quality profiles, automatic quality | `src/libs/winter/quality.js` |
| Status for React (`useSyncExternalStore`) | `src/libs/winter/status.js` |
| Mounting (main bundle, tiny) | `src/components/winter/WinterHost.jsx` |
| The scene (lazy chunk) | `WinterScene.jsx`, `WinterControls.jsx` in `src/components/winter/`, `src/styles/winter.css` |
| Control Center: the Snow tile and module | `WinterTile` in `src/components/controlcenter/ControlTiles.jsx`; `src/components/winter/WinterControlView.jsx` (lazy), `src/styles/cc-winter.css` |
| Dynamic Island | `src/components/winter/WinterIsland.jsx`, wired in `src/components/Music.jsx` |
| Settings | `src/components/settings/WinterPane.jsx`, `src/styles/settings-winter.css` |
| Shared text and icons | `src/components/winter/winterText.js`, `winterIcons.jsx` |
| Tests | `src/libs/winter/__tests__/winter.test.js` |

## Loading

- **The main bundle carries only** `WinterHost`, `prefs.js`, `status.js`, the island's content and the Snow tile.
- **When Winter Wonderland is on,** `WinterHost` waits for the browser to be idle (`requestIdleCallback`, at most 1.5 s), then imports `WinterScene`. That chunk is 67 KB (27 KB gzipped).
- **The Snow module** is its own chunk (5 KB, 2 KB gzipped), fetched the first time it is opened.
- **If an import fails,** nothing is shown and the desktop carries on.
- **`WinterScene`** starts the engine in an effect, passes it new settings with `update()`, and calls `dispose()` on unmount.

## Layers

| Layer | z-index | Drawn with | What |
| --- | --- | --- | --- |
| `.winter-sky` | 1 | WebGL (Canvas 2D fallback) | Snow on the wallpaper, the ground or the bottom drift, the veil, falling snow |
| `.winter-play` | 150 | Canvas 2D | Snowballs, the snowman, debris, the aim guide |
| `.winter-front` | 1006 | Canvas 2D | Snow on the Dock and widgets, clumps falling off them, close flakes |

- **Where they sit:**
  - The sky layer is just above the wallpaper and below everything else, so settling snow never covers the clock (10), the search bar, the Dock or widgets.
  - The play layer is above the clock and search but below the Dock (200) and widgets (1000).
  - The front layer is above the Dock, the widgets and their edit layers (up to 1005), and below windows, menus and panels.
- **Every 2D layer is scaled to the screen's pixel ratio** (`setTransform(dpr, …)`). In an earlier build one canvas wasn't, so on a 125% display its snow was drawn at 80% size and showed as a pale rectangle.
- **Nothing on them takes the pointer** (`pointer-events: none`). Gestures come from `window` listeners and only act when the press lands on the desktop itself (`body` or `html`).

## Reading the wallpaper (`scene.js`)

`analyzeScene(url, vw, vh)` reads the wallpaper once per wallpaper and screen shape, cropped the way `background-size: cover` crops it. It never throws. It returns:

- **The cover field:** where snow can settle.
  - It is about one texel per 2.4 CSS px (320–800 wide), from a luminance copy.
  - **An edge** is brighter above and darker below, with the lower side dark in itself and fairly level (snow slides off steep edges). Its strength combines contrast and levelness.
  - One row per edge (non-maximum suppression), placed to a fraction of a texel. One-texel gaps are closed, and strength is evened along the edge.
  - **Edges are followed as runs,** left to right, stepping a row up or down. A run shorter than `MIN_RUN` (7 texels, about 17 CSS px) holds no snow: a few short white dashes read as a rendering fault, not snow. The rest round off over 5 texels at each end (an elliptical taper), the way a cap thins out over the end of a branch. A run that branches off one already followed is joined there, so it is neither dropped nor tapered at that end.
  - **R:** the signed distance down the column from the nearest edge, in texels: negative above it in the open sky (up to `UP` = 8), positive below it inside the same dark shape (up to `DOWN` = 24). 255 means none.
  - **G:** that edge's strength.
  - Measuring down stops as soon as the column leaves the dark shape, so snow never hangs below a thin branch.
  - One signed channel matters: when the GPU blends neighbouring texels, a sloping edge gives a smooth slope of snow. Separate above and below fields gave beads with gaps at every step.
- **The glow:** a 64-wide blurred copy. It lights the flakes and the snow.
- **The ground:** `detectGround` on a 160-wide copy (see Ground).
- **The light:** `sceneLighting` gives:
  - `level`: how lit the scene is;
  - `tint`: the colour of its light, kept near white;
  - `sun`: the centroid of the brightest 3%, when they are bright and gathered in one place.

`frontLight` gives the light on things standing in front of the picture:

- `key`, white tinted toward the hue of the brightest part of the sky, never its colour: under an orange sunset a snowball is a warm white, not orange;
- `fill`, cooler and darker, for the side turned away;
- both dimmed with the scene's level, and a little more when the sun is in the picture (backlit).

The snow's texture shows through on top, so a lit ball is never a flat white disc.

## Snowfall and snow cover (`snowfall.js`)

**One WebGL context, two programs.** The sky layer is drawn in this order each frame:

1. **The cover pass** (a full-screen triangle, drawn when there is cover, a drift or a veil):
   - **On the wallpaper:** it samples the cover field.
     - The thickness is `SCENE_T` (7 px × scale), times the edge's strength, times how much has settled (`smooth(0.02, 0.6, coverage)`).
     - It is uneven along the edge (1D value noise), with a ragged underside and a rounded crown above the edge.
     - It is lit by the wallpaper 4% above it, with a bright top and a few grains that catch the light.
   - **Near the wallpaper's ground line:** the thickness follows the snowpack's depth there, so tracks show.
   - **Bottom mode:** a drift along the bottom of the screen, `depth × DRIFT_T` deep.
   - **Heavy and Blizzard** add a faint veil: the air itself goes pale.
2. **The flakes:** one `gl.POINTS` draw. The vertex shader works out each flake from its seeds and a few clocks, so changing the speed or the wind never makes flakes jump:
   - the time, the fall clock and the wind drift (both integrated);
   - eddies: the curl of a few travelling waves, so the snow swirls without bunching;
   - the pointer, which parts the snow around it.

   Each flake also gets:
   - a short streak along its motion, as a camera's exposure would show;
   - an occasional glint;
   - haze for far flakes.

   The fragment shader samples the glow behind the flake. Against a bright sky it shines through (backlit); against a dark hill it is a faint grey. Near flakes are soft glows.

**Fallback and loss:**

- **Never more than one WebGL context.** On `dispose`, `WEBGL_lose_context` gives it back at once.
- **If the context is lost, or WebGL isn't there,** `createCanvasSnow` draws the same flakes with Canvas 2D. `flakeAt` mirrors the shader, without the eddies. It paints the cover on the CPU, at most every 500 ms.
- **The hash in the shaders is sine-free.** `fract(sin(…))` made the sparkle fall on a visible lattice on some GPUs.

## Ground (`terrain.js`)

- **`detectGround`** finds the line where a bright sky meets the dark ground.
  - It takes the median per column, then an opening (a max then a min over 6% of the width), so a person's legs or a post don't spike it, then smooths.
  - A line that is too rough counts as no ground.
- **Follow the wallpaper** (`auto`) uses that line only when it is **the near ground**: three quarters of it below 70% of the height (`isNearGround`), and never above 66%.
  - A horizon or a ridge higher up is far away. A snowman there would stand among the mountains, at the wrong size, across the clock.
  - So snowballs then roll on the bottom drift. The far ground still gets its snow from the cover field.
- **Along the bottom of the screen** (`bottom`) is that drift, always: a little uneven and banked up toward the corners. It is also the fallback when there is no wallpaper line.
- **No dimensions are hard-coded.** Everything is a fraction of the viewport and follows resizes (debounced 150 ms).

## Snow on the ground (`snowpack.js`)

- **The snowpack** is 240 columns of depth along the terrain.
- **It grows** at the intensity's rate, scaled by **Snow settling**: more where the wind carries it, less on slopes.
- **Rolling a snowball digs** a track and takes the snow into the ball.
- **The renderer gets it as a 240 × 1 texture** (`groundBytes`: the depth, and the ground's height in 16 bits). The texture is uploaded every 70 ms while digging, otherwise every 450 ms.
- **It is saved** as 240 bytes, base64.

## The Dock and widgets (`front.js`)

- **Finding them:** `createLedges().refresh()` finds `[data-iw="dock"]` and `[data-iw="widget"]` every second. It measures each one's `.glass-host` rect and corner radius.
  - **Whether it really shows:** `elementFromPoint` at 30% and 70% along its top edge. Under a window or panel, its drift isn't drawn.
- **A drift:** grows while it snows (`LEDGE_RATE` per intensity, times **Snow settling**), up to what has settled on the ground.
  - Its shape is a pillow, 12 px × scale deep on the Dock and 9 on a widget, uneven along its length.
  - It sits above the edge, so it never hides content.
  - It is lit by the scene's own light (the Dock is in front of the picture, not in it), warmed or cooled a little by the picture just above it.
- **Touching a drift:** the pointer passing over a ledge knocks its snow off in clumps. The clumps come from a pool of 160 and fall under gravity. The drift gathers again after 4 s.
- **A ledge that moves** loses its snow only once it had stood still for three readings. So the page settling as it loads shakes nothing off.
- **When the saved snow is restored,** the drifts start with as much as had settled.
- **Close flakes:** a few large, out-of-focus flakes drift in front of everything, moved on the CPU.
- **The front layer is redrawn only when something on it changed:** the close flakes moving, a drift growing, clumps falling, a ledge moving.

## Snowballs and the snowman (`draw.js`)

- **A snowball is packed snow,** not a sphere: its outline is lumpy (`lumpyPath`, a few low harmonics, seeded per ball and turning with it as it rolls).
- **Its light:** a radial gradient from `key` on the lit side to `fill` on the far side, light bounced up from the snow below, and the snow texture on top. The lit side is above, leaning toward the sun when there is one.
- **With a sun,** a rim of the sun's colour is added on the side facing it. The inner circle of the radial gradient sits inside the outer one; otherwise canvas spreads the rim over the whole ball.
- **Where two balls meet** (`drawJoin`), the seam is where their circles cross, with a lumpy collar of packed snow and a shadow under the upper ball.
- **On the ground** a ball sits in a small bank of snow (`drawFoot`), tapering to nothing either side and fading into the ground.
- **Contact shadows** are soft radial gradients, cast away from the sun.
- **Accessories** are dimmed to the key light's brightness.

## Physics

- **Its own 2D circles,** stepped at a fixed 1/120 s (at most 8 steps a frame). Drawing interpolates between steps.
- **Rolling:** along the slope at 5/7 g, the rolling-ball value. Resistance grows in deep snow.
- **Growth:** a ball starts at 10 px and grows by the snow it rolls over, up to `R_MAX` = 62 px × scale (about what a person could push). Scenes saved with bigger balls are scaled down on load, keeping their proportions.
- **Stacking:** a ball released on a bigger ball with nothing on it stays there.
  - It settles to the centre, wobbles on a spring, and sways in the wind.
  - Two balls make a little snowman (`snowman().small`: his middle is his base); three make the full one, and the stage is `complete`. The face is always on the top ball.
  - When a head settles, a snowman with no accessories dresses himself with coal eyes, a carrot nose, a smile and stick arms (the `stacked` event in `engine.js`). Arms are drawn only once he has a middle, and the accessories row hides them on a little snowman. A scarf and hat are the user's to add.
- **Breaking:** snowballs are snow.
  - Into the side of the screen faster than `BREAK_SPEED` (900 px/s × scale), or landing faster than `LAND_BREAK` (1250), a ball crumbles: it is removed, throws 14 + r pieces of debris, leaves a heap of snow on the ground there, and what stood on it falls.
  - Faster than `CHIP_SPEED` (380) into a side, it loses up to 12% of its radius in a puff.
  - Slower, it barely bounces back (12% of its speed): packed snow is soft.
  - A ball being held never breaks.
- **Throwing:** drag on the sky to aim, then release.
  - The ball flies under gravity and wind, at most 6 at once.
  - A hit high on the head knocks the hat off; a hard one can topple the ball.
- **Limits:** 8 balls, 8 loose accessories, 260 debris particles (a reused pool).

## The loop

- **One `requestAnimationFrame` loop,** running only while something needs it. It stops when the snow is paused, Reduce Motion is on, nothing moves, or the tab is hidden.
- **Each layer has its own rate:**
  - **Sky:** the profile's frame rate.
  - **Play layer:** at most 60 fps, only when something changed. It also redraws on sky frames while there are balls, so the scarf and arms move with the wind.
  - **Front layer:** only when something on it changed.

## Quality

| Profile | Flakes | Close flakes | Canvas scale | Sky fps |
| --- | --- | --- | --- | --- |
| Low | 180 | 4 | 1 | 24 |
| Balanced | 420 | 6 | 1.25 | 30 |
| High | 700 | 8 | 1.5 | 30 |
| Ultra | 1100 | 10 | 2 | 60 |

- **Counts are scaled by intensity:** Light 0.32, Moderate 0.6, Heavy 0.85, Blizzard 1.
- **The play and front layers** draw at the profile's scale + 0.25 (at most 2, never above the screen's).
- **Automatic** starts from the screen's size in device pixels and what WebGL offers, never the user agent.
  - It steps down when frames run long and back up, more cautiously, when there is room.
  - It never goes above High.

## Controls

- **Control Center → Snow.** The tile's icon turns Winter Wonderland on and off. Its label opens the module, which has:
  - On/Off;
  - Snowfall (a radio group: one Tab stop, arrow keys to choose);
  - Wind and Pause;
  - a one-line reminder of how to play with the snow, while it is falling;
  - a link to Settings.

  There are no snowball buttons. Rolling, stacking and throwing are done with the pointer on the snow itself; buttons for them made the snow feel like a game's menu, not snow.
- **Turning Winter Wonderland on in Settings** adds the tile when it isn't there. Edit Controls, or **Show Snow in Control Center** in Settings, takes it off.
- **On the desktop** there is no button. There is only the row of accessories above a finished snowman, shown only while the pointer is over him.
- **The Dynamic Island's** left button opens Control Center at Snow, even when the tile isn't on the grid.

## Saving

- **Settings** (`winter_settings`) and **the scene** (`winter_world`) are iWeb prefs (`createStoredPref`). They live in iWebDB with a localStorage copy, and are in backups.
- **Everything is normalised on load.** Values out of range are clamped. A broken scene is dropped: `on` must point to an earlier, bigger ball, with no cycles.
- **The scene carries a version (`v: 1`) and a timestamp (`at`).** On load the newer of the two copies wins (`loadWorld`).
- **When it's saved:**
  - 2 s after a change, and the snow at least every 30 s;
  - on `pagehide` and when the tab is hidden;
  - never before the saved scene has been restored.
- **Remove Snowman, Clear Snow and Reset** (in Settings) are commands: `WINTER_COMMAND`, stamped with the time. They work whether the scene is running or not.

## Accessibility

- **The snowfall** (on/off, intensity, wind, pause) can be run by keyboard from Control Center's Snow module. Playing with the snow (rolling, stacking, throwing) is pointer-only.
- **Announcements** go out through an `aria-live` region on the desktop, and a `role=status` line in the module.
- **`prefers-reduced-motion`** is followed live. The flakes hold still and the close flakes are off; snowballs still work.

## Tests

- **`npx vitest run src/libs/winter`:** 47 tests. They cover:
  - prefs normalisation and the scene's validation;
  - wind;
  - ground detection, including a post that must not spike the line;
  - the near-ground rule and the bottom drift;
  - the cover field:
    - snow on a shape's top;
    - none on its sides, its underside or deep inside it;
    - none hanging below a thin branch;
    - none on pale shapes against a bright sky;
    - a sloping edge without breaks;
    - no snow on short dashes, and rounded cap ends;
  - the field's size, the snow's light (snowballs stay white under an orange sky), and the ground texture;
  - snowpack growth, digging and saving;
  - quality profiles and automatic steps;
  - flakes;
  - physics, including crumbling at the screen's side and on a hard landing, chipping, and scaling down oversized saved balls.
- **The browser runs** (Playwright on Chrome with the real GPU, at 1536 × 725 and 125% scaling) aren't in the repo. They cover the look on real and synthetic wallpapers, the snowman dressing himself, a snowball breaking at the screen's edge, the Control Center module by keyboard, the Light appearance, performance, and 40 on/off cycles for leaks.
