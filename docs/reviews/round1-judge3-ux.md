# Round 1, Judge 3: UX, motion and product quality

Environment: headless Chrome, D3D11, Intel Iris Plus i5-1035G7, 8 GB, http://localhost:4311/. Judged alone; no other review was read.
Method: own puppeteer scripts using real mouse, keyboard and touch events. The store was only read, never called. Screenshots: `shots/judge3/`.
Not tested: a real phone, a screen reader, Firefox, Safari, 200% zoom, printing, real WebGL context loss.

## Journeys
| Journey | Result |
|---|---|
| (a) Mouse, 1440x810 | Completed: hover 318, dive, two 3D seats, view, look left and right, form errors, tickets, back to overview |
| (b) Keyboard only | Completed, but focus fell to `<body>` twice |
| (c) Touch, 390x844 | Open from list, two 3D seats, seat map, view, drag to look, tickets: completed. Tap to preview and second tap to open: checked in a separate run |
| (d) `?nowebgl=1` | Completed with the mouse at 1440x810. At 390x844 only opened as far as the section |
| (e) Reduced motion | Section, seat and look tested; checkout not repeated in this mode. No idle drift, no mouse-follow, black cut instead of flight, drag and arrows work |
| 1024x768, 1920x1080 | Reached checkout; no overlaps |
| 844x390 landscape | Reached checkout with one seat; preview label wrong and seat map collides with controls |

## Scores
| Category | Score |
|---|---|
| Navigation and task completion | 7 |
| Typography and readability | 6.5 |
| Interaction clarity | 6 |
| Animation quality | 7 |
| Accessibility | 6 |
| Mobile usability | 5.5 |
| Overall visual coherence | 8 |

## Defects, in priority order

### 1. MAJOR: the seat map draws tapered sections wrongly
Verified by rendering. In section 101 on touch, the middle of each row sits at a different x: row 22 at 795 px, row 16 at 663, row 10 at 553, row 4 at 443. Rows are left-aligned, although the block is symmetrical in 3D. The map opens at the middle of its widest row, so the front rows are mostly blank space with a few seats at the left (`c-map.png`, `d2-section.png`). Up and Down choose the nearest seat by distance from the row's centre, so by the code focus should move diagonally on screen here.
Cause: `.sm-row` is `width: max-content; min-width: 100%`, so each row is only as wide as its own seats.
Change: `src/app/globals.css`. Give all rows the width of the widest row (for example an inner `width: max-content` grid wrapper with rows at 100%).

### 2. MAJOR: phone confirmation opens scrolled past the confirmation
Verified by rendering. At 390x844 with two tickets the dialog is 1085 px tall in an 818 px window. Focus goes to "Print tickets" at the bottom, so "You're going", the reference and "nothing was charged and nothing was emailed" are off screen (`c-tickets.png`). Keyboard users also land on Print.
Change: `src/ui/Checkout.tsx`, `src/ui/Modal.tsx`. Focus the heading (`tabIndex={-1}`, `autoFocus`) and start at scroll 0.

### 3. MAJOR: Escape with the seat map open can leave the section
Verified by rendering. Open the map with its button, press Escape: the camera flies back to the overview. Escape closes the map only when focus is inside it, and opening the map leaves focus on the button.
Change: `src/ui/Hud.tsx`. The window Escape handler should close the map first. Move focus into the grid when the map opens.

### 4. MAJOR: focus is lost to `<body>`
Verified by rendering, twice. (i) Escape inside the map; reaching "See the view" then took 7 Tabs. (ii) Closing the tickets, in 3D and in the flat plan, because the Buy button that opened the dialog is gone. Dismissing the flat-plan notice also drops focus.
Change: `src/ui/Hud.tsx` (return to the Seat map button), `src/ui/Modal.tsx` (fall back to the bottom heading), `src/ui/Experience.tsx` (notice).

### 5. MAJOR: landscape phone layout breaks
Verified by rendering at 844x390.
- The hover label is clamped to y >= 200, so the leader for upper section 315 points at the pitch (`g844-over.png`).
- The open seat map overlaps Section list, Seat map, the seat count, Clear and Buy now, and its legend prints through them. It shows about 3.5 rows (`g844-map.png`).
- The top and bottom shades are fixed heights (170 + 300 px) and cover all 390 px, so the whole scene is dull.
Change: `src/scene/camera/index.tsx` (clamp by label size and viewport height), `src/app/globals.css` (short-height rules for `.map-slot`, `.shade`, and a one-line bottom bar).

### 6. MAJOR: hover label is hard to read over the pitch and plaza
Measured by rendering with the glyphs hidden and the shadow kept. p5 is the contrast that only the worst 5% of pixels in the text box fall below.

| Label over | Text | Median | p5 |
|---|---|---|---|
| Pitch, 103 | 13 px stand line | 4.19 | 1.95 |
| Pitch, 103 | 13 px price line | 4.23 | 2.06 |
| Pitch, 124 | 13 px price line | 5.55 | 2.43 |
| Plaza, 318 | 13 px price line | 5.87 | 3.39 |

The brief lists low text contrast as a reference weakness to improve on. The same text is repeated legibly at bottom left, which limits the harm.
Change: `src/app/globals.css` `.hover-label`. Add a soft dark radial backing and use 14 to 15 px text.
Elsewhere, apart from the phone back link in item 12, HUD and dialog text in my captures had p5 above 4.5, including over the floodlights.

### 7. MAJOR: the first dive freezes
Measured by rendering, per-frame timing without screenshots. The first dive after load had one frame of 1650 ms in one run and 441 ms in another. The second dive in the same session had no gap over 90 ms. This is the signature move of the reference.
Likely cause, not proven: shaders or the roof being prepared on first use.
Change: warm up the section view behind the loader, in `src/scene/Scene.tsx` or `src/ui/Stage.tsx`.

