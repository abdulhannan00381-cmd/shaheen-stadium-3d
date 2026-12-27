'use client';
import { useMemo } from 'react';
import * as THREE from 'three';
import { LINES } from '@/lib/stadium/spec';
import { PALETTE, U } from '../shared';
import { GLSL_LINE, fogUniforms, useDispose } from './common';
import { Strips, fitRepeat, loopPoints } from './sweep';
import { BAKED } from '../exterior/baked';
import { ROWS, ROW_H, ROW_W } from './boards';

/** The boards fill their fascia: from across the bowl every metre of height counts. */
const CLUB_H = 1.86, UPPER_H = 1.96, WALL_H = 0.98;
/** Clear of the fascia by more than the chord error between two differently sampled sweeps. */
const PROUD = 0.08;
/** Length of the whole band at true proportions, per metre of board height. */
const ASPECT = (ROWS * ROW_W) / ROW_H;
/** Metres a second: slow enough to read. */
const SCROLL = 0.45;

const ledVertex = /* glsl */ `
#include <fog_pars_vertex>
uniform float uRepeat, uHeight;
varying vec2 vBand; varying vec2 vMetres;
void main() {
  vBand = vec2(uv.x / uRepeat, uv.y);
  vMetres = vec2(uv.x, uv.y * uHeight);
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const ledFragment = /* glsl */ `
#include <fog_pars_fragment>
uniform sampler2D uMap; uniform float uPhase, uGain, uTime, uRepeat;
varying vec2 vBand; varying vec2 vMetres;
void main() {
  // The band is folded into rows of one texture, so its slope comes from the unfolded coordinate. A little sharper than automatic.
  float u = fract(vBand.x + uPhase + fract(uTime * SCROLL_RATE / uRepeat)) * ROW_COUNT, row = min(floor(u), ROW_COUNT - 1.0);
  vec2 dx = 0.72 * vec2(dFdx(vBand.x) * ROW_COUNT, dFdx(vBand.y) / ROW_COUNT), dy = 0.72 * vec2(dFdy(vBand.x) * ROW_COUNT, dFdy(vBand.y) / ROW_COUNT);
  float fv = fwidth(vBand.y);
  vec3 c = textureGrad(uMap, vec2(u - row, 1.0 - (row + 1.0 - clamp(vBand.y, 0.01, 0.99)) / ROW_COUNT), dx, dy).rgb * uGain;
  // Dark frame of the cabinet.
  c *= smoothstep(0.0, 0.03 + fv, vBand.y) * smoothstep(0.0, 0.03 + fv, 1.0 - vBand.y);
  vec2 p = vMetres / 0.02;
  vec2 f = fwidth(p);
  float close = 1.0 - smoothstep(0.2, 0.5, max(f.x, f.y));
  float led = 1.0 - smoothstep(0.3, 0.5, length(fract(p) - 0.5));
  c *= mix(1.0, 0.72 + 0.5 * led, close);
  gl_FragColor = vec4(c, 1.0);
  #include <fog_fragment>
}`;
const ledMaterial = (map: THREE.Texture, repeat: number, height: number, gain: number, phase: number) => new THREE.ShaderMaterial({
  defines: { SCROLL_RATE: SCROLL.toFixed(2), ROW_COUNT: `${ROWS}.0` }, vertexShader: ledVertex, fragmentShader: ledFragment, toneMapped: false, fog: true,
  uniforms: { ...fogUniforms(), uTime: U.time, uMap: { value: map }, uRepeat: { value: repeat }, uHeight: { value: height }, uGain: { value: gain }, uPhase: { value: phase } },
});

const loungeVertex = /* glsl */ `
#include <fog_pars_vertex>
varying vec2 vUv;
void main() {
  vUv = uv;
  vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
  gl_Position = projectionMatrix * mvPosition;
  #include <fog_vertex>
}`;
const loungeFragment = /* glsl */ `
#include <fog_pars_fragment>
uniform vec3 uColor; uniform float uBay;
varying vec2 vUv;
${GLSL_LINE}
void main() {
  float x = vUv.x / uBay, id = floor(x);
  float light = mix(0.8, 1.3, hash11(id + 3.0));
  // a few bays have their blinds down
  light *= mix(1.0, 0.22, step(0.88, hash11(id + 71.0)));
  // ceiling light pools at the top, bar fronts and furniture dark at the bottom
  float v = vUv.y;
  light *= mix(0.55, 1.0, smoothstep(0.1, 0.75, v));
  light *= 0.5 + 0.5 * smoothstep(0.0, 0.02, v - 0.24 - 0.08 * hash11(floor(x * 5.0)));
  light *= 1.0 - 0.94 * gridLine(x, 0.06);
  light *= 1.0 - 0.7 * gridLine(x * 2.0 + 0.5, 0.05);
  gl_FragColor = vec4(uColor * light, 1.0);
  #include <fog_fragment>
}`;

/** LED text strips on the two fascias and the wall round the pitch, and the lit lounge interior between the tiers. */
export function Ribbons() {
  const r = useMemo(() => {
    const club = LINES.clubFascia, upper = LINES.upperFascia, lounge = LINES.lounge;
    const dClub = club.d - PROUD, dUpper = upper.d - PROUD, dWall = LINES.wall.d - PROUD, dLounge = lounge.d + 0.6;
    const yClub = (club.y0 + club.y1 - CLUB_H) / 2, yUpper = (upper.y0 + upper.y1 - UPPER_H) / 2;
    const map = BAKED.ribbon;
    return {
      clubGeo: new Strips().add(loopPoints(dClub, 'pitch'), yClub, yClub + CLUB_H).build(),
      upperGeo: new Strips().add(loopPoints(dUpper, 'pitch'), yUpper, yUpper + UPPER_H).build(),
      boardGeo: new Strips().add(loopPoints(dWall, 'pitch'), 0.08, 0.08 + WALL_H).build(),
      loungeGeo: new Strips().add(loopPoints(dLounge, 'pitch'), lounge.y0, lounge.y1).build(),
      clubMat: ledMaterial(map, fitRepeat(dClub, ASPECT * CLUB_H), CLUB_H, 0.92, 0),
      upperMat: ledMaterial(map, fitRepeat(dUpper, ASPECT * UPPER_H), UPPER_H, 0.92, 0.43),
      boardMat: ledMaterial(map, fitRepeat(dWall, ASPECT * WALL_H), WALL_H, 0.9, 0.22),
      loungeMat: new THREE.ShaderMaterial({
        vertexShader: loungeVertex, fragmentShader: loungeFragment, toneMapped: false, fog: true,
        uniforms: { ...fogUniforms(), uColor: { value: new THREE.Color(PALETTE.concourse) }, uBay: { value: fitRepeat(dLounge, 4) } },
      }),
    };
  }, []);
  useDispose(r);
  return (
    <group>
      <mesh geometry={r.clubGeo} material={r.clubMat} />
      <mesh geometry={r.upperGeo} material={r.upperMat} />
      <mesh geometry={r.boardGeo} material={r.boardMat} />
      <mesh geometry={r.loungeGeo} material={r.loungeMat} />
    </group>
  );
}
