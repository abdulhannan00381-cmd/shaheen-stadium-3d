# Round 2, Judge 3: UX, motion and product quality

Environment: headless Chrome, D3D11, Intel Iris Plus i5-1035G7, 8 GB, http://localhost:4311/.
Six browser runs with real mouse, keyboard and touch events. The store was only read. Screenshots: `shots/judge3/r2/`.
Not tested: real phone, screen reader, other browsers, 200% zoom, printing. No other judge's report was read.

**Verdict.** The interface repairs work: most round 1 defects are fixed in real use. But the new lighting washes out the seat picker in the upper corner sections, which is the most important step of the product. That must be fixed before anything else.

## Journeys
| Journey | Result |
|---|---|
| Mouse, 1440x810 | Completed, from hover to tickets and back to the overview |
| Keyboard only | Completed; focus never fell to `<body>` where I checked |
| Touch, 390x844 | Completed |
| Landscape, 844x390 | Completed with one seat, using "Buy now". An earlier attempt with two seats stopped at the form because my script tapped a field that was off screen; this is not an app fault |
| `?nowebgl=1`, 390x844 | Completed |
| Reduced motion | Completed |
| 1024x768, 1920x1080 | Two seats picked and map opened, no overlaps; checkout not repeated |

## Scores
| Category | Round 1 | Round 2 |
|---|---|---|
| Navigation and task completion | 7 | 7.5 |
| Typography and readability | 6.5 | 6.5 |
| Interaction clarity | 6 | 5.5 |
| Animation quality | 7 | 8 |
| Accessibility | 6 | 8 |
| Mobile usability | 5.5 | 7 |
| Overall visual coherence | 8 | 7 |

## Round 1 defects
| # | Defect | Status | Evidence (verified by rendering unless noted) |
|---|---|---|---|
| 1 | Seat map misdraws tapered sections | **Fixed** | Section 101: sampled rows of 34, 28, 23 and 18 seats all centre on x=795. The Up key now stays close to the same column |
| 2 | Phone tickets open scrolled to the bottom | **Fixed** | scrollTop 0 and focus on "You're going", in portrait and landscape |
| 3 | Escape with the map open leaves the section | **Fixed** | Focus moves into the map on opening. Escape closes it and stays in the section |
| 4 | Focus lost to `<body>` | **Partly** | Map Escape returns to its button; tickets return to the heading. Dismissing the flat-plan notice still drops to `<body>` |
| 5 | Landscape phone layout | **Mostly fixed** | One-line bar, no map collision, scene no longer dull. The label now points at its section, but for 319 it covers the date (123x13 px) |
| 6 | Hover label contrast | **Fixed for the small text** | Over the pitch, 103: price line median 9.7, p5 6.1 (was 4.2 and 2.1). 124: median 9.3, p5 5.2 |
| 7 | First dive freezes | **Fixed** | Worst frame 83 ms, median 33 ms, one run (was 1650 and 441 ms) |
| 8 | Price and selection feedback | **Partly** | The hovered seat's price now stays after the first pick. The hovered seat is whiter and glows, but is lost in glare. Changing section still clears picks silently |
| 9 | Phone map overlaps "All sections" | **Not fixed** | Same 91x30 px overlap with two seats picked |
| 10 | "See the seats" unreachable by mouse | **Partly, new fault** | The button now stays, but the pointer changes the section on the way: from 319 at $39 it became 320 at $34 |
| 11 | Busy bar | **Mostly fixed** | Quality is only on the overview and is no longer first in Tab order. With seats picked, five items remain. The phone block still jumps up 78 px after the first pick |

Round 1 item 12, smaller points:
| Point | Status |
|---|---|
| Fee shown only in checkout | **Fixed**: "plus 8% fee" sits beside the selection |
| "Arrow keys" text for touch users | **Fixed** |
| Form errors stay after correction | **Fixed** for the name field; the email field uses the same code but was not tested this way |
| View only from the last seat | **Not fixed** |
| Map covers part of the open block at 1440 | **Not fixed**: about the right fifth of 318 is hidden |
| First Tab into the grid scrolls away | **Fixed**: starts at the free seat nearest the middle of row 1 |
| Returned section not lit in the bowl | **Not fixed**: 318 is named but not lit |
| Low contrast of the phone back link | **Worse**: median 3.4, p5 2.4 (was 8.8 and 3.7). It now sits over mint seats |
| Flat plan: tiny club numbers, phone notice hides the top of the plan | **Not fixed** |

