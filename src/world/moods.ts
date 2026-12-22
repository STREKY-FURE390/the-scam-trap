/* How each night looks: sky, haze, light and rain. */
import type { MoodId } from '../data/nights'

export interface Mood {
  /** Haze colour, which is also the bottom of the sky. */
  fog: number
  density: number
  zenith: number
  /** Glow low on the horizon, and how strong it is. */
  glow: number
  glowPower: number
  /** Compass direction of the glow, in radians. */
  glowAt: number
  stars: number
  clouds: number
  /** Light from the sky on people and streets. */
  sky: number
  ground: number
  ambient: number
  moon: number
  moonColor: number
  /** Extra light on building walls. */
  walls: number
  rain: number
  lightning: boolean
  env: number
}

export const MOODS: Record<MoodId, Mood> = {
  night: { fog: 0x1b2236, density: 0.0058, zenith: 0x02030a, glow: 0x3a2c3a, glowPower: 0.2, glowAt: 2.2, stars: 0.3, clouds: 0.85, sky: 0x8fa3d8, ground: 0x4a3a34, ambient: 0.75, moon: 0.55, moonColor: 0xa9bcf0, walls: 0, rain: 0.55, lightning: false, env: 0.55 },
  dusk: { fog: 0x3b3350, density: 0.0046, zenith: 0x0a1236, glow: 0xff8a4a, glowPower: 1, glowAt: 3.6, stars: 0.8, clouds: 0.55, sky: 0x9a9be0, ground: 0x6a4638, ambient: 1.05, moon: 0.5, moonColor: 0xffb48c, walls: 0.075, rain: 0, lightning: false, env: 0.7 },
  monsoon: { fog: 0x1c2a38, density: 0.0092, zenith: 0x05080e, glow: 0x24404a, glowPower: 0.35, glowAt: 1.2, stars: 0, clouds: 1, sky: 0x86a8c4, ground: 0x34403f, ambient: 0.8, moon: 0.25, moonColor: 0x9fc0d8, walls: 0.012, rain: 1, lightning: false, env: 0.5 },
  smog: { fog: 0x3a2f2a, density: 0.0142, zenith: 0x120e0e, glow: 0x7a4a26, glowPower: 0.55, glowAt: 0.4, stars: 0, clouds: 0.5, sky: 0xc9a27c, ground: 0x4a3626, ambient: 0.78, moon: 0.16, moonColor: 0xffc99a, walls: 0.02, rain: 0, lightning: false, env: 0.5 },
  storm: { fog: 0x141a2c, density: 0.0078, zenith: 0x020308, glow: 0x2a2f5a, glowPower: 0.4, glowAt: 5, stars: 0, clouds: 1, sky: 0x7f8fd0, ground: 0x2f2f3c, ambient: 0.66, moon: 0.2, moonColor: 0x9aa8ff, walls: 0, rain: 1, lightning: true, env: 0.5 },
  dawn: { fog: 0x5b4a5c, density: 0.0062, zenith: 0x1c2f5c, glow: 0xffa765, glowPower: 1.5, glowAt: 0.9, stars: 0.35, clouds: 0.7, sky: 0xb6b4ea, ground: 0x7a5648, ambient: 1.35, moon: 0.75, moonColor: 0xffc09a, walls: 0.14, rain: 0, lightning: false, env: 0.85 },
}
