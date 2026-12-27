'use client';
import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import * as THREE from 'three';
import { useStadium } from '@/lib/store';
import { LINES, PITCH, SITE, TIERS, bowlFrame, loopSamples, rowD, rowY } from '@/lib/stadium/spec';
import { BACKDROP, FADE } from '../exterior/light';
import { PALETTE, QUALITY, U, WARM_FRAMES } from '../shared';

/** The tone that the land outside fades into. */
const EVENING = new THREE.Color(BACKDROP);
/** Night air inside the bowl: cooler and darker than the glow over the plaza, so far seats keep their colour. */
const BOWL_AIR = new THREE.Color('#56636a');
const FLOOD = new THREE.Color(PALETTE.flood);
/** Height at which the haze is brightest: just under the roof's inner edge, where the lamps are. */
const FLOOD_Y = LINES.roof.yIn - 2;

/* ------------------------------------------------------------ distance fog */
const FOG_ARGS: [THREE.ColorRepresentation, number, number] = [BACKDROP, 1000, 2000];
/** Fog depths inside the bowl: the far stand takes about a tenth, enough to read as distance. */
const BOWL_NEAR = 40, BOWL_FAR = PITCH.length * 10;

function DistanceFog() {
  const fog = useRef<THREE.Fog>(null);
  useFrame(({ camera }) => {
    const f = fog.current;
    if (!f) return;
    const { x, z } = camera.position, D = camera.position.length();
    // Fog uses depth along the view axis, so ground distances past the centre shrink with the camera's pitch.
    // Measuring from the camera keeps the stadium clear whatever lens and distance the rig uses.
    const c = Math.hypot(x, z) / Math.max(D, 1);
    // Haze is thinner while the roof is still open.
    const h = U.haze.value * (0.6 + 0.4 * U.roof.value);
    f.near = THREE.MathUtils.lerp(D + SITE.roadOut * c, BOWL_NEAR, h);
    f.far = THREE.MathUtils.lerp(D + FADE.to * 3 * c, BOWL_FAR, h);
    f.color.lerpColors(EVENING, BOWL_AIR, h);
  });
  // Declared from the first render and never swapped: going from no fog to fog recompiles every material.
  return <fog ref={fog} attach="fog" args={FOG_ARGS} />;
}

/* ---------------------------------------------------------- floodlight haze */
/**
 * One curtain hung in the clear air between the lower tier and the roof edge. Only its inner face is drawn, so a pixel
 * is covered once. The shader integrates haze along the ray from the camera to the curtain, which reads as a volume.
 */
const CURTAIN_ROW = 11;
const CURTAIN_D = rowD(TIERS.lower, CURTAIN_ROW);
const CURTAIN_Y0 = rowY(TIERS.lower, CURTAIN_ROW) + 2.5;
const CURTAIN_Y1 = LINES.roof.yIn + 18;