## Defects now, in priority order

### 1. CRITICAL, regression: floodlight glare hides the seats
Verified by rendering. Of nine upper sections opened, 301, 308, 313, 318 and 319 are washed out to cream; 310 and 322 are mildly hazy; 304 and 316 are clear. Lower 118 and club 205 and 217 are also clear.
In 318 the sold seats in the top rows nearly vanish into the background and the yellow picks are barely visible (`m-picked.png`, `e-s301.png`, `e-s313.png`). The seat map still works, so booking is possible, but the main way of choosing fails there.
It also lowers header contrast: in landscape 319 the date has median 3.5 and p5 2.4 (`l-picked.png`).
Likely cause, not proven: the additive halo discs and bloom of a lamp bank close to the camera. The brief names floodlight blowout as a reference weakness to improve on.
Change: `src/scene/emissive/Floodlights.tsx`. Fade halo and lamp power out in the section view and by distance to the camera; check bloom in `src/scene/post/`. Then look at all 24 upper sections.

### 2. MAJOR: the yellow button can change section under the pointer
Verified by rendering. See item 10 above. A user who hovers one section and goes to its button can open another at another price.
Change: `src/ui/Hud.tsx`. Hide the button for mouse hover until a section has been opened, or update the kept section only after the pointer has rested on it.

### 3. MAJOR: picks are cleared silently
Verified by rendering, with the keyboard. I picked a seat, went to the overview and opened another section: the seat was gone, with no visible or live message. The overview does not show that a seat is held either.
Change: `src/lib/store.ts`, `src/ui/Hud.tsx`. Show "1 seat selected in 101" on the overview and say when it is cleared.

### 4. MAJOR: phone back link over the seats
Verified by rendering. With seats picked, "All sections" is printed on mint seats at median 3.4, and over the map legend when the map is open (`t-picked.png`, `t-map.png`).
Change: `src/app/globals.css`. Extend the bottom shade to the full height of the block and set the map's bottom edge from it. Putting "Buy now" on the same row as Clear removes one row.

### 5. MINOR: landscape hides the seat hint
Verified by rendering. `.hint` is hidden, so "Choose a free seat", the count and the "adding another replaces the first" warning are missing. `src/app/globals.css`.

### 6. MINOR: landscape hover label covers the date
Verified by rendering for 319. Keep it below the header, or hide the header date while previewing. `src/scene/camera/index.tsx`.

### 7. MINOR: focus after dismissing the flat-plan notice
Verified by rendering. `src/ui/Experience.tsx`.

### 8. MINOR: remaining round 1 points
View from the last seat only, returned section not lit, map over the block at 1440, flat plan labels and phone notice. `src/ui/Hud.tsx`, `src/scene/instancing/SeatField.tsx`, `src/scene/camera/poses.ts`, `src/ui/Plan.tsx`.

## Category notes
**Navigation, 7.5.** Back, Escape and focus now behave as expected. Items 2 and 3 hold it back.
**Typography, 6.5.** The hover label is much better; the gain is cancelled by the glare behind the header and the phone back link.
**Interaction clarity, 5.5.** Clear sections are better than round 1: price stays visible and the hovered seat glows. Washed-out sections fail at showing free, sold and selected.
**Animation, 8.** The first dive runs without a freeze. Judged from frame timing and stills, not live video.
**Accessibility, 8.** Strong keyboard route and focus return. No screen reader was run.
**Mobile, 7.** Map, confirmation and landscape are repaired; the back link overlap remains.
**Coherence, 7.** The bar is closer to the reference's restraint and the overview is richer. The cream wash breaks the night mood; the reference's section view stays readable.

## Honesty of the copy
Good and unchanged: no payment, no email, sample codes. The fee is now shown before checkout. The word "demo" still first appears at checkout.
