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

export const ARTWORK_ASSETS = {
  heroCharacter: "/src/assets/images/amane_muse_hero_1797626092853.jpg",
  heroCharacterHalf: "/src/assets/images/amane_muse_half_1797627279521.jpg",
  heroCharacterClosed: "/src/assets/images/amane_muse_closed_1797627279677.jpg",
  floraBranch: "/src/assets/images/amane_flora_branch_1797626092134.jpg",
  swallowA: "/src/assets/images/amane_swallow_a_1797627279192.jpg",
  swallowB: "/src/assets/images/amane_swallow_b_1797627278951.jpg",
  shardsOrbit: "/src/assets/images/amane_shards_orbit_1797626093511.jpg",
} as const;
