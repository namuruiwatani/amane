export type LibraryStatus = "idle" | "loading" | "ready" | "empty" | "error";

export interface AudioTrack {
  id: string;
  key: string;
  url: string;
  format: string;
  title: string;
  artist?: string;
  album?: string;
  year?: string;
  durationSec?: number;
  sizeBytes?: number;
}

export interface R2ManifestResult {
  tracks: AudioTrack[];
  status: "ready" | "empty" | "error";
  error: string | null;
  errorKind?: "missing" | "network" | "format";
  fetchedAt: number;
}

const BASE_URL = import.meta.env.BASE_URL || "/";

export const ARTWORK_ASSETS = {
  heroCharacter: `${BASE_URL}src/assets/images/amane_muse_hero_1797626092853.jpg`,
  heroCharacterHalf: `${BASE_URL}src/assets/images/amane_muse_half_1797627279521.jpg`,
  heroCharacterClosed: `${BASE_URL}src/assets/images/amane_muse_closed_1797627279677.jpg`,
  floraBranch: `${BASE_URL}src/assets/images/amane_flora_branch_1797626092134.jpg`,
  swallowA: `${BASE_URL}src/assets/images/amane_swallow_a_1797627279192.jpg`,
  swallowB: `${BASE_URL}src/assets/images/amane_swallow_b_1797627278951.jpg`,
  shardsOrbit: `${BASE_URL}src/assets/images/amane_shards_orbit_1797626093511.jpg`,
} as const;
