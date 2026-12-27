import * as THREE from 'three';
import { LIGHT_GLSL, SHADE } from './light';

/** Outline from the front bumper over the bonnet, windscreen, roof and rear window to the boot: z in car lengths, y in metres, half width in metres. */
const OUTLINE: [z: number, y: number, w: number][] = [
  [-0.5, 0.28, 0.8], [-0.5, 0.66, 0.84], [-0.21, 0.92, 0.88], [-0.03, 1.4, 0.64], [0.2, 1.43, 0.64], [0.38, 1.0, 0.86], [0.49, 0.94, 0.84], [0.5, 0.3, 0.8],
];
/** aPart: 0 paint with wheels drawn on, 1 glass, 2 the shade it stands in, 3 dark trim and tyres, 4 paint alone, 6 white lamp, 7 red lamp. */
type Quad = [number, number, number][];
class Body {
  pos: number[] = []; nor: number[] = []; part: number[] = []; index: number[] = [];
  /** Corners in order; the face turns away from the middle of the vehicle. */
  quad(p: Quad, k: number, toward: [number, number, number]) {
    const [a, b, c, d] = p.map((v) => new THREE.Vector3(...v)), n = c.clone().sub(a).cross(d.clone().sub(b)).normalize(), flip = n.dot(new THREE.Vector3(...toward)) < 0, base = this.pos.length / 3;
    if (flip) n.negate();
    for (const v of flip ? [d, c, b, a] : [a, b, c, d]) { this.pos.push(v.x, v.y, v.z); this.nor.push(n.x, n.y, n.z); this.part.push(k); }
    this.index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  }
  /** Box without an underside; top may be narrower and shifted along z. */
  box(x: number, y0: number, y1: number, z0: number, z1: number, k: number, top = 1, faces = 'lrfbt') {
    const t = x * top, P = (sx: number, y: number, z: number): [number, number, number] => [sx * (y === y1 ? t : x), y, z];
    if (faces.includes('l')) this.quad([P(-1, y0, z0), P(-1, y0, z1), P(-1, y1, z1), P(-1, y1, z0)], k, [-1, 0.01, 0]);
    if (faces.includes('r')) this.quad([P(1, y0, z0), P(1, y0, z1), P(1, y1, z1), P(1, y1, z0)], k, [1, 0.01, 0]);
    if (faces.includes('f')) this.quad([P(-1, y0, z0), P(1, y0, z0), P(1, y1, z0), P(-1, y1, z0)], k, [0, 0.01, -1]);
    if (faces.includes('b')) this.quad([P(-1, y0, z1), P(1, y0, z1), P(1, y1, z1), P(-1, y1, z1)], k, [0, 0.01, 1]);
    if (faces.includes('t')) this.quad([P(-1, y1, z0), P(1, y1, z0), P(1, y1, z1), P(-1, y1, z1)], k, [0, 1, 0]);
  }
  build() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('aPart', new THREE.Float32BufferAttribute(this.part, 1)); g.setIndex(this.index);
    return g;
  }
}
const flat = (x: number, z: number): Quad => [[-x, 0.04, -z], [-x, 0.04, z], [x, 0.04, z], [x, 0.04, -z]];
/** Touring coach, 12 m, front at -Z, true metres: one dark band of glass right round, a raked windscreen and a flush roof. */
export function coachGeometry() {
  const b = new Body();
  b.box(1.27, 0.35, 1.45, -6, 6, 4, 1, 'lrb'); b.box(1.27, 1.45, 2.75, -5.9, 6, 1, 0.985, 'lrb'); b.box(1.25, 2.75, 3.3, -5.45, 6, 4, 0.93, 'lrbt');
  b.quad([[-1.27, 0.35, -6], [1.27, 0.35, -6], [1.27, 1.2, -6.05], [-1.27, 1.2, -6.05]], 4, [0, 0, -1]);
  b.quad([[-1.27, 1.2, -6.05], [1.27, 1.2, -6.05], [1.2, 3.05, -5.45], [-1.2, 3.05, -5.45]], 1, [0, 0.3, -1]);
  b.quad([[-1.2, 3.05, -5.45], [1.2, 3.05, -5.45], [1.16, 3.3, -5.2], [-1.16, 3.3, -5.2]], 4, [0, 0.6, -1]);
  b.box(0.7, 3.3, 3.42, -1.2, 2.6, 1, 0.9);
  for (const z of [-3.9, 3.3]) b.box(1.29, 0, 0.95, z - 0.5, z + 0.5, 3, 1, 'lr');
  for (const x of [-0.9, 0.9]) { b.quad([[x - 0.25, 0.7, -6.06], [x + 0.25, 0.7, -6.06], [x + 0.25, 0.85, -6.07], [x - 0.25, 0.85, -6.07]], 6, [0, 0, -1]); b.quad([[x - 0.12, 0.7, 6.03], [x + 0.12, 0.7, 6.03], [x + 0.12, 1.3, 6.03], [x - 0.12, 1.3, 6.03]], 7, [0, 0, 1]); }
  b.quad(flat(1.4, 6.2), 2, [0, 1, 0]);
  return b.build();
}

