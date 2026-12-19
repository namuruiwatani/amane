import { useCallback, useEffect, useRef, useState } from "react";
import { audioPlayer } from "./music/audioPlayer.ts";
import { waterRipple } from "./utils/waterRipple.ts";
import { WebGLAtmosphere } from "./components/WebGLAtmosphere.tsx";
import { AtmosphericRainCanvas } from "./components/AtmosphericRainCanvas.tsx";
import { EditorialNav } from "./components/EditorialNav.tsx";
import { WaterToggle } from "./components/WaterToggle.tsx";
import { FloatingMusicIdentity } from "./components/FloatingMusicIdentity.tsx";
import { LibraryDrawer } from "./components/music/LibraryDrawer.tsx";
import { Scene01Entrance } from "./components/scenes/Scene01Entrance.tsx";

const WATER_STORAGE_KEY = "amane_water_enabled";

function readSessionValue(key: string): string | null {
  try {
    return window.sessionStorage.getItem(key);
  } catch (error) {
    console.warn(`Session storage read failed for "${key}":`, error);
    return null;
  }
}

function writeSessionValue(key: string, value: string): void {
  try {
    window.sessionStorage.setItem(key, value);
  } catch (error) {
    console.warn(`Session storage write failed for "${key}":`, error);
  }
}

function getInitialWaterEnabled(): boolean {
  if (typeof window === "undefined") return true;
  const stored = readSessionValue(WATER_STORAGE_KEY);
  if (stored === "true") return true;
  if (stored === "false") return false;
  return !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

export default function App() {
  const [playerState, setPlayerState] = useState(() => audioPlayer.getState());
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [webglPlatesActive, setWebglPlatesActive] = useState(false);
  const [waterEnabled, setWaterEnabled] = useState<boolean>(() => {
    const initial = getInitialWaterEnabled();
    waterRipple.setEnabled(initial);
    return initial;
  });

  const depthRef = useRef(0);
  const mouseRef = useRef({ x: 0.5, y: 0.5, vx: 0, vy: 0 });
  const waterEnabledRef = useRef(waterEnabled);

  useEffect(() => {
    waterEnabledRef.current = waterEnabled;
    waterRipple.setEnabled(waterEnabled);
    writeSessionValue(WATER_STORAGE_KEY, String(waterEnabled));
  }, [waterEnabled]);

  useEffect(() => {
    const unsubscribe = audioPlayer.subscribe(() => {
      setPlayerState(audioPlayer.getState());
    });
    void audioPlayer.loadLibrary();
    return unsubscribe;
  }, []);

  useEffect(() => {
    let lastX = window.innerWidth * 0.5;
    let lastY = window.innerHeight * 0.5;
    let lastTime = performance.now();

    const handleMove = (e: PointerEvent) => {
      mouseRef.current.x = e.clientX / Math.max(1, window.innerWidth);
      mouseRef.current.y = e.clientY / Math.max(1, window.innerHeight);

      const now = performance.now();
      const dt = Math.max(16, now - lastTime);
      mouseRef.current.vx =
        dt > 120 ? (e.clientX - lastX) * 0.5 : e.clientX - lastX;
      mouseRef.current.vy =
        dt > 120 ? (e.clientY - lastY) * 0.5 : e.clientY - lastY;
      lastX = e.clientX;
      lastY = e.clientY;
      lastTime = now;

      if (waterEnabledRef.current && !drawerOpen) {
        waterRipple.pushPointer(
          e.clientX,
          e.clientY,
          e.pointerType === "touch",
        );
      }
    };

    const handleDown = (e: PointerEvent) => {
      if (!waterEnabledRef.current || drawerOpen) return;
      const target = e.target as HTMLElement | null;
      if (target && target.closest('button, a, input, aside, [role="dialog"]'))
        return;
      waterRipple.pushTap(e.clientX, e.clientY);
    };

    const handleLeave = () => {
      waterRipple.resetPointer();
    };

    window.addEventListener("pointermove", handleMove, { passive: true });
    window.addEventListener("pointerdown", handleDown, { passive: true });
    window.addEventListener("pointerleave", handleLeave, { passive: true });
    window.addEventListener("pointerup", handleLeave, { passive: true });
    window.addEventListener("pointercancel", handleLeave, { passive: true });

    return () => {
      window.removeEventListener("pointermove", handleMove);
      window.removeEventListener("pointerdown", handleDown);
      window.removeEventListener("pointerleave", handleLeave);
      window.removeEventListener("pointerup", handleLeave);
      window.removeEventListener("pointercancel", handleLeave);
    };
  }, [drawerOpen]);

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) return;

    const onWheel = (e: WheelEvent) => {
      if (drawerOpen) return;
      const next = depthRef.current + e.deltaY * 0.001;
      depthRef.current = Math.max(-0.3, Math.min(0.9, next));
    };

    window.addEventListener("wheel", onWheel, { passive: true });
    return () => window.removeEventListener("wheel", onWheel);
  }, [drawerOpen]);

  const resetView = useCallback(() => {
    depthRef.current = 0;
  }, []);

  const toggleWater = useCallback(() => {
    setWaterEnabled((prev) => !prev);
  }, []);

  return (
    <div className="relative h-svh w-full overflow-hidden text-[#0C0D0F] selection:bg-[#0C0D0F] selection:text-[#FAFAFA]">
      <WebGLAtmosphere
        depthRef={depthRef}
        mouseRef={mouseRef}
        waterEnabled={waterEnabled}
        waterEnabledRef={waterEnabledRef}
        trackSequence={playerState.trackSequence}
        onWebGLStatus={setWebglPlatesActive}
      />
      <AtmosphericRainCanvas mouseRef={mouseRef} />

      <EditorialNav
        trackCount={playerState.tracks.length}
        onResetView={resetView}
        onOpenLibrary={() => setDrawerOpen(true)}
      />

      <WaterToggle enabled={waterEnabled} onToggle={toggleWater} />

      <main className="relative z-10 h-full w-full">
        <Scene01Entrance
          mouseRef={mouseRef}
          depthRef={depthRef}
          waterEnabledRef={waterEnabledRef}
          trackTitle={playerState.currentTrack?.title ?? null}
          trackArtist={playerState.currentTrack?.artist ?? null}
          isPlaying={playerState.isPlaying}
          trackSequence={playerState.trackSequence}
          webglPlatesActive={webglPlatesActive}
        />
      </main>

      <FloatingMusicIdentity
        playerState={playerState}
        onTogglePlay={() => audioPlayer.togglePlay()}
        onPrev={() => void audioPlayer.prev()}
        onNext={() => void audioPlayer.next()}
        onSeek={(sec) => audioPlayer.seekTo(sec)}
        onVolumeChange={(val) => audioPlayer.setVolume(val)}
        onToggleMute={() => audioPlayer.toggleMute()}
        onOpenLibrary={() => setDrawerOpen(true)}
      />

      <LibraryDrawer
        open={drawerOpen}
        playerState={playerState}
        onClose={() => setDrawerOpen(false)}
      />
    </div>
  );
}
