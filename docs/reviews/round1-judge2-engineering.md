# Round 1, Judge 2: engineering and performance

Environment: Intel Iris Plus (i5-1035G7), 8 GB, headless Chrome on D3D11, production export at localhost:4311, 1440x810, dpr 1. Nothing else was tested (no phone, no Firefox/Safari, no real high-dpr GPU load).
**Measurement caveat:** the machine was shared with other agents. CPU was at 78-100% whenever sampled, so absolute times are pessimistic and vary between runs. rAF is capped at the display rate, so about 16.7 ms is a floor, not the cost of a frame.

| Category | Score |
|---|---|
| Component architecture | 8 |
| Rendering efficiency | 6 |
| Instancing and resource management | 8.5 |
| Responsive behaviour (engineering only) | 8 |
| Runtime errors and console | 6 |
| Loading and fallback | 5.5 |
| Maintainability | 6 |
| Booking correctness | 6.5 |

## Rendering efficiency: 6
Frame times in ms, median / p95 / worst. Verified by rendering.

| View | Low | Medium, best run | High |
|---|---|---|---|
| Overview, 4 s | 16.8 / 19.9 / 30 | 19.1 / 22.2 / 26 | 30.7 / 53.9 / 151 |
| **First flight to section 205** | 16.8 / 21.0 / **818** | 18.9 / 23.4 / **820** | 29.3 / 39.5 / **915** |
| Section 205, 4 s | 17.3 / 20.7 / 50 | 19.6 / 37.6 / 59 | 30.7 / 36.4 / 65 |
| Flight to seat | 17.0 / 20.8 / 48 | 21.6 / 46.9 / 102 | 30.8 / 37.7 / 55 |
| Seat, 4 s | 18.4 / 22.5 / 34 | 24.9 / 36.5 / 59 | 34.8 / 37.7 / 42 |
| Seat to overview flight | 16.8 / 20.7 / 74 | not run in best run | 30.2 / 35.0 / 40 |

Two other medium runs, one overlapping my own type check, were much slower: overview median 26.5 and 44.0, section 48.4 and 45.2, seat 35.6 and 37.7. One earlier high run had medians of 30-71. These are contention, but show how little headroom there is.
Load at rest: 59-131 draw calls, 0.37-1.41 M triangles, inside the project's budget (250 calls, 1.5 M).

1. **MAJOR, verified by rendering: the first dive freezes for 0.8-0.9 s** (1.2-2.0 s in the busier runs). It happened in all seven runs, at every quality; a second flight to the same section peaked at 42 ms. This is the reference's signature moment. Timing the GL calls shows two blocking `getProgramInfoLog` calls of 414 and 311 ms: shaders linking on first use. Four programs appear at that moment. The roof and the roof-lamp groups start `visible={false}`, so they are the likely source (inferred from code). `atmosphere/index.tsx` already avoids this with WARM_FRAMES.
   Change: compile them before `ready`, with `gl.compileAsync` or the same warm frames, in `scene/structure/roof.tsx`, `scene/emissive/Floodlights.tsx`; gate `ready` in `scene/camera/index.tsx`.
2. **MINOR, verified by rendering:** the scene renders continuously at rest. Verified in code: this also applies under reduced motion and behind the open checkout, where nothing moves. Change: demand rendering or a lower idle rate in `ui/Stage.tsx`.

**Auto quality: sound.** With 45 ms of artificial work per frame it stepped medium to low once at 8.7 s, and stayed low for 9 s after the load went. It cannot oscillate by design. It did not step in 25 s of normal running. Its 28 fps floor is lenient, so a steady 30 fps is accepted. Verified by rendering.

## Instancing and resources: 8.5
- Three rounds of six sections (section, seat, overview): 140 geometries, 40 textures, 34 programs after each round. Flat.
- Four rounds of high, low, medium: 137 / 41 / 32 after each. Flat. JS heap moved between 31 and 64 MB with no trend. No leak found. Verified by rendering.
- Seats are 72 instanced meshes sharing two LOD buffers; the shadow map is drawn on demand. Good work.
1. **MINOR, verified in code:** `getMaterials` keeps the texture size of the first call, so choosing High after start never gets the 512 maps, and starting on Low keeps low maps. `disposeMaterials` is never called. File: `scene/materials/index.ts`.
- Remounting the canvas: **not tested**. No route in the app remounts it. The stall caused by a quality switch was also not reliably captured.

