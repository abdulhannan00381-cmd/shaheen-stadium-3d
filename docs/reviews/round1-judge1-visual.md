# Round 1, Judge 1: visual realism and reference fidelity

Environment: Intel Iris Plus i5-1035G7 laptop, headless Chrome on D3D11, 1440x810, http://localhost:4311/. Nothing else was tested.
Seen: overview; hover 308; club sections 203, 205 (side) and 208 (corner); lower 110; upper 308, 312; seat views 203, 205, 208, 110, 312, with the mouse moved left and right; high quality for overview, section 205 and seat 205; stepped flights overview > section 203 > seat > section > overview at 7 frames of 1/30 s per capture.
Not seen: seat 303 and seat 110 looking right (captures timed out), seat 203 looking left (file overwritten by a later step), seat 208 looking right (captured, not reviewed), the last frame of the return flight, mobile, low quality.
Evidence is in `shots/judge1/`. Labels: [R] verified by rendering, [C] verified in code, [N] not tested.

## Scores
| Category | Score |
|---|---|
| Geometry and proportions | 7.5 |
| Materials and surface detail | 5.5 |
| Lighting and shadows | 5 |
| Camera choreography | 7.5 |
| Reference fidelity | 6.5 |
| Original identity | 6 |

The scene is real 3D throughout. I found no flat imagery standing in for geometry [R].

## 1. Geometry and proportions: 7.5
Good [R]: bowl, two teal tiers, club band, fascias, stairways, goals and dugouts hold up from 400 m and from a seat. Rows curve correctly at the corners. No large part is clipped or misplaced in the views seen.

- **G1, major [R]. Club chairs read as slabs.** `c-move-0.02-0.5.png`, `move-0.98-0.5.png`: headrests are chopped into 5 or 6 straight facets, backs are thin boards, and the arm is one square beam on a wide block. The reference has a smooth rounded shell, thin dark arms and a slim post. Change `nearClub()` in `src/scene/instancing/seatGeometry.ts`: more segments across the top, a rounded rim, arm about 35 mm thick with a bevel, narrower post.
- **G2, minor [R]. Dark dashed seam along every armrest** (`z-seat.png`). Each chair owns half the arm, x0 = 0.254 to 0.308 at a pitch of 0.62, so a 4 mm gap shows as a dotted line. Same file: make the halves meet at 0.31, or give one chair the whole arm.
- **G3, minor [R]. Entrance canopies look like loose black trays** on the facade in the overview (`z-facade.png`), with no light under them. Change `src/scene/structure/facade.ts`: smaller, lit soffit, visible fixing.
- **G4, minor [R]. Lamp posts break into dots** in the overview, so plaza lamp heads float (`z-city.png`, `z-facade.png`). Change `src/scene/instancing/Lamps.tsx`: hold a minimum pixel width and fade, as the lamp heads already do.

## 2. Materials and surface detail: 5.5
Good [R]: turf stripes, ribbon text and lounge glazing are convincing at section distance.

- **M1, major [R]. Club seats are the wrong material and colour.** They are mauve-brown with a stone-like grain, close to the concrete behind them, and the arms look like dark timber. The reference is charcoal with soft grey sheen and near-black arms. Change `PALETTE.clubSeat` (`#8b7d84`) in `src/scene/shared.ts` (coordinator) and the club seat maps in `src/scene/materials/maps.ts`.
- **M2, major [R]. Moire on the seats in the overview.** `z-moire.png`: concentric false arcs in the far corner sections of all tiers and in the near corner (`z-facade.png`). High quality still shows them (`hq-overview.png`). Movement was not checked for crawl [N]. Change `src/scene/instancing/SeatField.tsx` and `seatMaterial.ts`: beyond about 200 m blend seat and tread colour toward one average.
- **M3, major [R]. White speckle and broken white dashes on distant seats.** `z-spk.png` (left of the wordmark), `z-low.png` (lower tier below 208), and upper rows in `c-section-208.png`. These are sub-pixel key-light highlights on seat edges. High quality does not remove them. Change far-seat roughness and specular in `src/scene/materials/index.ts`, or fade specular with distance in `seatMaterial.ts`.
- **M4, minor [R]. Goal frame and net edges are dotted lines** from club seats (`z-low.png`). Change `src/scene/structure/net.ts` and `pitchside.ts`.

## 3. Lighting and shadows: 5
Good [R]: plaza pools, facade bands and the violet to rose palette are close to the reference.

