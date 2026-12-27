import * as THREE from 'three';
import { REST } from './body';
import { JOINTS, JOINT_AT, PALETTE_AT } from './pose';
import { BANKS, BANK_Y } from '../lighting/banks';

/** Digits 0-9 side by side, white on black. */
export function digitMap() {
  const c = document.createElement('canvas'); c.width = 640; c.height = 96;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000'; g.fillRect(0, 0, c.width, c.height);
  g.fillStyle = '#fff'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '700 98px "Arial Narrow", Arial, sans-serif';
  for (let i = 0; i < 10; i++) g.fillText(String(i), i * 64 + 32, 52, 50);
  const t = new THREE.CanvasTexture(c); t.anisotropy = 4;
  return t;
}

/** 1 when the match is seen from far outside. */
export const FAR = { value: 0 };

/** Skins the footballer from the pose texture and paints his kit, inside the standard material so he is lit like everything else. */
export function playerMaterial(pose: THREE.Texture, digits: THREE.Texture) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0, envMapIntensity: 0.8 });
  m.onBeforeCompile = (s) => {
    s.uniforms.uPose = { value: pose }; s.uniforms.uFar = FAR; s.uniforms.uDigits = { value: digits };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', /* glsl */ `#include <common>
        uniform highp sampler2D uPose; uniform float uFar;
        attribute vec4 aSkin; attribute vec3 aExtra;
        varying vec3 vRest; varying vec3 vTint; varying vec3 vTrim; varying vec2 vKit; flat varying float vSlot;
        vec4 mxAt(int x) { return texelFetch(uPose, ivec2(x, gl_InstanceID), 0); }`)
      .replace('#include <beginnormal_vertex>', /* glsl */ `
        int mxA = int(aSkin.x) * 3, mxB = int(aSkin.y) * 3, mxSlot = int(aSkin.w);
        vec4 mxR0 = mix(mxAt(mxA), mxAt(mxB), aSkin.z), mxR1 = mix(mxAt(mxA + 1), mxAt(mxB + 1), aSkin.z), mxR2 = mix(mxAt(mxA + 2), mxAt(mxB + 2), aSkin.z);
        vec3 objectNormal = vec3(dot(mxR0.xyz, normal), dot(mxR1.xyz, normal), dot(mxR2.xyz, normal));`)
      .replace('#include <begin_vertex>', /* glsl */ `
        vec4 mxShirt = mxAt(${PALETTE_AT}), mxShorts = mxAt(${PALETTE_AT + 1}), mxSock = mxAt(${PALETTE_AT + 2}), mxSkin = mxAt(${PALETTE_AT + 3}), mxHair = mxAt(${PALETTE_AT + 4}), mxTrim = mxAt(${PALETTE_AT + 5});
        vec3 mxP = position;
        // Build: thicker or slimmer about the axis of each limb. Hair: more or less of it.
        mxP.xz = aExtra.xy + (mxP.xz - aExtra.xy) * (mxSlot == 3 || mxSlot == 4 ? mix(1.0, mxShirt.a, 0.5) : mxShirt.a) * (1.0 + 0.55 * uFar);
        if (mxSlot == 4) mxP += normal * mxSock.a;
        if (mxSlot == 8 && mxHair.a < 0.5) mxP = vec3(0.0, ${REST.hipY.toFixed(2)}, 0.0);
        vec4 mxQ = vec4(mxP, 1.0);
        vec3 transformed = vec3(dot(mxR0, mxQ), dot(mxR1, mxQ), dot(mxR2, mxQ));
        vRest = position; vSlot = aSkin.w; vTrim = mxTrim.rgb; vKit = vec2(mxShorts.a, mxTrim.a);
        vTint = (mxSlot == 8 ? vec3(0.85, 0.28, 0.02) : mxAt(${PALETTE_AT} + mxSlot).rgb) * aExtra.z;
        // Hundreds of metres away a man is a few pixels, which should add up to the colour of his team.
        if (mxSlot != 4 && position.y < 1.5) vTint = mix(vTint, mxShirt.rgb * 1.1, uFar * (mxSlot == 1 ? 0.45 : 0.85));
        // Stubble or a beard: hair colour low on the face.
        if (mxSlot == 3 && position.y > 1.55) vTint = mix(vTint, mxHair.rgb, mxSkin.a * smoothstep(1.64, 1.615, position.y) * smoothstep(0.0, 0.05, position.z));`);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', /* glsl */ `#include <common>
        uniform sampler2D uDigits;
        varying vec3 vRest; varying vec3 vTint; varying vec3 vTrim; varying vec2 vKit; flat varying float vSlot;
        float mxDigit(vec2 p, float d) {
          if (abs(p.x) > 0.5 || abs(p.y) > 0.5) return 0.0;
          return textureLod(uDigits, vec2((d + 0.5 + p.x * 0.8) / 10.0, p.y + 0.5), clamp(log2(96.0 * fwidth(p.y)), 0.0, 5.0)).r;
        }`)
      .replace('#include <color_fragment>', /* glsl */ `
        vec3 mxC = vTint; float mxW = fwidth(vRest.y) + 1e-4, mxZ = fwidth(vRest.z) + 1e-4;
        if (vSlot < 0.5) {
          float body = step(abs(vRest.x), 0.196) * step(vRest.y, 1.49), arm = 1.0 - body;
          // Collar, cuffs and side panels.
          float trim = max(smoothstep(1.484 - mxW, 1.484 + mxW, vRest.y), (1.0 - smoothstep(1.262 - mxW, 1.262 + mxW, vRest.y)) * step(0.13, abs(vRest.x)) * step(1.236, vRest.y) * arm);
          float pipe = (1.0 - smoothstep(0.036, 0.036 + mxZ, abs(vRest.z))) * step(0.12, abs(vRest.x)) * body;
          float band = smoothstep(0.022 + mxW, 0.022, abs(vRest.y - 1.33 + abs(vRest.x) * 0.25)) * step(0.0, vRest.z) * body;
          trim = max(trim, vKit.y < 0.5 ? pipe : vKit.y < 1.5 ? band : 0.0);
          if (vRest.z < -0.03 && vKit.x > 0.5) {
            float n = vKit.x, ten = floor(n / 10.0), y = (vRest.y - 1.255) / 0.235, x = -vRest.x / 0.125;
            trim = max(trim, ten > 0.5 ? max(mxDigit(vec2(x + 0.46, y), ten), mxDigit(vec2(x - 0.46, y), n - ten * 10.0)) : mxDigit(vec2(x, y), n));
          }
          mxC = mix(mxC, vTrim, trim);
          // Loose cloth: soft folds that run down from the shoulders and gather at the waist.
          float f = sin(vRest.x * 46.0 + sin(vRest.y * 17.0 + vRest.z * 9.0) * 2.2) * sin(vRest.y * 21.0 + vRest.x * 13.0);
          mxC *= 1.0 + 0.1 * f * smoothstep(1.45, 1.2, vRest.y);
        } else if (vSlot < 1.5) {
          mxC = mix(mxC, vTrim, (1.0 - smoothstep(0.028, 0.028 + mxZ, abs(vRest.z))) * step(0.14, abs(vRest.x)));
          mxC *= 1.0 + 0.12 * sin(vRest.x * 60.0 + vRest.y * 12.0) * smoothstep(0.86, 0.66, vRest.y);
        } else if (vSlot < 2.5) mxC = mix(mxC, vTrim, smoothstep(0.405, 0.41, vRest.y));
        else if (vSlot > 2.5 && vSlot < 3.5 && vRest.y > 1.56 && vRest.z > 0.04) {
          // Brows, eyes and mouth: a few pixels at best, but a face without them looks like a mannequin's.
          vec2 q = vec2(abs(vRest.x) - 0.029, vRest.y);
          float brow = (1.0 - smoothstep(0.7, 1.2, length((q - vec2(0.001, 1.688 - abs(q.x) * 0.12)) / vec2(0.019, 0.005))));
          float eye = (1.0 - smoothstep(0.7, 1.2, length((q - vec2(0.0, 1.671)) / vec2(0.0135, 0.0062)))), iris = 1.0 - smoothstep(0.7, 1.2, length(q - vec2(0.0, 1.671)) / 0.0058);
          float mouth = 1.0 - smoothstep(0.7, 1.2, length(vec2(vRest.x, vRest.y - 1.606) / vec2(0.022, 0.005)));
          mxC = mix(mxC, mix(vec3(0.62), vec3(0.02, 0.012, 0.01), iris), eye);
          mxC *= 1.0 - 0.85 * brow; mxC = mix(mxC, mxC * vec3(0.72, 0.42, 0.42), mouth);
        }
        diffuseColor.rgb = min(mxC, vec3(0.82));`)
      // Cloth and skin have next to no shine; a trace on the boots.
      .replace('#include <lights_physical_fragment>', `#include <lights_physical_fragment>
        float mxDry = vSlot > 5.5 && vSlot < 6.5 ? 0.8 : vSlot > 2.5 && vSlot < 3.5 ? 0.5 : 0.25;
        material.specularColor *= mxDry; material.specularColorBlended *= mxDry; material.specularF90 *= mxDry;`);
  };
  m.customProgramCacheKey = () => 'match-player';
  return m;
}

/** A white ball with dark panels, large enough patches to see it roll. */
export function ballMaterial() {
  const m = new THREE.MeshStandardMaterial({ color: '#f4f5f0', roughness: 0.5, metalness: 0 });
  // The twelve corners of an icosahedron are the middles of the dark panels.
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vBall;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvBall = normalize(position);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vBall;').replace('#include <color_fragment>', /* glsl */ `
      vec3 mxB = abs(normalize(vBall));
      float mxK = max(max(dot(mxB, vec3(0.0, 0.5257, 0.8507)), dot(mxB, vec3(0.5257, 0.8507, 0.0))), dot(mxB, vec3(0.8507, 0.0, 0.5257)));
      float mxE = fwidth(mxK) + 0.004;
      diffuseColor.rgb = min(mix(diffuseColor.rgb, vec3(0.02, 0.025, 0.035), smoothstep(0.93 - mxE, 0.93 + mxE, mxK)), vec3(0.84));`);
  };
  m.customProgramCacheKey = () => 'match-ball';
  return m;
}

const LAMPS = BANKS.map((b) => `vec3(${b.centre.x.toFixed(2)}, ${BANK_Y.toFixed(2)}, ${b.centre.z.toFixed(2)})`);
export const LAMP_COUNT = LAMPS.length + 1;

/**
 * The shadows a night match has: a faint one from each of the four gantries, and a dark patch under the feet.
 * Each is one flat quad. Its pixels measure their distance to the skeleton as that lamp projects it on the grass, with
 * edges that soften with height, because the gantries are wide.
 */
export function shadowMaterial(pose: THREE.Texture) {
  return new THREE.ShaderMaterial({
    uniforms: { uPose: { value: pose }, uDepth: { value: 1 } }, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8,
    vertexShader: /* glsl */ `
      uniform highp sampler2D uPose;
      flat varying vec3 vJ[${JOINTS}]; flat varying vec2 vKind; varying vec2 vP;
      const vec3 lamps[${LAMPS.length}] = vec3[](${LAMPS.join(', ')});
      void main() {
        int row = gl_InstanceID / ${LAMP_COUNT}, lamp = gl_InstanceID % ${LAMP_COUNT};
        vec2 lo = vec2(1e5), hi = vec2(-1e5), axis = vec2(1.0, 0.0);
        vec3 L = lamp < ${LAMPS.length} ? lamps[lamp] : vec3(0.0);
        vec3 first = texelFetch(uPose, ivec2(${JOINT_AT}, row), 0).xyz;
        if (lamp < ${LAMPS.length}) axis = normalize(first.xz - L.xz);
        vec2 across = vec2(-axis.y, axis.x);
        for (int i = 0; i < ${JOINTS}; i++) {
          vec3 j = texelFetch(uPose, ivec2(${JOINT_AT} + i, row), 0).xyz;
          vec2 g = lamp < ${LAMPS.length} ? j.xz + (j.xz - L.xz) * j.y / (L.y - j.y) : j.xz;
          vJ[i] = vec3(g, j.y);
          vec2 q = vec2(dot(g, axis), dot(g, across));
          lo = min(lo, q); hi = max(hi, q);
        }
        lo -= 0.42; hi += 0.42;
        vec2 q = mix(lo, hi, position.xy + 0.5);
        vP = axis * q.x + across * q.y;
        vKind = vec2(lamp < ${LAMPS.length} ? 0.0 : 1.0, row == 25 ? 1.0 : 0.0);
        gl_Position = projectionMatrix * viewMatrix * vec4(vP.x, 0.012, vP.y, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform float uDepth;
      flat varying vec3 vJ[${JOINTS}]; flat varying vec2 vKind; varying vec2 vP;
      float part(vec3 a, vec3 b, float r) {
        vec2 d = b.xy - a.xy; float t = clamp(dot(vP - a.xy, d) / max(dot(d, d), 1e-5), 0.0, 1.0), h = max(mix(a.z, b.z, t), 0.0);
        float soft = vKind.x > 0.5 ? 0.05 + 0.16 * h : 0.03 + 0.055 * h, l = length(vP - a.xy - d * t);
        float cover = (1.0 - smoothstep(max(r - soft, -0.4 * soft), r + soft, l)) * min(1.0, r / soft + 0.45);
        return vKind.x > 0.5 ? cover * exp(-1.9 * h) : cover;
      }
      void main() {
        float s;
        if (vKind.y > 0.5) s = part(vJ[0], vJ[0], 0.105);
        else {
          s = max(max(part(vJ[0], vJ[1], 0.065), part(vJ[1], vJ[2], 0.085)), max(part(vJ[3], vJ[4], 0.065), part(vJ[4], vJ[5], 0.085)));
          vec3 hip = 0.5 * (vJ[2] + vJ[5]);
          s = max(s, max(part(hip, vJ[6], 0.17), part(vJ[7], vJ[7], 0.1)));
          s = max(s, max(part(mix(hip, vJ[6], 0.9), vJ[8], 0.055), part(vJ[8], vJ[9], 0.045)));
          s = max(s, max(part(mix(hip, vJ[6], 0.9), vJ[10], 0.055), part(vJ[10], vJ[11], 0.045)));
        }
        gl_FragColor = vec4(0.004, 0.009, 0.004, s * (vKind.x > 0.5 ? 0.72 : 0.36) * uDepth);
      }`,
  });
}

