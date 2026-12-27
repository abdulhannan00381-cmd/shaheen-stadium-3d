import { ENTRANCES, buildFacade } from './facade';
import { buildFascias } from './fascias';
import { buildPitchside } from './pitchside';
import { buildRoof } from './roofGeometry';
import { buildStairs } from './stairs';
import { Parts, makeRing } from './sweep';
import { buildTerraces, vomitoryGap, vomitorySections } from './terraces';

/** Kept in three groups so the outer drum can stay out of the shadow pass. */
export function buildStructure() {
  const bowl = new Parts(), facade = new Parts(), pitchside = new Parts();
  // Opening edges are part of every ring, or neighbouring strips would leave hairline cracks.
  const ring = makeRing(150, vomitorySections.flatMap(vomitoryGap));
  buildTerraces(bowl, ring);
  buildStairs(bowl);
  buildFascias(bowl, ring);
  buildFacade(facade, makeRing(150, ENTRANCES.flat()));
  buildPitchside(pitchside);
  return { bowl, facade, pitchside };
}
export function buildRoofParts() {
  const roof = new Parts();
  buildRoof(roof, makeRing(130));
  return roof;
}
