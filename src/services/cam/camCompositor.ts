/**
 * KLYX Cam — Unified Live Preview + Export Frame Compositor (K25).
 *
 * Guarantees visual parity between live preview and exported video: both call the exact same
 * `renderCamFrame()` pipeline. Supports 9:16 cover crop, optional mirror, color mood presets
 * (via WebGL2 shader or Canvas 2D zero-`ctx.filter` fallback), film grain/vignette, grid guide
 * (preview-only), and the 12 deterministic lyric filters.
 */

import { computeCoverCropRect } from './cameraCapture';
import {
  renderLyricFilter,
  type ActiveLyricInput,
  type ArLyricPlacementMode,
  type FaceAnchorPoint,
  type LyricFilterId,
  type LyricFontStyle,
} from './lyricFilters';

export type CamColorPresetId =
  | 'natural'
  | 'iphone-vivid-warm'
  | 'rich-contrast'
  | 'silvertone-film'
  | 'golden-hour-halation'
  | 'soft-skin-glow'
  | 'night-flash'
  | 'viral-iphone'
  | 'warm-film'
  | 'cool-night'
  | 'bw-hifi'
  | 'emerald-glow';

export interface CamShaderUniforms {
  exposure: number;
  contrast: number;
  saturation: number;
  warmth: number;
  tint: number;
  sharpen: number;
  halation: number;
  skinGlow: number;
  flashFalloff: number;
  monochrome: number;
  vignette: number;
  grain: number;
}

export interface CamColorPreset {
  id: CamColorPresetId;
  label: string;
  category: 'iphone' | 'cinema' | 'signature';
  tint: string | null;
  vignetteAlpha: number;
  grainAlpha: number;
  monochrome?: boolean;
  halationAlpha?: number;
  flashSpotlight?: boolean;
  skinGlowAlpha?: number;
  shader: CamShaderUniforms;
}

