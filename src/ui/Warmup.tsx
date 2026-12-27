'use client';
import { useEffect } from 'react';
import { useThree } from '@react-three/fiber';
import * as THREE from 'three';
import type { Quality } from '@/lib/store';
import { BAKED } from '@/scene/exterior/baked';
import { POST } from '@/scene/post';
import { passMaterials } from '@/scene/post/passMaterials';

/** Drawing starts after this even if the driver has not reported back. */
const PATIENCE_MS = 20_000;
const SETTLED_MS = 80;

/**
 * Compiles every shader of the scene and of the post passes on the driver's own threads before `quality` is drawn.
 * Without this the first frame waits for them one by one, which freezes the page for seconds. The canvas must not draw
 * until `onDone`.
 */
export function Warmup({ quality, onDone }: { quality: Quality; onDone: (q: Quality) => void }) {
  const get = useThree((s) => s.get);
  useEffect(() => {
    const { gl, scene, camera } = get();
    let live = true, passes = '', since = performance.now(), timer: ReturnType<typeof setTimeout> | undefined;
    const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType }), quad = new THREE.PlaneGeometry(2, 2).deleteAttribute('normal');
    const done = () => { if (live) { live = false; onDone(quality); } };
    // The passes draw shapes without normals. Shaders are cached by that too, so it has to match.
    const quads = (materials: Iterable<THREE.Material>) => { const s = new THREE.Scene(); for (const m of materials) s.add(new THREE.Mesh(quad, m)); return s; };
    const compile = () => {
      const before = gl.getRenderTarget(), { offscreen, screen } = passMaterials(POST.composer?.passes ?? []);
      // Shaders depend on where they draw. All but the last pass go to a half-float target, not to the canvas.
      gl.setRenderTarget(target);
      const jobs = [gl.compileAsync(scene, camera), gl.compileAsync(quads(offscreen), camera)];
      gl.setRenderTarget(null);
      jobs.push(gl.compileAsync(quads(screen), camera));
      gl.setRenderTarget(before);
      Promise.all(jobs).then(done, done);
    };
    // The post chain is assembled a render or two after the scene, and again when the quality changes.
    const settle = () => {
      const now = performance.now(), list = POST.composer?.passes ?? [], next = list.map((p) => (p as unknown as { fullscreenMaterial?: THREE.Material }).fullscreenMaterial?.uuid ?? p.name).join();
      if (next !== passes) { passes = next; since = now; }
      if (list.length > 1 && now - since > SETTLED_MS) compile(); else timer = setTimeout(settle, 20);
    };
    // Large pictures go to the graphics card one at a time, so the page keeps answering and the opening never waits for one.
    const waiting = Object.values(BAKED);
    const upload = () => { if (!live) return; const t = waiting.shift(); if (!t) return settle(); gl.initTexture(t); timer = setTimeout(upload, 0); };
    timer = setTimeout(upload, 20);
    const late = setTimeout(done, PATIENCE_MS);
    return () => { live = false; clearTimeout(timer); clearTimeout(late); target.dispose(); quad.dispose(); };
  }, [get, quality, onDone]);
  return null;
}
