<div align="center">
  <img src=".github/assets/amane-hero.png" width="280" alt="AMANE" />
  <h1>AMANE</h1>
  <p>雨音 — Interactive WebGL audio space &amp; editorial music player.</p>
  <p>
    <a href="https://namuruiwatani.github.io/amane/" target="_blank"><strong>Live Site</strong></a>
    &nbsp;·&nbsp;
    <a href="https://twitter.com/namuruiwatani" target="_blank">
      <img alt="Twitter: namuruiwatani" src="https://img.shields.io/twitter/follow/namuruiwatani.svg?style=social" />
    </a>
  </p>
</div>

<br />

<div align="center">
  <img src=".github/assets/amane-preview.png" alt="AMANE live preview" width="100%" />
</div>

## Overview

**AMANE (雨音)** is an interactive audio room built with React 19, TypeScript, Three.js custom GLSL shaders, GSAP, and Cloudflare R2 streaming. The entire stage reacts to pointer movement, scroll depth, water ripples, and audio playback energy.

## Architecture & Features

* **WebGL Atmosphere & Water Ripple Simulation** (`src/components/WebGLAtmosphere.tsx`, `src/utils/waterRipple.ts`)
  * 2D wave-equation solver (`112×64` grid) encoded into a `THREE.DataTexture` for real-time surface refraction, specular highlights, and ambient raindrops.
  * Procedural fBM mist and ink-vein paper shader blended with layered artwork plates (`shards`, `flora`, `swallows`).
  * **Ripple / Still** toggle (`WaterToggle`) persisted in `sessionStorage`, with `prefers-reduced-motion` support and automatic DOM fallback when WebGL is unavailable.
* **Living Character Canvas** (`src/components/LivingCharacterCanvas.tsx`, `src/utils/canvasCutout.ts`)
  * Multi-frame character cutout (`open`, `half`, `closed`) composited with a shared alpha mask.
  * GLSL shader driving subtle breathing, mouse- and audio-reactive hair/sleeve sway, surface ripple protection around the face, and a randomized blink state machine.
* **Atmospheric Rain & Stage Choreography** (`src/components/AtmosphericRainCanvas.tsx`, `src/components/scenes/Scene01Entrance.tsx`)
  * 2D canvas particle layer (rain threads, motes, drifting petals) driven by pointer velocity and audio energy.
  * GSAP entrance choreography, rotating orbital rings, mirrored water reflection typography, and wheel-controlled depth parallax.
* **Cloudflare R2 Audio Streaming** (`src/music/r2Manifest.ts`, `src/music/audioPlayer.ts`, `src/components/FloatingMusicIdentity.tsx`, `src/components/music/LibraryDrawer.tsx`)
  * Fetches and caches `manifest.json` from R2 with strict origin validation (`src/music/config.ts`).
  * Floating player bar with real-time waveform canvas, seekable progress bar, volume/mute persistence, and a slide-over track library drawer.

## Tech Stack

* **UI & Motion:** React 19, TypeScript, Tailwind CSS v4, GSAP, Lucide React
* **Graphics:** Three.js, custom GLSL fragment/vertex shaders, HTML5 2D Canvas
* **Tooling & Server:** Vite 8, Express, `tsx`
* **Storage & Deploy:** Cloudflare R2, GitHub Pages (GitHub Actions)

## Local Development

```bash
git clone https://github.com/namuruiwatani/amane.git
cd amane
npm install
cp .env.example .env
npm run dev
```

### Scripts

| Command | Description |
| :--- | :--- |
| `npm run dev` | Start Express + Vite middleware dev server on port `3000` |
| `npm run lint` | Run TypeScript typecheck (`tsc --noEmit`) |
| `npm run build` | Build client bundle and copy unbundled assets to `dist/` |
| `npm start` | Serve production `dist/` build via Express |

## Environment Variables

Configured in `.env` (see `.env.example`):

* `VITE_R2_BASE_URL` — Public R2 bucket base URL
* `VITE_R2_MANIFEST_URL` — URL to the JSON track manifest
