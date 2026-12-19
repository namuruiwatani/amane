import { useEffect, useRef } from "react";
import * as THREE from "three";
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
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.setPixelRatio(
      isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5),
    );
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    container.appendChild(renderer.domElement);

    const onContextLost = (event: Event) => {
      event.preventDefault();
      console.warn("WebGL atmosphere context lost.");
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
        precision mediump float;
        varying vec2 vUv;

        uniform float uTime;
        uniform vec2 uResolution;
        uniform float uDepth;
        uniform float uAudioEnergy;
        uniform vec2 uParallax;
        uniform sampler2D uRippleMap;
        uniform float uWaterMix;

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
    statusCbRef.current?.(false);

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
      renderer.setPixelRatio(
        isSoftwareGl ? 1 : Math.min(window.devicePixelRatio || 1, 1.5),
      );
      renderer.setSize(w, h);
      uniforms.uResolution.value.set(w, h);
    };

    const onVisibility = () => {
      isVisible = !document.hidden;
      if (isVisible) lastTime = performance.now();
    };

    window.addEventListener("resize", handleResize);
    document.addEventListener("visibilitychange", onVisibility);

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

      if (isSoftwareGl) {
        timeoutId = window.setTimeout(tick, 80);
      } else {
        rafId = requestAnimationFrame(tick);
      }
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