export const CAM_COLOR_PRESETS: readonly CamColorPreset[] = [
  {
    id: 'natural',
    label: 'Clean Natural',
    category: 'signature',
    tint: null,
    vignetteAlpha: 0.14,
    grainAlpha: 0,
    shader: {
      exposure: 1.0,
      contrast: 1.02,
      saturation: 1.02,
      warmth: 0.0,
      tint: 0.0,
      sharpen: 0.14,
      halation: 0.0,
      skinGlow: 0.0,
      flashFalloff: 0.0,
      monochrome: 0.0,
      vignette: 0.14,
      grain: 0.0,
    },
  },
  {
    id: 'iphone-vivid-warm',
    label: 'iPhone Vivid Warm',
    category: 'iphone',
    tint: 'rgba(255, 206, 140, 0.11)',
    vignetteAlpha: 0.2,
    grainAlpha: 0.015,
    shader: {
      exposure: 1.04,
      contrast: 1.12,
      saturation: 1.24,
      warmth: 0.11,
      tint: 0.02,
      sharpen: 0.24,
      halation: 0.06,
      skinGlow: 0.08,
      flashFalloff: 0.0,
      monochrome: 0.0,
      vignette: 0.2,
      grain: 0.015,
    },
  },
  {
    id: 'rich-contrast',
    label: 'Rich Contrast',
    category: 'iphone',
    tint: 'rgba(18, 22, 32, 0.08)',
    vignetteAlpha: 0.28,
    grainAlpha: 0.018,
    shader: {
      exposure: 0.98,
      contrast: 1.26,
      saturation: 1.12,
      warmth: 0.03,
      tint: -0.01,
      sharpen: 0.28,
      halation: 0.0,
      skinGlow: 0.0,
      flashFalloff: 0.0,
      monochrome: 0.0,
      vignette: 0.28,
      grain: 0.018,
    },
  },
  {
    id: 'silvertone-film',
    label: 'Silvertone Film',
    category: 'cinema',
    tint: 'rgba(210, 222, 232, 0.08)',
    vignetteAlpha: 0.36,
    grainAlpha: 0.055,
    monochrome: true,
    shader: {
      exposure: 1.02,
      contrast: 1.28,
      saturation: 0.0,
      warmth: -0.02,
      tint: 0.01,
      sharpen: 0.22,
      halation: 0.08,
      skinGlow: 0.0,
      flashFalloff: 0.0,
      monochrome: 1.0,
      vignette: 0.36,
      grain: 0.055,
    },
  },
  {
    id: 'golden-hour-halation',
    label: 'Golden Hour Halation',
    category: 'cinema',
    tint: 'rgba(255, 158, 68, 0.14)',
    vignetteAlpha: 0.26,
    grainAlpha: 0.035,
    halationAlpha: 0.24,
    shader: {
      exposure: 1.05,
      contrast: 1.1,
      saturation: 1.18,
      warmth: 0.18,
      tint: 0.04,
      sharpen: 0.16,
      halation: 0.34,
      skinGlow: 0.14,
      flashFalloff: 0.0,
      monochrome: 0.0,
      vignette: 0.26,
      grain: 0.035,
    },
  },
  {
    id: 'soft-skin-glow',
    label: 'Soft Skin Glow',
    category: 'iphone',
    tint: 'rgba(255, 224, 210, 0.09)',
    vignetteAlpha: 0.18,
    grainAlpha: 0.032,
    skinGlowAlpha: 0.22,
    shader: {
      exposure: 1.06,
      contrast: 1.04,
      saturation: 1.08,
      warmth: 0.07,
      tint: 0.04,
      sharpen: 0.2,
      halation: 0.12,
      skinGlow: 0.32,
      flashFalloff: 0.0,
      monochrome: 0.0,
      vignette: 0.18,
      grain: 0.032,
    },
  },
  {
    id: 'night-flash',
    label: 'Night Flash Aesthetic',
    category: 'cinema',
    tint: 'rgba(180, 215, 255, 0.06)',
    vignetteAlpha: 0.56,
    grainAlpha: 0.048,
    flashSpotlight: true,
    shader: {
      exposure: 1.14,
      contrast: 1.24,
      saturation: 1.06,
      warmth: -0.05,
      tint: -0.02,
      sharpen: 0.3,
      halation: 0.1,
      skinGlow: 0.04,
      flashFalloff: 0.44,
      monochrome: 0.0,
      vignette: 0.54,
      grain: 0.048,
    },
  },
  {
    id: 'viral-iphone',
    label: 'iPhone 16 Pro Vivid',
    category: 'iphone',
    tint: 'rgba(255, 214, 153, 0.11)',
    vignetteAlpha: 0.24,
    grainAlpha: 0.025,
    shader: {
      exposure: 1.04,
      contrast: 1.14,
      saturation: 1.22,
      warmth: 0.09,
      tint: 0.01,
      sharpen: 0.26,
      halation: 0.05,
      skinGlow: 0.08,
      flashFalloff: 0.0,
      monochrome: 0.0,
      vignette: 0.24,
      grain: 0.025,
    },
  },
  {
    id: 'warm-film',
    label: 'Warm Sunset',
    category: 'cinema',
    tint: 'rgba(255, 168, 76, 0.13)',
    vignetteAlpha: 0.32,
    grainAlpha: 0.045,
    shader: {
      exposure: 1.02,
      contrast: 1.12,
      saturation: 1.14,
      warmth: 0.15,
      tint: 0.03,
      sharpen: 0.16,
      halation: 0.18,
      skinGlow: 0.06,
      flashFalloff: 0.0,
      monochrome: 0.0,
      vignette: 0.32,
      grain: 0.045,
    },
  },
  {
    id: 'cool-night',
    label: 'Cyber Noir',
    category: 'cinema',
    tint: 'rgba(56, 189, 248, 0.14)',
    vignetteAlpha: 0.36,
    grainAlpha: 0.04,
    shader: {
      exposure: 0.97,
      contrast: 1.2,
      saturation: 1.16,
      warmth: -0.14,
      tint: -0.04,
      sharpen: 0.24,
      halation: 0.12,
      skinGlow: 0.0,
      flashFalloff: 0.08,
      monochrome: 0.0,
      vignette: 0.36,
      grain: 0.04,
    },
  },
  {
    id: 'bw-hifi',
    label: 'Monokrom Hi-Fi',
    category: 'cinema',
    tint: 'rgba(11, 15, 12, 0.22)',
    vignetteAlpha: 0.38,
    grainAlpha: 0.06,
    monochrome: true,
    shader: {
      exposure: 1.0,
      contrast: 1.32,
      saturation: 0.0,
      warmth: 0.0,
      tint: 0.0,
      sharpen: 0.24,
      halation: 0.0,
      skinGlow: 0.0,
      flashFalloff: 0.0,
      monochrome: 1.0,
      vignette: 0.38,
      grain: 0.06,
    },
  },
  {
    id: 'emerald-glow',
    label: 'ReFourX Lime',
    category: 'signature',
    tint: 'rgba(184, 242, 29, 0.08)',
    vignetteAlpha: 0.28,
    grainAlpha: 0.03,
    shader: {
      exposure: 1.02,
      contrast: 1.14,
      saturation: 1.15,
      warmth: 0.02,
      tint: -0.06,
      sharpen: 0.22,
      halation: 0.08,
      skinGlow: 0.04,
      flashFalloff: 0.0,
      monochrome: 0.0,
      vignette: 0.28,
      grain: 0.03,
    },
  },
];

