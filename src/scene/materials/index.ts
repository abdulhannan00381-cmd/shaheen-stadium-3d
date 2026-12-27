import * as THREE from 'three';
import { LINES, TIERS } from '@/lib/stadium/spec';
import { PALETTE, type QualitySettings } from '../shared';
import { aisleColor, clubSeatMaps, concreteMaps, macroMap, rowMarks, seatMaps, sheetMaps, wearRough, type Bytes } from './maps';

/**
 * Names are the contract. All UVs are in metres (u along the bowl, v up or outward), so textures repeat at true scale.
 * Exceptions: seat, clubSeat and marks use an atlas. On terrace, v = 0 is the front of a tread or the foot of a riser. Aisle wear lines up when u = 0 is one side of the aisle and
 * v = 0 is a tread's front edge; with other origins it reads as faint uneven wear.
 */
export interface StadiumMaterials {
  /** rows of the stands: treads with a nosing, risers, and the shade under the seats */ terrace: THREE.MeshStandardMaterial;
  /** other bare concrete: parapets, stair heads, rim */ concrete: THREE.MeshStandardMaterial;
  /** business class carpet, with a light line along each step */ clubFloor: THREE.MeshStandardMaterial;
  /** pale concrete stair treads with painted nosings */ aisle: THREE.MeshStandardMaterial;
  /** enamel row numbers on the stair risers */ marks: THREE.MeshStandardMaterial;
  /** fascias, walls behind boards */ fascia: THREE.MeshStandardMaterial;
  /** near-black painted steel: rim, trusses, fins */ steel: THREE.MeshStandardMaterial;
  /** satin handrails */ rail: THREE.MeshStandardMaterial;
  /** lounge and balustrade glass */ glass: THREE.MeshStandardMaterial;
  /** blue moulded plastic and vinyl pads, one atlas; instance colour multiplies it */ seat: THREE.MeshStandardMaterial;
  /** business class leather and trim, one atlas; instance colour multiplies the leather */ clubSeat: THREE.MeshStandardMaterial;
  /** roof skin, seen from below */ roofSkin: THREE.MeshStandardMaterial;
  /** white goal frames and paint */ paint: THREE.MeshStandardMaterial;
  /** lounge rooms, warm and lit */ interior: THREE.MeshStandardMaterial;
  /** stairway walls and floors, lit only by their own strip */ stairwell: THREE.MeshStandardMaterial;
  /** stairway light fitting */ strip: THREE.MeshStandardMaterial;
}

const SHEET_TILE = 2.4, MACRO_TILE = 37, CARPET_TILE = 0.7, NOSING = 0.05;
/** Width of the radial stairs, which is what one aisle texture covers. */
export const STAIR_WIDTH = 1.1;

function texture(data: Bytes, size: number, format: THREE.PixelFormat, tileU = 1, tileV = tileU, srgb = false) {
  const t = new THREE.DataTexture(data, size, size, format);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  // R8 and RG8 rows are not always a multiple of the default 4 bytes.
  t.unpackAlignment = 1;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.repeat.set(1 / tileU, 1 / tileV);
  t.needsUpdate = true;
  return t;
}
/** Same pixels at another scale; three uploads the shared source once. */
function rescale(t: THREE.Texture, tile: number) {
  const c = t.clone();
  c.repeat.set(1 / tile, 1 / tile);
  return c;
}

/** Divide out the map's average, so a surface keeps its palette colour on average. */
function balanced(hex: string, map: Bytes) {
  const sum = [0, 0, 0], c = new THREE.Color(), step = 4 * 61;
  let n = 0;
  for (let i = 0; i < map.length; i += step, n++) {
    c.setRGB(map[i] / 255, map[i + 1] / 255, map[i + 2] / 255, THREE.SRGBColorSpace);
    sum[0] += c.r; sum[1] += c.g; sum[2] += c.b;
  }
  const out = new THREE.Color(hex);
  return out.setRGB((out.r * n) / sum[0], (out.g * n) / sum[1], (out.b * n) / sum[2]);
}