function curtainGeometry() {
  const ts = loopSamples(96), pos: number[] = [], index: number[] = [];
  ts.forEach((t, i) => {
    const f = bowlFrame(t, CURTAIN_D);
    pos.push(f.x, CURTAIN_Y0, f.z, f.x, CURTAIN_Y1, f.z);
    // The loop runs clockwise from above, so this winding faces the pitch.
    if (i < ts.length - 1) { const a = i * 2; index.push(a, a + 2, a + 1, a + 2, a + 3, a + 1); }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  return g;
}

const curtainMaterial = () => new THREE.ShaderMaterial({
  uniforms: {
    uTime: U.time, uHaze: U.haze, uRoof: U.roof,
    uColor: { value: BOWL_AIR }, uFlood: { value: FLOOD },
    uFloodY: { value: FLOOD_Y }, uRange: { value: new THREE.Vector2(CURTAIN_Y0, CURTAIN_Y1) },
  },
  vertexShader: /* glsl */ `
    varying vec3 vWorld;
    void main() {
      vec4 w = modelMatrix * vec4(position, 1.0);
      vWorld = w.xyz;
      gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  fragmentShader: /* glsl */ `
    uniform float uTime, uHaze, uRoof, uFloodY;
    uniform vec2 uRange;
    uniform vec3 uColor, uFlood;
    varying vec3 vWorld;
    const float W = 14.0; // half-thickness of the lit layer, metres
    float layer(float y) { float k = (y - uFloodY) / W; return 1.0 / (1.0 + k * k); }
    void main() {
      float L = distance(cameraPosition, vWorld);
      float y0 = cameraPosition.y, dy = vWorld.y - y0;
      // Mean density along the ray, in closed form; near-level rays use the midpoint to avoid dividing by zero.
      float mean = abs(dy) < 0.5
        ? layer(y0 + dy * 0.5)
        : W * (atan((vWorld.y - uFloodY) / W) - atan((y0 - uFloodY) / W)) / dy;
      float a = 1.0 - exp(-0.0022 * min(L, 180.0) * mean);
      a *= smoothstep(uRange.x, uRange.x + 16.0, vWorld.y) * (1.0 - smoothstep(uFloodY + 3.0, uRange.y, vWorld.y));
      a *= smoothstep(20.0, 60.0, L);
      // Where the curtain turns edge-on its far side is culled, which would leave a hard vertical line.
      vec3 n3 = normalize(cross(dFdx(vWorld), dFdy(vWorld)));
      a *= smoothstep(0.05, 0.85, abs(dot(n3.xz, normalize(cameraPosition.xz - vWorld.xz))));
      // Slow, wide drift so the haze is not a flat tint.
      vec3 p = vWorld * 0.045;
      a *= 1.0 + 0.12 * sin(p.x + p.y * 1.7 + uTime * 0.05) * sin(p.z * 1.3 - p.y + uTime * 0.037);
      // Sub-8-bit noise hides banding in the long gradient.
      float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      a *= 0.97 + 0.06 * n;
      vec3 col = mix(uColor, uFlood, 0.3 * layer(vWorld.y));
      gl_FragColor = vec4(col, a * uHaze * (0.6 + 0.4 * uRoof));
    }`,
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.FrontSide, toneMapped: false,
});

function FloodHaze() {
  const mesh = useRef<THREE.Mesh>(null), frames = useRef(0);
  const geometry = useMemo(curtainGeometry, []), material = useMemo(curtainMaterial, []);
  useEffect(() => () => { geometry.dispose(); material.dispose(); }, [geometry, material]);
  useFrame(() => {
    if (mesh.current) mesh.current.visible = U.haze.value > 0.002 || frames.current++ < WARM_FRAMES;
  });
  return <mesh ref={mesh} geometry={geometry} material={material} frustumCulled={false} renderOrder={5} />;
}

/* -------------------------------------------------------------------- dust */
/** Edge of the cube of air, centred on the camera, that the motes wrap inside. */
const DUST_BOX = 12;

function dustGeometry(count: number) {
  // Seeded, so the motes are the same on every mount.
  let s = 7;
  const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const pos = new Float32Array(count * 3), seed = new Float32Array(count);
  for (let i = 0; i < pos.length; i++) pos[i] = rnd() * DUST_BOX;
  for (let i = 0; i < count; i++) seed[i] = rnd();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 1));
  return g;
}

const dustMaterial = () => new THREE.ShaderMaterial({
  uniforms: {
    uTime: U.time, uOpacity: { value: 0 }, uHeight: { value: 1 }, uBox: { value: DUST_BOX },
    uColor: { value: FLOOD }, uFloodY: { value: FLOOD_Y },
  },
  vertexShader: /* glsl */ `
    attribute float aSeed;
    uniform float uTime, uOpacity, uHeight, uBox, uFloodY;
    varying float vAlpha;
    void main() {
      float ph = aSeed * 6.2832;
      vec3 p = position + vec3(cos(ph), -0.35 - 0.3 * aSeed, sin(ph)) * 0.035 * uTime;
      p += 0.12 * sin(uTime * 0.23 + ph + vec3(0.0, 2.1, 4.2));
      // Wrap in world space around the camera: motes stay put while it turns, and re-enter on the far side.
      vec3 rel = mod(p - cameraPosition, uBox) - 0.5 * uBox;
      float dist = length(rel);
      vec4 mv = viewMatrix * vec4(cameraPosition + rel, 1.0);
      gl_Position = projectionMatrix * mv;
      // True size is a few millimetres. Below one pixel, dim instead of shrinking, so motes do not flicker.
      float px = mix(0.003, 0.007, aSeed) * projectionMatrix[1][1] * 0.5 * uHeight / max(-mv.z, 0.1);
      gl_PointSize = clamp(px, 1.5, 4.0);
      float cover = clamp(px / 1.5, 0.25, 1.0);
      // Dust scatters light forward: brightest when looking toward the lamps over the pitch.
      vec3 toLamps = normalize(vec3(0.0, uFloodY, 0.0) - cameraPosition);
      float lit = 0.3 + 0.7 * pow(max(dot(rel / max(dist, 0.01), toLamps), 0.0), 3.0);
      vAlpha = uOpacity * lit * cover * smoothstep(0.7, 1.6, dist) * (1.0 - smoothstep(0.35 * uBox, 0.5 * uBox, dist));
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 uColor;
    varying float vAlpha;
    void main() {
      float r = length(gl_PointCoord - 0.5) * 2.0;
      gl_FragColor = vec4(uColor, vAlpha * (1.0 - smoothstep(0.2, 1.0, r)));
    }`,
  transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false,
});

function Dust({ count }: { count: number }) {
  const points = useRef<THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>>(null), frames = useRef(0);
  const geometry = useMemo(() => dustGeometry(count), [count]), material = useMemo(dustMaterial, []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  useEffect(() => () => material.dispose(), [material]);
  useFrame(({ size, viewport }, dt) => {
    const p = points.current;
    if (!p) return;
    const { view, moving } = useStadium.getState(), u = p.material.uniforms;
    // Settle in only after the camera lands: during the flight the wrapping would show as streaks.
    const target = view === 'seat' && !moving ? 0.35 * U.haze.value : 0;
    u.uOpacity.value = THREE.MathUtils.damp(u.uOpacity.value, target, target ? 1.5 : 8, dt);
    u.uHeight.value = size.height * viewport.dpr;
    p.visible = u.uOpacity.value > 0.002 || frames.current++ < WARM_FRAMES;
  });
  return <points ref={points} geometry={geometry} material={material} frustumCulled={false} renderOrder={6} />;
}

export function Atmosphere() {
  const count = useStadium((s) => (s.reducedMotion ? 0 : QUALITY[s.quality].particles));
  return (
    <>
      <DistanceFog />
      <FloodHaze />
      {count > 0 && <Dust count={count} />}
    </>
  );
}