export function getColorPresetShaderUniforms(presetId: CamColorPresetId): CamShaderUniforms {
  const found = CAM_COLOR_PRESETS.find((p) => p.id === presetId) ?? CAM_COLOR_PRESETS[0];
  return found.shader;
}

// ============================================================================
// Hardware-Accelerated WebGL Fragment Shader Pipeline (1080p HD, Crisp Face)
// ============================================================================

export const CAM_VERTEX_SHADER_SRC = `
attribute vec2 a_pos;
attribute vec2 a_uv;
varying vec2 v_uv;
void main() {
  v_uv = a_uv;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

export const CAM_FRAGMENT_SHADER_SRC = `
precision mediump float;
varying vec2 v_uv;
uniform sampler2D u_tex;
uniform vec2 u_texel;
uniform vec4 u_crop; // sx, sy, sw, sh normalized
uniform float u_mirror;
uniform float u_time;
uniform float u_exposure;
uniform float u_contrast;
uniform float u_saturation;
uniform float u_warmth;
uniform float u_tint;
uniform float u_sharpen;
uniform float u_halation;
uniform float u_skinGlow;
uniform float u_flashFalloff;
uniform float u_monochrome;
uniform float u_vignette;
uniform float u_grain;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec2 mapUv(vec2 uv) {
  float x = mix(uv.x, 1.0 - uv.x, u_mirror);
  return vec2(u_crop.x + x * u_crop.z, u_crop.y + uv.y * u_crop.w);
}

