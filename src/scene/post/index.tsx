'use client';
import { useEffect, useMemo, useRef, type Ref } from 'react';
import * as THREE from 'three';
import { useFrame, useThree } from '@react-three/fiber';
import { EffectComposer, N8AO, ToneMapping } from '@react-three/postprocessing';
import { ToneMappingMode, type Effect, type EffectComposer as Composer } from 'postprocessing';
import { useStadium } from '@/lib/store';
import { QUALITY, U } from '../shared';
import { GradeEffect, MotionBlurEffect, SceneBloomEffect, SceneSMAAEffect } from './effects';

export { MOTION } from './motion';

/** The live composer, so its shaders can be compiled ahead of the first frame. */
export const POST: { composer: Composer | null } = { composer: null };
const keepComposer = (c: Composer | null) => { POST.composer = c; };

/** Master exposure. The seat view's factor is applied on top of it. */
export const EXPOSURE = { value: 1.15, outside: 1.12 };
const SEAT_EXPOSURE = 1.08;
/** Lamps in the bowl face the viewer, so they need far less bloom than the small lights seen from above. */
const BLOOM = { overview: 0.18, seat: 0.16 };

/** Adds an effect to the composer and frees its render targets when it leaves. */
function Fx({ make, handle }: { make: () => Effect; handle?: Ref<Effect> }) {
  const effect = useMemo(make, [make]);
  useEffect(() => () => effect.dispose(), [effect]);
  return <primitive ref={handle} object={effect} />;
}
const makeBlur = () => new MotionBlurEffect();
const makeBloom = () => new SceneBloomEffect(false);
const makeHalfBloom = () => new SceneBloomEffect(true);
const makeGrade = () => new GradeEffect();
const makeSMAA = () => new SceneSMAAEffect();

interface Disposable { dispose(): void }
interface AOPass {
  autoDetectTransparency: boolean;
  configuration: { transparencyAware: boolean };
  depthMipAtlas: Disposable; effectShaderQuad: Disposable; poissonBlurQuad: Disposable; effectCompositerQuad: Disposable;
  copyQuad: Disposable; accumulationQuad: Disposable; depthDownsampleQuad?: Disposable | null;
}
function setupAO(pass: AOPass | null) {
  if (!pass) return;
  // Otherwise every transparent object is drawn two more times per frame.
  pass.autoDetectTransparency = false;
  pass.configuration.transparencyAware = false;
  // The pass's own dispose() misses these.
  return () => {
    for (const d of [pass.depthMipAtlas, pass.effectShaderQuad, pass.poissonBlurQuad, pass.effectCompositerQuad, pass.copyQuad, pass.accumulationQuad, pass.depthDownsampleQuad]) d?.dispose();
  };
}

/**
 * Order: scene (linear HDR) > AO > [motion blur + bloom + tone map + grade] > SMAA.
 * The bracket is one pass. Only the last pass, which draws to the canvas, encodes to sRGB.
 */
export function Post() {
  const quality = useStadium((s) => s.quality), reducedMotion = useStadium((s) => s.reducedMotion);
  const q = QUALITY[quality], low = quality === 'low';
  const gl = useThree((s) => s.gl);
  const seat = useRef(U.roof.value), bloom = useRef<SceneBloomEffect>(null);

  // The renderer uploads this value to the tone mapping shader.
  useFrame((_, delta) => {
    const target = THREE.MathUtils.clamp(U.roof.value, 0, 1);
    seat.current = reducedMotion ? target : THREE.MathUtils.damp(seat.current, target, 5, delta);
    gl.toneMappingExposure = EXPOSURE.value * THREE.MathUtils.lerp(EXPOSURE.outside, SEAT_EXPOSURE, seat.current);
    if (bloom.current) bloom.current.intensity = THREE.MathUtils.lerp(BLOOM.overview, BLOOM.seat, seat.current);
  });

  return (
    <EffectComposer ref={keepComposer} multisampling={q.smaa ? 0 : q.samples} frameBufferType={THREE.HalfFloatType}>
      {q.ao && <N8AO ref={setupAO} halfRes aoRadius={1.5} distanceFalloff={1} intensity={1.8} />}
      {!low && !reducedMotion && <Fx make={makeBlur} />}
      {/* The glow is soft and weak, so only High pays for a full-size one. */}
      {q.bloom && <Fx key={quality === 'high' ? 'full' : 'half'} make={quality === 'high' ? makeBloom : makeHalfBloom} handle={bloom as Ref<Effect>} />}
      {/* Khronos Neutral: at twice diffuse white the pitch green keeps saturation 0.71 (ACES 0.38, AgX 0.33) and the seat teal 0.79 (0.44, 0.34). */}
      <ToneMapping mode={ToneMappingMode.NEUTRAL} />
      <Fx make={makeGrade} />
      {q.smaa && <Fx make={makeSMAA} />}
    </EffectComposer>
  );
}
