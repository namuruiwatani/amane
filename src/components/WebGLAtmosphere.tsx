import { useEffect, useRef } from "react";
import * as THREE from "three";
import { ARTWORK_ASSETS } from "../music/types.ts";
import { audioPlayer } from "../music/audioPlayer.ts";
import { waterRipple } from "../utils/waterRipple.ts";

interface WebGLAtmosphereProps {
  depthRef: React.MutableRefObject<number>;
  mouseRef: React.MutableRefObject<{
    x: number;
    y: number;
    vx: number;
    vy: number;
  }>;
  waterEnabled: boolean;
  waterEnabledRef: React.MutableRefObject<boolean>;
  trackSequence: number;
  onWebGLStatus?: (active: boolean) => void;
}

function loadTextureImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = "anonymous";
    img.decoding = "async";
    img.onload = () => resolve(img);
    img.onerror = reject;
    img.src = src;
  });
}

function makeFallbackWhiteTexture(): THREE.DataTexture {
  const white = new Uint8Array([255, 255, 255, 255]);
  const tex = new THREE.DataTexture(white, 1, 1, THREE.RGBAFormat);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function makePlateTexture(img: HTMLImageElement): THREE.Texture {
  const tex = new THREE.Texture(img);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.minFilter = THREE.LinearFilter;
  tex.magFilter = THREE.LinearFilter;
  tex.generateMipmaps = false;
  tex.wrapS = THREE.ClampToEdgeWrapping;
  tex.wrapT = THREE.ClampToEdgeWrapping;
  tex.needsUpdate = true;
  return tex;
}

export function WebGLAtmosphere({
  depthRef,
  mouseRef,
  waterEnabled,
  waterEnabledRef,
  trackSequence,
  onWebGLStatus,
}: WebGLAtmosphereProps) {
  const mountRef = useRef<HTMLDivElement>(null);
  const statusCbRef = useRef(onWebGLStatus);
  const prevSeqRef = useRef(trackSequence);
  const reducedMotionRef = useRef(
    typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches,
  );

  useEffect(() => {
    statusCbRef.current = onWebGLStatus;
  }, [onWebGLStatus]);

  useEffect(() => {
    if (trackSequence !== prevSeqRef.current) {
      prevSeqRef.current = trackSequence;
      waterRipple.addDrop(0.5, 0.42, 2.8, -0.32);
    }
  }, [trackSequence]);

  const shouldRun = !reducedMotionRef.current || waterEnabled;

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    if (!shouldRun) {
      statusCbRef.current?.(false);
      return;
    }

    const detectWebGL = () => {
      try {
        const probe = document.createElement("canvas");
        const gl = probe.getContext("webgl2") || probe.getContext("webgl");
        if (!gl) return { unavailable: true, software: true };
        const ext = gl.getExtension("WEBGL_debug_renderer_info");
        const param = ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER;
        const gpu = String(gl.getParameter(param) ?? "");
        gl.getExtension("WEBGL_lose_context")?.loseContext();
        return {
          unavailable: false,
          software: /SwiftShader|llvmpipe|softpipe|Software|Basic Render/i.test(
            gpu,
          ),
        };
      } catch (error) {
        console.warn("WebGL capability probe failed:", error);
        return { unavailable: true, software: true };
      }
    };

    const caps = detectWebGL();
    if (caps.unavailable) {
      statusCbRef.current?.(false);
      return;
    }

    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: !caps.software,
        alpha: false,
        powerPreference: "high-performance",
      });
    } catch (error) {
      console.warn("WebGLRenderer initialization failed:", error);
      statusCbRef.current?.(false);
      return;
    }

    const isSoftwareGl = caps.software;
    const getPixelRatio = () => {
      if (isSoftwareGl) return 1;
      const isMobile =
        window.matchMedia("(pointer: coarse)").matches ||
        window.innerWidth < 768;
      return isMobile ? 1 : Math.min(window.devicePixelRatio || 1, 1.5);
    };
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(getPixelRatio());
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    container.appendChild(renderer.domElement);

    const onContextLost = (event: Event) => {
      event.preventDefault();
      console.warn(
        "WebGL atmosphere context lost; falling back to DOM plates.",
      );
      renderer.domElement.style.display = "none";
      if (!disposed) {
        statusCbRef.current?.(false);
      }
    };
    renderer.domElement.addEventListener(
      "webglcontextlost",
      onContextLost,
      false,
    );

    const scene = new THREE.Scene();
    const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

    const ownedTextures: THREE.Texture[] = [];
    const fallbackTex = makeFallbackWhiteTexture();
    ownedTextures.push(fallbackTex);

    const uniforms = {
      uTime: { value: 0 },
      uResolution: {
        value: new THREE.Vector2(window.innerWidth, window.innerHeight),
      },
      uDepth: { value: 0 },
      uAudioEnergy: { value: 0 },
      uParallax: { value: new THREE.Vector2(0, 0) },
      uRippleMap: { value: waterRipple.texture },
      uWaterMix: { value: waterEnabledRef.current ? 1 : 0 },
      uTexShards: { value: fallbackTex as THREE.Texture },
      uTexFlora: { value: fallbackTex as THREE.Texture },
      uTexSwallowA: { value: fallbackTex as THREE.Texture },
      uTexSwallowB: { value: fallbackTex as THREE.Texture },
      uAspectShards: { value: 1 },
      uAspectFlora: { value: 0.75 },
      uAspectSwallowA: { value: 1 },
      uAspectSwallowB: { value: 1 },
      uPlatesReady: { value: 0 },
    };

    const material = new THREE.ShaderMaterial({
      uniforms,
      depthWrite: false,
      depthTest: false,
      vertexShader: `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          gl_Position = vec4(position, 1.0);
        }
      `,
      fragmentShader: `
        #ifdef GL_FRAGMENT_PRECISION_HIGH
          precision highp float;
        #else
          precision mediump float;
        #endif
        varying vec2 vUv;

        uniform float uTime;
        uniform vec2 uResolution;
        uniform float uDepth;
        uniform float uAudioEnergy;
        uniform vec2 uParallax;
        uniform sampler2D uRippleMap;
        uniform float uWaterMix;

        uniform sampler2D uTexShards;
        uniform sampler2D uTexFlora;
        uniform sampler2D uTexSwallowA;
        uniform sampler2D uTexSwallowB;
        uniform float uAspectShards;
        uniform float uAspectFlora;
        uniform float uAspectSwallowA;
        uniform float uAspectSwallowB;
        uniform float uPlatesReady;

        float hash(vec2 p) {
          return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453123);
        }

        float noise(vec2 p) {
          vec2 i = floor(p);
          vec2 f = fract(p);
          vec2 u = f * f * (3.0 - 2.0 * f);
          return mix(
            mix(hash(i), hash(i + vec2(1.0, 0.0)), u.x),
            mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), u.x),
            u.y
          );
        }

        float fbm(vec2 p) {
          float v = 0.0;
          float a = 0.5;
          for (int i = 0; i < 3; i++) {
            v += a * noise(p);
            p = p * 2.04 + vec2(1.7, 9.2);
            a *= 0.5;
          }
          return v;
        }

        vec3 blendPlate(
          vec3 baseCol,
          sampler2D tex,
          vec2 fragPx,
          vec2 centerPx,
          float heightPx,
          float imgAspect,
          float angleRad,
          float flipX,
          float opacity,
          float contrastBoost
        ) {
          vec2 rel = fragPx - centerPx;
          float ca = cos(angleRad);
          float sa = sin(angleRad);
          vec2 rot = vec2(rel.x * ca - rel.y * sa, rel.x * sa + rel.y * ca);
          float widthPx = heightPx * imgAspect;
          vec2 uv = rot / vec2(widthPx, heightPx) + 0.5;
          if (flipX > 0.5) uv.x = 1.0 - uv.x;

          if (uv.x <= 0.002 || uv.x >= 0.998 || uv.y <= 0.002 || uv.y >= 0.998) {
            return baseCol;
          }

          vec3 texCol = texture2D(tex, uv).rgb;
          float edge = smoothstep(0.0, 0.04, min(uv.x, 1.0 - uv.x)) *
                       smoothstep(0.0, 0.04, min(uv.y, 1.0 - uv.y));

          texCol = clamp((texCol - 0.5) * contrastBoost + 0.54, 0.0, 1.0);
          float lum = dot(texCol, vec3(0.299, 0.587, 0.114));
          texCol = mix(texCol, vec3(1.0), smoothstep(0.91, 0.985, lum));

          vec3 multiplied = baseCol * texCol;
          return mix(baseCol, multiplied, opacity * edge);
        }

        void main() {
          vec2 uv = vUv;
          float w = max(1.0, uResolution.x);
          float h = max(1.0, uResolution.y);
          float aspect = w / h;

          vec2 slope = vec2(0.0);
          float waveH = 0.0;
          if (uWaterMix > 0.001) {
            vec4 rip = texture2D(uRippleMap, uv);
            slope = (rip.rg - 0.5) * 2.0 * uWaterMix;
            waveH = (rip.b - 0.5) * 2.0 * uWaterMix;
          }

          vec2 refractOffset = slope * vec2(0.026 / max(0.85, aspect * 0.72), 0.026);
          vec2 rUv = clamp(uv + refractOffset, 0.001, 0.999);

          vec2 p = vec2((rUv.x - 0.5) * aspect, rUv.y - 0.5);
          float t = uTime * (0.068 + uAudioEnergy * 0.032);
          vec2 q = p * (1.85 + uDepth * 0.30);
          float mist = fbm(q + vec2(t, -t * 0.42));
          float inkVein = fbm(q * 1.48 - vec2(t * 0.48, mist * 1.12));

          vec3 purePaper = vec3(0.984, 0.986, 0.987);
          vec3 softMist = vec3(0.936, 0.944, 0.949);
          vec3 inkShadow = vec3(0.892, 0.903, 0.912);
          vec3 coolHorizon = vec3(0.908, 0.920, 0.926);

          vec3 col = mix(purePaper, softMist, smoothstep(0.32, 0.85, mist) * 0.54);
          col = mix(col, inkShadow, smoothstep(0.55, 0.94, inkVein) * (0.26 + uAudioEnergy * 0.14));

          float floorBand = smoothstep(0.42, 0.04, rUv.y);
          col = mix(col, coolHorizon, floorBand * 0.30);

          if (uPlatesReady > 0.5) {
            vec2 fragPx = rUv * uResolution;
            float isWide = smoothstep(560.0, 760.0, w);
            float scaleD = 1.0 + uDepth * 0.11;

            float shardsH = mix(h * 0.66, h * 0.80, isWide) * scaleD;
            vec2 shardsCenter = vec2(
              w * mix(0.47, 0.50, isWide) - uParallax.x * 10.0,
              h * mix(0.24, 0.28, isWide) + sin(uTime * 0.52) * 7.0 + uParallax.y * 6.0
            );
            col = blendPlate(
              col, uTexShards, fragPx, shardsCenter, shardsH,
              uAspectShards, -uParallax.x * 0.015 + sin(uTime * 0.28) * 0.010, 0.0, 0.62, 1.08
            );

            float floraW = mix(w * 0.72, min(w * 0.44, 660.0), isWide) * (1.0 + uDepth * 0.13);
            float floraH = floraW / max(0.3, uAspectFlora);
            vec2 floraCenter = vec2(
              w * mix(0.86, 0.81, isWide) - uParallax.x * 16.0,
              h * mix(0.80, 0.78, isWide) + uParallax.y * 10.0
            );
            col = blendPlate(
              col, uTexFlora, fragPx, floraCenter, floraH,
              uAspectFlora, -0.10 + sin(uTime * 0.44) * 0.018 + uDepth * 0.05, 0.0, 0.70, 1.12
            );

            if (isWide > 0.05) {
              float echoW = min(w * 0.24, 330.0) * (1.0 + uDepth * 0.07);
              float echoH = echoW / max(0.3, uAspectFlora);
              vec2 echoCenter = vec2(
                w * 0.17 + uParallax.x * 10.0,
                h * 0.90 - uParallax.y * 8.0
              );
              col = blendPlate(
                col, uTexFlora, fragPx, echoCenter, echoH,
                uAspectFlora, 0.24 + cos(uTime * 0.38) * 0.018, 1.0, 0.36 * isWide, 1.08
              );
            }

            float swAH = mix(96.0, min(176.0, w * 0.125), isWide) * (1.0 + uDepth * 0.16);
            vec2 swACenter = vec2(
              w * mix(0.18, 0.17, isWide) - uParallax.x * 20.0 + sin(uTime * 0.42) * 14.0,
              h * mix(0.81, 0.76, isWide) + uParallax.y * 12.0 + cos(uTime * 0.58) * 8.0
            );
            col = blendPlate(
              col, uTexSwallowA, fragPx, swACenter, swAH,
              uAspectSwallowA, -0.07 + sin(uTime * 0.72) * 0.05, 0.0, 0.88, 1.10
            );

            if (isWide > 0.05) {
              float swBH = min(168.0, w * 0.118) * (1.0 + uDepth * 0.18);
              vec2 swBCenter = vec2(
                w * 0.84 + uParallax.x * 18.0 + cos(uTime * 0.36) * 16.0,
                h * 0.52 + uParallax.y * 12.0 + sin(uTime * 0.52) * 9.0
              );
              col = blendPlate(
                col, uTexSwallowB, fragPx, swBCenter, swBH,
                uAspectSwallowB, 0.05 + cos(uTime * 0.68) * 0.05, 0.0, 0.74 * isWide, 1.14
              );
            }
          }

          if (uWaterMix > 0.001) {
            vec3 N = normalize(vec3(-slope.x * 1.45, -slope.y * 1.45, 1.0));
            vec3 L = normalize(vec3(-0.35, 0.52, 0.78));
            vec3 H = normalize(L + vec3(0.0, 0.0, 1.0));
            float spec = pow(max(0.0, dot(N, H)), 24.0);
            float diffuseDelta = dot(N, L) - dot(vec3(0.0, 0.0, 1.0), L);

            float rippleMask = smoothstep(0.004, 0.18, length(slope) + abs(waveH) * 0.6) * uWaterMix;
            col += vec3(diffuseDelta * 0.085) * rippleMask;
            col = mix(col, vec3(1.0), clamp(spec * 0.28 * rippleMask, 0.0, 0.22));
          }

          float grain = (hash(gl_FragCoord.xy + fract(uTime) * 7.0) - 0.5) * 0.006;
          col += grain;

          gl_FragColor = vec4(col, 1.0);
        }
      `,
    });

    const geometry = new THREE.PlaneGeometry(2, 2);
    scene.add(new THREE.Mesh(geometry, material));

    let disposed = false;
    statusCbRef.current?.(true);

    void Promise.all([
      loadTextureImage(ARTWORK_ASSETS.shardsOrbit),
      loadTextureImage(ARTWORK_ASSETS.floraBranch),
      loadTextureImage(ARTWORK_ASSETS.swallowA),
      loadTextureImage(ARTWORK_ASSETS.swallowB),
    ])
      .then(([shardsImg, floraImg, swAImg, swBImg]) => {
        if (disposed) return;
        const tShards = makePlateTexture(shardsImg);
        const tFlora = makePlateTexture(floraImg);
        const tSwA = makePlateTexture(swAImg);
        const tSwB = makePlateTexture(swBImg);
        ownedTextures.push(tShards, tFlora, tSwA, tSwB);

        uniforms.uTexShards.value = tShards;
        uniforms.uTexFlora.value = tFlora;
        uniforms.uTexSwallowA.value = tSwA;
        uniforms.uTexSwallowB.value = tSwB;
        uniforms.uAspectShards.value =
          shardsImg.naturalWidth / Math.max(1, shardsImg.naturalHeight);
        uniforms.uAspectFlora.value =
          floraImg.naturalWidth / Math.max(1, floraImg.naturalHeight);
        uniforms.uAspectSwallowA.value =
          swAImg.naturalWidth / Math.max(1, swAImg.naturalHeight);
        uniforms.uAspectSwallowB.value =
          swBImg.naturalWidth / Math.max(1, swBImg.naturalHeight);
        uniforms.uPlatesReady.value = 1;
      })
      .catch((error) => {
        console.warn(
          "WebGL plate textures failed to load; falling back to DOM plates:",
          error,
        );
        if (!disposed) {
          statusCbRef.current?.(false);
        }
      });

    let rafId = 0;
    let timeoutId = 0;
    let frameCounter = 0;
    let lastTime = performance.now();
    let elapsed = 0;
    let smoothPx = 0;
    let smoothPy = 0;
    let smoothAudio = 0;
    let smoothDepth = 0;
    let smoothWaterMix = waterEnabledRef.current ? 1 : 0;
    let isVisible = !document.hidden;

    const handleResize = () => {
      if (disposed) return;
      const w = window.innerWidth;
      const h = window.innerHeight;
      renderer.setPixelRatio(getPixelRatio());
      renderer.setSize(w, h);
      uniforms.uResolution.value.set(w, h);
    };

    const onVisibility = () => {
      isVisible = !document.hidden;
      if (isVisible) lastTime = performance.now();
    };

    window.addEventListener("resize", handleResize);
    document.addEventListener("visibilitychange", onVisibility);

    const afterDraw = (cb: () => void) => {
      const gl = renderer.getContext() as WebGL2RenderingContext;
      if (typeof gl.fenceSync === "function") {
        const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        gl.flush();
        const poll = () => {
          if (disposed) {
            if (sync) gl.deleteSync(sync);
            return;
          }
          const state = sync
            ? gl.getSyncParameter(sync, gl.SYNC_STATUS)
            : gl.SIGNALED;
          if (state === gl.UNSIGNALED) {
            timeoutId = window.setTimeout(poll, 5);
          } else {
            if (sync) gl.deleteSync(sync);
            timeoutId = window.setTimeout(cb, 80);
          }
        };
        timeoutId = window.setTimeout(poll, 5);
      } else {
        timeoutId = window.setTimeout(cb, 80);
      }
    };

    const tick = () => {
      if (disposed) return;
      if (!isVisible) {
        timeoutId = window.setTimeout(tick, 250);
        return;
      }

      const now = performance.now();
      const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
      lastTime = now;
      elapsed += dt;
      frameCounter++;

      const targetWater = waterEnabledRef.current ? 1 : 0;
      const waterEase =
        1 - Math.exp(-(targetWater > smoothWaterMix ? 5.2 : 6.8) * dt);
      smoothWaterMix += (targetWater - smoothWaterMix) * waterEase;
      if (smoothWaterMix < 0.002 && targetWater === 0) {
        smoothWaterMix = 0;
        waterRipple.clear();
      } else {
        waterRipple.step(dt, frameCounter);
      }

      const audio = audioPlayer.sampleMotionEnergy(elapsed);
      const damp = 1 - Math.exp(-4.8 * dt);
      const tx = (mouseRef.current.x - 0.5) * 2;
      const ty = (mouseRef.current.y - 0.5) * 2;
      mouseRef.current.vx *= 0.92;
      mouseRef.current.vy *= 0.92;

      smoothPx += (tx - smoothPx) * damp;
      smoothPy += (ty - smoothPy) * damp;
      smoothAudio += ((audio.active ? audio.energy : 0) - smoothAudio) * damp;
      smoothDepth += (depthRef.current - smoothDepth) * damp;

      uniforms.uTime.value = elapsed;
      uniforms.uParallax.value.set(smoothPx, smoothPy);
      uniforms.uAudioEnergy.value = smoothAudio;
      uniforms.uDepth.value = smoothDepth;
      uniforms.uWaterMix.value = smoothWaterMix;

      renderer.render(scene, camera);

      if (isSoftwareGl) afterDraw(tick);
      else rafId = requestAnimationFrame(tick);
    };

    tick();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      window.clearTimeout(timeoutId);
      renderer.domElement.removeEventListener(
        "webglcontextlost",
        onContextLost,
        false,
      );
      window.removeEventListener("resize", handleResize);
      document.removeEventListener("visibilitychange", onVisibility);
      ownedTextures.forEach((tex) => tex.dispose());
      geometry.dispose();
      material.dispose();
      renderer.dispose();
      if (renderer.domElement.parentNode === container) {
        container.removeChild(renderer.domElement);
      }
    };
  }, [depthRef, mouseRef, waterEnabledRef, shouldRun]);

  return (
    <div
      ref={mountRef}
      aria-hidden="true"
      className="fixed inset-0 pointer-events-none z-0"
    />
  );
}
