# Shaheen Stadium: project brief (first named Arden Park)

## Goal
A stadium **ticket-booking experience that looks and moves like the reference video**, with real-time geometry instead of flat renders.
User direction (2026-12-25): "similar to the reference video, not similar to my project". The old bronze-oval look and AI renders are dropped.
Only the Arden Park name, fixture, section scheme and booking > demo checkout > ticket flow carry over.
There are no marketing sections and no scroll story: the app opens on the stadium. Football, as in the reference (the parent folder's name says cricket).
No real location was supplied, so none is claimed. The setting is an unnamed night city.

## Reference (docs/reference-frames.jpg; phone recording of a laptop, 16.2 s, 720x1280)
1. **Overview 0-4 s.** High three-quarter view, about 45-50 deg down, long lens. Rounded-rectangle open bowl fills the middle 55% of the frame. Long axis runs upper-left to lower-right.
   Dark thin rim. Two teal tiers split by a dark charcoal club band with thin amber lines. Pale rose aisles radiate. White wordmark laid in the far upper seats. Acid-green pitch, crisp mow stripes.
   Facade: dark vertical fins with three warm-white horizontal light bands. Plaza: dusty violet-rose with soft salmon light pools and tiny lamp points. Dark ring road with dashed lanes.
   Beyond: near-black city made of thousands of tiny cool-white and violet lit blocks on a street grid.
   Hover lights a section mint-white and floats a big condensed number with two small lines above it.
2. **Dive 4-5 s.** Seats desaturate, chosen block glows, camera rolls and pushes in with motion blur, about 1.6 s.
3. **Section 5-6.5 s.** Straight-on view from above the pitch toward the block. Free seats glow mint, sold ones go dark. Amber ribbon text on the upper fascia, white ribbon text on black on the club fascia, warm amber lounge glazing between. Teal rows curve below; rose steps; lit stairway openings.
4. **Seat 7-12 s.** Swoops into the seat. The cursor looks left and right. Charcoal club seats with armrests curve away in the foreground. Roof underside with rows of small lights; one floodlight bank blooms hard. Haze lifts the far stand toward pink-grey.
5. **Return 13-16 s.** Reverse of the path, then the overview again.
UI: tiny. Brand top left, fixture top right in two lines, back link + huge condensed number + two lines bottom left, hint and chartreuse button bottom right. Dark gradients at top and bottom, no panels.
Why it looks expensive: one palette (teal, rose, amber, acid green on violet-black), warm bounce light, dense small repetition at true scale, light haze, restrained text.
Weaknesses to improve on: floodlight blowout, no visible keyboard path, low text contrast.

## Architecture
- Next.js static export, one route, one canvas. `src/lib/stadium/spec.ts` is the geometry contract; `src/scene/shared.ts` holds palette, shared uniforms, quality table; `src/lib/store.ts` holds UI state; `src/lib/booking.ts` holds demo inventory.
- Colour: sRGB hex through THREE.Color, linear working space, one tone map in the post chain.
- UVs are in metres. Per-frame work uses refs and uniforms, never React state.

## Ownership
| # | Specialist | Folder | Exports |
|---|---|---|---|
| 1 | Stadium modelling | scene/structure | StadiumStructure, Roof |
| 2 | Materials | scene/materials | getMaterials |
| 3 | Instancing | scene/instancing | SeatField, City, Lamps |
| 4 | Lighting | scene/lighting | Lighting |
| 5 | Shaders | scene/shaders | Pitch, Ground, SkyDome |
| 6 | Emissive | scene/emissive | Ribbons, Floodlights, FacadeLights |
| 7 | Atmosphere | scene/atmosphere | Atmosphere |
| 8 | Post | scene/post | Post |
| 9 | Interface, camera, integration | app, ui, scene/camera, scene/Scene.tsx | CameraRig, Scene |
Shared files (spec.ts, shared.ts, store.ts, booking.ts, package.json, this file) belong to the coordinator.

## Decisions
- three 0.187.0, because postprocessing 6.39.6 requires three < 0.188. TypeScript 5.9 for Next 16 compatibility.
- The roof is hidden from above and shown inside the bowl, as in the reference.
- Demo inventory and checkout only: no payment, no backend, bookings stay in this browser.


## Matching the video (round 2)
The phone footage was straightened (homography on the laptop screen, camera shake tracked per frame), denoised and compared with our renders at the same size: mean colour, luminance percentiles, saturation, framing.
Main finding: layout already matched, light did not. The floodlights were glowing decoration and the bowl was lit evenly from far away.
- Four real lights stand in the floodlight gantries (`lighting/banks.ts`). Seat sheen, pitch glare and dark foregrounds come from them.
- Turf has a wet, streaked highlight in the bowl only. Seats vary one by one. Past 200 m, seats shade as one slope and treads take the seat colour, which removes moire.
- Car parks with instanced cars replace the city blocks. Stairways are dark with a light strip. The section camera is steeper.
- Limits: the video is a phone filming a laptop, so part of its glow, softness and colour comes from that camera. Exact values cannot be recovered.

## Issues found and fixed after the round 1 reviews
| Issue | Fix |
|---|---|
| First flight froze 0.4 to 2 s | Hidden parts are drawn at zero strength behind the loader |
| Start-up blocked while shaders compiled | `ui/Warmup.tsx` compiles them in the background before the first frame |
| Damaged saved bookings crashed the page | `parseBooked` keeps only real seats |
| Two tabs could book one seat | `book()` re-reads storage and reports the clash |
| Easing could pass 1 and throw | clamped, tested |
| Picture darker after a lost WebGL context | environment and shadow map are redrawn |
| Seat map rows drifted sideways | all rows share the widest row's width |
| Phone tickets opened at the bottom; focus lost after dialogs; Escape left the section | `Modal.tsx`, `Hud.tsx` |
| Buttons moved as the pointer left a seat, so clicks missed | hint has a steady width |
| No automated tests | `npm test` |

## Assets
No downloaded models, textures or images. Geometry and textures are generated in code. Fonts: Sofia Sans Extra Condensed and Hanken Grotesk (Google Fonts, SIL Open Font License), downloaded at build time by `next/font` and served with the site. The seat lettering uses an installed condensed font such as Impact, so its shape varies by system. Venue, teams and prices are fictional.

## Second review (docs/reviews/round2-*) and what was done
Scores, round 1 > round 2, given before the fixes below. They have not been rescored.
- Visual: geometry 7.5 > 7.5, materials 5.5 > 6.5, lighting 5 > 6, camera 7.5 > 7, likeness to the video 6.5 > 7, identity 6 > 6
- Engineering: architecture 8 > 8, rendering 6 > 7, resources 8.5 > 8.5, responsive 8 (not retested), errors 6 > 8, loading 5.5 > 6.5, maintainability 6 > 7.5, booking 6.5 > 8.5
- Use: navigation 7 > 7.5, typography 6.5 > 6.5, clarity 6 > 5.5, animation 7 > 8, accessibility 6 > 8, mobile 5.5 > 7, coherence 8 > 7

| Finding | Fix |
|---|---|
| Critical: floodlight glow hid seats in upper sections | glow steps back while seats are chosen and near a bank (`Floodlights.tsx`) |
| Flight to the seat slid sideways | pushes in over the glowing chairs, turns late (`poses.ts`) |
| Pitch glare in patches, near stand clipped, faceted club chairs | `Pitch.tsx`, `lighting/constants.ts`, `seatGeometry.ts` |
| First switch to High froze 2.3 s | next quality compiles while the last picture stays; about 0.5 s (`Warmup.tsx`, `passMaterials.ts`) |
| Yellow button changed section under the pointer | bar changes only after the pointer rests |
| Picks cleared silently; totals without fee | announced and shown; totals include the fee |
| Phone back link on seats, map overlap, landscape hint missing | bar has its own backing, map ends at the bar |
| Drawing continued behind dialogs | drawn on request there |

## Limits and unverified
- Checked only in headless Chrome on one laptop (i5-1035G7, Iris Plus, battery power). No real phone, other browser, screen reader or mains-power timing.
- Medium runs at about 20 to 30 fps on battery. Start-up takes 5 to 9 s and still has one block of about 2 s while geometry and textures are made.
- Not done: no way back to 3D from the flat plan, High chosen later keeps medium textures, "from" price ignores this browser's bookings, the seat map covers part of the open block at 1440 px.
- `scripts/behaviour.mjs` and `scripts/switch.mjs` repeat the checks for these fixes.

## Round 3: the user's own review (2026-12-25)
The user asked for realism over likeness to the video on three points. These now take precedence over the reference.
- **Seat view:** no glare on the pitch (pixels above 250 on the grass: 1 to 5% before, 0 after), dry turf with blade grain, separate lamps with a small glow, clear air, neutral night sky.
- **Middle tier is Business Class:** 6 rows, 0.8 m per seat, 1.16 m deep, cognac leather armchairs, carpet with step light. 3,522 seats there, 45,728 in all. Bookings saved earlier in that tier may point to another seat or be dropped.
- **Outside:** `scene/exterior/` (finned facade, lit rooms, entrances, roof edge, people, traffic), stone paving, lawns, asphalt, car parks, trees. The pink plaza is gone. All 72 sections stay visible; nine near-side business sections are hidden behind the upper tier until the view is turned.
- Medium overview: 146 draw calls, 1.22 M triangles, 33 ms median on the test laptop.
- Still not photoreal: simple trees and cars, no cast shadows on the plaza, slight shimmer on fins and moire at the lettering.

## Round 4: Pakistani identity, live match, blue seats, exterior (2026-12-25)
- **Identity:** Shaheen Stadium, Lahore; Lahore Falcons v Karachi Mariners (fictional clubs), National Cup, prices in rupees. All in `FIXTURE` in `src/lib/booking.ts`. The folder name and the storage key keep the first name, so saved bookings still load.
- **Match:** `src/scene/match/`: 22 players, three officials and a ball from a fixed-step simulation, 3 draw calls, about 0.25 ms of CPU a frame. No goals by design. `tests/match.test.ts` checks it. Reduced motion shows a still.
- **Blue seats:** new moulded shell with three detail levels, seat and row numbers, handrails; PAKISTAN in white seats on the East Stand.
- **Exterior:** arcaded facade, four gateways, domed towers, metal canopy, flags, gardens, left-hand traffic, city blocks and a mosque; clear evening light, much lighter vignette and text shading.
- **Speed (Medium, production, 1440x810):** the first combined build missed 30 fps in the overview (50 ms). Half-size bloom on Medium and a light business chair for the sky view brought it back to 33 ms, 1.09 M triangles, 164 calls. `scripts/ablate.mjs` measures the cost of each part.
- **Limits:** still CG up close (trees, houses, faces); fine flicker on parked cars; players are enlarged 1.75x in the overview; the match pauses behind the checkout and the list. Not tested on a real phone.

## Round 5: futuristic exterior, one colour scheme, readable boards (2026-12-26)
The user rejected the heritage look of round 4 and confirmed football. These decisions replace the exterior and colours of earlier rounds.
- **Colour:** deep green stands, ivory business class, graphite structure, white shell, mint `#4ff0a8` as the only accent (boards, free seats, buttons). Gold marks picked seats only.
- **Exterior:** 144 white satin metal ribbons over dark glass, four glass entrances, light lines, cast shadows, true dimensions. All city blocks, the mosque, domes and gardens are gone; only a plaza, a ring road and a tree belt remain.
- **Boards:** both ribbons fill their fascia (1.9 m, were 0.75 m) in a wide face; a third runs round the pitch wall in place of the free-standing boards. Four 34 m screens show the score, clock, sponsors and flag. 24 national flags stand behind the top rows. All in `src/scene/emissive/boards.ts`, `Ribbons.tsx`, `Screens.tsx`.
- **Sponsors are made up.** Edit `SPONSORS` in `boards.ts` to use real ones, with their permission.
- **Load:** overview 0.94 M triangles, 131 calls (was 1.09 M, 164). Seat views 11 to 28% lighter: only the rows round the viewer are drawn in full.
- **Limits:** trees look simple at eye level, people outside are simple figures, slight fine flicker in motion. Frame times were measured on a busy laptop. Not tested on a real phone.

## Round 6: The Summit, light worked out ahead of time, video screens (2026-12-26)
The user found round 5 toy-like and the opening slow, saw three separate designs first (`../design-options/`), and chose option B, The Summit. These decisions replace the exterior, colours and boards of round 5.
- **Exterior:** `scene/exterior/baked.ts`, `Shell.tsx`, `Grounds.tsx`. A faceted skin of champagne metal under glass in a white steel frame, stone plaza, planted terraces, pines, boulders and a ring road. All light outside was computed once in Blender and is shown as pictures, so real shadows and bounced light cost almost nothing per frame. Only people, cars and flags are lit live (`light.ts`, same sun).
- **To change the exterior:** edit `../design-options/stadium.py`, run `bake-all.sh` there (about an hour on this laptop), then `python pack.py`. It writes `src/scene/exterior/baked/`.
- **Plants** are pictures of full models from 8 sides and 3 heights, blended while the camera travels.
- **Colour:** the blue stands of round 4 are back, with cognac business class and lime for actions. The palette is in `scene/shared.ts` and `globals.css`.
- **Screens:** moving pictures (a ball, the flag, the stadium from the air) with a live score strip, clock and sponsor, 26 m wide, in `Screens.tsx`. The clips are frame sheets, so nothing is decoded while the camera moves. The two end screens also show from above.
- **Branding:** falcon mark, Barlow Condensed, seven made-up partners. Artwork comes from `../design-options/brand/app-art.mjs`.
- **Light in the bowl** has two directions, sun from above and lamps from the seats, each with its own shadow map drawn once behind the loader (`lighting/index.tsx`).
- **Opening:** the curtain opens only when frames come steadily, and nothing first-time happens during the move. `scripts/opening.mjs [--why]` measures every frame of it and names what runs in the longest.
- **Measured** (production, Medium, 1440x810, same laptop): opening 17 ms a frame when the laptop is cool, 33 ms when it is warm, longest single frame 133 to 167 ms; seat views 50 ms warm. Curtain opens after 7.5 to 12 s, with a stop of about 2 s behind it. At rest from above: 0.80 M triangles, 131 calls.
- **Checks passed:** types, 12 unit tests, `behaviour.mjs`, and `journey.mjs` with mouse, touch and landscape.
- **Limits:** real-time app is close to the approved renders, not identical. Not tested on a real phone. The updated artifact was not opened after signing in.

## Live site and going back (26 December 2026)
- Live at https://booking.abdulhannan.site (Hostinger, static). It replaced the old "Arden Park tickets" page; no copy of the old page was taken from the server, at the owner's request.
- To update: `npx next build`, zip the contents of `out/` with `index.html` at the root, upload as `site.zip` to the site's folder, deploy the archive, clear the cache. The target is in `.hostinger/site.json`. The deploy removes files that are not in the archive.
- Back: a Back button on every step after the first, Esc, and the browser's or phone's own back (`src/ui/useBackSteps.ts`) all go one step back. History entries must keep Next.js's own state, or it reloads the page.
- `node scripts/back.mjs mouse|touch [url]` tests all of them. Run the 3D tests one at a time; two at once run out of time.
