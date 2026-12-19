import * as THREE from "three";

const GRID_W = 112;
const GRID_H = 64;
const CELL_COUNT = GRID_W * GRID_H;
const FIXED_STEP = 1 / 60;
const MAX_SUBSTEPS = 3;

class WaterRippleField {
  private prev = new Float32Array(CELL_COUNT);
  private curr = new Float32Array(CELL_COUNT);
  private next = new Float32Array(CELL_COUNT);
  private data = new Uint8Array(CELL_COUNT * 4);
  public readonly texture: THREE.DataTexture;

  private accumulator = 0;
  private lastTickFrame = -1;
  private ambientTimer = 2.2;
  private hasLastPointer = false;
  private lastU = 0.5;
  private lastV = 0.5;
  private lastDropTime = 0;
  private enabled = true;
  private isFlat = true;

  constructor() {
    for (let i = 0; i < CELL_COUNT; i++) {
      const o = i * 4;
      this.data[o] = 128;
      this.data[o + 1] = 128;
      this.data[o + 2] = 128;
      this.data[o + 3] = 255;
    }

    const tex = new THREE.DataTexture(
      this.data,
      GRID_W,
      GRID_H,
      THREE.RGBAFormat,
    );
    tex.minFilter = THREE.LinearFilter;
    tex.magFilter = THREE.LinearFilter;
    tex.wrapS = THREE.ClampToEdgeWrapping;
    tex.wrapT = THREE.ClampToEdgeWrapping;
    tex.generateMipmaps = false;
    tex.needsUpdate = true;
    this.texture = tex;
  }

  public setEnabled(next: boolean): void {
    if (this.enabled === next) return;
    this.enabled = next;
    this.hasLastPointer = false;
    if (next) {
      this.addDrop(0.5, 0.36, 2.2, -0.2);
    }
  }

  public clear(): void {
    if (this.isFlat) return;
    this.prev.fill(0);
    this.curr.fill(0);
    this.next.fill(0);
    this.accumulator = 0;
    this.hasLastPointer = false;
    for (let i = 0; i < CELL_COUNT; i++) {
      const o = i * 4;
      this.data[o] = 128;
      this.data[o + 1] = 128;
      this.data[o + 2] = 128;
      this.data[o + 3] = 255;
    }
    this.texture.needsUpdate = true;
    this.isFlat = true;
  }

  public addDrop(
    u: number,
    v: number,
    radiusPx: number,
    strength: number,
  ): void {
    if (!this.enabled) return;
    const cu = Math.min(0.99, Math.max(0.01, u));
    const cv = Math.min(0.99, Math.max(0.01, v));
    const cx = cu * (GRID_W - 1);
    const cy = cv * (GRID_H - 1);
    const r = Math.max(1.25, radiusPx);
    const r2 = r * r;

    const minX = Math.max(1, Math.floor(cx - r * 2.2));
    const maxX = Math.min(GRID_W - 2, Math.ceil(cx + r * 2.2));
    const minY = Math.max(1, Math.floor(cy - r * 2.2));
    const maxY = Math.min(GRID_H - 2, Math.ceil(cy + r * 2.2));

    for (let y = minY; y <= maxY; y++) {
      const dy = y - cy;
      const rowOffset = y * GRID_W;
      for (let x = minX; x <= maxX; x++) {
        const dx = x - cx;
        const d2 = dx * dx + dy * dy;
        const w = Math.exp(-d2 / r2);
        if (w > 0.008) {
          this.curr[rowOffset + x] += strength * w;
        }
      }
    }
    this.isFlat = false;
  }

  public pushPointer(clientX: number, clientY: number, isTouch: boolean): void {
    if (!this.enabled || typeof window === "undefined") return;
    const w = Math.max(1, window.innerWidth);
    const h = Math.max(1, window.innerHeight);
    const u = clientX / w;
    const v = 1 - clientY / h;
    const now = performance.now();

    if (!this.hasLastPointer || now - this.lastDropTime > 160) {
      this.hasLastPointer = true;
      this.lastU = u;
      this.lastV = v;
      this.lastDropTime = now;
      this.addDrop(u, v, isTouch ? 2.1 : 1.7, isTouch ? -0.18 : -0.11);
      return;
    }

    const du = u - this.lastU;
    const dv = v - this.lastV;
    const dist = Math.hypot(du, dv);
    if (dist < 0.0025) return;

    const steps = Math.min(10, Math.max(1, Math.ceil(dist / 0.016)));
    const amp = Math.min(0.24, (isTouch ? 0.14 : 0.09) + dist * 0.9);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      this.addDrop(
        this.lastU + du * t,
        this.lastV + dv * t,
        isTouch ? 2.0 : 1.65,
        -amp / Math.sqrt(steps),
      );
    }

