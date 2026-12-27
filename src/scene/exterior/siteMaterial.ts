import * as THREE from 'three';
import { U } from '../shared';
import { LIGHT_GLSL, SHADE } from './light';

/**
 * Small things that stand on the plaza and in the streets. They take their light from the evening sky and the same lamps as
 * the paving, as one number (`aLight`, per vertex or per instance), and not from the scene's lights, which belong to the bowl.
 * `walk` adds aWalk = travel along x and z in metres, phase, laps per second.
 */
export const siteMaterial = (walk = false) => new THREE.ShaderMaterial({
  toneMapped: false, vertexColors: true, defines: walk ? { WALK: '' } : {}, uniforms: { ...SHADE, uTime: U.time },
  vertexShader: /* glsl */ `
    uniform float uTime;
    attribute float aLight;
    #ifdef WALK
      attribute vec4 aWalk;
    #endif
    varying vec3 vCol, vTint, vLamp, vN, vW;
    ${LIGHT_GLSL}
    void main() {
      vec3 p = position, n = normal, tint = color;
      #ifdef WALK
        // People come in at one end of their path and leave at the other; there they shrink into the crowd instead of popping.
        float k = fract(aWalk.z + uTime * aWalk.w), go = step(0.01, abs(aWalk.w));
        p *= mix(1.0, smoothstep(0.0, 0.04, k) * smoothstep(1.0, 0.96, k), go);
        p.y += 0.05 * go * abs(sin(uTime * 5.5 + aWalk.z * 90.0)) * step(0.1, position.y);
      #endif
      vec4 world = vec4(p, 1.0);
      #ifdef USE_INSTANCING
        world = instanceMatrix * world;
        n = normalize(mat3(instanceMatrix) * n);
      #endif
      #ifdef WALK
        world.xz += aWalk.xy * (k - 0.5) * go;
      #endif
      #ifdef USE_INSTANCING_COLOR
        tint *= instanceColor;
      #endif
      // Colours over 1 are lamps, screens and lit signs.
      float lamp = step(1.001, max(color.r, max(color.g, color.b)));
      vTint = tint * (1.0 - lamp); vLamp = color * lamp + tint * (1.0 - lamp) * oWarm * aLight * (0.42 + 0.58 * max(n.y, 0.0));
      vW = (modelMatrix * world).xyz; vN = n;
      #ifdef USE_INSTANCING
        // Small things take one reading for all of them.
        vCol = vLamp + vTint * oLight(n, oCast(vec3(world.x, 1.2, world.z)));
      #endif
      gl_Position = projectionMatrix * viewMatrix * vec4(vW, 1.0);
    }`,
  fragmentShader: /* glsl */ `
    varying vec3 vCol, vTint, vLamp, vN, vW;
    ${LIGHT_GLSL}
    void main() {
      #ifdef USE_INSTANCING
        vec3 c = vCol;
      #else
        vec3 n = normalize(vN), c = vLamp + vTint * oLight(n, oShadow(vW, n));
      #endif
      gl_FragColor = vec4(oFade(c, oOut(vW.xz)), 1.0);
    }`,
});
