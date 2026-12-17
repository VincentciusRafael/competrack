/**
 * Central place for the static brand assets.
 *
 * The files live in `public/assets/` so Vite copies them unchanged to the
 * production build. `BASE_URL` keeps the URLs correct when the site is
 * deployed under a sub-path.
 *
 *   Logo.png   – main CompeTrack logo
 *   1..12.jpeg – competition sticker collection
 *
 * The 3D scene falls back to generated textures when a file is missing, so a
 * checkout without the binary assets still builds and runs.
 */
const BASE = (import.meta.env.BASE_URL || '/').replace(/\/+$/, '');

const asset = (file: string): string => `${BASE}/assets/${file}`;

export const LOGO_SRC = asset('Logo.png');
export const STICKER_COUNT = 12;
export const stickerSrc = (n: number): string => asset(`${n}.jpeg`);