    this.lastU = u;
    this.lastV = v;
    this.lastDropTime = now;
  }

  public resetPointer(): void {
    this.hasLastPointer = false;
  }

  public pushTap(clientX: number, clientY: number): void {
    if (!this.enabled || typeof window === "undefined") return;
    const u = clientX / Math.max(1, window.innerWidth);
    const v = 1 - clientY / Math.max(1, window.innerHeight);
    this.addDrop(u, v, 2.35, -0.34);
  }

  public step(dt: number, frameToken: number): void {
    if (frameToken === this.lastTickFrame) return;
    this.lastTickFrame = frameToken;

    if (!this.enabled && this.isFlat) return;

    const clampedDt = Math.min(0.05, Math.max(0, dt));
    if (this.enabled) {
      this.ambientTimer -= clampedDt;
      if (this.ambientTimer <= 0) {
        this.ambientTimer = 3.6 + Math.random() * 2.8;
        const au = 0.12 + Math.random() * 0.76;
        const av = 0.1 + Math.random() * 0.76;
        this.addDrop(
          au,
          av,
          1.9 + Math.random() * 0.5,
          -0.17 - Math.random() * 0.08,
        );
      }
    }

    this.accumulator += clampedDt;
    let substeps = 0;
    while (this.accumulator >= FIXED_STEP && substeps < MAX_SUBSTEPS) {
      this.integrateOnce();
      this.accumulator -= FIXED_STEP;
      substeps++;
    }

    if (substeps > 0) {
      this.encodeTexture();
    }
  }

  private integrateOnce(): void {
    const prev = this.prev;
    const curr = this.curr;
    const next = this.next;
    const damping = this.enabled ? 0.976 : 0.92;
    const waveSpeed = 0.88;

    for (let y = 1; y < GRID_H - 1; y++) {
      const row = y * GRID_W;
      const up = row + GRID_W;
      const dn = row - GRID_W;

      const edgeY = Math.min(y, GRID_H - 1 - y);
      const spongeY = edgeY < 4 ? 0.92 + edgeY * 0.02 : 1;

      for (let x = 1; x < GRID_W - 1; x++) {
        const i = row + x;
        const neighborAvg =
          (curr[i - 1] + curr[i + 1] + curr[up + x] + curr[dn + x]) * 0.2 +
          (curr[up + x - 1] +
            curr[up + x + 1] +
            curr[dn + x - 1] +
            curr[dn + x + 1]) *
            0.05;

        const edgeX = Math.min(x, GRID_W - 1 - x);
        const spongeX = edgeX < 4 ? 0.92 + edgeX * 0.02 : 1;

        const laplacian = neighborAvg - curr[i];
        let val =
          (2 * curr[i] - prev[i] + laplacian * waveSpeed) *
          damping *
          spongeX *
          spongeY;
        if (val > 1.2) val = 1.2;
        else if (val < -1.2) val = -1.2;
        next[i] = val;
      }
    }

    this.prev = curr;
    this.curr = next;
    this.next = prev;
  }

  private encodeTexture(): void {
    const curr = this.curr;
    const data = this.data;
    const slopeScale = 3.2;

    for (let y = 0; y < GRID_H; y++) {
      const y0 = y > 0 ? y - 1 : 0;
      const y1 = y < GRID_H - 1 ? y + 1 : GRID_H - 1;
      const row = y * GRID_W;
      const rowDn = y0 * GRID_W;
      const rowUp = y1 * GRID_W;

      for (let x = 0; x < GRID_W; x++) {
        const x0 = x > 0 ? x - 1 : 0;
        const x1 = x < GRID_W - 1 ? x + 1 : GRID_W - 1;

        const dx = (curr[row + x1] - curr[row + x0]) * slopeScale;
        const dy = (curr[rowUp + x] - curr[rowDn + x]) * slopeScale;
        const h = curr[row + x];

        const o = (row + x) * 4;
        data[o] = Math.min(255, Math.max(0, Math.round(128 + dx * 127)));
        data[o + 1] = Math.min(255, Math.max(0, Math.round(128 + dy * 127)));
        data[o + 2] = Math.min(255, Math.max(0, Math.round(128 + h * 110)));
        data[o + 3] = 255;
      }
    }

    this.texture.needsUpdate = true;
  }

  public sampleSlope(
    u: number,
    v: number,
  ): { dx: number; dy: number; h: number } {
    if (this.isFlat) return { dx: 0, dy: 0, h: 0 };
    const x = Math.min(GRID_W - 2, Math.max(1, Math.round(u * (GRID_W - 1))));
    const y = Math.min(GRID_H - 2, Math.max(1, Math.round(v * (GRID_H - 1))));
    const row = y * GRID_W;
    return {
      dx: this.curr[row + x + 1] - this.curr[row + x - 1],
      dy: this.curr[row + GRID_W + x] - this.curr[row - GRID_W + x],
      h: this.curr[row + x],
    };
  }
}

export const waterRipple = new WaterRippleField();