/**
 * Large-scale variation, plus the mark stored in the colour map's alpha: `upright` tints it on vertical faces,
 * `level` on horizontal ones. Strengths are uniforms, so every weathered material shares one program.
 */
function weather(m: THREE.MeshStandardMaterial, macro: THREE.Texture, tile: number, amount: number, upright: number, level: number) {
  const uMacro = { value: macro }, uWeather = { value: new THREE.Vector4(tile / MACRO_TILE, amount, upright, level) };
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uMacro = uMacro;
    shader.uniforms.uWeather = uWeather;
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform sampler2D uMacro;\nuniform vec4 uWeather;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
	float levelFace = abs( ( vec4( nonPerturbedNormal, 0.0 ) * viewMatrix ).y );
	diffuseColor.rgb *= 1.0 + uWeather.y * ( texture2D( uMacro, vMapUv * uWeather.x ).r - 0.5 )
		+ sampledDiffuseColor.a * mix( uWeather.z, uWeather.w, levelFace );`);
  };
}

/**
 * From the overview a row of seats is about two pixels deep, so dark treads between bright seats beat against the pixel grid.
 * With distance the treads take the colour of the seats above them, which is what a filtered image would show.
 */
function blendUnderSeats(m: THREE.MeshStandardMaterial, key = 'arden-terrace', from = 190, to = 330) {
  const before = m.onBeforeCompile;
  const uStand = { value: new THREE.Color(PALETTE.seat).multiplyScalar(0.62) }, uClub = { value: new THREE.Color(PALETTE.clubSeat).multiplyScalar(0.7) };
  const uClubY = { value: new THREE.Vector2(LINES.clubFascia.y0, LINES.upperFascia.y0) };
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer);
    Object.assign(shader.uniforms, { uStand, uClub, uClubY });
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying float vHeight;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvHeight = position.y;');
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vHeight;\nuniform vec3 uStand, uClub;\nuniform vec2 uClubY;')
      .replace('#include <lights_physical_fragment>', `
	diffuseColor.rgb = mix( diffuseColor.rgb, vHeight > uClubY.x && vHeight < uClubY.y ? uClub : uStand, 0.85 * smoothstep( ${from.toFixed(1)}, ${to.toFixed(1)}, length( vViewPosition ) ) );
	#include <lights_physical_fragment>`);
  };
  m.customProgramCacheKey = () => key;
}
/**
 * Rows up close: a trowelled nosing with a groove behind it, and the shade that seats leave on the tread and at the foot of the riser.
 * It fades out before the lines are thin enough to shimmer; beyond that the far blend above takes over.
 */
