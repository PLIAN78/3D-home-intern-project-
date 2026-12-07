/**
 * The photographed sky's geometry (world/Environment PhotoSky): Poly Haven's
 * "Kloofendal 48d Partly Cloudy (Pure Sky)", cropped to the upper hemisphere
 * and 4° below the horizon, and turned about the vertical so the sun in the
 * photo sits where the game's sun lights the world from. The shader repeats
 * skyUv; the tests check it against the sun.
 */

/** How far below the horizon the crop runs (radians). */
export const SKY_BELOW = (4 * Math.PI) / 180;
/** Where the sun is across the panorama (0–1, from the left edge), and how high (radians). */
export const SKY_SUN = { u: 0.6025, elevation: (48.2 * Math.PI) / 180 };

/** The turn that brings the photo's sun round to `sun`'s compass direction. */
export function skyYaw(sun: { x: number; z: number }) {
  return Math.atan2(sun.z, sun.x) - (SKY_SUN.u - 0.5) * Math.PI * 2;
}

/** Texture coordinates for a view direction (v = 1 at the zenith, 0 at the bottom of the crop). */
export function skyUv(dir: { x: number; y: number; z: number }, yaw: number) {
  const l = Math.hypot(dir.x, dir.y, dir.z);
  const elev = Math.asin(Math.max(-1, Math.min(1, dir.y / l)));
  const a = (Math.atan2(dir.z, dir.x) - yaw) / (Math.PI * 2) + 0.5;
  return { u: a - Math.floor(a), v: 1 - (Math.PI / 2 - elev) / (Math.PI / 2 + SKY_BELOW) };
}
