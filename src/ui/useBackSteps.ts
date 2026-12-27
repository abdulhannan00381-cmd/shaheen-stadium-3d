import { useEffect } from 'react';
import { useStadium } from '@/lib/store';

type S = ReturnType<typeof useStadium.getState>;
/** Steps away from the first screen. A dialog counts as one more. */
const depthOf = (s: S) => ({ overview: 0, section: 1, seat: 2 })[s.view] + (s.checkout || s.listOpen ? 1 : 0);

/**
 * The browser's Back, and the back gesture of a phone, go one step back in the booking instead of leaving the page.
 * Every step forward adds a history entry; leaving a step in the app takes its entry away again.
 */
export function useBackSteps() {
  useEffect(() => {
    let at = 0, own = false;
    const sync = () => {
      if (own) return; // an own history.go is under way; its popstate calls this again
      const want = depthOf(useStadium.getState());
      while (at < want) history.pushState({ ...history.state, step: ++at }, ''); // Next.js reloads the page on an entry without its own marks
      if (at > want) { own = true; history.go(want - at); at = want; }
    };
    const onPop = (e: PopStateEvent) => {
      const step = (e.state as { step?: number } | null)?.step ?? 0;
      if (own) own = false;
      else {
        at = step;
        for (let i = 0; i < 4 && depthOf(useStadium.getState()) > step; i++) useStadium.getState().back();
      }
      sync();
    };
    // A reload keeps the entry's old step but starts the app from the beginning.
    try { history.replaceState({ ...history.state, step: 0 }, ''); } catch { return; }
    window.addEventListener('popstate', onPop);
    const stop = useStadium.subscribe(sync);
    return () => { stop(); window.removeEventListener('popstate', onPop); };
  }, []);
}