function rowDetail(m: THREE.MeshStandardMaterial, tile: number) {
  const before = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer);
    // Runs before the far blend, which was put in front of the same chunk.
    shader.fragmentShader = shader.fragmentShader.replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
	float rowV = vMapUv.y * ${tile.toFixed(3)}, rowNear = 1.0 - smoothstep( 45.0, 110.0, length( vViewPosition ) );
	float rowLip = 1.0 - smoothstep( 0.044, 0.05, rowV ), rowCut = smoothstep( 0.05, 0.054, rowV ) * ( 1.0 - smoothstep( 0.06, 0.066, rowV ) );
	float rowShade = smoothstep( 0.16, 0.36, rowV ) * ( 1.0 - 0.35 * smoothstep( 0.62, 0.8, rowV ) );
	float rowFlat = step( 0.5, abs( ( vec4( nonPerturbedNormal, 0.0 ) * viewMatrix ).y ) );
	diffuseColor.rgb *= mix( 0.78 - 0.4 * exp( -9.0 * rowV ), ( 1.0 - 0.52 * rowShade ) * ( 1.0 + rowNear * ( 0.42 * rowLip - 0.5 * rowCut ) ), rowFlat );`);
  };
}
/** Safety paint on the stair nosings. From far off it settles to a pale edge, so the aisles stay clean lines. */
function stairPaint(m: THREE.MeshStandardMaterial) {
  const before = m.onBeforeCompile;
  m.onBeforeCompile = (shader, renderer) => {
    before.call(m, shader, renderer);
    shader.uniforms.uPaint = { value: new THREE.Color(PALETTE.nosing) };
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uPaint;')
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
	float paintFlat = step( 0.5, abs( ( vec4( nonPerturbedNormal, 0.0 ) * viewMatrix ).y ) );
	diffuseColor.rgb = mix( diffuseColor.rgb * mix( 0.7, 1.0, paintFlat ), uPaint * 0.86, paintFlat * sampledDiffuseColor.a * ( 0.95 - 0.7 * smoothstep( 60.0, 170.0, length( vViewPosition ) ) ) );`);
  };
  m.customProgramCacheKey = () => 'arden-stair';
}
/** Warm light line set into the front of each tread, and its spill on the carpet. Gone before it is thin enough to shimmer. */
function stepLight(m: THREE.MeshStandardMaterial, tile: number) {
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uStep = { value: new THREE.Color(PALETTE.concourse) };
    shader.fragmentShader = shader.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 uStep;')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
	float stepV = vMapUv.y * ${tile.toFixed(3)}, stepFlat = step( 0.5, abs( ( vec4( nonPerturbedNormal, 0.0 ) * viewMatrix ).y ) );
	totalEmissiveRadiance += uStep * stepFlat * ( 1.0 - smoothstep( 30.0, 60.0, length( vViewPosition ) ) )
		* ( 1.6 * smoothstep( 0.02, 0.026, stepV ) * ( 1.0 - smoothstep( 0.038, 0.044, stepV ) ) + 0.09 * exp( -7.0 * stepV ) );`);
  };
}

function build(low: boolean, high: boolean): { materials: StadiumMaterials; textures: THREE.Texture[] } {
  // Only concrete and the club seat are seen close enough to need more than 128. A 512 concrete map takes most of
  // the generation time, so it is kept for high; the smaller one covers less ground at a similar texel size.
  const big = high ? 512 : 256, slab = high ? 4 : 2.8, pad = low ? 256 : 512, small = 128;
  const textures: THREE.Texture[] = [];
  const keep = <T extends THREE.Texture>(t: T) => { textures.push(t); return t; };
  const color = (d: Bytes, s: number, u = 1, v = u) => keep(texture(d, s, THREE.RGBAFormat, u, v, true));
  const normal = (d: Bytes, s: number, u = 1) => keep(texture(d, s, THREE.RGBAFormat, u));
  const rough = (d: Bytes, s: number, u = 1) => keep(texture(d, s, THREE.RGFormat, u));
  const at = (t: THREE.Texture, tile: number) => keep(rescale(t, tile));
  const std = (p: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial(p);
  const bump = (v: number) => new THREE.Vector2(v, v);

  const macro = keep(texture(macroMap(64), 64, THREE.RedFormat));
  const con = concreteMaps(big), conC = color(con.color, big, slab), conN = normal(con.normal, big, slab), conR = rough(con.rough, big, slab);
  const tread = TIERS.lower.tread, stair = aisleColor(256, NOSING / tread);
  const wear = rough(wearRough(small), small, 1.5);
  const sheet = sheetMaps(small), seat = seatMaps(pad), club = clubSeatMaps(pad);

  const materials: StadiumMaterials = {
    terrace: std({ color: balanced(PALETTE.concrete, con.color), map: conC, normalMap: conN, normalScale: bump(0.5), roughnessMap: conR, roughness: 1 }),
    concrete: std({ color: balanced(PALETTE.concrete, con.color), map: conC, normalMap: conN, normalScale: bump(0.5), roughnessMap: conR, roughness: 1 }),
    clubFloor: std({ color: balanced(PALETTE.clubFloor, con.color), map: at(conC, CARPET_TILE), normalMap: at(conN, CARPET_TILE), normalScale: bump(0.8), roughness: 1 }),
    aisle: std({ color: balanced(PALETTE.aisle, stair), map: color(stair, 256, STAIR_WIDTH, tread), normalMap: at(conN, 2), normalScale: bump(0.35), roughnessMap: at(conR, 2), roughness: 0.97 }),
    marks: std({ color: '#e6e6e6', map: color(rowMarks(256), 256), roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 }),
    fascia: std({ color: balanced('#2a3033', con.color), map: at(conC, 3), normalMap: at(conN, 3), normalScale: bump(0.2), roughnessMap: at(conR, 3), roughness: 0.82 }),
    steel: std({ color: PALETTE.rim, roughnessMap: wear, roughness: 0.62, metalness: 0.55 }),
    rail: std({ color: '#a4abab', roughnessMap: at(wear, 0.4), roughness: 0.62, metalness: 0.75 }),
    // See-through enough for the lounge glow and the pitch beyond a balustrade; one pass, no depth, so panes never hide each other.
    glass: std({ color: '#141b1d', roughnessMap: at(wear, 2.5), roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }),
    seat: std({ color: '#ffffff', map: color(seat.color, pad), normalMap: normal(seat.normal, pad), normalScale: bump(0.55), roughnessMap: rough(seat.rough, pad), roughness: 0.92 }),
    clubSeat: std({ color: '#ffffff', map: color(club.color, pad), normalMap: normal(club.normal, pad), normalScale: bump(0.7), roughnessMap: rough(club.rough, pad), roughness: 1 }),
    roofSkin: std({ color: balanced('#333a3d', sheet.color), map: color(sheet.color, small, SHEET_TILE), normalMap: normal(sheet.normal, small, SHEET_TILE), normalScale: bump(0.5), roughnessMap: at(wear, SHEET_TILE), roughness: 0.85, metalness: 0.2 }),
    paint: std({ color: '#f4f4f0', roughnessMap: at(wear, 0.8), roughness: 0.55 }),
    interior: std({ color: balanced('#858a86', con.color), map: at(conC, 3), normalMap: at(conN, 3), normalScale: bump(0.3), roughnessMap: at(conR, 3), roughness: 1, emissive: PALETTE.concourse, emissiveIntensity: 0.42 }),
    stairwell: std({ color: balanced('#4a5152', con.color), map: at(conC, 3), roughness: 1, emissive: PALETTE.concourse, emissiveIntensity: 0.05 }),
    strip: std({ color: '#000000', emissive: '#f4f7f2', emissiveIntensity: 2.2 }),
  };
  weather(materials.terrace, macro, slab, 0.2, -0.16, 0);
  rowDetail(materials.terrace, slab);
  // Across the bowl, lit risers glint between the heads of the seats, so the rows blend sooner than bare concrete.
  blendUnderSeats(materials.terrace, 'arden-rows', 60, 150);
  weather(materials.concrete, macro, slab, 0.22, -0.2, 0);
  blendUnderSeats(materials.concrete);
  stepLight(materials.clubFloor, CARPET_TILE);
  blendUnderSeats(materials.clubFloor, 'arden-carpet');
  weather(materials.aisle, macro, STAIR_WIDTH, 0.12, 0, 0);
  stairPaint(materials.aisle);
  weather(materials.fascia, macro, 3, 0.2, -0.12, 0);
  weather(materials.interior, macro, 3, 0.16, -0.15, 0);
  for (const [name, m] of Object.entries(materials)) m.name = name;
  return { materials, textures };
}

let cache: ReturnType<typeof build> | null = null;
/**
 * One shared set for the whole scene. Call from inside client components only.
 * The first call fixes the texture size: rebuilding on a quality change would orphan materials already in use.
 */
export function getMaterials(q?: QualitySettings): StadiumMaterials {
  return (cache ??= build(q?.seatDetail === 'lite', q?.ao === true)).materials;
}
export function disposeMaterials() {
  if (!cache) return;
  Object.values(cache.materials).forEach((m) => m.dispose());
  cache.textures.forEach((t) => t.dispose());
  cache = null;
}
