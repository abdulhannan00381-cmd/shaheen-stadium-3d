'use client';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { useStadium } from '@/lib/store';
import { LINES, bowlPoint, loopSamples } from '@/lib/stadium/spec';
import { QUALITY, U } from '../shared';
import { BANKS, BANK_Y } from './banks';
import { LIGHTING } from './constants';
import { buildEnvironmentScene, disposeEnvironmentScene } from './environment';

export { LIGHTING } from './constants';

const { key, banks, hemisphere, environment } = LIGHTING;
/** Metres from the centre spot to the directional lights; only the shadow camera's depth range depends on it. */
const DISTANCE = 200;
const at = (d: readonly [number, number, number]): [number, number, number] => [d[0] * DISTANCE, d[1] * DISTANCE, d[2] * DISTANCE];
const pair = (outside: string, inside: string) => ({ outside: new THREE.Color(outside), inside: new THREE.Color(inside) });

const NOWHERE = (() => { const c = new THREE.PerspectiveCamera(10, 1, 0.1, 1); c.position.set(0, 5000, 0); c.lookAt(0, 6000, 1); c.updateMatrixWorld(); return c; })();

/** Tightest box around the building in the key light's own axes, which spends no texels on the plaza. */
function fitShadow(dir: readonly [number, number, number]) {
  const view = new THREE.Matrix4().lookAt(new THREE.Vector3(...dir), new THREE.Vector3(), new THREE.Vector3(0, 1, 0)).invert();
  const box = new THREE.Box3(), p = new THREE.Vector3();
  for (const t of loopSamples(96)) for (const y of [0, LINES.rim.y]) {
    box.expandByPoint(p.set(...bowlPoint(t, LINES.facade.d, y)).applyMatrix4(view));
  }
  // A few metres of slack covers rails and trim that stand proud of the rim.
  box.expandByScalar(3);
  return { left: box.min.x, right: box.max.x, bottom: box.min.y, top: box.max.y, near: DISTANCE - box.max.z, far: DISTANCE - box.min.z };
}

export function Lighting() {
  const gl = useThree((s) => s.gl), scene = useThree((s) => s.scene), invalidate = useThree((s) => s.invalidate);
  const quality = useStadium((s) => s.quality);
  const size = QUALITY[quality].shadow;
  const keyRef = useRef<THREE.DirectionalLight>(null), hemiRef = useRef<THREE.HemisphereLight>(null);
  const bankRefs = useRef<(THREE.PointLight | null)[]>([]);
  const maps = useMemo(() => key.dirs.map((dir) => ({ dir, bounds: fitShadow(dir), map: null as THREE.WebGLRenderTarget | null, matrix: new THREE.Matrix4() })), []);
  const now = useRef({ side: -1, stale: true });
  // Render targets lose their contents with the WebGL context, so the reflections and the shadow map are drawn again.
  const [epoch, setEpoch] = useState(0);
  useEffect(() => {
    const again = () => setEpoch((n) => n + 1), canvas = gl.domElement;
    canvas.addEventListener('webglcontextrestored', again);
    return () => canvas.removeEventListener('webglcontextrestored', again);
  }, [gl]);
  const tint = useMemo(() => ({
    sky: pair(hemisphere.sky, hemisphere.skyInside), ground: pair(hemisphere.ground, hemisphere.groundInside),
  }), []);

  useLayoutEffect(() => {
    const source = buildEnvironmentScene(), pmrem = new THREE.PMREMGenerator(gl);
    const target = pmrem.fromScene(source, 0, 0.1, 100, { size: 128 });
    pmrem.dispose();
    disposeEnvironmentScene(source);
    scene.environment = target.texture;
    return () => {
      if (scene.environment === target.texture) scene.environment = null;
      target.dispose();
    };
  }, [gl, scene, epoch]);

  useLayoutEffect(() => {
    // three 0.187 dropped PCFSoft and warns about it. PCF already takes five rotated, bilinear taps; VSM would bleed through thin terraces.
    gl.shadowMap.enabled = true;
    gl.shadowMap.type = THREE.PCFShadowMap;

    const { shadow } = keyRef.current!;
    shadow.mapSize.set(size, size);
    shadow.radius = 1.5;
    shadow.autoUpdate = false;
    now.current = { side: -1, stale: true };
    return () => {
      for (const m of maps) { m.map?.depthTexture?.dispose(); m.map?.dispose(); m.map = null; }
      shadow.map = null;
    };
  }, [gl, size, maps]);

  // The building never moves, so the maps are drawn once, when everything stands. That is behind the loader, never during the opening.
  useEffect(() => { now.current.stale = true; invalidate(); }, [quality, epoch, invalidate]);

  useFrame(() => {
    const k = THREE.MathUtils.smoothstep(U.roof.value, 0, 1), { lerp } = THREE.MathUtils;
    const hemi = hemiRef.current!, light = keyRef.current!, { shadow } = light, side = U.roof.value < 0.5 ? 0 : 1;
    /** Points the light one of its two ways, with the shadow map drawn for that way. */
    const turn = (i: number) => {
      const m = maps[i], b = m.bounds, texel = Math.max(b.right - b.left, b.top - b.bottom) / size;
      light.position.set(...at(m.dir)); light.color.set(key.colors[i]); light.updateMatrixWorld();
      Object.assign(shadow.camera, b); shadow.camera.updateProjectionMatrix();
      // Offsets in metres, scaled by the texel: enough to clear the filter's two-texel reach on a level tread.
      shadow.normalBias = texel * 1.4; shadow.bias = (-texel * 0.4) / (b.far - b.near);
      shadow.map = m.map; shadow.matrix.copy(m.matrix);
    };
    if (now.current.stale) {
      now.current = { side: -1, stale: false };
      // Shadows can only be drawn as part of a frame, so each way gets one of 4 x 4 pixels that looks up into nothing.
      const before = gl.getRenderTarget(), tiny = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType });
      gl.setRenderTarget(tiny);
      for (const i of [0, 1]) {
        turn(i); shadow.needsUpdate = true; gl.render(scene, NOWHERE);
        maps[i].map = shadow.map as THREE.WebGLRenderTarget; maps[i].matrix.copy(shadow.matrix);
      }
      gl.setRenderTarget(before); tiny.dispose();
    }
    if (now.current.side !== side) { now.current.side = side; turn(side); }
    // The light fades out before it changes its direction, so shadows never jump.
    light.intensity = lerp(key.outside, key.inside, k) * THREE.MathUtils.smoothstep(Math.abs(U.roof.value - 0.5), 0.0, 0.3);
    bankRefs.current.forEach((b, i) => { if (b) b.intensity = lerp(banks.outside, banks.inside, k) * banks.power[i]; });
    hemi.intensity = lerp(hemisphere.outside, hemisphere.inside, k);
    hemi.color.lerpColors(tint.sky.outside, tint.sky.inside, k);
    hemi.groundColor.lerpColors(tint.ground.outside, tint.ground.inside, k);
    scene.environmentIntensity = lerp(environment.outside, environment.inside, k);
  });

  return (
    <>
      <hemisphereLight ref={hemiRef} />
      <directionalLight ref={keyRef} name="key" castShadow />
      {/* No falloff: a real rig is aimed to light the whole bowl evenly. */}
      {BANKS.map((b, i) => <pointLight key={i} ref={(l) => { bankRefs.current[i] = l; }} position={[b.centre.x, BANK_Y, b.centre.z]} color={banks.color} decay={0} />)}
    </>
  );
}
