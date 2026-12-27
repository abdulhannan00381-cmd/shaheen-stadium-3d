import * as THREE from 'three';
import { PALETTE, U } from '../shared';
import { DIGITS, PLATE_CELL } from './seatGeometry';

const linear = (hex: string) => ({ value: new THREE.Color(hex) });
/** 0 = other sections in full colour, 1 = greyed back while a section is being browsed. Written by SeatField. */
export const uDim = { value: 0 };
const uniforms = { uFocus: U.focus, uRoof: U.roof, uDim, uFree: linear(PALETTE.free), uSold: linear(PALETTE.sold), uSel: linear(PALETTE.selected), uMint: linear('#d4ffec') };
/** Colours of parts 1 to 3 and their roughness, then: sheen of the whole seat, metalness of part 3, 1 for a stand seat. */
const TRIM = {
  club: { uShell: linear(PALETTE.clubShell), uWood: linear(PALETTE.clubWood), uBrass: linear(PALETTE.clubBrass), uTrimRough: { value: new THREE.Vector3(0.68, 0.42, 0.34) }, uSeat: { value: new THREE.Vector3(0.9, 0.7, 0) } },
  stand: { uShell: linear(PALETTE.seatTrim), uWood: linear('#e9ecee'), uBrass: linear(PALETTE.seatMetal), uTrimRough: { value: new THREE.Vector3(0.6, 0.5, 0.42) }, uSeat: { value: new THREE.Vector3(0.6, 0.55, 1) } },
};

/** Values of aState.x. aState = (status, seat hovered, section hovered, belongs to the open section). */
export const STATUS = { none: 0, free: 1, sold: 2, selected: 3 } as const;

/** Copy of a shared seat material that also understands the per-instance state. Both kinds run the same program. */
export function seatStateMaterial(src: THREE.MeshStandardMaterial, kind: keyof typeof TRIM): THREE.MeshStandardMaterial {
  const m = src.clone();
  m.vertexColors = true;
  // clone() drops shader hooks, so keep whatever the material library injected and add to it.
  m.onBeforeCompile = (shader, renderer) => {
    src.onBeforeCompile.call(m, shader, renderer);
    Object.assign(shader.uniforms, uniforms, TRIM[kind]);
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>
        uniform vec3 uSeat; attribute vec4 aState, aSeat; attribute float aPart; varying float vPart, vWear; varying vec4 vSeatState; varying float vSeatForm; varying vec3 vRake;`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>
        vSeatState = vec4(aState.x * 255.0, aState.yzw); vSeatForm = color.r; vPart = aPart; vWear = aSeat.z / 255.0;
        // Number plate: each half slides along the atlas to its own digit.
        if (uSeat.z * step(1.5, aPart) * step(aPart, 2.5) > 0.5) {
          vMapUv.x += (aPart < 2.1 ? aSeat.x : aSeat.y) * ${DIGITS.width.toFixed(6)};
          // One digit: a narrow plate in the middle, its tens folded away behind the edge.
          if (aSeat.x > 9.5) transformed.x = aPart < 2.1 ? ${(-PLATE_CELL / 2).toFixed(5)} : transformed.x - ${(PLATE_CELL / 2).toFixed(5)};
        }
        // From the overview, gaps between white seats would cut the lettering into stripes, so there each one fills its place in the row.
        #ifdef USE_INSTANCING_COLOR
          float seatLetter = uSeat.z * step(0.5, instanceColor.r) * smoothstep(170.0, 320.0, length((modelViewMatrix * instanceMatrix * vec4(position, 1.0)).xyz));
          transformed.x *= 1.0 + 0.12 * seatLetter; transformed.z += 0.26 * seatLetter * step(0.0, position.z);
        #endif
        vRake = normalMatrix * mat3(instanceMatrix) * vec3(0.0, 0.84, 0.54);`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform float uFocus, uDim, uRoof; uniform vec3 uSeat, uTrimRough, uFree, uSold, uSel, uMint, uShell, uWood, uBrass;
        varying float vPart, vWear;
        varying vec4 vSeatState; varying float vSeatForm; varying vec3 vRake;`)
      .replace('#include <color_fragment>', `#include <color_fragment>
        // Past 200 m a seat is a pixel or two, so its own facets and trim give way to the slope and colour of the whole stand.
        float seatFar = smoothstep(170.0, 320.0, length(vViewPosition));
        // Trim keeps its own colour.
        float seatTrim = step(0.5, vPart), seatBrass = step(2.5, vPart), seatMap = 1.03 * sampledDiffuseColor.g;
        diffuseColor.rgb = mix(diffuseColor.rgb, sampledDiffuseColor.rgb * vSeatForm * (vPart < 1.5 ? uShell : vPart < 2.5 ? uWood : uBrass), seatTrim * (1.0 - 0.8 * seatFar));
        diffuseColor.rgb *= mix(1.0, 0.82 / max(vSeatForm, 0.3), seatFar);
        float seatShow = vSeatState.w * uFocus * (1.0 - seatTrim), seatHover = vSeatState.z * (1.0 - 0.6 * seatTrim);
        float seatFree = step(0.5, vSeatState.x) * step(vSeatState.x, 1.5);
        float seatSel = step(2.5, vSeatState.x);
        float seatSold = step(1.5, vSeatState.x) * (1.0 - seatSel);
        float seatLum = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
        diffuseColor.rgb = mix(diffuseColor.rgb, seatLum * vec3(0.62, 0.65, 0.64), 0.8 * uDim * (1.0 - vSeatState.w));
        diffuseColor.rgb = mix(diffuseColor.rgb, seatMap * vSeatForm * (seatFree * uFree * 0.62 + seatSold * uSold * 0.6 + seatSel * uSel), seatShow * min(1.0, vSeatState.x));
        diffuseColor.rgb = mix(diffuseColor.rgb, vSeatForm * uMint, 0.75 * seatHover);`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
        roughnessFactor = mix(roughnessFactor * mix(1.0, 0.86 + 0.28 * vWear, uSeat.z), vPart < 1.5 ? uTrimRough.x : vPart < 2.5 ? uTrimRough.y : uTrimRough.z, seatTrim);`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>
        metalnessFactor = uSeat.y * seatBrass;`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
        normal = normalize(mix(normal, normalize(vRake), 0.92 * seatFar));`)
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        // Under the roof the lamps are close, and full shine would turn whole rows white.
        float seatShine = uSeat.x * mix(0.6, 0.4, uRoof) * (1.0 - 0.6 * uSeat.z * seatFar);
        material.specularColor *= seatShine; material.specularColorBlended *= seatShine;
        // Seen along the pans toward the lamps, plastic would otherwise turn to silver.
        material.specularF90 *= mix(1.0, 0.3, uSeat.z * (1.0 - seatTrim));`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        float seatForm = seatMap * vSeatForm * (0.55 + 0.45 * abs(normal.z));
        totalEmissiveRadiance += seatForm * (
          seatShow * (seatFree * uFree * 0.2 + seatSel * uSel * vec3(1.9, 1.45, 0.5) + vSeatState.y * vec3(1.0, 0.97, 0.9) * 1.5)
          + seatHover * uMint * 0.42);`);
  };
  const key = src.customProgramCacheKey();
  m.customProgramCacheKey = () => `${key}|seat-state`;
  return m;
}
