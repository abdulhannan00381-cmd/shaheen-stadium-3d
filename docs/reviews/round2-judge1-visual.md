# Round 2, Judge 1: visual realism and reference fidelity

Environment: same Intel Iris Plus i5-1035G7 laptop, headless Chrome on D3D11, 1440x810, http://localhost:4311/. Evidence: `shots/judge1-r2/`. No other judge's report was read. Four completed browser runs; two more gave up waiting for the lock.

Seen: overview, section 207, seat 207 row 5 seat 9 looking ahead, left and right (Auto and High); hover 308, seat 312 ahead and right, sections 308 and 203 (Medium); stepped flights overview > 207 > seat > 207 > overview (Medium).
Not seen: lower-tier section and seat, 312 looking left, mobile, chosen Low, natural-speed motion, shimmer while moving.
Auto had dropped quality by the time of the 207 seat views (fewer shader programs and textures in the log), so those three Auto shots probably show Low.

Labels: [R] verified by rendering, [C] verified in code, [N] not tested.

## Scores
| Category | Round 1 | Round 2 | Why |
|---|---|---|---|
| Geometry and proportions | 7.5 | 7.5 | Chair arms are better; chair shells are still faceted |
| Materials and surface detail | 5.5 | 6.5 | Charcoal chairs, richer seats; the turf now looks misty |
| Lighting and shadows | 5 | 6 | Much closer from a seat, but upper sections can white out |
| Camera choreography | 7.5 | 7 | Not worse. The clean video frames show a push-in this build does not have |
| Reference fidelity | 6.5 | 7 | Overview and section are close; seat and seat flight are not |
| Original identity | 6 | 6 | Unchanged |

`compare.py` tone numbers are now close: mean RGB is within about 3 for section 207 and seat 207, and within 12 for the overview. The remaining gaps are in shape, light placement and motion. Seat looking left is too bright: median 125 against 104.

## Round 1 defects
| Defect | Status | Evidence |
|---|---|---|
| L1 hard haze edge | Partly fixed [R] | The strong line is gone. A faint vertical step remains in seat 312 at x about 335 (`crops-2.png`, top left). The per-facet fade is still in the shader [C]. |
| G1 slab club chairs | Partly fixed [R] | Arms are thinner and dark. Headrests are still 5 or 6 flat facets with a thick slab side. |
| M1 club colour and material | Mostly fixed [R] | Charcoal with stitched panels. Lit faces are cold grey; the video's are warm rose-grey. |
| L3 flat foreground | Fixed [R] | Dark gaps and light edges now read well. |
| M2 overview moire | Partly fixed [R] | Weaker, but chevrons remain in the far corner and stripes in the near-right corner, also at High (`crops-1.png`). |
| M3 white speckle | Partly fixed [R] | Far stands are clean. Bright sawtooth dashes remain on lower rows beside 207 and on club rows in Auto. |
| F1 sparse city | Fixed [R] | The car parks match the video's idea well. Blocks are a little too saturated blue. |
| L2 weak floodlights | Partly fixed [R] | Now a strong bloom, but the lamp panels are dimmer than the glow under them. |
| C1 flight error | Fixed [R, C] | All four stepped flights finished without an error; `ease()` is clamped. |
| F2 uniform seat teal | Partly fixed [R] | There is variation now, but as white hot spots, not a smooth shift. |
| C2 dive swings | Not fixed [R] | From 207 the bowl turns through well over a right angle and the block is out of view mid-dive. |
| L4 parapet rail highlight | Not fixed [R] | Still a white strip below seat 207. |
| L5 halo over upper sections | Worse, now critical [R] | See item 1 below. |
| G2 arm seam | Partly fixed [R] | Still visible as dashes at High. |
| G3 canopies, G4 lamp posts, M4 dotted goal, I2 facade sign | Not fixed [R] | Canopies are still trays, posts still break up, the goal frame is still dotted, the sign is still unreadable. |
| F3 verge and trees | Fixed [R] | Now dark and quiet. |
| I1 wordmark cut by aisles | Partly fixed [R] | Smaller and clearer in the overview; aisles still cross letters. |