### 8. MAJOR: price and selection feedback disappear at the wrong time
Verified by rendering.
- After the first pick, the hovered seat's row and price vanish from the bar; "1 of 6 seats" replaces them. The next seat's price is visible only with the map open.
- The hovered 3D seat is only a slightly paler mint among about 776 mint seats (`a-seathover`, enlarged). It is hard to see which 12 px wide seat will be chosen.
- Opening another section from the list clears the picked seats with no message.
Change: `src/ui/Hud.tsx` (keep the hovered seat text beside the count; announce the cleared selection), `src/scene/instancing/seatMaterial.ts` (a white hover colour with an outline or lift).

### 9. MINOR: phone seat map overlaps "All sections"
Verified by rendering at 390x844 with two seats picked: 91x30 px overlap, with the back link printed over the legend (`c-map.png`). `.map-slot { bottom: 236px }` ignores the extra row of controls.
Change: `src/app/globals.css`, or lay the map out above the bar in flow.

### 10. MINOR: "See the seats" cannot be reached with a mouse on first use
Verified by rendering. Hovering 318 shows the yellow button. Moving to it clears the hover and the button disappears. Clicking the section works, so the task is not blocked. After returning from a section the button does persist.
Change: `src/scene/instancing/SeatField.tsx` or `src/ui/Hud.tsx`. Keep the last hovered section, or show the button only for a chosen section or on touch.

### 11. MINOR: the bar is busier than the reference
Verified by rendering. With seats picked the section bar holds Quality, Section list, Seat map, count, Clear, Buy now and See the view: seven items. The reference shows one hint, or one line and one button. On a phone the bar grows to five rows and moves the controls up by 78 px after the first pick. "Quality" is a developer setting, yet it is the first Tab stop.
Change: `src/ui/Hud.tsx`. Move Quality into a small settings control at the end, drop "Buy now" or make it text, merge Clear with the count.

### 12. MINOR: smaller points
- The 8% fee first appears in checkout: the button says $90, the total is $97. Say "+ 8% fee" earlier. `src/ui/Hud.tsx`. Verified by rendering.
- Touch users read "Arrow keys move between free seats". `src/ui/SeatMap.tsx`. Verified by rendering.
- Form errors stay after the field is corrected, until the next submit. `src/ui/Checkout.tsx`. Verified by rendering.
- With several seats, the view is only from the last one, with no way to switch. `src/ui/Hud.tsx`. Verified by rendering.
- On desktop at 1440 the map covers the right part of the open 3D block and the camera does not shift. At 1920 it fits. `src/scene/camera/poses.ts`. Verified by rendering.
- The first Tab into the grid goes to row 1, seat 1, although the map opens at the middle, so it scrolls away. `src/ui/SeatMap.tsx`. Verified by rendering.
- After returning, 318 is named at the bottom but not lit in the bowl. `src/scene/instancing/SeatField.tsx`. Verified by rendering.
- "All sections" on the phone section view has p5 contrast 3.67 (median 8.78). `src/app/globals.css`. Verified by rendering.
- Flat plan: club numbers are tiny and partly covered at the sides, and on a phone the notice hides the top of the plan. `src/ui/Plan.tsx`, `globals.css`. Verified by rendering.

## Category notes
**Navigation and task completion, 7.** All the main paths finish and the back steps are logical. Items 2, 3 and 8 are avoidable stumbles.

**Typography and readability, 6.5.** The condensed numerals and short sans lines match the reference closely and the bar is legible. At 1920 the 13 to 14 px text does not scale and looks small. The hover label is the weak point.

**Interaction clarity, 6.** Free, sold and selected read well in 3D, and selected yellow is distinct. Hover feedback on a seat is weak and information vanishes after the first pick.

**Animation quality, 7.** The dive has roll (6 degrees measured) and radial blur, and the seats desaturate as in the reference. Later flights ran at a median of 33 to 50 ms per frame here, for 1.6 to 2.1 s. The first dive's freeze costs the most. I judged stills and timing data, not live video.

**Accessibility, 6.** Good: native modal dialogs with labels, focus moved to the first invalid field, `aria-describedby` errors, polite live messages for section, selection and view, a visible 2 px focus ring, a full keyboard route, honest reduced motion. Bad: items 1, 3 and 4. No screen reader was run.

**Mobile usability, 5.5.** Portrait is usable: controls outside the 3D seats are at least 44 px high (Clear is 38 px wide, Close 39 px), map seats are 44 px. Tap to preview, second tap to open, and drag to look all work. The map, the confirmation and landscape need repair. 3D seats are small for a finger: two of my four taps selected nothing.

**Overall visual coherence, 8.** Header, bottom identity block, yellow button and mint states read as one system and are close to the reference. No flat images stand in for the 3D scene; the flat plan is an announced fallback. The extra controls dilute the reference's restraint.

## Honesty of the copy
Good. Checkout says no payment, no card details, no email. The tickets repeat it, and each stub says "Sample code. Demo ticket, not valid for entry." The demo status first appears at checkout; a small "Demo" beside "Tickets" in the header would be fairer (`src/ui/Hud.tsx`). On a phone item 2 hides the confirmation's notice, though the ticket stubs still say it.

## Against the reference
- Matched: open on the bowl, floating number, dive with blur, mint block, seat view with mouse look, one yellow button in the seat view, return to the bowl.
- Not matched: the calm section bar, and an uninterrupted first dive.
- Better than the reference: visible keyboard path, floodlights do not wash out the header, reduced motion.