void main() {
  vec2 suv = mapUv(v_uv);
  vec3 c = texture2D(u_tex, suv).rgb;

  // 1. Facial-sharpness-preserving unsharp mask (keeps eyes & edges crisp at 1080p)
  vec3 nL = texture2D(u_tex, suv + vec2(-u_texel.x, 0.0)).rgb;
  vec3 nR = texture2D(u_tex, suv + vec2( u_texel.x, 0.0)).rgb;
  vec3 nT = texture2D(u_tex, suv + vec2(0.0, -u_texel.y)).rgb;
  vec3 nB = texture2D(u_tex, suv + vec2(0.0,  u_texel.y)).rgb;
  vec3 blur4 = (nL + nR + nT + nB) * 0.25;
  vec3 detail = c - blur4;
  c = clamp(c + detail * u_sharpen * 1.4, 0.0, 1.0);

  // 2. Soft Skin Glow: warm-skin hue mask lifts subtle diffuse glow without softening eyes
  if (u_skinGlow > 0.001) {
    float skinMask = smoothstep(0.04, 0.22, c.r - c.b) * smoothstep(0.18, 0.72, c.r) * (1.0 - smoothstep(0.06, 0.16, length(detail)));
    vec3 glowCol = mix(c, clamp(blur4 * 1.12 + vec3(0.03, 0.015, 0.01), 0.0, 1.0), u_skinGlow * 0.55 * skinMask);
    c = glowCol;
  }

  // 3. Golden Hour Halation: red-amber highlight bloom around bright speculars
  if (u_halation > 0.001) {
    vec3 h1 = texture2D(u_tex, suv + vec2( u_texel.x * 3.0,  u_texel.y * 2.0)).rgb;
    vec3 h2 = texture2D(u_tex, suv + vec2(-u_texel.x * 3.0, -u_texel.y * 2.0)).rgb;
    vec3 h3 = texture2D(u_tex, suv + vec2( u_texel.x * 2.0, -u_texel.y * 3.0)).rgb;
    vec3 h4 = texture2D(u_tex, suv + vec2(-u_texel.x * 2.0,  u_texel.y * 3.0)).rgb;
    vec3 wide = (h1 + h2 + h3 + h4) * 0.25;
    float bright = smoothstep(0.62, 0.96, dot(wide, vec3(0.299, 0.587, 0.114)));
    c = clamp(c + vec3(1.0, 0.48, 0.18) * bright * u_halation * 0.45, 0.0, 1.0);
  }

  // 4. Night Flash radial key-light falloff
  vec2 centered = v_uv - 0.5;
  float dist = length(centered * vec2(1.0, 1.15));
  if (u_flashFalloff > 0.001) {
    float flash = mix(1.0 + u_flashFalloff * 0.32, 1.0 - u_flashFalloff * 0.65, smoothstep(0.08, 0.78, dist));
    c *= flash;
  }

  // 5. Exposure, warmth, tint, S-curve contrast & vibrance/saturation
  c *= u_exposure;
  c.r += u_warmth * 0.16;
  c.b -= u_warmth * 0.14;
  c.g += u_tint * 0.08;

  // Filmic S-curve contrast
  vec3 sCurve = c * c * (3.0 - 2.0 * c);
  c = mix(c, sCurve, clamp((u_contrast - 1.0) * 1.4, 0.0, 0.85));
  c = (c - 0.5) * u_contrast + 0.5;

  float luma = dot(clamp(c, 0.0, 1.0), vec3(0.2126, 0.7152, 0.0722));
  c = mix(vec3(luma), c, u_saturation);

  // 6. Silvertone monochrome pass with silver-halide tone curve
  if (u_monochrome > 0.001) {
    float silver = smoothstep(0.03, 0.97, luma);
    vec3 silverRgb = vec3(silver * 0.98, silver * 0.99, silver * 1.02);
    c = mix(c, silverRgb, u_monochrome);
  }

  // 7. Vignette & subtle deterministic film grain
  float vig = smoothstep(0.36, 0.86, dist);
  c *= 1.0 - vig * u_vignette;

  if (u_grain > 0.001) {
    float n = hash12(v_uv * 900.0 + fract(u_time * 0.037) * 131.0) - 0.5;
    c += n * u_grain * 0.9;
  }

  gl_FragColor = vec4(clamp(c, 0.0, 1.0), 1.0);
}
`;

/**
 * Hardware-accelerated WebGL fragment shader pipeline for KLYX Cam 1080p HD LUT grading.
 * Falls back cleanly when WebGL is unavailable and releases every GPU texture/program/context on `dispose()`.
 */
export class CamWebGLColorGrader {
  private canvas: HTMLCanvasElement | null = null;
  private gl: WebGLRenderingContext | null = null;
  private program: WebGLProgram | null = null;
  private texture: WebGLTexture | null = null;
  private posBuffer: WebGLBuffer | null = null;
  private uvBuffer: WebGLBuffer | null = null;
  private uniforms: Record<string, WebGLUniformLocation | null> = {};
  private ready = false;
  private disposed = false;

  constructor(canvasOverride?: HTMLCanvasElement | null, glOverride?: WebGLRenderingContext | null) {
    try {
      if (glOverride) {
        this.canvas = canvasOverride ?? null;
        this.gl = glOverride;
      } else if (typeof document !== 'undefined') {
        const c = canvasOverride ?? document.createElement('canvas');
        this.canvas = c;
        this.gl =
          (c.getContext('webgl', {
            alpha: false,
            antialias: false,
            depth: false,
            stencil: false,
            preserveDrawingBuffer: true,
            powerPreference: 'high-performance',
          }) as WebGLRenderingContext | null) ?? null;
      }
      if (this.gl) {
        this.initPipeline(this.gl);
      }
    } catch {
      this.ready = false;
    }
  }

  private compileShader(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
    const shader = gl.createShader(type);
    if (!shader) return null;
    gl.shaderSource(shader, src);
    gl.compileShader(shader);
    if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
      gl.deleteShader(shader);
      return null;
    }
    return shader;
  }

  private initPipeline(gl: WebGLRenderingContext): void {
    const vs = this.compileShader(gl, gl.VERTEX_SHADER, CAM_VERTEX_SHADER_SRC);
    const fs = this.compileShader(gl, gl.FRAGMENT_SHADER, CAM_FRAGMENT_SHADER_SRC);
    if (!vs || !fs) {
      if (vs) gl.deleteShader(vs);
      if (fs) gl.deleteShader(fs);
      return;
    }
    const program = gl.createProgram();
    if (!program) {
      gl.deleteShader(vs);
      gl.deleteShader(fs);
      return;
    }
    gl.attachShader(program, vs);
    gl.attachShader(program, fs);
    gl.linkProgram(program);
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
      gl.deleteProgram(program);
      return;
    }
    this.program = program;
    gl.useProgram(program);

    // Full-screen quad geometry
    const posBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, posBuf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
      gl.STATIC_DRAW
    );
    const aPos = gl.getAttribLocation(program, 'a_pos');
    if (aPos >= 0) {
      gl.enableVertexAttribArray(aPos);
      gl.vertexAttribPointer(aPos, 2, gl.FLOAT, false, 0, 0);
    }
    this.posBuffer = posBuf;

    const uvBuf = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, uvBuf);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      new Float32Array([0, 1, 1, 1, 0, 0, 0, 0, 1, 1, 1, 0]),
      gl.STATIC_DRAW
    );
    const aUv = gl.getAttribLocation(program, 'a_uv');
    if (aUv >= 0) {
      gl.enableVertexAttribArray(aUv);
      gl.vertexAttribPointer(aUv, 2, gl.FLOAT, false, 0, 0);
    }
    this.uvBuffer = uvBuf;

    const tex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    this.texture = tex;

    const uniformNames = [
      'u_tex',
      'u_texel',
      'u_crop',
      'u_mirror',
      'u_time',
      'u_exposure',
      'u_contrast',
      'u_saturation',
      'u_warmth',
      'u_tint',
      'u_sharpen',
      'u_halation',
      'u_skinGlow',
      'u_flashFalloff',
      'u_monochrome',
      'u_vignette',
      'u_grain',
    ];
    for (const name of uniformNames) {
      this.uniforms[name] = gl.getUniformLocation(program, name);
    }
    this.ready = true;
  }

  isReady(): boolean {
    return this.ready && !this.disposed && Boolean(this.gl && this.canvas);
  }

  renderFrame(
    source: HTMLVideoElement | HTMLCanvasElement | ImageBitmap,
    sourceWidth: number,
    sourceHeight: number,
    dstWidth: number,
    dstHeight: number,
    mirror: boolean,
    presetId: CamColorPresetId,
    enableGrainAndVignette: boolean,
    tMs: number
  ): HTMLCanvasElement | null {
    if (!this.isReady() || !this.gl || !this.canvas || !this.program || !this.texture) {
      return null;
    }
    const gl = this.gl;
    if (this.canvas.width !== dstWidth || this.canvas.height !== dstHeight) {
      this.canvas.width = dstWidth;
      this.canvas.height = dstHeight;
    }
    gl.viewport(0, 0, dstWidth, dstHeight);
    gl.useProgram(this.program);

    gl.activeTexture(gl.TEXTURE0);
    gl.bindTexture(gl.TEXTURE_2D, this.texture);
    gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, source as TexImageSource);

    const crop = computeCoverCropRect(sourceWidth, sourceHeight, dstWidth, dstHeight);
    const u = getColorPresetShaderUniforms(presetId);

    gl.uniform1i(this.uniforms.u_tex, 0);
    gl.uniform2f(this.uniforms.u_texel, 1 / Math.max(1, sourceWidth), 1 / Math.max(1, sourceHeight));
    gl.uniform4f(
      this.uniforms.u_crop,
      crop.sx / Math.max(1, sourceWidth),
      crop.sy / Math.max(1, sourceHeight),
      crop.sw / Math.max(1, sourceWidth),
      crop.sh / Math.max(1, sourceHeight)
    );
    gl.uniform1f(this.uniforms.u_mirror, mirror ? 1.0 : 0.0);
    gl.uniform1f(this.uniforms.u_time, tMs * 0.001);
    gl.uniform1f(this.uniforms.u_exposure, u.exposure);
    gl.uniform1f(this.uniforms.u_contrast, u.contrast);
    gl.uniform1f(this.uniforms.u_saturation, u.saturation);
    gl.uniform1f(this.uniforms.u_warmth, u.warmth);
    gl.uniform1f(this.uniforms.u_tint, u.tint);
    gl.uniform1f(this.uniforms.u_sharpen, u.sharpen);
    gl.uniform1f(this.uniforms.u_halation, enableGrainAndVignette ? u.halation : u.halation * 0.4);
    gl.uniform1f(this.uniforms.u_skinGlow, u.skinGlow);
    gl.uniform1f(this.uniforms.u_flashFalloff, u.flashFalloff);
    gl.uniform1f(this.uniforms.u_monochrome, u.monochrome);
    gl.uniform1f(this.uniforms.u_vignette, enableGrainAndVignette ? u.vignette : u.vignette * 0.4);
    gl.uniform1f(this.uniforms.u_grain, enableGrainAndVignette ? u.grain : 0.0);

    gl.drawArrays(gl.TRIANGLES, 0, 6);
    return this.canvas;
  }

  /**
   * Releases all GPU textures, buffers, shader programs, and explicitly loses the WebGL context
   * so closing KLYX Cam leaves zero GPU memory leaks.
   */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.ready = false;
    const gl = this.gl;
    if (gl) {
      try {
        if (this.texture) gl.deleteTexture(this.texture);
        if (this.posBuffer) gl.deleteBuffer(this.posBuffer);
        if (this.uvBuffer) gl.deleteBuffer(this.uvBuffer);
        if (this.program) gl.deleteProgram(this.program);
        const loseExt = gl.getExtension('WEBGL_lose_context');
        if (loseExt) loseExt.loseContext();
      } catch {
        // Safe ignore on already-lost context
      }
    }
    this.texture = null;
    this.posBuffer = null;
    this.uvBuffer = null;
    this.program = null;
    this.uniforms = {};
    this.gl = null;
    if (this.canvas) {
      this.canvas.width = 0;
      this.canvas.height = 0;
      this.canvas = null;
    }
  }
}

export interface CamFrameState {
  videoSource: HTMLVideoElement | HTMLCanvasElement | ImageBitmap | null;
  sourceWidth: number;
  sourceHeight: number;
  mirror: boolean;
  colorPreset: CamColorPresetId;
  enableGrainAndVignette: boolean;
  /** Grid guide is shown ONLY in live preview (never baked into exported video) */
  showGridGuide: boolean;
  lyricFilter: LyricFilterId;
  lyricInput: ActiveLyricInput;
  lyricSizeScale: number;
  lyricFontStyle: LyricFontStyle;
  lyricAccentColor?: string;
  beatEnergy: number;
  faceAnchor: FaceAnchorPoint | null;
  /** Optional Face-Tracked AR lyric placement mode */
  arPlacementMode?: ArLyricPlacementMode;
  /** Optional hardware-accelerated WebGL LUT shader grader */
  webglGrader?: CamWebGLColorGrader | null;
  particleMultiplier?: number;
  /** Optional Viral iPhone Dynamic Island music banner drawn cleanly at top of frame */
  viralIphoneBanner?: {
    active: boolean;
    title: string;
    artist: string;
  };
  /** Optional Hand Pose burst animation state */
  poseBurst?: {
    kind: 'palm' | 'point';
    ageMs: number;
  } | null;
}

function drawViralIphoneDynamicIsland(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  title: string,
  artist: string,
  beatEnergy: number,
  tMs: number
): void {
  ctx.save();
  const pillW = Math.min(w * 0.78, 620);
  const pillH = Math.max(54, Math.round(Math.min(w, h) * 0.072));
  const x = (w - pillW) / 2;
  const y = Math.max(26, Math.round(h * 0.038));
  const r = pillH / 2;

  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + pillW - r, y);
  ctx.quadraticCurveTo(x + pillW, y, x + pillW, y + r);
  ctx.quadraticCurveTo(x + pillW, y + pillH, x + pillW - r, y + pillH);
  ctx.lineTo(x + r, y + pillH);
  ctx.quadraticCurveTo(x, y + pillH, x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
  ctx.fillStyle = 'rgba(6, 6, 6, 0.86)';
  ctx.fill();
  ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Lime artwork badge dot on left
  const badgeSize = pillH - 18;
  ctx.fillStyle = '#B8F21D';
  ctx.fillRect(x + 12, y + 9, badgeSize, badgeSize);

  // Title & Artist
  const textX = x + 22 + badgeSize;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = '#FFFFFF';
  ctx.font = `700 ${Math.round(pillH * 0.28)}px system-ui, -apple-system, sans-serif`;
  ctx.fillText((title || 'KLYX Audio').slice(0, 26), textX, y + pillH * 0.37);
  ctx.fillStyle = 'rgba(255, 255, 255, 0.65)';
  ctx.font = `500 ${Math.round(pillH * 0.22)}px system-ui, -apple-system, sans-serif`;
  ctx.fillText((artist || 'Now Playing').slice(0, 28), textX, y + pillH * 0.68);

  // Live animated #B8F21D waveform bars on right
  const bars = 4;
  const barW = 4;
  const barGap = 4;
  const startBarsX = x + pillW - 18 - bars * (barW + barGap);
  for (let i = 0; i < bars; i++) {
    const wave = 0.35 + 0.65 * Math.abs(Math.sin(tMs * 0.008 + i * 1.15 + beatEnergy * 3));
    const bh = Math.max(6, Math.round(pillH * 0.45 * wave));
    ctx.fillStyle = '#B8F21D';
    ctx.fillRect(startBarsX + i * (barW + barGap), y + (pillH - bh) / 2, barW, bh);
  }
  ctx.restore();
}

function drawDeterministicGrain(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  tMs: number,
  alpha: number
): void {
  if (alpha <= 0) return;
  ctx.save();
  const seedBase = Math.floor(tMs / 42) * 1103515245 + 12345;
  const dotCount = 120;
  for (let i = 0; i < dotCount; i++) {
    const s = Math.imul(seedBase ^ (i * 2654435761), 1597334677) >>> 0;
    const x = (s % 1000) / 1000 * w;
    const y = ((s >>> 10) % 1000) / 1000 * h;
    const bright = (s & 1) === 1;
    ctx.fillStyle = bright ? `rgba(255,255,255,${alpha})` : `rgba(0,0,0,${alpha})`;
    ctx.fillRect(x, y, 2, 2);
  }
  ctx.restore();
}

function drawVignette(ctx: CanvasRenderingContext2D, w: number, h: number, alpha: number): void {
  if (alpha <= 0) return;
  ctx.save();
  const grad = ctx.createRadialGradient(
    w * 0.5,
    h * 0.5,
    Math.min(w, h) * 0.34,
    w * 0.5,
    h * 0.5,
    Math.max(w, h) * 0.72
  );
  grad.addColorStop(0, 'rgba(0,0,0,0)');
  grad.addColorStop(1, `rgba(6,9,7,${alpha})`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, w, h);
  ctx.restore();
}

function drawRuleOfThirdsGrid(ctx: CanvasRenderingContext2D, w: number, h: number): void {
  ctx.save();
  ctx.strokeStyle = 'rgba(244, 247, 244, 0.22)';
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(w / 3, 0);
  ctx.lineTo(w / 3, h);
  ctx.moveTo((w * 2) / 3, 0);
  ctx.lineTo((w * 2) / 3, h);
  ctx.moveTo(0, h / 3);
  ctx.lineTo(w, h / 3);
  ctx.moveTo(0, (h * 2) / 3);
  ctx.lineTo(w, (h * 2) / 3);
  ctx.stroke();
  ctx.restore();
}

/**
 * Unified single-pass compositor shared by live preview & MediaRecorder export (K25).
 * Deliberately avoids `ctx.filter` so iOS Safari, Android WebView, and desktop render identically.
 */
export function renderCamFrame(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  state: CamFrameState,
  tMs: number
): { lyricDrawn: boolean; lyricFallbackReason?: string } {
  if (width <= 0 || height <= 0) {
    return { lyricDrawn: false, lyricFallbackReason: 'invalid-canvas-size' };
  }

  // 1. Background obsidian-green base
  ctx.save();
  ctx.fillStyle = '#0B0F0C';
  ctx.fillRect(0, 0, width, height);

  // 2. Camera frame with 9:16 cover crop, optional mirror, & WebGL 1080p LUT shader (if available)
  let usedWebGLGrading = false;
  if (state.videoSource && state.sourceWidth > 0 && state.sourceHeight > 0) {
    if (state.webglGrader?.isReady()) {
      const gradedCanvas = state.webglGrader.renderFrame(
        state.videoSource,
        state.sourceWidth,
        state.sourceHeight,
        width,
        height,
        state.mirror,
        state.colorPreset,
        state.enableGrainAndVignette,
        tMs
      );
      if (gradedCanvas && gradedCanvas.width > 0 && gradedCanvas.height > 0) {
        ctx.drawImage(gradedCanvas, 0, 0, width, height);
        usedWebGLGrading = true;
      }
    }

    if (!usedWebGLGrading) {
      const crop = computeCoverCropRect(state.sourceWidth, state.sourceHeight, width, height);
      if (crop.sw > 0 && crop.sh > 0) {
        ctx.save();
        if (state.mirror) {
          ctx.translate(width, 0);
          ctx.scale(-1, 1);
        }
        ctx.drawImage(
          state.videoSource as CanvasImageSource,
          crop.sx,
          crop.sy,
          crop.sw,
          crop.sh,
          0,
          0,
          width,
          height
        );
        ctx.restore();
      }
    }
  }

  // 3. Canvas 2D fallback grading when WebGL is unavailable (ZERO ctx.filter!)
  const preset = CAM_COLOR_PRESETS.find((p) => p.id === state.colorPreset) ?? CAM_COLOR_PRESETS[0];
  if (!usedWebGLGrading) {
    if (preset.monochrome) {
      ctx.save();
      ctx.globalCompositeOperation = 'saturation';
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }
    if (preset.tint) {
      ctx.fillStyle = preset.tint;
      ctx.fillRect(0, 0, width, height);
    }
    if (preset.halationAlpha && state.enableGrainAndVignette) {
      ctx.save();
      const hal = ctx.createRadialGradient(
        width * 0.5,
        height * 0.28,
        Math.min(width, height) * 0.08,
        width * 0.5,
        height * 0.35,
        Math.max(width, height) * 0.65
      );
      hal.addColorStop(0, `rgba(255, 165, 72, ${preset.halationAlpha})`);
      hal.addColorStop(0.55, `rgba(255, 110, 48, ${preset.halationAlpha * 0.35})`);
      hal.addColorStop(1, 'rgba(255, 110, 48, 0)');
      ctx.fillStyle = hal;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }
    if (preset.skinGlowAlpha && state.enableGrainAndVignette) {
      ctx.save();
      const glow = ctx.createRadialGradient(
        width * 0.5,
        height * 0.44,
        Math.min(width, height) * 0.05,
        width * 0.5,
        height * 0.44,
        Math.min(width, height) * 0.48
      );
      glow.addColorStop(0, `rgba(255, 226, 206, ${preset.skinGlowAlpha})`);
      glow.addColorStop(1, 'rgba(255, 226, 206, 0)');
      ctx.fillStyle = glow;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }
    if (preset.flashSpotlight) {
      ctx.save();
      const flash = ctx.createRadialGradient(
        width * 0.5,
        height * 0.42,
        Math.min(width, height) * 0.06,
        width * 0.5,
        height * 0.42,
        Math.max(width, height) * 0.68
      );
      flash.addColorStop(0, 'rgba(255, 255, 255, 0.16)');
      flash.addColorStop(0.45, 'rgba(255, 255, 255, 0)');
      flash.addColorStop(1, 'rgba(0, 0, 0, 0.52)');
      ctx.fillStyle = flash;
      ctx.fillRect(0, 0, width, height);
      ctx.restore();
    }
    if (state.enableGrainAndVignette) {
      drawVignette(ctx, width, height, preset.vignetteAlpha);
      drawDeterministicGrain(ctx, width, height, tMs, preset.grainAlpha);
    }
  }

  // 4. Optional preview-only composition grid
  if (state.showGridGuide) {
    drawRuleOfThirdsGrid(ctx, width, height);
  }

  // 4b. Optional Viral iPhone Dynamic Island music banner
  if (state.viralIphoneBanner?.active) {
    drawViralIphoneDynamicIsland(
      ctx,
      width,
      height,
      state.viralIphoneBanner.title,
      state.viralIphoneBanner.artist,
      state.beatEnergy,
      tMs
    );
  }

  // 4c. Optional Hand Pose spring burst ring
  if (state.poseBurst && state.poseBurst.ageMs < 750) {
    const progress = state.poseBurst.ageMs / 750;
    const radius = Math.min(width, height) * (0.14 + progress * 0.32);
    ctx.save();
    ctx.strokeStyle =
      state.poseBurst.kind === 'palm'
        ? `rgba(184, 242, 29, ${(1 - progress) * 0.7})`
        : `rgba(255, 255, 255, ${(1 - progress) * 0.65})`;
    ctx.lineWidth = 4 * (1 - progress * 0.6);
    ctx.beginPath();
    ctx.rect(width * 0.5 - radius, height * 0.5 - radius * 0.5, radius * 2, radius);
    ctx.stroke();
    ctx.restore();
  }

  // 5. Floating lyric filter overlay (always upright, never mirrored!)
  const burstScale =
    state.poseBurst && state.poseBurst.ageMs < 520
      ? 1 + Math.sin((state.poseBurst.ageMs / 520) * Math.PI) * 0.14
      : 1;
  const lyricResult = renderLyricFilter(ctx, state.lyricFilter, state.lyricInput, tMs, {
    width,
    height,
    sizeScale: state.lyricSizeScale * burstScale,
    fontStyle: state.lyricFontStyle,
    accentColor: state.lyricAccentColor,
    beatEnergy: state.beatEnergy,
    faceAnchor: state.faceAnchor,
    arPlacementMode: state.arPlacementMode,
    particleMultiplier: state.particleMultiplier,
  });

  ctx.restore();
  return {
    lyricDrawn: lyricResult.drawn,
    lyricFallbackReason: lyricResult.fallbackReason,
  };
}
