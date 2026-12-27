'use client';
import { useEffect, useMemo } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import * as THREE from 'three';
import { LINES, type SeatRef } from '@/lib/stadium/spec';
import { useStadium } from '@/lib/store';
import { MOTION } from '../post/motion';
import { U } from '../shared';
import { ANCHORS, LABEL } from './anchor';
import { attachGestures, makeGestures } from './gestures';
import {
  aim, copyPose, ease, flightPath, flightTiming, focusOf, insideBowl, makePose, orbitPose, overviewFit, seatViewPose, sectionById, sectionPose, shortest,
  type Kind, type OverviewFit,
} from './poses';

const { clamp, damp, lerp, smoothstep } = THREE.MathUtils;
const RAD = Math.PI / 180;
const INTRO_SECONDS = 4.2, INTRO_SKIP = 5, READY_FRAMES = 6, CUT_SECONDS = 0.2;
const LOOK = { yaw: 55 * RAD, pitch: 18 * RAD }, PAN = { yaw: 16 * RAD, pitch: 10 * RAD };
const ELEVATION = [28 * RAD, 72 * RAD] as const, ZOOM = [0.6, 1.2] as const;
const ROLL = 6 * RAD;
/** A frame this short counts as steady; this many in a row open the curtain, or the wait runs out. */
const STEADY_S = 0.045, STEADY_FRAMES = 6, WAIT_S = 2.5;
/** Roof, haze and seat availability wanted in each view. */
const LEVELS: Record<Kind, readonly [number, number, number]> = { overview: [0, 0, 0], section: [0.85, 0.22, 1], seat: [1, 1, 0] };

/** Totals over a whole frame, including every post pass. Read by window.__arden.gl(). */
export const GL_STATS = { calls: 0, triangles: 0, points: 0, geometries: 0, textures: 0, programs: 0 };

function makeRig(aspect: number, intro: boolean) {
  const fit: OverviewFit = overviewFit(aspect);
  return {
    fit, aspect, frames: 0, open: 0, steady: 0, waited: 0, intro: intro ? 0 : 1, skip: false, drift: 0,
    kind: 'overview' as Kind, section: null as number | null, seat: null as SeatRef | null,
    from: makePose(), to: makePose(), now: makePose(), roll: 0, fromRoll: 0, rollTo: 0,
    path: null as THREE.CatmullRomCurve3 | null, t: 1, seconds: 1, turn: [0, 1] as readonly [number, number], orbiting: false,
    focusA: new THREE.Vector3(), focusB: new THREE.Vector3(), focus: new THREE.Vector3(),
    levels: [0, 0, 0], fromLevels: [0, 0, 0],
    /** reduced motion: seconds since the fade began, or -1 */ cut: -1,
    /** overview orbit: wanted and smoothed */ az: fit.azimuth, el: fit.elevation, zoom: 1, sAz: fit.azimuth, sEl: fit.elevation, sZoom: 1, px: 0, py: 0,
    /** look offsets in section and seat view: wanted and smoothed */ yaw: 0, pitch: 0, lens: 1, sYaw: 0, sPitch: 0, sLens: 1,
    last: new THREE.Vector3(), velocity: new THREE.Vector3(), anchor: new THREE.Vector3(),
  };
}
type Rig = ReturnType<typeof makeRig>;

