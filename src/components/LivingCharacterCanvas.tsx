import { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { ARTWORK_ASSETS } from "../music/types.ts";
import { audioPlayer } from "../music/audioPlayer.ts";
import { buildStrictCutoutCanvas } from "../utils/canvasCutout.ts";
import { waterRipple } from "../utils/waterRipple.ts";

interface LivingCharacterCanvasProps {
  mouseRef: React.MutableRefObject<{
    x: number;
    y: number;
    vx: number;
    vy: number;
  }>;
  depthRef: React.MutableRefObject<number>;
  waterEnabledRef: React.MutableRefObject<boolean>;
  trackSequence: number;
}

export function LivingCharacterCanvas({
  mouseRef,
  depthRef,
  waterEnabledRef,
  trackSequence,
}: LivingCharacterCanvasProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const gustRef = useRef(0);
  const triggerBlinkRef = useRef(false);
  const prevSeqRef = useRef(trackSequence);
  const [fallbackMode, setFallbackMode] = useState(false);

  useEffect(() => {
    if (trackSequence !== prevSeqRef.current) {
      prevSeqRef.current = trackSequence;
      gustRef.current = Math.min(1.1, gustRef.current + 0.65);
      triggerBlinkRef.current = true;
    }
  }, [trackSequence]);

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;

    const loadImage = (src: string): Promise<HTMLImageElement> =>
      new Promise((resolve, reject) => {
        const img = new Image();
        img.crossOrigin = "anonymous";
        img.decoding = "async";
        img.onload = () => resolve(img);
        img.onerror = reject;
        img.src = src;
      });

    let disposed = false;
    let renderer: THREE.WebGLRenderer | null = null;
    let rafId = 0;
    let ro: ResizeObserver | null = null;
    let cleanupEvents: (() => void) | null = null;
    const textures: THREE.Texture[] = [];
    let geometry: THREE.PlaneGeometry | null = null;
    let material: THREE.ShaderMaterial | null = null;

    const init = async () => {
      let openImg: HTMLImageElement;
      let halfImg: HTMLImageElement;
      let closedImg: HTMLImageElement;

      try {
        [openImg, halfImg, closedImg] = await Promise.all([
          loadImage(ARTWORK_ASSETS.heroCharacter),
          loadImage(ARTWORK_ASSETS.heroCharacterHalf),
          loadImage(ARTWORK_ASSETS.heroCharacterClosed),
        ]);
      } catch (error) {
        console.warn(
          "Character frame loading failed; using static image fallback:",
          error,
        );
        if (!disposed) setFallbackMode(true);
        return;
      }
      if (disposed || !container) return;

      const openCutout = buildStrictCutoutCanvas(openImg, 11);
      const maskCtx = openCutout.getContext("2d", { willReadFrequently: true });
      const applySharedAlpha = (
        targetImg: HTMLImageElement,
      ): HTMLCanvasElement => {
        const c = document.createElement("canvas");
        c.width = openCutout.width;
        c.height = openCutout.height;
        const ctx = c.getContext("2d", { willReadFrequently: true });
        if (!ctx || !maskCtx) return c;
        ctx.drawImage(targetImg, 0, 0, c.width, c.height);
        ctx.globalCompositeOperation = "destination-in";
        ctx.drawImage(openCutout, 0, 0);
        ctx.globalCompositeOperation = "source-over";
        return c;
      };

      const halfCutout = applySharedAlpha(halfImg);
      const closedCutout = applySharedAlpha(closedImg);
      if (disposed) return;

      try {
        renderer = new THREE.WebGLRenderer({
          alpha: true,
          antialias: true,
          powerPreference: "high-performance",
          premultipliedAlpha: false,
        });
      } catch (error) {
        console.warn(
          "Character WebGLRenderer unavailable; using static image fallback:",
          error,
        );
        if (!disposed) setFallbackMode(true);
        return;
      }

      const isMobile =
        window.matchMedia("(pointer: coarse)").matches ||
        window.innerWidth < 768;
      renderer.outputColorSpace = THREE.SRGBColorSpace;
      renderer.setPixelRatio(
        isMobile
          ? Math.min(window.devicePixelRatio || 1, 1.25)
          : Math.min(window.devicePixelRatio || 1, 1.75),
      );
      renderer.setClearColor(0x000000, 0);
      renderer.domElement.style.width = "100%";
      renderer.domElement.style.height = "100%";
      renderer.domElement.style.display = "block";
      container.appendChild(renderer.domElement);

      const onContextLost = (event: Event) => {
        event.preventDefault();
        console.warn(
          "Character WebGL context lost; switching to static image fallback.",
        );
        if (renderer) {
          renderer.domElement.style.display = "none";
        }
        if (!disposed) setFallbackMode(true);
      };
      renderer.domElement.addEventListener(
        "webglcontextlost",
        onContextLost,
        false,
      );

      const makeTex = (canvasEl: HTMLCanvasElement) => {
        const tex = new THREE.CanvasTexture(canvasEl);
        tex.colorSpace = THREE.SRGBColorSpace;
        tex.minFilter = THREE.LinearFilter;
        tex.magFilter = THREE.LinearFilter;
        tex.generateMipmaps = false;
        tex.wrapS = THREE.ClampToEdgeWrapping;
        tex.wrapT = THREE.ClampToEdgeWrapping;
        tex.needsUpdate = true;
        textures.push(tex);
        return tex;
      };

      const texOpen = makeTex(openCutout);
      const texHalf = makeTex(halfCutout);
      const texClosed = makeTex(closedCutout);

      const scene = new THREE.Scene();
      const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);

      const aspect = openImg.naturalWidth / Math.max(1, openImg.naturalHeight);
      const uniforms = {
        uTexOpen: { value: texOpen },
        uTexHalf: { value: texHalf },
        uTexClosed: { value: texClosed },
        uRippleMap: { value: waterRipple.texture },
        uScreenRect: { value: new THREE.Vector4(0.25, 0.05, 0.5, 0.9) },
        uTime: { value: 0 },
        uBlink: { value: 0 },
        uBreeze: { value: 1 },
        uMouse: { value: new THREE.Vector2(0, 0) },
        uEnergy: { value: 0 },
        uResolution: { value: new THREE.Vector2(1, 1) },
        uImgAspect: { value: aspect },
        uDepth: { value: 0 },
        uWaterEnabled: {
          value: !prefersReduced && waterEnabledRef.current ? 1 : 0,
        },
      };

      material = new THREE.ShaderMaterial({
        uniforms,
        transparent: true,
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

          uniform sampler2D uTexOpen;
          uniform sampler2D uTexHalf;
          uniform sampler2D uTexClosed;
          uniform sampler2D uRippleMap;
          uniform vec4 uScreenRect;
          uniform float uTime;
          uniform float uBlink;
          uniform float uBreeze;
          uniform vec2 uMouse;
          uniform float uEnergy;
          uniform vec2 uResolution;
          uniform float uImgAspect;
          uniform float uDepth;
          uniform float uWaterEnabled;

          void main() {
            float boxAspect = uResolution.x / max(1.0, uResolution.y);
            float scale = 0.96 + uDepth * 0.04;
            vec2 fit = boxAspect > uImgAspect
              ? vec2((uImgAspect / boxAspect) * scale, scale)
              : vec2(scale, (boxAspect / uImgAspect) * scale);

            vec2 centered = (vUv - 0.5) / fit + 0.5;
            centered.y -= sin(uTime * 1.25) * 0.0022;
            centered.x += uMouse.x * 0.006;
            centered.y -= uMouse.y * 0.004;

            if (centered.x < 0.0 || centered.x > 1.0 || centered.y < 0.0 || centered.y > 1.0) {
              gl_FragColor = vec4(0.0);
              return;
            }

            vec2 p = vec2(centered.x, 1.0 - centered.y);

            float hairRight = smoothstep(0.60, 0.94, p.x) * smoothstep(0.46, 0.14, p.y);
            float hairLeft = smoothstep(0.32, 0.12, p.x) * smoothstep(0.45, 0.24, p.y) * smoothstep(0.12, 0.24, p.y);
            float sleeveLeftTip = smoothstep(0.24, 0.02, p.x) * smoothstep(0.38, 0.52, p.y) * smoothstep(0.76, 0.58, p.y);
            float sleeveRightTip = smoothstep(0.76, 0.98, p.x) * smoothstep(0.34, 0.48, p.y) * smoothstep(0.66, 0.52, p.y);

            vec2 warp = vec2(0.0);
            float b = uBreeze;
            float t = uTime;

            warp.x += hairRight * (sin(t * 1.7 + p.y * 9.0) * 0.0052 * b - uMouse.x * 0.0038);
            warp.y += hairRight * (cos(t * 1.45 + p.x * 7.5) * 0.0045 * b);
            warp.x += hairLeft * (sin(t * 1.55 + p.y * 8.0 + 1.1) * 0.0036 * b);
            warp.y += hairLeft * (cos(t * 1.35 + p.x * 6.0) * 0.0026 * b);
            warp.x += sleeveLeftTip * (sin(t * 1.35 + p.y * 6.5) * 0.0048 * b);
            warp.y += sleeveLeftTip * (cos(t * 1.15 + p.x * 6.0) * 0.0038 * b);
            warp.x += sleeveRightTip * (sin(t * 1.4 - p.y * 6.0) * 0.0052 * b);
            warp.y += sleeveRightTip * (cos(t * 1.18 - p.x * 6.5) * 0.0042 * b);

            if (uWaterEnabled > 0.002) {
              vec2 screenUv = clamp(uScreenRect.xy + vUv * uScreenRect.zw, 0.001, 0.999);
              vec2 slope = (texture2D(uRippleMap, screenUv).rg - 0.5) * 2.0 * uWaterEnabled;
              float faceDist = length(vec2((p.x - 0.455) / 0.14, (p.y - 0.19) / 0.14));
              float faceProtect = mix(0.12, 1.0, smoothstep(0.65, 1.45, faceDist));
              warp += slope * vec2(-0.0085, 0.0085) * faceProtect;
            }

            vec2 sampleUv = clamp(vec2(centered.x - warp.x, centered.y + warp.y), 0.001, 0.999);
            vec4 colOpen = texture2D(uTexOpen, sampleUv);

            vec2 eyeDelta = p - vec2(0.450, 0.191);
            float ca = cos(0.26);
            float sa = sin(0.26);
            vec2 eyeLocal = vec2(eyeDelta.x * ca - eyeDelta.y * sa, eyeDelta.x * sa + eyeDelta.y * ca);
            float eyeDist = length(vec2(eyeLocal.x / 0.098, eyeLocal.y / 0.044));
            float eyeMask = 1.0 - smoothstep(0.60, 1.02, eyeDist);

            vec3 rgb = colOpen.rgb;
            if (uBlink > 0.001 && eyeMask > 0.001) {
              vec4 colHalf = texture2D(uTexHalf, sampleUv);
              vec4 colClosed = texture2D(uTexClosed, sampleUv);
              vec3 blinkRgb = uBlink < 0.5
                ? mix(colOpen.rgb, colHalf.rgb, uBlink * 2.0)
                : mix(colHalf.rgb, colClosed.rgb, (uBlink - 0.5) * 2.0);
              rgb = mix(colOpen.rgb, blinkRgb, eyeMask);
            }

            float sheenDist = length(vec2((p.x - (0.38 + 0.16 * sin(t * 0.35))) * 1.4, (p.y - 0.12) * 2.8));
            float sheen = exp(-sheenDist * sheenDist * 9.0) * (0.04 + uEnergy * 0.04) * colOpen.a;
            rgb = min(vec3(1.0), rgb + vec3(sheen));

            gl_FragColor = vec4(rgb, colOpen.a);
          }
        `,
      });

      geometry = new THREE.PlaneGeometry(2, 2);
      scene.add(new THREE.Mesh(geometry, material));

      const updateBounds = () => {
        if (!renderer || !container || disposed) return;
        const rect = container.getBoundingClientRect();
        const w = Math.max(100, rect.width);
        const h = Math.max(100, rect.height);
        renderer.setSize(w, h, false);
        uniforms.uResolution.value.set(w, h);

        const vw = Math.max(1, window.innerWidth);
        const vh = Math.max(1, window.innerHeight);
        uniforms.uScreenRect.value.set(
          rect.left / vw,
          1 - rect.bottom / vh,
          rect.width / vw,
          rect.height / vh,
        );
      };
      updateBounds();
      ro = new ResizeObserver(updateBounds);
      ro.observe(container);
      window.addEventListener("resize", updateBounds);

      let blinkVal = 0;
      let blinkPhase: "open" | "closing" | "hold" | "opening" = "open";
      let blinkTimer = 0;
      let nextBlinkAt = 3.2 + Math.random() * 2.8;
      let doubleBlinkQueued = false;
      let blinkSpeedScale = 1;

      let smoothMx = 0;
      let smoothMy = 0;
      let smoothEnergy = 0;
      let smoothDepth = 0;
      let smoothWater = waterEnabledRef.current ? 1 : 0;
      let elapsed = 0;
      let lastNow = performance.now();
      let isVisible = !document.hidden;

      const onVisibility = () => {
        isVisible = !document.hidden;
        if (isVisible) lastNow = performance.now();
      };
      document.addEventListener("visibilitychange", onVisibility);
      cleanupEvents = () => {
        window.removeEventListener("resize", updateBounds);
        document.removeEventListener("visibilitychange", onVisibility);
        renderer?.domElement.removeEventListener(
          "webglcontextlost",
          onContextLost,
          false,
        );
      };

      renderer.render(scene, camera);
      if (prefersReduced) return;

      const tick = (now: number) => {
        if (disposed) return;
        rafId = requestAnimationFrame(tick);
        if (!isVisible || !renderer) return;

        const dt = Math.min(0.05, Math.max(0.001, (now - lastNow) / 1000));
        lastNow = now;
        elapsed += dt;

        const audio = audioPlayer.sampleMotionEnergy(elapsed);
        const ease = 1 - Math.exp(-5.0 * dt);
        smoothMx += ((mouseRef.current.x - 0.5) * 2 - smoothMx) * ease;
        smoothMy += ((mouseRef.current.y - 0.5) * 2 - smoothMy) * ease;
        smoothEnergy +=
          ((audio.active ? audio.energy : 0) - smoothEnergy) *
          (1 - Math.exp(-4.5 * dt));
        smoothDepth +=
          (depthRef.current - smoothDepth) * (1 - Math.exp(-4.0 * dt));
        const targetWater = waterEnabledRef.current ? 1 : 0;
        smoothWater +=
          (targetWater - smoothWater) *
          (1 - Math.exp(-(targetWater > smoothWater ? 5.2 : 6.8) * dt));
        if (smoothWater < 0.002 && targetWater === 0) smoothWater = 0;
        gustRef.current *= Math.exp(-2.1 * dt);

        if (triggerBlinkRef.current && blinkPhase === "open") {
          triggerBlinkRef.current = false;
          blinkPhase = "closing";
          blinkTimer = 0;
          blinkSpeedScale = 1.05;
        }

        if (blinkPhase === "open") {
          blinkTimer += dt;
          if (blinkTimer >= nextBlinkAt) {
            blinkPhase = "closing";
            blinkTimer = 0;
            blinkSpeedScale = 0.88 + Math.random() * 0.28;
          }
        } else if (blinkPhase === "closing") {
          blinkTimer += dt * blinkSpeedScale;
          const p = Math.min(1, blinkTimer / 0.072);
          blinkVal = p * p;
          if (p >= 1) {
            blinkPhase = "hold";
            blinkTimer = 0;
          }
        } else if (blinkPhase === "hold") {
          blinkVal = 1;
          blinkTimer += dt;
          if (blinkTimer >= 0.048) {
            blinkPhase = "opening";
            blinkTimer = 0;
          }
        } else if (blinkPhase === "opening") {
          blinkTimer += dt * blinkSpeedScale;
          const p = Math.min(1, blinkTimer / 0.145);
          blinkVal = 1 - (1 - Math.pow(1 - p, 2.4));
          if (p >= 1) {
            blinkVal = 0;
            blinkPhase = "open";
            blinkTimer = 0;
            if (doubleBlinkQueued) {
              doubleBlinkQueued = false;
              nextBlinkAt = 0.26 + Math.random() * 0.08;
            } else {
              doubleBlinkQueued = Math.random() < 0.16;
              nextBlinkAt = 3.4 + Math.random() * 3.4;
            }
          }
        }

        uniforms.uTime.value = elapsed;
        uniforms.uBlink.value = blinkVal;
        uniforms.uBreeze.value =
          1 + smoothEnergy * 0.65 + gustRef.current * 1.3;
        uniforms.uMouse.value.set(smoothMx, smoothMy);
        uniforms.uEnergy.value = smoothEnergy;
        uniforms.uDepth.value = smoothDepth;
        uniforms.uWaterEnabled.value = smoothWater;

        renderer.render(scene, camera);
      };

      rafId = requestAnimationFrame(tick);
    };

    void init();

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      ro?.disconnect();
      cleanupEvents?.();
      textures.forEach((t) => t.dispose());
      geometry?.dispose();
      material?.dispose();
      if (renderer) {
        renderer.dispose();
        if (renderer.domElement.parentNode === container) {
          container.removeChild(renderer.domElement);
        }
      }
    };
  }, [mouseRef, depthRef, waterEnabledRef]);

  const handleGentleInteract = (e: React.MouseEvent<HTMLDivElement>) => {
    gustRef.current = Math.min(1.2, gustRef.current + 0.85);
    triggerBlinkRef.current = true;
    waterRipple.pushTap(e.clientX, e.clientY);
  };

  return (
    <div
      ref={containerRef}
      onClick={handleGentleInteract}
      role="img"
      aria-label="Amane"
      className="relative w-full h-full cursor-pointer select-none"
    >
      {fallbackMode && (
        <img
          src={ARTWORK_ASSETS.heroCharacter}
          alt=""
          referrerPolicy="no-referrer"
          className="w-full h-full object-contain mix-blend-multiply"
        />
      )}
    </div>
  );
}