/** A saloon in 38 triangles, front at -Z: metres across and up, one unit long. The shade is a dark plate a little larger than the car. */
export function carGeometry() {
  const pos: number[] = [], nor: number[] = [], part: number[] = [], index: number[] = [];
  const quad = (p: number[][], k: number) => {
    const [a, b, c, d] = p.map((v) => new THREE.Vector3(...(v as [number, number, number])));
    // Slopes are judged at a real car's length, or the squeezed z axis would tilt them.
    const real = (v: THREE.Vector3) => v.clone().multiply(new THREE.Vector3(1, 1, 4.5));
    const n = real(c).sub(real(a)).cross(real(d).sub(real(b))).normalize(), base = pos.length / 3;
    for (const v of [a, b, c, d]) { pos.push(v.x, v.y, v.z); nor.push(n.x, n.y, n.z); part.push(k); }
    index.push(base, base + 1, base + 2, base, base + 2, base + 3);
  };
  for (let i = 0; i + 1 < OUTLINE.length; i++) {
    const [z0, y0, w0] = OUTLINE[i], [z1, y1, w1] = OUTLINE[i + 1];
    quad([[-w0, y0, z0], [-w1, y1, z1], [w1, y1, z1], [w0, y0, z0]], i === 2 || i === 4 ? 1 : 0);
  }
  for (const s of [-1, 1]) {
    const side = (p: [number, number, number][], k: number) => quad((s > 0 ? p : [...p].reverse()).map(([z, y, w]) => [s * w, y, z]), k);
    side([[-0.5, 0.28, 0.8], [-0.5, 0.66, 0.84], [-0.21, 0.92, 0.88], [-0.21, 0.28, 0.88]], 0);
    side([[-0.21, 0.28, 0.88], [-0.21, 0.92, 0.88], [0.38, 1.0, 0.86], [0.38, 0.28, 0.86]], 0);
    side([[0.38, 0.28, 0.86], [0.38, 1.0, 0.86], [0.49, 0.94, 0.84], [0.5, 0.3, 0.8]], 0);
    side([[-0.21, 0.92, 0.88], [-0.03, 1.4, 0.64], [0.2, 1.43, 0.64], [0.38, 1.0, 0.86]], 1);
  }
  for (const [z, k] of [[-0.503, 6], [0.503, 7]] as const) { const q = [[-0.8, 0.56, z], [0.8, 0.56, z], [0.8, 0.7, z], [-0.8, 0.7, z]]; quad(k === 6 ? [...q].reverse() : q, k); }
  quad([[-1.12, 0.04, -0.54], [-1.12, 0.04, 0.54], [1.12, 0.04, 0.54], [1.12, 0.04, -0.54]], 2);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('aPart', new THREE.Float32BufferAttribute(part, 1));
  g.setIndex(index);
  return g;
}
/** Clear-coated paint, dark glass and lamps. The whole vehicle takes one reading of the building's shade; its own falls away from the sun. */
export const vehicleMaterial = () => new THREE.ShaderMaterial({
  toneMapped: false, uniforms: SHADE,
  vertexShader: /* glsl */ `
    attribute float aPart; attribute float aLight;
    varying vec3 vCol, vP, vFar; varying float vAway, vPart;
    ${LIGHT_GLSL}
    void main() {
      vec4 world = instanceMatrix * vec4(position, 1.0);
      vec3 n = normalize(mat3(instanceMatrix) * normal), eye = normalize(cameraPosition - world.xyz), home = instanceMatrix[3].xyz;
      vP = position; vPart = aPart;
      float sun = oCast(home + vec3(0.0, 2.6, 0.0)), up = max(n.y, 0.0), rim = pow(1.0 - max(dot(n, eye), 0.0), 4.0);
      vec3 light = oLight(n, sun) + oWarm * aLight * (0.2 + 0.5 * up), coat = oMirror(reflect(-eye, n), sun) * (0.04 + 0.6 * rim);
      if (aPart < 0.5 || (aPart > 3.5 && aPart < 4.5)) vCol = instanceColor * light + coat;
      else if (aPart < 1.5) vCol = vec3(0.010, 0.012, 0.014) + coat * 1.6;
      else if (aPart < 2.5) { vCol = vec3(0.018, 0.020, 0.022); world.xz -= oDir.xz / oDir.y * 0.55 * sun; }
      else if (aPart < 3.5) vCol = vec3(0.022, 0.023, 0.024) * light + coat * 0.2;
      else vCol = aPart < 6.5 ? vec3(1.7, 1.75, 1.7) : vec3(0.9, 0.03, 0.03);
      // What the whole vehicle comes to when its parts are under a pixel.
      vFar = instanceColor * (oLight(vec3(0.0, 1.0, 0.0), sun) + oWarm * aLight) * 0.55;
      vAway = oOut(world.xz);
      gl_Position = projectionMatrix * viewMatrix * world;
    }`,
  fragmentShader: /* glsl */ `
    varying vec3 vCol, vP, vFar; varying float vAway, vPart;
    ${LIGHT_GLSL}
    void main() {
      vec3 c = vCol; float px = fwidth(vP.x) + fwidth(vP.y);
      if (vPart < 0.5) {
        // Wheels and their arches, then the sill line.
        float wheel = min(length(vec2((vP.z + 0.32) * 4.5, vP.y - 0.32)), length(vec2((vP.z - 0.3) * 4.5, vP.y - 0.32)));
        c *= mix(0.12, 1.0, smoothstep(0.33, 0.38, wheel)) * mix(0.35, 1.0, smoothstep(0.3, 0.42, vP.y));
      }
      // From high up panes and wheels would flicker from pixel to pixel, so they sink part of the way into that tone.
      if (vPart < 1.5 || (vPart > 2.5 && vPart < 5.5)) c = mix(c, vFar, 0.35 * smoothstep(0.12, 0.34, px));
      gl_FragColor = vec4(oFade(c, vAway), 1.0);
    }`,
});
