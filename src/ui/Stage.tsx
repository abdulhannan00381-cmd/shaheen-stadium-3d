'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Canvas } from '@react-three/fiber';
import { PerformanceMonitor } from '@react-three/drei';
import * as THREE from 'three';
import { useStadium, type Quality } from '@/lib/store';
import { Scene } from '@/scene/Scene';
import { loadBaked } from '@/scene/exterior/baked';
import { QUALITY } from '@/scene/shared';
import { Warmup } from './Warmup';

const LOWER: Record<Quality, Quality | null> = { high: 'medium', medium: 'low', low: null };
const FPS_FLOOR = 28, COOLDOWN_MS = 6000, WINDOW_MS = 2500;
const bounds = (): [number, number] => [FPS_FLOOR, 1000];

/** Steps down after a sustained low frame rate and never back up, so quality cannot oscillate. */
function AdaptiveQuality() {
  const quality = useStadium((s) => s.quality), active = useStadium((s) => s.ready && !s.qualityLocked);
  const since = useRef(0), strikes = useRef(0), last = useRef(0);
  // A change recompiles shaders, which costs frames of its own.
  useEffect(() => { since.current = performance.now(); strikes.current = 0; }, [quality, active]);
  const decline = useCallback(() => {
    const s = useStadium.getState(), next = LOWER[s.quality], now = performance.now();
    if (!next || s.qualityLocked || now - since.current < COOLDOWN_MS) return;
    // Two slow windows (2.5 s each) have to follow each other.
    strikes.current = now - last.current < WINDOW_MS * 1.6 ? strikes.current + 1 : 1; last.current = now;
    if (strikes.current < 2) return;
    s.set({ quality: next });
  }, []);
  if (!active || !LOWER[quality]) return null;
  return <PerformanceMonitor key={quality} ms={250} iterations={10} threshold={0.8} bounds={bounds} onDecline={decline} />;
}

export interface StageProps { onStage: () => void; onLost: () => void; onRestored: () => void }
/** The baked pictures come first: every part of the scene uses them from its first frame. */
export default function Stage(props: StageProps) {
  const [state, setState] = useState<'loading' | 'here' | Error>('loading');
  useEffect(() => { let live = true; loadBaked().then(() => { if (live) setState('here'); }, (e: Error) => { if (live) setState(e); }); return () => { live = false; }; }, []);
  if (state instanceof Error) throw state;
  return state === 'here' ? <World {...props} /> : null;
}
function World({ onStage, onLost, onRestored }: StageProps) {
  const quality = useStadium((s) => s.quality);
  const [canvas, setCanvas] = useState<HTMLCanvasElement | null>(null), [drawn, setDrawn] = useState<Quality | null>(null);
  const paused = useStadium((s) => !s.moving && (s.checkout || s.listOpen)), busy = drawn !== quality;
  useEffect(onStage, [onStage]);
  useEffect(() => {
    if (!canvas) return;
    // Preventing the default is what allows the browser to restore the context.
    const lost = (e: Event) => { e.preventDefault(); onLost(); };
    canvas.addEventListener('webglcontextlost', lost);
    canvas.addEventListener('webglcontextrestored', onRestored);
    return () => { canvas.removeEventListener('webglcontextlost', lost); canvas.removeEventListener('webglcontextrestored', onRestored); };
  }, [canvas, onLost, onRestored]);

  return (
    <Canvas
      className="stage" aria-hidden="true" shadows="percentage" flat 
      // While a new quality compiles, the last picture stays on screen: no drawing, and no resize, which would clear it.
      // Behind a dialog nothing moves, so frames are drawn on request only.
      dpr={QUALITY[drawn ?? quality].dpr} frameloop={busy ? 'never' : paused ? 'demand' : 'always'}
      gl={{ antialias: false, powerPreference: 'high-performance', toneMapping: THREE.NoToneMapping }}
      camera={{ near: 0.3, far: 1600, fov: 26, position: [-193, 399, -297] }}
      onCreated={(state) => {
        // The check waits for the driver at every shader, one by one.
        if (process.env.NODE_ENV === 'production') state.gl.debug.checkShaderErrors = false;
        setCanvas(state.gl.domElement);
      }}
    >
      <Scene />
      {/* After the scene, so its lights and environment are in place when this runs. */}
      <Warmup quality={quality} onDone={setDrawn} />
      <AdaptiveQuality />
    </Canvas>
  );
}