/** Resting pose of the wanted view, before look offsets. */
function restPose(r: Rig, out: Rig['to']) {
  const s = r.section === null ? undefined : sectionById(r.section);
  if (r.kind === 'seat' && r.seat) seatViewPose(out, r.seat, r.aspect);
  else if (r.kind === 'section' && s) sectionPose(out, s, r.aspect);
  else orbitPose(out, r.fit, r.sAz + r.px, r.sEl + r.py, r.sZoom);
}
function begin(r: Rig, previous: Kind, reduced: boolean) {
  copyPose(r.from, r.now); r.fromRoll = r.roll;
  r.az = r.sAz; r.el = r.sEl; r.zoom = r.sZoom;
  r.yaw = r.pitch = r.sYaw = r.sPitch = 0; r.lens = r.sLens = 1;
  restPose(r, r.to);
  for (let i = 0; i < 3; i++) r.fromLevels[i] = r.levels[i];
  r.intro = 1;
  if (reduced) { r.cut = 0; r.t = 1; document.documentElement.dataset.cut = '1'; return; }
  const { seconds, turn } = flightTiming(previous, r.kind);
  r.t = 0; r.seconds = seconds; r.turn = turn;
  r.orbiting = insideBowl(r.from.pos) !== insideBowl(r.to.pos) || r.kind === 'overview';
  const inner = r.kind === 'overview' ? previous : r.kind;
  r.path = flightPath(r.from.pos, r.to.pos, inner === 'seat' ? 'seat' : 'section', insideBowl(r.to.pos) ? r.to.yaw : r.from.yaw);
  focusOf(r.focusA, r.from); focusOf(r.focusB, r.to);
  r.rollTo = shortest(r.from.yaw, r.to.yaw) > 0 ? ROLL : -ROLL;
}
const settle = (r: Rig) => { copyPose(r.now, r.to); r.roll = 0; r.path = null; r.t = 1; for (let i = 0; i < 3; i++) r.levels[i] = LEVELS[r.kind][i]; };

