# Shaheen Stadium tickets
A 3D stadium booking demo: overview, section, seat view, demo checkout. Next.js 16, React 19, TypeScript, Three.js.

## Run
Needs Node 20 or later; `npm test` needs Node 24 or later.

    npm install
    npm run dev        # http://localhost:4310
    npm test
    npm run typecheck
    npm run build      # static site in out/

`out/` is plain files and can be hosted anywhere at the root of a domain. For a sub-folder: `PREVIEW=1 npx next build`, then `node scripts/make-preview.mjs`; the result is in `preview/`.

## Address options
`?quality=low|medium|high` fixes the quality. `?nowebgl=1` shows the flat plan.

## Layout
- `src/lib/stadium/spec.ts`: every dimension of the stadium, in metres
- `src/lib/booking.ts`, `store.ts`: demo inventory, prices, state
- `src/scene/`: 3D, one folder per concern; `Scene.tsx` puts it together
- `src/ui/`: interface, including the flat plan used without WebGL
- `scripts/`: `shoot.mjs` screenshots, `journey.mjs` a full booking with real input, `perf.mjs` and `startup.mjs` timing, `compare.py` side by sides. They expect Chrome in its default Windows folder.
- `docs/reviews/`: reviewers' reports. `PROJECT_BRIEF.md`: decisions and issue record.

## Limits
Seats, prices and bookings are made up and kept in this browser only. There is no server and no payment.
