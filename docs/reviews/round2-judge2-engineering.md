# Round 2, Judge 2: engineering and performance

**Conditions.** Intel Iris Plus (i5-1035G7), 8 GB, headless Chrome on D3D11, production export at localhost:4311, 1440x810, dpr 1. Six browser runs.
**Power: on battery for every run** (BatteryStatus 1, charge 27% falling to 17%, Balanced scheme). CPU sampled just before the runs: 85, 92, 61, 97, 32, 25%. I did not record the power state in round 1, so absolute times are **not comparable** between rounds. The round 2 scene is also heavier (medium overview 895 k triangles, was 782 k). rAF is capped at the display rate (about 16.7 ms).

| Category | Round 1 | Round 2 |
|---|---|---|
| Component architecture | 8 | 8 |
| Rendering efficiency | 6 | 7 |
| Instancing and resource management | 8.5 | 8.5 |
| Responsive behaviour (carried over, not retested) | 8 | 8 |
| Runtime errors and console | 6 | 8 |
| Loading and fallback | 5.5 | 6.5 |
| Maintainability | 6 | 7.5 |
| Booking correctness | 6.5 | 8.5 |

## Round 1 defects
| Defect | Status | How verified |
|---|---|---|
| First dive freezes 0.8-0.9 s | **Fixed** | Rendering. Worst frame of the first dive is now 42 ms low, 43 ms medium, 62 ms high, against medians of 33, 37, 41. No program is added during the dive. |
| Bad saved data crashes the app | **Fixed** | Rendering: `[1,2,"205:6:0"]` loads and keeps only the real seat. Tests cover ten damaged forms. |
| Two tabs corrupt bookings | **Fixed** | Rendering: with both checkouts open, B got "just booked in another tab", Cancel dropped only the lost seat, and B then booked its other seat. Both bookings survived, and A's map updated live. |
| Long block at start | **Not fixed** | Rendering, see defect 1. |
| No automated tests | **Fixed** | Ran `npm test`: 7 of 7 pass. |
| Darker after context restore | **Fixed** | Rendering: before and after screenshots are pixel-identical in section view; mean luma equal in overview. |
| Button total omits the fee | **Partly fixed** | Code: the identity line says "plus 8% fee", but buttons and the screen-reader total still show the pre-fee sum. |
| Shaders patched by string replacement | **Mostly fixed** | Code: a test checks four files against the installed three. The two patches of the postprocessing library in `post/effects.ts` are not covered. |
| Continuous rendering at rest | **Not fixed** | Code: `frameloop` is `always` once compiled, including under reduced motion and behind checkout. It matters more on battery. |
| Texture size fixed by the first quality | **Not fixed** | Code: `getMaterials` cache unchanged. |
| "From" price ignores local bookings | **Not fixed** | Code. |
| No way back to 3D from the flat plan | **Not fixed** | Code. |
| Dead code, duplicated constants | **Not fixed** | Code: `capacity`, `rowLabel`, `disposeMaterials`, the `seeView` argument, `samples`, `bloom`, two `DRAG_PX`, the dither formula in four files. |
| Camera `useFrame` does too much | **Not fixed** | Code. |

## Frame times on battery, median / p95 / worst (ms)
| View | Low | Medium | High |
|---|---|---|---|
| Overview, 3.5 s | 29.8 / 33.9 / 40 | 38.2 / 42.8 / 61 | 40.6 / 61.7 / 64 |
| First flight to 205 | 32.9 / 40.4 / 42 | 37.4 / 41.8 / 43 | 41.1 / 60.6 / 62 |
| Section, 3 s | 31.4 / 35.8 / 38 | 34.2 / 39.0 / 42 | 41.1 / 47.5 / 60 |
| Flight to seat | 31.0 / 34.5 / 40 | 35.8 / 41.0 / 42 | 41.6 / 57.3 / 62 |
| Seat, 3 s | 33.3 / 37.9 / 41 | 37.2 / 41.6 / 55 | 46.4 / 67.5 / 72 |
| Flight to overview | 31.1 / 36.7 / 44 | 34.5 / 40.6 / 44 | 41.4 / 56.8 / 60 |

Pacing is now even. Medium sits near 26-29 fps, right at the auto-quality floor of 28, so Auto may drop to Low on battery; not tested. Low is only about 20% faster than medium here, so it gives little relief.

## Open defects, in priority order
1. **MAJOR, verified by rendering: start-up still blocks the page.** Cold ready: 8.3 s low, 8.4 s medium, 12.0 s high. One long task of 3.1-3.3 s remains in every run: the synchronous scene build. A second follows the background compile: 0.8 s low, 1.2 s medium, **3.5 s high**. The compile step covers scene materials only, so post-processing (AO above all) is the likely cause of the second. Change: split the build over frames or a worker (`instancing/chunks.ts`, `cityLayout.ts`, `structure/build.ts`, `materials/maps.ts`), and warm the post chain (`ui/Warmup.tsx`, `post/index.tsx`).
2. **MAJOR, verified by rendering: yes, switching to High freezes.** The first switch froze for **2.3 s**; a repeat froze 0.63 s. Other switches froze 0.36-0.45 s. Round 1's sampling could miss the first frame of a switch, so this is newly measured, not a proven regression. The compile step runs only once, at mount. Change: compile the new quality before swapping it in, and show that it is working (`ui/Stage.tsx`, `ui/Warmup.tsx`, `post/index.tsx`).
3. **MINOR, verified in code:** idle rendering drains the battery. `ui/Stage.tsx`
4. **MINOR, verified in code:** the button total omits the fee. `ui/Hud.tsx`
5. **MINOR, verified in code:** High chosen later never gets its 512 textures. `scene/materials/index.ts`
6. **MINOR, verified in code:** no "try 3D again" control. `ui/Experience.tsx`
7. **MINOR, verified in code:** untested library patches in `post/effects.ts`; dead code as listed.
8. **MINOR, verified by rendering:** one new warning on context restore, `INVALID_OPERATION: delete: object does not belong to this context`. No visible effect. The Clock warning and High's X3595 warning remain.

## Regression checks
- **Context loss:** notice shown, restore exact, flat plan if it never returns. Losing the context during start-up and restoring it 1.5 s later still reached ready. Verified by rendering.
- **Resources:** 142 geometries, 41 textures, 36 programs after each of two rounds of six sections; 139 / 42 / 34 after each of three quality rounds. No GPU leak. JS heap read 57, 67, 78 MB over the quality rounds. Without a forced collection that proves nothing, but it should be watched.
- **Draw calls:** 66-133, up to 1.61 M triangles (High, seat). Within the medium budget on medium (1.22 M).
- **Bundle:** largest chunk 1,400 KB raw, 464 KB gzip, unchanged.
- **Not tested this round:** type check, resize, high dpr, canvas remount, auto quality, other browsers or devices, mains power.
