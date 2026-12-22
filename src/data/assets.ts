/*
 * VIDEO ASSET
 * -----------
 * public/videos/scam-trap-cinematic.mp4 is the intro cinematic. The menu,
 * day briefings and finale reuse moments from it by timestamp. If the file
 * is missing, every screen falls back to a styled background and the game
 * still plays.
 */
const base = import.meta.env.BASE_URL

export const MAIN_VIDEO = `${base}videos/scam-trap-cinematic.mp4`

/** Before this time the main video is a letterboxed widescreen shot. */
export const LETTERBOX_UNTIL = 15.45

/** Moments in the main video reused around the game. */
export const MOMENTS = {
  menuLoop: [0.2, 8.2] as [number, number],
  goodFinale: [26.9, 31.1] as [number, number],
  badFinale: [18.0, 23.2] as [number, number],
}
