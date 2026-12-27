import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { FullScreenQuad, Pass } from 'three/examples/jsm/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

/**
 * Guards the HDR buffer before bloom: any NaN/Inf pixel (an overflowing half
 * float, a degenerate vertex on some GPUs) would be blurred across the bloom
 * mips and tone-map to black, flashing the whole screen. Clamp and replace them.
 */
const SanitizeShader = {
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      bool bad = any(isnan(c)) || any(isinf(c));
      gl_FragColor = bad ? vec4(0.0, 0.0, 0.0, 1.0) : vec4(clamp(c.rgb, 0.0, 32.0), clamp(c.a, 0.0, 1.0));
    }`,
};
import { ARENA, FX } from '../config';

/**
 * The last touch, on the finished picture: the corners fall off a little (the eye goes to the
 * court), and contrast and colour get a slight lift. Works on display values.
 */
const GradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uVignette: { value: ARENA.grade.vignette },
    uContrast: { value: ARENA.grade.contrast },
    uSaturation: { value: ARENA.grade.saturation },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uVignette;
    uniform float uContrast;
    uniform float uSaturation;
    varying vec2 vUv;
    void main() {
      vec4 c = texture2D(tDiffuse, vUv);
      vec3 rgb = c.rgb;
      float l = dot(rgb, vec3(0.2126, 0.7152, 0.0722));
      rgb = mix(vec3(l), rgb, uSaturation);
      // an S-curve about mid grey
      rgb = mix(rgb, rgb * rgb * (3.0 - 2.0 * rgb), uContrast);
      vec2 d = vUv - 0.5;
      rgb *= 1.0 - uVignette * smoothstep(0.25, 0.95, dot(d, d) * 2.0);
      gl_FragColor = vec4(rgb, c.a);
    }`,
};

/**
 * The scene, then `SanitizeShader`. Only the scene has edges to smooth, so only what it is drawn into
 * takes several samples a pixel: a full-screen pass gives every sample of a pixel the same value.
 */
class ScenePass extends Pass {
  readonly target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4, resolveDepthBuffer: false });
  private readonly clean = new THREE.ShaderMaterial({
    uniforms: { tDiffuse: { value: this.target.texture } },
    vertexShader: SanitizeShader.vertexShader,
    fragmentShader: SanitizeShader.fragmentShader,
  });
  private readonly quad = new FullScreenQuad(this.clean);

  constructor(
    private readonly scene: THREE.Scene,
    public camera: THREE.Camera,
  ) {
    super();
  }

  override setSize(w: number, h: number): void {
    this.target.setSize(w, h);
  }

  override render(renderer: THREE.WebGLRenderer, writeBuffer: THREE.WebGLRenderTarget): void {
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(this.scene, this.camera);
    renderer.setRenderTarget(writeBuffer);
    this.quad.render(renderer);
    renderer.autoClear = auto;
  }

  override dispose(): void {
    this.target.dispose();
    this.clean.dispose();
    this.quad.dispose();
  }
}

/**
 * HDR pipeline: scene renders linear HDR, bloom only picks up pixels above
 * the threshold (effects are authored with intensities > 1, the arena is kept
 * below), then OutputPass tone-maps (ACES) and converts to sRGB, and a last pass grades the picture.
 */
export class Post {
  readonly composer: EffectComposer;
  readonly bloom: UnrealBloomPass;
  private scenePass: ScenePass;
  private grade: ShaderPass;
  enabled = true;
  /** 0..1: how far the colours are gone from the picture (the rewind slider: a picture that is not live) */
  grey = 0;
  private saturation = 1;
  /** drawn before the main view each frame (the floor's mirror image) */
  preRender: (() => void) | null = null;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera) {
    const size = renderer.getSize(new THREE.Vector2());
    const rt = new THREE.WebGLRenderTarget(size.x, size.y, {
      type: THREE.HalfFloatType,
      depthBuffer: false,
    });
    this.composer = new EffectComposer(renderer, rt);
    this.scenePass = new ScenePass(scene, camera);
    this.composer.addPass(this.scenePass);
    this.bloom = new UnrealBloomPass(
      new THREE.Vector2(Math.floor(size.x / 2), Math.floor(size.y / 2)),
      FX.bloomStrength,
      FX.bloomRadius,
      FX.bloomThreshold,
    );
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.grade);
  }

  /** change MSAA on what the scene is drawn into (it is re-created on next use) */
  setSamples(n: number): void {
    const rt = this.scenePass.target;
    if (rt.samples === n) return;
    rt.samples = n;
    rt.dispose();
  }

  /** the venue's grade: darker corners, contrast, saturation */
  setGrade(g: { vignette: number; contrast: number; saturation: number }): void {
    this.grade.uniforms.uVignette.value = g.vignette;
    this.grade.uniforms.uContrast.value = g.contrast;
    this.saturation = g.saturation;
  }

  setCamera(cam: THREE.Camera): void {
    this.scenePass.camera = cam;
  }

  setSize(w: number, h: number): void {
    this.composer.setSize(w, h);
    this.bloom.resolution.set(Math.floor(w / 2), Math.floor(h / 2));
  }

  render(dt: number): void {
    this.grade.uniforms.uSaturation.value = this.saturation * (1 - this.grey);
    this.preRender?.();
    this.composer.render(dt);
  }
}
