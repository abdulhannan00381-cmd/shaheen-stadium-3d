'use client';
import { StadiumStructure, Roof } from './structure';
import { SeatField } from './instancing';
import { Exterior } from './exterior';
import { Lighting } from './lighting';
import { Pitch, SkyDome } from './shaders';
import { Match } from './match';
import { Ribbons, Screens, Floodlights } from './emissive';
import { Atmosphere } from './atmosphere';
import { Post } from './post';
import { CameraRig } from './camera';

/** Everything inside the single <Canvas>. */
export function Scene() {
  return (
    <>
      <CameraRig />
      <Lighting />
      <SkyDome />
      <Exterior />
      <Pitch />
      <Match />
      <StadiumStructure />
      <Roof />
      <SeatField />
      <Ribbons />
      <Screens />
      <Floodlights />
      <Atmosphere />
      <Post />
    </>
  );
}
