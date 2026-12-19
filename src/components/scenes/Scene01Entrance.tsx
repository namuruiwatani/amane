import { memo, useEffect, useRef } from "react";
import gsap from "gsap";
import { ARTWORK_ASSETS } from "../../music/types.ts";
import { audioPlayer } from "../../music/audioPlayer.ts";
import { waterRipple } from "../../utils/waterRipple.ts";
import { LivingCharacterCanvas } from "../LivingCharacterCanvas.tsx";

interface Scene01EntranceProps {
  mouseRef: React.MutableRefObject<{
    x: number;
    y: number;
    vx: number;
    vy: number;
  }>;
  depthRef: React.MutableRefObject<number>;
  waterEnabledRef: React.MutableRefObject<boolean>;
  trackTitle: string | null;
  trackArtist: string | null;
  isPlaying: boolean;
  trackSequence: number;
  webglPlatesActive: boolean;
}

export const Scene01Entrance = memo(function Scene01Entrance({
  mouseRef,
  depthRef,
  waterEnabledRef,
  trackTitle,
  trackArtist,
  isPlaying,
  trackSequence,
  webglPlatesActive,
}: Scene01EntranceProps) {
  const sectionRef = useRef<HTMLElement>(null);
  const arcsRef = useRef<SVGSVGElement>(null);
  const outerRingRef = useRef<SVGGElement>(null);
  const typoBackRef = useRef<HTMLDivElement>(null);
  const typoLettersRef = useRef<HTMLHeadingElement>(null);
  const reflectionRef = useRef<HTMLDivElement>(null);
  const characterWrapRef = useRef<HTMLDivElement>(null);
  const vertCalligRef = useRef<HTMLDivElement>(null);
  const defRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) return;

    const ctx = gsap.context(() => {
      gsap.fromTo(
        [typoBackRef.current, reflectionRef.current],
        { opacity: 0, y: 18 },
        { opacity: 1, y: 0, duration: 1.3, stagger: 0.1, ease: "power3.out" },
      );
      gsap.fromTo(
        characterWrapRef.current,
        { opacity: 0, y: 22, scale: 0.975 },
        {
          opacity: 1,
          y: 0,
          scale: 1,
          duration: 1.4,
          delay: 0.08,
          ease: "power3.out",
        },
      );
      gsap.fromTo(
        arcsRef.current,
        { opacity: 0 },
        { opacity: 1, duration: 1.5, delay: 0.16, ease: "power2.out" },
      );
      gsap.fromTo(
        [vertCalligRef.current, defRef.current],
        { opacity: 0, y: 10 },
        {
          opacity: 1,
          y: 0,
          duration: 1.05,
          delay: 0.25,
          stagger: 0.08,
          ease: "power3.out",
        },
      );
    }, sectionRef);

    return () => ctx.revert();
  }, []);

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) return;

    let rafId = 0;
    let sx = 0;
    let sy = 0;
    let sDepth = 0;
    let sAudio = 0;
    let time = 0;
    let last = performance.now();
    let isVisible = !document.hidden;

    const onVisibility = () => {
      isVisible = !document.hidden;
      if (isVisible) last = performance.now();
    };
    document.addEventListener("visibilitychange", onVisibility);

    const tick = (now: number) => {
      rafId = requestAnimationFrame(tick);
      if (!isVisible) return;

      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      time += dt;

      const audio = audioPlayer.sampleMotionEnergy(time);
      const ease = 1 - Math.exp(-4.8 * dt);
      const tx = (mouseRef.current.x - 0.5) * 2;
      const ty = (mouseRef.current.y - 0.5) * 2;

      sx += (tx - sx) * ease;
      sy += (ty - sy) * ease;
      sDepth += (depthRef.current - sDepth) * (1 - Math.exp(-3.8 * dt));
      sAudio +=
        ((audio.active ? audio.energy : 0) - sAudio) *
        (1 - Math.exp(-4.5 * dt));

      const zoom = 1 + sDepth * 0.11;

      if (arcsRef.current) {
        arcsRef.current.style.transform = `translate3d(${(sx * 7).toFixed(2)}px, ${(sy * 5).toFixed(2)}px, 0) scale(${(1 + sDepth * 0.08 + sAudio * 0.01).toFixed(4)})`;
      }

      if (outerRingRef.current) {
        const spin = time * (2.0 + sAudio * 3.2) + sDepth * 30;
        outerRingRef.current.style.transform = `rotate(${spin.toFixed(2)}deg)`;
      }

      if (typoBackRef.current) {
        typoBackRef.current.style.transform = `translate3d(${(sx * 11).toFixed(2)}px, ${(sy * 5 - sDepth * 10).toFixed(2)}px, 0) scale(${(1 - sDepth * 0.032).toFixed(4)})`;
      }

      if (typoLettersRef.current) {
        const breathX =
          1 +
          Math.abs(sx) * 0.016 +
          sAudio * 0.012 +
          Math.max(0, sDepth) * 0.02;
        typoLettersRef.current.style.transform = `scale(${breathX.toFixed(4)}, 1.22) skewX(${(sx * -0.7).toFixed(2)}deg)`;
      }

      if (reflectionRef.current) {
        if (waterEnabledRef.current) {
          const rip = waterRipple.sampleSlope(0.5, 0.28);
          const shimmerX = Math.sin(time * 0.7) * 2.5 + sx * 8 + rip.dx * 24;
          const skew = rip.dx * 16;
          const waveScaleY = -1.12 - rip.dy * 0.16;
          reflectionRef.current.style.transform = `translate3d(${shimmerX.toFixed(2)}px, ${(sDepth * 8 + rip.dy * 6).toFixed(2)}px, 0) scaleY(${waveScaleY.toFixed(4)}) skewX(${skew.toFixed(2)}deg)`;
        } else {
          reflectionRef.current.style.transform = `translate3d(${(sx * 8).toFixed(2)}px, ${(sDepth * 8).toFixed(2)}px, 0) scaleY(-1.12)`;
        }
      }

      if (characterWrapRef.current) {
        characterWrapRef.current.style.transform = `scale(${zoom.toFixed(4)})`;
      }

      if (vertCalligRef.current) {
        vertCalligRef.current.style.transform = `translate3d(${(sx * -4).toFixed(2)}px, ${(sy * -8 + sDepth * -12).toFixed(2)}px, 0)`;
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => {
      cancelAnimationFrame(rafId);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [mouseRef, depthRef, waterEnabledRef]);

  return (
    <section
      id="amane-stage"
      ref={sectionRef}
      className="relative h-svh w-full overflow-hidden flex items-center justify-center select-none"
    >
      {!webglPlatesActive && (
        <>
          <div
            aria-hidden="true"
            className="absolute left-[47%] sm:left-[50%] -translate-x-1/2 bottom-[-10%] sm:bottom-[-12%] h-[66svh] sm:h-[80vh] w-auto z-10 pointer-events-none opacity-60 mix-blend-multiply"
          >
            <img
              src={ARTWORK_ASSETS.shardsOrbit}
              alt=""
              referrerPolicy="no-referrer"
              className="h-full w-auto object-contain"
            />
          </div>

          <div
            aria-hidden="true"
            className="absolute right-[-14%] sm:right-[-4%] lg:right-[1%] top-[-10%] sm:top-[-12%] w-[76vw] sm:w-[45vw] max-w-170 aspect-3/4 z-11 pointer-events-none opacity-70 mix-blend-multiply"
          >
            <img
              src={ARTWORK_ASSETS.floraBranch}
              alt=""
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain"
            />
          </div>

          <div
            aria-hidden="true"
            className="hidden sm:block absolute left-[4%] lg:left-[8%] top-[-20%] w-[24vw] max-w-82.5 aspect-3/4 z-11 pointer-events-none opacity-36 mix-blend-multiply"
          >
            <img
              src={ARTWORK_ASSETS.floraBranch}
              alt=""
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain scale-x-[-1]"
            />
          </div>

          <div
            aria-hidden="true"
            className="absolute left-[4%] sm:left-[10%] lg:left-[12%] top-[13%] sm:top-[14%] w-24 sm:w-37.5 lg:w-44 aspect-square z-14 pointer-events-none opacity-88 mix-blend-multiply"
          >
            <img
              src={ARTWORK_ASSETS.swallowA}
              alt=""
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain"
            />
          </div>

          <div
            aria-hidden="true"
            className="hidden sm:block absolute right-[7%] lg:right-[10%] top-[40%] lg:top-[38%] w-33.75 lg:w-42 aspect-square z-14 pointer-events-none opacity-74 mix-blend-multiply"
          >
            <img
              src={ARTWORK_ASSETS.swallowB}
              alt=""
              referrerPolicy="no-referrer"
              className="w-full h-full object-contain"
            />
          </div>
        </>
      )}

      <svg
        ref={arcsRef}
        aria-hidden="true"
        viewBox="0 0 1440 900"
        preserveAspectRatio="xMidYMid slice"
        className="absolute inset-0 w-full h-full z-12 pointer-events-none"
      >
        <g fill="none" stroke="#181B20">
          <path
            d="M 960 -20 A 430 430 0 1 1 510 760"
            strokeOpacity="0.20"
            strokeWidth="1.1"
          />
          <path
            d="M 976 -20 A 446 446 0 1 1 502 772"
            strokeOpacity="0.10"
            strokeWidth="0.85"
          />
          <path
            d="M 90 675 C 430 855, 845 535, 1340 225"
            strokeOpacity="0.17"
            strokeWidth="1.05"
          />
          <path
            d="M 102 692 C 442 872, 855 552, 1350 242"
            strokeOpacity="0.08"
            strokeWidth="0.8"
          />
          <path
            d="M 280 215 C 610 95, 955 155, 1210 295"
            strokeOpacity="0.14"
            strokeWidth="0.85"
          />
          <line
            x1="258"
            y1="0"
            x2="258"
            y2="900"
            strokeOpacity="0.055"
            strokeWidth="0.8"
          />
          <line
            x1="1182"
            y1="0"
            x2="1182"
            y2="900"
            strokeOpacity="0.055"
            strokeWidth="0.8"
          />
          <line
            x1="0"
            y1="598"
            x2="1440"
            y2="598"
            strokeOpacity="0.08"
            strokeWidth="0.8"
          />

          <g ref={outerRingRef} style={{ transformOrigin: "760px 450px" }}>
            <circle
              cx="760"
              cy="450"
              r="312"
              strokeOpacity="0.11"
              strokeWidth="0.8"
              strokeDasharray="3 10"
            />
            <circle
              cx="760"
              cy="450"
              r="342"
              strokeOpacity="0.065"
              strokeWidth="0.7"
            />
            <circle
              cx="1072"
              cy="450"
              r="3"
              fill="#181B20"
              fillOpacity="0.28"
              stroke="none"
            />
            <circle
              cx="448"
              cy="450"
              r="2.2"
              fill="#181B20"
              fillOpacity="0.22"
              stroke="none"
            />
          </g>
        </g>
      </svg>

      <div className="relative w-full h-full flex items-center justify-center">
        <div
          ref={typoBackRef}
          className="relative z-15 w-full flex flex-col justify-center items-center px-2 sm:px-4 -mt-20 sm:-mt-16 pointer-events-none"
        >
          <h1
            ref={typoLettersRef}
            className="font-editorial font-normal text-[#0C0D0F] uppercase leading-[0.80] whitespace-nowrap text-center origin-center"
            style={{
              fontSize: "clamp(4rem, 20.2vw, 20rem)",
              letterSpacing: "0.032em",
              transform: "scale(1, 1.22)",
            }}
          >
            AMANE
          </h1>

          <div
            ref={reflectionRef}
            aria-hidden="true"
            className="absolute top-[calc(100%+0.45rem)] left-0 right-0 flex justify-center items-center px-2 sm:px-4 origin-top reflection-mask sm:blur-[1.2px]"
            style={{
              transform: "scaleY(-1.12)",
              willChange: "transform",
            }}
          >
            <span
              className="font-editorial font-normal text-[#0C0D0F]/55 uppercase leading-[0.80] whitespace-nowrap text-center block"
              style={{
                fontSize: "clamp(4rem, 20.2vw, 20rem)",
                letterSpacing: "0.032em",
              }}
            >
              AMANE
            </span>
          </div>
        </div>

        <div
          ref={characterWrapRef}
          className="absolute inset-0 z-20 flex items-center justify-center pointer-events-none"
        >
          <div className="pointer-events-auto relative w-[86vw] sm:w-[min(56vw,70vh)] lg:w-[min(54vw,74vh)] max-w-185 h-[68svh] sm:h-[88svh] lg:h-[92svh] -mt-8 sm:mt-4">
            <LivingCharacterCanvas
              mouseRef={mouseRef}
              depthRef={depthRef}
              waterEnabledRef={waterEnabledRef}
              trackSequence={trackSequence}
            />
          </div>
        </div>
      </div>

      <div
        ref={vertCalligRef}
        aria-hidden="true"
        className="hidden sm:flex fixed right-7 lg:right-11 top-[26%] z-30 flex-col items-center gap-4 pointer-events-none"
      >
        <span className="writing-vertical font-cjk text-[26px] lg:text-[32px] text-[#0C0D0F]/82 tracking-[0.28em] leading-none">
          雨音
        </span>
        <div className="w-px h-14 bg-[#0C0D0F]/22" />
        <span className="w-5 h-5 border border-[#8C3B32]/80 text-[#8C3B32] text-[9px] font-cjk flex items-center justify-center leading-none">
          音
        </span>
      </div>

      <div
        ref={defRef}
        className="hidden sm:block fixed left-7 lg:left-10 bottom-8 z-30 max-w-60 lg:max-w-65 pointer-events-none"
      >
        {trackTitle ? (
          <div>
            <p className="font-cjk text-[11px] tracking-[0.18em] text-[#5D6368] mb-1">
              {isPlaying ? "再生中" : "待機"}
            </p>
            <p className="font-editorial text-[22px] text-[#0C0D0F] leading-[1.12] line-clamp-2">
              {trackTitle}
            </p>
            {trackArtist && (
              <p className="font-sans-meta text-[11.5px] text-[#4D5256] mt-1.5 truncate">
                {trackArtist}
              </p>
            )}
          </div>
        ) : (
          <div>
            <p className="font-editorial text-[30px] text-[#0C0D0F] leading-none">
              Music
            </p>
            <p className="font-sans-meta text-[12px] text-[#0C0D0F] mt-1.5">
              [ˈmjuː.zɪk] <strong className="font-semibold">noun</strong>
            </p>
            <p className="font-sans-meta text-[11px] leading-[1.52] text-[#35393D] mt-1.5">
              The art of ordering tones or sounds that have rhythm, harmony and
              melody.
            </p>
          </div>
        )}
      </div>
    </section>
  );
});