- **L1, major [R]. Hard vertical edge in the haze.** `z-edge.png` (312 looking right, x about 665), `b-seat-312-12-20.png` (x about 340), `b-move-0.02-0.5.png` (x about 1030), `c-seat-208-3-10.png` (x about 1175). The stand is hazy on one side of a straight line and clear on the other. The curtain's edge-on fade in `src/scene/atmosphere/index.tsx` uses per-facet normals from `dFdx/dFdy`, so it steps from facet to facet [C]. Use the smooth `bowlFrame` normal as a vertex attribute and a wider fade.
- **L2, major [R]. Floodlights are weak.** From 205 and 203 the banks are pale green-grey grids with a soft glow. In the reference one bank is the brightest thing in the picture and lights the pitch and haze around it. The brief calls full blowout a weakness, so aim between the two. Change lamp power and halo in `src/scene/emissive/Floodlights.tsx`, and bloom in `src/scene/post/effects.ts`.
- **L3, major [R]. The foreground is flat.** In every club seat view the chairs, floor and parapet sit in one mid-brown band with little contact shadow. High quality with AO looks almost the same. The reference has near-black gaps between rows and a clear light edge on each chair. Change `inside` values in `src/scene/lighting/constants.ts`: lower the hemisphere (1.5) and the two shadowless fills (2.5 each), and add a rim from the pitch side.
- **L4, minor [R]. Blown highlight strip on the club parapet rail** (`z-dug.png`, `z-low.png`), brighter than the floodlights. Raise the rail's roughness in `src/scene/materials/index.ts`.
- **L5, minor [R]. The floodlight halo washes over seats in upper sections** 308 and 312, so free and sold are harder to tell apart near it. Fade the halo in section view in `Floodlights.tsx`.

## 4. Camera choreography: 7.5
Good [R]: the dive spirals, rolls and blurs, greys the bowl while the target glows, and lands square on the block. The seat move swoops past the fascia and turns into the seat. The return reverses it. I saw no clipping in the captured frames.

- **C1, major [R, C]. The camera code can throw at the end of a flight.** Two stepped runs stopped with "Cannot read properties of undefined (reading 'x')" in `distanceToSquared`. Cause: `ease()` returns up to 1.0000000000000009 when `t` is just under 1, and `getPointAt()` throws above 1. I reproduced both parts in Node. It occurs when frame steps divide the flight evenly: 1.9 s at the 0.05 s cap, 2.6 s at 1/60 s. In a third run that caught the error, one frame failed and the flight then finished correctly. I did not see it at natural frame times. Fix: clamp the result of `ease()` to 1 in `src/scene/camera/poses.ts`.
- **C2, minor [R]. The middle of the dive turns a lot.** Between captures 1 and 4 of `a-dive.jpg` the pitch swings through roughly a right angle, and the target block is near the frame edge or blurred. The reference keeps the target readable while it rolls. In `flightPath()`/`begin()` aim at the target block earlier.

## 5. Reference fidelity: 6.5
| Frame | Match | Where it differs [R] |
|---|---|---|
| Overview | Good, 7 | City is much too sparse and dark: large black roofs with few windows against thousands of tiny cool lights on a street grid. Seats are one flat teal; the reference shifts from pale grey-teal on the near side to deep teal. Bright olive verge and round trees are not in the reference and draw the eye. |
| Dive | Good, 7.5 | Roll, blur, greyed seats and glowing block are all there. See C2. |
| Section | Good, 7 | Layout, ribbons, lounge and steps match. Free seats are flat mint with no glow spilling onto steps and fascia. On side sections the rows are nearly straight, while the reference block is a corner and curves; 208 is the closer match. |
| Seat centre | Fair, 6 | Composition matches. Missing the bright bank, the light pool on the pitch and the strong pink lift on the far stand. |
| Seat sideways | Fair, 5.5 | 208 looking left has the right composition. Chair shape, charcoal colour and dark gaps are missing (G1, M1, L3). This is the frame that sells the reference and the largest gap. |
| Return | Good, 7 | Same path reversed. The reference keeps the seats greyed at the end; here they are teal again. |

- **F1, major [R]. City density.** Change `src/scene/instancing/cityLayout.ts` and `City.tsx`: smaller blocks, several times more lit windows, mostly cool white, visible street lines.
- **F2, major [R]. Uniform seat teal in the overview.** Add broad light variation across the bowl in `src/scene/lighting/constants.ts` or per-section tint in `SeatField.tsx`.
- **F3, minor [R]. Verge and trees too green and bright.** Darken them in `src/scene/shaders/Ground.tsx` and the tree colour in `src/scene/instancing`.

## 6. Original identity: 6
The name, fixture, clubs, prices and wordmark are its own [R]. The user asked for something similar to the reference, so the shared palette and layout are correct and not marked down. Little beyond the text is distinctive, though.

- **I1, minor [R]. The ARDEN wordmark is cut by aisles and stairway openings**, so the D and N lose shape from the side. Fit letters between aisles in `src/scene/instancing/wordmark.ts`.
- **I2, minor [R]. The facade sign is unreadable in the overview** (`z-facade.png`). Enlarge it in `src/scene/emissive/FacadeLights.tsx`.

## Order of work
1. L1 haze edge. 2. G1 and M1 club chairs. 3. L3 foreground contrast. 4. M2 and M3 moire and speckle. 5. F1 city. 6. L2 floodlights. 7. C1 easing clamp (one line). 8. F2 seat colour variation.