## Biggest remaining differences, in order
Values are starting points from reading the code. I did not test them.

1. **Critical [R]. Section 308 is whited out.** `k-section-308.png`: the glow covers the upper half, and free and sold seats cannot be told apart in the top rows. Five overlapping additive halos per corner, each 34 x 19 m, sit close to this camera. In `src/scene/emissive/Floodlights.tsx` pass the view level to the halo and multiply by about 0.1 in section view, and fade it when the camera is nearer than about 60 m. Section 312 and the other corners need the same check.
2. **Major [R]. The seat flight is a different move.** In the video the camera pushes straight into the glowing block until the chairs fill the frame, passes close over mint chairs, then turns to the pitch (`refdive.jpg`, rows 5 and 6). Ours slides sideways along the fascia and the block leaves the frame by the middle. In `flightPath()` in `src/scene/camera/poses.ts` add a point about 4 m in front of and 1.5 m above the seat; in `flightTiming()` start the turn at about 0.6, not 0.3; in `src/scene/camera/index.tsx` hold `focus` at 1 until about 80% of the flight so the chairs stay mint.
3. **Major [R]. Club chairs.** The video has smooth rounded shells with a thin dark piping line and a slim T-shaped arm (`ref-chairs.png`). In `nearClub()` in `src/scene/instancing/seatGeometry.ts` use 12 segments across the back instead of 6, a rounded top corner of about 6 cm, a side about 5 cm thick, a dark edge strip about 1 cm wide, and a post about 5 cm deep instead of 12. Warm the lit face slightly in the club map in `src/scene/materials/maps.ts`.
4. **Major [R]. Pitch glare looks like fog.** The video has one hot white pool in the middle with crisp stripes around it. Ours has several streaky pale patches, some by the touchline and goal, that wash out the stripes. In `src/scene/shaders/Pitch.tsx` lower `specularColor` from 4.2 to about 2, reduce the `apWet` noise range from 1.3 to about 0.4, and fade the wet term with distance from the centre spot.
5. **Major [R]. Floodlight core.** In the video the lamps themselves are the white core. Here the panels are grey-blue and the brightest band sits below them, partly because the dark top gradient covers them. Raise lamp power from 16 to about 30 and centre the glow on the panels in `Floodlights.tsx`; lighten the top gradient in seat view in `src/app/globals.css`.
6. **Major [R]. Overview near-side seats clip to white** over two or three upper sections, with a striped patch in the near-right corner. The video is an even pale grey-teal there. In `src/scene/lighting/constants.ts` lower `banks.outside` from 1.7 to about 1.2, and raise far-seat roughness in `src/scene/materials/index.ts`.
7. **Major [R]. The dive loses its target.** The video moves almost straight in with a modest roll. In `flightPath()` cut the two-point spiral to a single point for corners on the camera's side, and aim at the block from about 30% of the flight.
8. **Minor [R]. Facade.** The video has dark fins, three crisp white bands and broad warm panels at the corner (`ref-facade.png`). Ours is an even brown glow. Darken the fins in `src/scene/structure/facade.ts` and narrow the glow in `src/scene/emissive/FacadeLights.tsx`.
9. **Minor [R]. Section view.** The video block is wider, about 43% of the frame against our 36%, and the top of its picture fades to near black where ours is hazy. In `sectionPose()` change 0.36 to about 0.43. Section haze is already down to 0.22 [C], so the leftover veil probably comes from the halos; recheck it after item 1.
10. **Minor [R]. Seat framing.** The video's straight-ahead view shows only a dark parapet below the pitch. Ours shows two rows of chairs. This depends on the row, so I would not move the seat; raising the starting pitch by 2 to 3 degrees in `seatViewPose()` would help.