/** The only writer of the camera, of the shared view uniforms and of the motion-blur input. */
export function CameraRig() {
  const gl = useThree((s) => s.gl), scene = useThree((s) => s.scene), get = useThree((s) => s.get);
  const gestures = useMemo(makeGestures, []);
  const rig = useMemo(() => makeRig(1.6, !useStadium.getState().reducedMotion), []);

  useEffect(() => attachGestures(gl.domElement, gestures), [gl, gestures]);
  useEffect(() => {
    gl.info.autoReset = false;
    return () => { gl.info.autoReset = true; MOTION.strength.value = 0; delete document.documentElement.dataset.cut; };
  }, [gl]);
  useEffect(() => {
    const w = window as unknown as { __arden?: object };
    w.__arden = {
      store: useStadium, gl: () => ({ ...GL_STATS }), root: () => ({ scene, gl, camera: get().camera }),
      camera: () => ({ position: rig.now.pos.toArray(), yaw: rig.now.yaw, pitch: rig.now.pitch, roll: rig.roll, fov: rig.now.fov, roof: U.roof.value, haze: U.haze.value, focus: U.focus.value }),
    };
    return () => { delete w.__arden; };
  }, [rig, scene, gl, get]);

  useFrame((state, delta) => {
    const r = rig, g = gestures, s = useStadium.getState(), dt = Math.min(delta, 0.05), reduced = s.reducedMotion;
    const camera = state.camera as THREE.PerspectiveCamera, now = r.now;

    const { render, memory, programs } = gl.info;
    GL_STATS.calls = render.calls; GL_STATS.triangles = render.triangles; GL_STATS.points = render.points;
    GL_STATS.geometries = memory.geometries; GL_STATS.textures = memory.textures; GL_STATS.programs = programs?.length ?? 0;
    gl.info.reset();

    r.frames++;
    // The curtain opens once frames come steadily, so first-time work is over before anything moves.
    if (!r.open) {
      r.waited += delta; r.steady = delta < STEADY_S ? r.steady + 1 : 0;
      if (r.frames >= READY_FRAMES && (r.steady >= STEADY_FRAMES || r.waited > WAIT_S)) { r.open = r.frames; s.set({ ready: true }); }
    }
    if (!reduced) U.time.value += dt;

    const aspect = state.size.width / Math.max(1, state.size.height), resized = Math.abs(aspect - r.aspect) > 1e-3;
    if (resized) { r.aspect = aspect; r.fit = overviewFit(aspect); }
    if (r.frames === 1) { r.az = r.sAz = r.fit.azimuth; }

    // A new destination starts from wherever the camera is now.
    const seat = s.view === 'seat' && s.seats.length ? s.seats[s.seats.length - 1] : null;
    const kind: Kind = seat ? 'seat' : s.view !== 'overview' && s.section !== null ? 'section' : 'overview';
    const changed = kind !== r.kind || (kind === 'section' && s.section !== r.section) || (seat !== null && (!r.seat || seat.section !== r.seat.section || seat.row !== r.seat.row || seat.seat !== r.seat.seat));
    if (changed || (resized && r.t < 1)) {
      const previous = r.kind;
      r.kind = kind; r.section = s.section; r.seat = seat;
      begin(r, previous, reduced);
      g.x = g.y = 0;
      if (!s.moving) s.set({ moving: true });
    }

    let speed = 0;
    if (r.cut >= 0) {
      // Black first, then the new view, then the picture comes back.
      const before = r.cut; r.cut += delta;
      if (before < CUT_SECONDS && r.cut >= CUT_SECONDS) { restPose(r, r.to); settle(r); delete document.documentElement.dataset.cut; }
      if (r.cut >= CUT_SECONDS * 2) { r.cut = -1; s.set({ moving: false }); }
      g.dragX = g.dragY = g.keyX = g.keyY = 0; g.zoom = 1;
    } else if (r.t < 1 && r.path) {
      r.t = Math.min(1, r.t + dt / r.seconds);
      const e = ease(r.t), k = ease((r.t - r.turn[0]) / (r.turn[1] - r.turn[0]));
      r.path.getPointAt(e, now.pos);
      // Diving in, the lens finds the block in the first half and keeps it in the middle from there.
      if (r.orbiting) { r.focus.lerpVectors(r.focusA, r.focusB, r.kind === 'overview' ? e : smoothstep(e, 0, 0.55)); aim(now, r.focus.x, r.focus.y, r.focus.z); }
      else { now.yaw = r.from.yaw + shortest(r.from.yaw, r.to.yaw) * k; now.pitch = lerp(r.from.pitch, r.to.pitch, k); }
      now.fov = lerp(r.from.fov, r.to.fov, e);
      const bump = Math.sin(Math.PI * e);
      r.roll = lerp(r.fromRoll, 0, e) + r.rollTo * bump * bump;
      for (let i = 0; i < 3; i++) r.levels[i] = lerp(r.fromLevels[i], LEVELS[r.kind][i], e);
      // The chairs keep their glow until the camera is among them.
      if (r.kind === 'seat') r.levels[2] = lerp(r.fromLevels[2], 0, smoothstep(e, 0.86, 1));
      speed = Math.min(1, 4 * r.t * (1 - r.t)) ** 1.5;
      g.dragX = g.dragY = g.keyX = g.keyY = 0; g.zoom = 1;
      if (r.t >= 1) { settle(r); s.set({ moving: false }); }
    } else {
      const smooth = reduced ? 60 : 7;
      if (r.kind === 'overview') {
        r.az -= g.dragX + g.keyX; r.el = clamp(r.el + g.dragY + g.keyY, ELEVATION[0], ELEVATION[1]); r.zoom = clamp(r.zoom / g.zoom, ZOOM[0], ZOOM[1]);
        r.sAz = damp(r.sAz, r.az, smooth, dt); r.sEl = damp(r.sEl, r.el, smooth, dt); r.sZoom = damp(r.sZoom, r.zoom, smooth, dt);
        if (!reduced) {
          r.drift += dt;
          r.px = damp(r.px, -g.x * 0.045 + Math.sin(r.drift * 0.07) * 0.06, 2.2, dt); r.py = damp(r.py, -g.y * 0.025, 2.2, dt);
        }
        if (r.intro < 1) {
          // The stadium has to be on screen before the opening starts to count.
          if (g.acted) r.skip = true;
          if (r.open && r.frames > r.open + 10) r.intro = Math.min(1, r.intro + (dt / INTRO_SECONDS) * (r.skip ? INTRO_SKIP : 1));
          const away = 1 - ease(r.intro);
          orbitPose(now, r.fit, r.sAz + r.px - away * 0.8, Math.min(1.3, r.sEl + r.py + away * 0.35), r.sZoom * (1 + away * 0.55));
          // No blur here: it costs a full-screen pass in the one move everybody sees.
          speed = 0;
          if (r.intro >= 1) s.set({ moving: false });
        } else {
          orbitPose(now, r.fit, r.sAz + r.px, r.sEl + r.py, r.sZoom);
          if (s.moving) s.set({ moving: false });
        }
      } else {
        const seated = r.kind === 'seat', limit = seated ? LOOK : PAN, track = seated && !reduced;
        r.yaw = clamp(r.yaw + (seated ? g.dragX : g.dragX * 0.35) - g.keyX, -limit.yaw, limit.yaw);
        r.pitch = clamp(r.pitch + (seated ? g.dragY : g.dragY * 0.35) + g.keyY, -limit.pitch, limit.pitch);
        r.lens = clamp(r.lens * g.zoom, 1, seated ? 1.8 : 3);
        r.sYaw = damp(r.sYaw, clamp(r.yaw - (track ? g.x * Math.abs(g.x) ** 0.3 * LOOK.yaw : 0), -limit.yaw, limit.yaw), reduced ? 60 : 4, dt);
        r.sPitch = damp(r.sPitch, clamp(r.pitch + (track ? g.y * Math.abs(g.y) ** 0.3 * LOOK.pitch : 0), -limit.pitch, limit.pitch), reduced ? 60 : 4, dt);
        r.sLens = damp(r.sLens, r.lens, smooth, dt);
        if (resized) restPose(r, r.to);
        now.pos.copy(r.to.pos); now.yaw = r.to.yaw + r.sYaw; now.pitch = r.to.pitch + r.sPitch; now.fov = r.to.fov / r.sLens;
      }
      g.dragX = g.dragY = g.keyX = g.keyY = 0; g.zoom = 1;
    }
    g.acted = false;

    camera.position.copy(now.pos);
    camera.rotation.set(now.pitch, now.yaw + Math.PI, r.roll, 'YXZ');
    camera.fov = now.fov; camera.aspect = aspect; camera.far = 1600;
    // From 500 m away a 0.3 m near plane leaves too little depth precision for pitch markings and steps.
    camera.near = Math.max(0.3, (now.pos.y - LINES.roof.yIn - 8) * 0.12);
    camera.updateProjectionMatrix(); camera.updateMatrixWorld();

    // Above its own level the roof would cut across the lens, so it only fades in once the camera is under it.
    U.roof.value = r.levels[0] * (1 - smoothstep(now.pos.y, LINES.roof.yOut - 1.5, LINES.roof.yIn));
    U.haze.value = r.levels[1]; U.focus.value = r.levels[2];

    // Blur spreads from the point the camera is travelling to, or away from.
    MOTION.strength.value = reduced ? 0 : speed;
    const v = r.velocity.subVectors(now.pos, r.last); r.last.copy(now.pos);
    let cx = 0.5, cy = 0.5;
    if (speed > 0 && v.lengthSq() > 1e-6) {
      v.normalize().multiplyScalar(100).add(now.pos).project(camera);
      if (Number.isFinite(v.x) && Number.isFinite(v.y)) { cx = clamp(v.x * 0.5 + 0.5, 0.1, 0.9); cy = clamp(v.y * 0.5 + 0.5, 0.1, 0.9); }
    }
    MOTION.centre.value.set(damp(MOTION.centre.value.x, cx, 8, dt), damp(MOTION.centre.value.y, cy, 8, dt));

    const label = LABEL.el, at = s.hovered === null || r.kind !== 'overview' ? undefined : ANCHORS.get(s.hovered);
    if (label) {
      if (at) {
        const p = r.anchor.set(at[0], at[1], at[2]).project(camera), { width, height } = state.size;
        const x = clamp((p.x * 0.5 + 0.5) * width, 118, width - 118), y = clamp((0.5 - p.y * 0.5) * height, Math.min(200, height * 0.52), height - Math.min(150, height * 0.3));
        label.style.transform = `translate3d(${x.toFixed(1)}px,${y.toFixed(1)}px,0)`;
      }
      label.style.opacity = at ? '1' : '0';
    }
  });
  return null;
}