## Loading and fallback: 5.5
- Ready in 5.4 s cold and 1.5 s warm, from localhost on a loaded CPU. First paint 0.95 s cold. Cold long tasks totalled 4.8 s, including **one of 2.8 s and one of 1.2 s**.
- JS: 10 files loaded, 651 KB compressed. The largest chunk is 1,398 KB raw, 464 KB gzip.
- No WebGL (getContext stubbed): flat plan and notice appear. Blocked localStorage: app runs and booking holds for the session. Lost context: notice appears; if it is never restored, the plan appears within 6.2 s. All verified by rendering.
1. **MAJOR, verified by rendering: bad stored data kills the whole app.** With `arden-park-booked-v1` set to `[1,2]`, the page shows only "This page couldn't load", and Reload cannot fix it (`a.split is not a function`). `loadBooked` checks that the JSON parses, not that entries are strings. Change: filter to valid seat keys in `lib/store.ts`; make `useFreeCounts` in `ui/lib.ts` tolerant.
2. **MAJOR, verified by rendering: 2.8 s main-thread block at start.** Structure, 47,566 seat matrices, city and textures are built synchronously. Change: split the build across frames or use a worker (`scene/instancing/chunks.ts`, `cityLayout.ts`, `structure/build.ts`, `materials/maps.ts`). I did not profile which one dominates.
3. **MINOR, verified by rendering: a restored context comes back darker.** Mean luma fell from 81.9 to 78.1 in section view and 71.5 to 69.9 in overview. Likely cause, from code: the generated environment map is a render target, and its effect depends only on `[gl, scene]`, so it is not rebuilt. Change: rebuild it and set `shadow.needsUpdate` on `webglcontextrestored` in `scene/lighting/index.tsx`.
4. **MINOR, verified in code:** once on the flat plan after a failure there is no "try 3D again" control. File: `ui/Experience.tsx`.

## Booking correctness: 6.5
Verified by running the real modules and the real interface:
- The "from" price equals the cheapest unsold demo seat in all 72 sections. Section 205 reads $219 in the list, HUD, seat map, checkout and ticket. All prices come from one function.
- Eight picks leave six seats. The interface says that another pick replaces the first.
- Booking six seats persisted across reload; section 205 went from 131 to 125 free.
1. **MAJOR, verified by rendering: two tabs corrupt bookings.** Both tabs could book row 7 seat 1 of section 205 and both got tickets. When tab B booked a different seat, tab A's booking was erased from storage. `book()` writes its own in-memory set and never rereads. Change: reread and merge, reject seats already taken, and listen for `storage` events, in `lib/store.ts` and `ui/Checkout.tsx`.
2. **MINOR, verified by rendering:** the button total omits the 8% fee: $1,314 on the HUD, $1,419 at checkout. Change: show the full total or "+ fee" in `ui/Hud.tsx`.
3. **MINOR, verified in code:** `sectionInfo().from` is cached and ignores local bookings, so it can go stale once the cheapest seats are booked. File: `lib/booking.ts`.

## Responsive behaviour: 8
Resizing live through 1600x900, 500x900, 844x390 and 1440x810 updated canvas and camera aspect correctly, with no horizontal overflow and no texture growth. Resizing twice during a flight still landed correctly. At dpr 2 and 3 on Low the buffer stayed at 1x as configured. Medium and High at high dpr: not tested. Verified by rendering.

## Runtime errors and console: 6
- No errors in normal use. The score reflects the storage crash above.
- MINOR: `THREE.Clock` deprecation warning on every 3D load; it does not come from this project's own source.
- MINOR: shader warning X3595 on High only, so probably from the AO pass (`scene/post/index.tsx`). Verified by rendering.

## Architecture: 8
One geometry contract, one uniform writer, no per-frame React state, lazy 3D bundle, clean folders. The camera's 150-line `useFrame` mixes state machine, input, uniforms, blur and label; split it (`scene/camera/index.tsx`, MINOR). Verified in code.

## Maintainability: 6
`tsc --noEmit` passes. Comments explain reasons well. Verified in code:
1. **MAJOR: no automated tests**, and no `test` script. `scripts/check-spec.ts` is not wired to anything. The storage and two-tab bugs are what a small store test would catch. File: `package.json`, new tests for `lib/`.
2. **MINOR: shaders are patched by string replacement** in five files (`seatMaterial.ts`, `materials/index.ts`, `Pitch.tsx`, `roof.tsx`, `post/effects.ts`). If a library update changes the text, the patch silently does nothing. Add one helper that throws when the target is missing.
3. MINOR dead code: `capacity`, `rowLabel`, `disposeMaterials`, the `seeView` argument; the `samples` (always 0) and `bloom` (always true) quality flags.
4. MINOR duplication: the dither formula appears in four files, `DRAG_PX` in two.

## Method note
My first script run wrote three scratch files (`logic.mjs`, `lib.mjs`, `perf.mjs`) into the project root by mistake. I moved them out; no project file was changed.
