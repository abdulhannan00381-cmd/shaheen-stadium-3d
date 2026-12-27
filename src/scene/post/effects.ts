import * as THREE from 'three';
import { BlendFunction, BloomEffect, Effect, EffectAttribute, SMAAEffect, SMAAPreset } from 'postprocessing';
import { U } from '../shared';
import { MOTION } from './motion';

/** Dolly blur along the line to the flight's target. Clear at the target, strongest at the frame edge. */
export class MotionBlurEffect extends Effect {
  constructor() {
    super('MotionBlurEffect', /* glsl */ `
      uniform float strength;
      uniform vec2 centre;
      const int TAPS = 7;
      // Smear length as a fraction of the distance to the centre: about 4% of the frame in the corners.
      const float REACH = 0.06;
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        if (strength < 0.002) { outputColor = inputColor; return; }
        vec2 ray = uv - centre;
        // A target far outside the frame must not lengthen the smear.
        ray *= min(1.0, 0.8 / max(length(ray), 1e-4)) * REACH * min(strength, 1.0);
        // Per-pixel offset hides the steps between so few taps.
        float jitter = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        vec3 sum = vec3(0.0);
        for (int i = 0; i < TAPS; i++) sum += texture2D(inputBuffer, uv + ray * ((float(i) + jitter) / float(TAPS) - 0.5)).rgb;
        outputColor = vec4(sum / float(TAPS), inputColor.a);
      }`, {
      blendFunction: BlendFunction.SRC,
      // It reads neighbours from the input buffer, so it must run first in a merged pass.
      attributes: EffectAttribute.CONVOLUTION,
      uniforms: new Map<string, THREE.Uniform>([['strength', MOTION.strength as THREE.Uniform], ['centre', MOTION.centre as THREE.Uniform]]),
    });
  }
}

const LUMINANCE_READ = 'vec4 texel=texture2D(inputBuffer,vUv);';

/**
 * Bloom of surfaces whose luminance passes 1.0. With mipmap blur the library ignores its own resolutionScale,
 * so `half` sets the size of the threshold target and the mip chain directly.
 */
export class SceneBloomEffect extends BloomEffect {
  private readonly half: boolean;
  constructor(half: boolean) {
    // Half size with one level fewer keeps the same spread on screen.
    super({ blendFunction: BlendFunction.ADD, mipmapBlur: true, luminanceThreshold: 1, luminanceSmoothing: 0.08, intensity: 0.62, radius: 0.68, levels: half ? 5 : 6 });
    this.half = half;
    if (half) this.luminancePass.resolution.scale = 0.5;
    // Capped input: a floodlight bank glows without washing out half the frame, as it does in the reference.
    const m = this.luminanceMaterial;
    m.fragmentShader = m.fragmentShader.replace(LUMINANCE_READ, `${LUMINANCE_READ}texel.rgb=min(texel.rgb,vec3(9.0));`);
  }
  override setSize(width: number, height: number) {
    super.setSize(width, height);
    if (this.half) this['mipmapBlurPass'].setSize(Math.round(width / 2), Math.round(height / 2));
  }
}

/** Runs on tone-mapped colour in display space; the pass converts back to linear afterwards. */
export class GradeEffect extends Effect {
  constructor() {
    super('GradeEffect', /* glsl */ `
      uniform float roof;
      float grain(const in vec2 p) { return fract(52.9829189 * fract(dot(p, vec2(0.06711056, 0.00583715)))); }
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        vec3 c = clamp(inputColor.rgb, 0.0, 1.0);
        // Outside the picture is clear to its edges; the vignette and the violet shadows belong to the seat view.
        float seat = smoothstep(0.0, 1.0, roof);
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        // The tone map's toe takes the night sky almost to black; this gives back its violet.
        float shadow = 1.0 - l;
        shadow *= shadow;
        c += vec3(0.018, 0.021, 0.034) * shadow * shadow * seat;
        c *= mix(vec3(1.0), vec3(1.015, 1.0, 0.965), smoothstep(0.55, 1.0, l) * seat);
        // The same toe adds saturation, so the grade takes a little away.
        c = mix(vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), c, mix(1.0, 0.82, seat));
        c *= 1.0 - mix(0.05, 0.25, seat) * smoothstep(0.4, 1.0, length(uv - 0.5) * 1.41421);
        // Triangular noise of one 8-bit step, still in time, so that nothing shimmers at rest.
        vec3 n = vec3(grain(gl_FragCoord.xy), grain(gl_FragCoord.xy + 37.0), grain(gl_FragCoord.xy + 71.0))
               - vec3(grain(gl_FragCoord.yx + 113.0), grain(gl_FragCoord.yx + 157.0), grain(gl_FragCoord.yx + 193.0));
        // Alpha is 1 because additive materials leave other values, which would let the page show through.
        outputColor = vec4(clamp(c + n / 255.0, 0.0, 1.0), 1.0);
      }`, { blendFunction: BlendFunction.SRC, uniforms: new Map<string, THREE.Uniform>([['roof', U.roof as THREE.Uniform]]) });
    this.inputColorSpace = THREE.SRGBColorSpace;
  }
}

/** SMAA after the tone map. */
export class SceneSMAAEffect extends SMAAEffect {
  constructor() {
    super({ preset: SMAAPreset.MEDIUM });
    // The library also asks for depth, which only predication uses. Dropping it saves a depth copy per frame.
    this.setAttributes(EffectAttribute.CONVOLUTION);
    // The input is linear, where the fixed threshold misses edges between dark surfaces. A square root is close to display values.
    const m = this.edgeDetectionMaterial;
    m.fragmentShader = m.fragmentShader.replace(/texture2D\(inputBuffer,(\w+)\)\.rgb/g, 'sqrt(texture2D(inputBuffer,$1).rgb)');
  }
}
