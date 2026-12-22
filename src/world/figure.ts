/*
 * People: a jointed body in one of several outfits, with a sculpted head.
 * Body shapes are shared; each person only adds their own colours.
 * Units are metres, feet at y = 0, facing +z.
 */
import * as THREE from 'three'
import { rng, type Person } from './city'
import { GeoBuilder, SLOT, canvasTexture, recolour, selfLit, smooth, type Built } from './geo'
import { buildHead, headMaterial, type FaceLook, type HairStyle } from './head'

export type Outfit = 'hoodie' | 'shirt' | 'jacket' | 'kurta' | 'kurti' | 'saree'

export interface Look extends FaceLook {
  outfit: Outfit
  skin: number
  hair: number
  top: number
  trousers: number
  shoe: number
  accent: number
  height: number
}

const B = { hips: 0, spine: 1, head: 2, thighL: 3, shinL: 4, thighR: 5, shinR: 6, armL: 7, foreL: 8, armR: 9, foreR: 10 }
/** Joint positions in the rest pose, and each joint's parent. */
const JOINTS: [number, number, number, number][] = [
  [0, 0.93, 0, -1],
  [0, 1.05, 0, 0],
  [0, 1.5, -0.005, 1],
  [-0.09, 0.9, 0, 0],
  [-0.092, 0.49, 0.005, 3],
  [0.09, 0.9, 0, 0],
  [0.092, 0.49, 0.005, 5],
  [-0.188, 1.4, -0.005, 1],
  [-0.212, 1.12, -0.005, 7],
  [0.188, 1.4, -0.005, 1],
  [0.212, 1.12, -0.005, 9],
]
const EYE_Y = 1.64

interface Ring {
  x?: number
  y: number
  z?: number
  rx: number
  rz: number
  /** 1 = ellipse, lower = boxier. */
  e?: number
  slot?: number
  shade?: number
}

type Weights = (x: number, y: number) => [number, number, number, number]
const pw = (v: number, e: number) => Math.sign(v) * Math.abs(v) ** e

function buildBody(outfit: Outfit, female: boolean, lod: 0 | 1): Built {
  const b = new GeoBuilder()
  const hi = lod === 0
  const r = rng(outfit.length * 7 + 3)
  const wob = Array.from({ length: 64 }, () => r() - 0.5)
  const slim = female ? 0.88 : 1

  /** A tube through rings, top to bottom, with cloth folds of the given strength. */
  const loft = (rings: Ring[], cols: number, slot: number, w: Weights, fold = 0, paint?: (x: number, y: number, z: number, a: number) => { slot?: number; shade?: number } | null) => {
    const sub = hi ? (cols > 40 ? 5 : 3) : 1
    const n = (rings.length - 1) * sub + 1
    b.grid(n, cols, true, (i, j) => {
      const k = Math.min(rings.length - 2, Math.floor(i / sub))
      const t = i / sub - k
      const p = rings[k]
      const q = rings[k + 1]
      const L = (a = 0, c = 0) => a + (c - a) * t
      const S = (a = 0, c = 0) => a + (c - a) * (t * t * (3 - 2 * t) * 0.5 + t * 0.5)
      const a = (j / cols) * Math.PI * 2 - Math.PI
      const e = L(p.e ?? 1, q.e ?? 1)
      const y = L(p.y, q.y)
      const f = 1 + fold * (Math.sin(a * 3 + y * 21 + wob[(k * 5) % 64] * 9) * 0.5 + Math.sin(a * 5 - y * 34) * 0.3 + wob[(j * 3 + i * 7) % 64] * 0.5)
      const x = L(p.x, q.x) + pw(Math.sin(a), e) * S(p.rx, q.rx) * f
      const z = L(p.z, q.z) + pw(Math.cos(a), e) * S(p.rz, q.rz) * f
      const c = paint?.(x, y, z, a)
      return { x, y, z, u: (j / cols) * 7, v: y * 9, slot: c?.slot ?? p.slot ?? slot, shade: (c?.shade ?? 1) * L(p.shade ?? 1, q.shade ?? 1) * (1 + (f - 1) * 3), w: w(x, y) }
    })
  }

  const torsoW: Weights = (x, y) => {
    if (y > 1.36 && Math.abs(x) > 0.14) return [B.spine, 0.7, x > 0 ? B.armR : B.armL, 0.3]
    const s = smooth(0.95, 1.12, y)
    return [B.spine, s, B.hips, 1 - s]
  }
  /** Cloth hanging below the waist follows both legs a little. */
  const skirtW: Weights = (x, y) => {
    if (y > 0.93) return torsoW(x, y)
    const s = smooth(0.93, 0.6, y) * (0.3 + 0.35 * smooth(0.02, 0.14, Math.abs(x)))
    return [B.hips, 1 - s, x > 0 ? B.thighR : B.thighL, s]
  }

  /* Torso */
  const tc = hi ? 64 : 14
  const chest = female ? 1.0 : 1.04
  const upper: Ring[] = [
    { y: 1.492, z: -0.012, rx: 0.056, rz: 0.058, shade: 0.45 },
    { y: 1.5, z: -0.012, rx: 0.066, rz: 0.066, shade: 0.9 },
    { y: 1.462, z: -0.014, rx: 0.082, rz: 0.074, shade: 0.95 },
    { y: 1.435, z: -0.014, rx: 0.128 * slim, rz: 0.084, e: 0.95 },
    { y: 1.4, z: -0.01, rx: 0.168 * slim, rz: 0.104, e: 0.88 },
    { y: 1.33, z: -0.002, rx: 0.178 * slim, rz: 0.12 * chest, e: 0.85 },
    { y: 1.25, z: 0.004, rx: 0.176 * slim, rz: female ? 0.13 : 0.125, e: 0.86 },
    { y: 1.15, z: 0, rx: 0.162 * slim, rz: 0.114, e: 0.88 },
    { y: 1.06, z: 0.002, rx: (female ? 0.142 : 0.156) * slim, rz: 0.108, e: 0.9 },
  ]
  const front = (x: number, z: number, half: number) => z > 0.02 && Math.abs(x) < half
  if (outfit === 'kurta' || outfit === 'kurti') {
    const flare = outfit === 'kurti' ? 1.12 : 1
    loft([...upper, { y: 0.95, rx: 0.165, rz: 0.122 }, { y: 0.8, rx: 0.176 * flare, rz: 0.13 * flare }, { y: 0.64, rx: 0.186 * flare, rz: 0.138 * flare }, { y: 0.5, rx: 0.196 * flare, rz: 0.146 * flare }, { y: 0.485, rx: 0.198 * flare, rz: 0.148 * flare, slot: SLOT.accent }, { y: 0.49, rx: 0.175 * flare, rz: 0.125 * flare, shade: 0.4 }], tc, SLOT.top, skirtW, 0.022, (x, y, z) => {
      if (y > 1.17 && front(x, z, 0.014)) return { slot: SLOT.accent }
      if (y < 0.53) return { slot: SLOT.accent }
      return null
    })
  } else if (outfit === 'saree') {
    loft([...upper, { y: 0.97, rx: 0.16, rz: 0.118 }, { y: 0.8, rx: 0.17, rz: 0.13 }, { y: 0.5, rx: 0.172, rz: 0.14 }, { y: 0.2, rx: 0.186, rz: 0.156 }, { y: 0.07, rx: 0.2, rz: 0.17 }, { y: 0.08, rx: 0.17, rz: 0.14, shade: 0.3 }], tc, SLOT.top, skirtW, 0.03, (x, y, z, a) => {
      if (y < 0.16) return { slot: SLOT.accent }
      if (y < 1.0) return z > 0.05 && Math.abs(x) < 0.07 ? { shade: 0.86 + 0.14 * Math.sin(a * 40) } : null
      // The drape crosses from the right hip to the left shoulder.
      const over = y - 1.02 - (-x + 0.13) * 1.35
      return Math.abs(over) < 0.13 ? (Math.abs(over) > 0.1 ? { slot: SLOT.accent } : null) : y < 1.14 ? { slot: SLOT.skin } : { slot: SLOT.trousers }
    })
    // The loose end hanging down the back.
    b.grid(hi ? 10 : 5, hi ? 8 : 4, false, (i, j) => {
      const t = i / (hi ? 9 : 4)
      const q = j / (hi ? 7 : 3)
      const y = 1.46 - t * 0.72
      return { x: -0.05 - q * 0.13, y, z: -0.115 - Math.sin(t * 2.4) * 0.035 - Math.sin(q * 9) * 0.008, u: q, v: t * 3, slot: t > 0.9 || q < 0.1 || q > 0.9 ? SLOT.accent : SLOT.top, shade: 0.9 + 0.15 * Math.sin(q * 14), w: [B.spine, 1, 0, 0] }
    }, true)
  } else {
    const puff = outfit === 'shirt' ? 1 : 1.07
    const hem = outfit === 'hoodie' ? 0.9 : 0.86
    const rings = upper.map((q, i) => (i > 2 ? { ...q, rx: q.rx * puff, rz: q.rz * puff } : q))
    loft([...rings, { y: hem + 0.07, rx: 0.175 * puff, rz: 0.134 * puff }, { y: hem + 0.015, rx: 0.18 * puff, rz: 0.14 * puff, shade: 0.95 }, { y: hem, rx: 0.177 * puff, rz: 0.137 * puff, shade: 0.8 }, { y: hem + 0.01, rx: 0.14, rz: 0.1, shade: 0.35 }], tc, SLOT.top, torsoW, outfit === 'shirt' ? 0.018 : 0.026, (x, y, z) => {
      if (outfit === 'hoodie') {
        if (y < hem + 0.045) return { shade: 0.78 }
        if (front(x, z, 0.007)) return { slot: SLOT.accent, shade: 0.7 }
        if (z > 0.05 && y < 1.1 && y > 0.97 && Math.abs(Math.abs(x) - 0.115 + (y - 0.97) * 0.35) < 0.008) return { shade: 0.5 }
      }
      if (outfit === 'jacket') {
        const open = 0.014 + smooth(1.1, 1.46, y) * 0.055
        if (front(x, z, open)) return { slot: SLOT.accent }
        if (front(x, z, open + 0.012)) return { shade: 0.6 }
      }
      if (outfit === 'shirt') {
        if (front(x, z, 0.012)) return { shade: 0.82 }
        if (z > 0.05 && y > 1.22 && y < 1.32 && x < -0.05 && x > -0.13) return { shade: y > 1.3 ? 0.66 : 0.88 }
      }
      return null
    })
  }

  /* Neck, collar and hood */
  loft([{ y: 1.585, z: 0.002, rx: 0.05 * slim, rz: 0.054, shade: 0.72 }, { y: 1.54, z: -0.002, rx: 0.052 * slim, rz: 0.054, shade: 0.8 }, { y: 1.5, z: -0.008, rx: 0.056 * slim, rz: 0.058, shade: 0.9 }, { y: 1.44, z: -0.01, rx: 0.075, rz: 0.066 }], hi ? 20 : 10, SLOT.skin, (_, y) => {
    const s = smooth(1.49, 1.57, y)
    return [B.head, s, B.spine, 1 - s]
  })
  const spineW: Weights = () => [B.spine, 1, 0, 0]
  if (hi && (outfit === 'shirt' || outfit === 'jacket')) {
    // Folded collar, open at the throat.
    for (const m of [-1, 1])
      b.grid(4, 12, false, (i, j) => {
        const a = m * (0.32 + (j / 11) * 2.85)
        const t = i / 3
        const drop = 0.036 + 0.022 * smooth(1.1, 0.32, Math.abs(a))
        return { x: Math.sin(a) * (0.066 + t * 0.022), y: 1.522 - 0.02 * Math.cos(a) - t * drop, z: -0.012 + Math.cos(a) * (0.066 + t * 0.024), u: j / 4, v: t, slot: SLOT.top, shade: 1.12 - t * 0.1, w: spineW(0, 0) }
      }, m < 0)
  }
  if (outfit === 'hoodie') {
    const hc = hi ? 26 : 12
    const ht = hi ? 9 : 6
    b.grid(hc, ht, true, (i, j) => {
      const a = (i / (hc - 1)) * 2 * 2.62 - 2.62 + Math.PI // round the back of the neck
      const t = (j / ht) * Math.PI * 2
      const back = (1 - Math.cos(a)) / 2
      const rad = 0.018 + back * 0.03
      const R = 0.078 + back * 0.012 + Math.cos(t) * rad
      return { x: Math.sin(a) * R * 1.06, y: 1.485 + back * 0.018 + Math.sin(t) * rad * 0.95, z: -0.014 + Math.cos(a) * R - back * 0.018, u: i / 6, v: j / 4, slot: SLOT.top, shade: 0.82 + 0.25 * Math.sin(t), w: [B.spine, 1, 0, 0] }
    })
  }

  /* Legs */
  const lc = hi ? 18 : 8
  const loose = outfit === 'kurta' ? 1.12 : female ? 0.9 : 1
  const under = outfit === 'kurta' || outfit === 'kurti' ? 0.74 : 1 // keep the thighs inside a long top
  if (outfit !== 'saree') {
    loft([{ y: 1.0, rx: 0.14, rz: 0.1 }, { y: 0.92, rx: 0.143, rz: 0.1 }, { y: 0.85, rx: 0.14, rz: 0.092 }, { y: 0.8, rx: 0.06, rz: 0.06 }], hi ? 24 : 12, SLOT.trousers, () => [B.hips, 1, 0, 0])
  }
  for (const m of [-1, 1]) {
    const T = m > 0 ? B.thighR : B.thighL
    const S = m > 0 ? B.shinR : B.shinL
    const legW: Weights = (_, y) => {
      if (y > 0.8) {
        const s = smooth(0.8, 0.96, y) * 0.6
        return [T, 1 - s, B.hips, s]
      }
      const s = smooth(0.55, 0.43, y)
      return [S, s, T, 1 - s]
    }
    if (outfit !== 'saree')
      loft([
        { x: m * 0.082, y: 0.95, rx: 0.068 * under, rz: 0.08 * under },
        { x: m * 0.088, y: 0.84, rx: 0.083 * loose * under, rz: 0.094 * loose * under },
        { x: m * 0.091, y: 0.68, rx: 0.076 * loose * (under + 0.12 * +(under < 1)), rz: 0.088 * loose },
        { x: m * 0.092, y: 0.5, z: 0.004, rx: 0.062 * loose, rz: 0.069 * loose },
        { x: m * 0.093, y: 0.36, z: -0.006, rx: 0.06 * loose, rz: 0.068 * loose },
        { x: m * 0.094, y: 0.2, z: -0.004, rx: 0.054 * loose, rz: 0.062 * loose },
        { x: m * 0.095, y: 0.085, rx: 0.058 * loose, rz: 0.07 * loose, shade: 0.85 },
        { x: m * 0.095, y: 0.075, rx: 0.045, rz: 0.055, shade: 0.4 },
      ], lc, SLOT.trousers, legW, 0.026, hi ? (x, y, z) => (Math.abs(z) < 0.012 && Math.abs(x) > 0.13 && y < 0.9 ? { shade: 0.78 } : null) : undefined)
    // Shoe: rings running from heel to toe.
    const shoe: [number, number, number][] = [[-0.078, 0.012, 0.03], [-0.07, 0.034, 0.085], [-0.03, 0.041, 0.1], [0.02, 0.04, 0.098], [0.06, 0.044, 0.074], [0.11, 0.047, 0.058], [0.15, 0.04, 0.048], [0.175, 0.024, 0.036], [0.182, 0.006, 0.026]]
    const sc = hi ? 14 : 7
    b.grid(shoe.length, sc, true, (i, j) => {
      const [z, w, h] = shoe[i]
      const a = -(j / sc) * Math.PI * 2
      const y = Math.max(0.002, h * 0.5 + pw(Math.cos(a), 0.7) * h * 0.5)
      return { x: m * (0.096 + smooth(0, 0.18, z) * 0.012) + pw(Math.sin(a), 0.8) * w, y, z, u: j / 6, v: i / 4, slot: y < 0.022 ? SLOT.sole : SLOT.shoe, shade: hi && y > 0.07 && Math.abs(Math.sin(a)) < 0.5 && z > 0 && z < 0.08 && i % 2 ? 1.5 : 1, w: [S, 1, 0, 0] }
    })
  }

  /* Arms and hands */
  const longSleeve = outfit === 'hoodie' || outfit === 'jacket' || outfit === 'kurta'
  const thickArm = (outfit === 'hoodie' || outfit === 'jacket' ? 1.1 : 1) * (female ? 0.86 : 1)
  for (const m of [-1, 1]) {
    const A = m > 0 ? B.armR : B.armL
    const F = m > 0 ? B.foreR : B.foreL
    const armW: Weights = (_, y) => {
      if (y > 1.36) {
        const s = smooth(1.36, 1.47, y) * 0.6
        return [A, 1 - s, B.spine, s]
      }
      const s = smooth(1.165, 1.075, y)
      return [F, s, A, 1 - s]
    }
    const sx = m * 0.178 * (female ? 0.93 : 1)
    const q = thickArm
    const cuff = longSleeve ? 0.875 : 1.17
    loft([
      { x: m * 0.1 * slim, y: 1.4, z: -0.01, rx: 0.01, rz: 0.03 },
      { x: m * 0.13 * slim, y: 1.408, z: -0.01, rx: 0.024, rz: 0.042 },
      { x: sx * 0.9, y: 1.403, z: -0.008, rx: 0.044 * q, rz: 0.055 * q },
      { x: sx, y: 1.355, z: -0.006, rx: 0.059 * q, rz: 0.069 * q },
      { x: m * 0.196, y: 1.29, z: -0.004, rx: 0.056 * q, rz: 0.062 * q },
      ...(longSleeve
        ? [
            { x: m * 0.211, y: 1.12, z: -0.004, rx: 0.048 * q, rz: 0.052 * q },
            { x: m * 0.216, y: 1.0, rx: 0.045 * q, rz: 0.049 * q },
            { x: m * 0.22, y: 0.905, rx: 0.036 * q, rz: 0.041 * q },
          ]
        : [{ x: m * 0.206, y: cuff + 0.02, z: -0.004, rx: 0.055 * q, rz: 0.06 * q }]),
      { x: m * (longSleeve ? 0.221 : 0.207), y: cuff, rx: (longSleeve ? 0.037 : 0.055) * q, rz: (longSleeve ? 0.042 : 0.06) * q, shade: 0.8 },
      { x: m * (longSleeve ? 0.221 : 0.207), y: cuff + 0.01, rx: 0.024, rz: 0.028, shade: 0.35 },
    ], hi ? 16 : 7, outfit === 'saree' ? SLOT.trousers : SLOT.top, armW, 0.03)
    if (!longSleeve)
      loft([{ x: m * 0.202, y: 1.21, z: -0.004, rx: 0.042 * q, rz: 0.046 * q }, { x: m * 0.211, y: 1.12, z: -0.004, rx: 0.038 * q, rz: 0.042 * q }, { x: m * 0.216, y: 1.04, rx: 0.038 * q, rz: 0.043 * q }, { x: m * 0.22, y: 0.93, rx: 0.026 * q, rz: 0.031 * q }, { x: m * 0.221, y: 0.87, rx: 0.023, rz: 0.028 }], hi ? 14 : 7, SLOT.skin, armW)
    const handW: Weights = () => [F, 1, 0, 0]
    loft([{ x: m * 0.221, y: 0.885, rx: 0.02, rz: 0.026 }, { x: m * 0.221, y: 0.86, rx: 0.019, rz: 0.03 }, { x: m * 0.22, y: 0.825, z: 0.002, rx: 0.017, rz: 0.04, e: 0.8 }, { x: m * 0.219, y: 0.79, z: 0.002, rx: 0.014, rz: 0.041, e: 0.75 }, { x: m * 0.218, y: hi ? 0.782 : 0.71, z: 0.002, rx: 0.008, rz: hi ? 0.036 : 0.028 }], hi ? 12 : 6, SLOT.skin, handW)
    if (hi) {
      for (let k = 0; k < 4; k++) {
        const z = 0.032 - k * 0.0205
        const len = [0.068, 0.077, 0.071, 0.055][k]
        loft([0, 0.35, 0.7, 0.94, 1].map((t) => ({ x: m * (0.218 - t * t * 0.026), y: 0.795 - t * len, z: z - t * 0.003, rx: [0.0088, 0.0082, 0.0075, 0.006, 0.001][Math.round(t * 4)] ?? 0.006, rz: [0.0092, 0.0086, 0.008, 0.0062, 0.001][Math.round(t * 4)] ?? 0.006, shade: 0.95 - t * 0.12 })), 6, SLOT.skin, handW)
      }
      loft([{ x: m * 0.214, y: 0.862, z: 0.024, rx: 0.011, rz: 0.012 }, { x: m * 0.208, y: 0.83, z: 0.046, rx: 0.0105, rz: 0.011 }, { x: m * 0.202, y: 0.8, z: 0.054, rx: 0.009, rz: 0.0092 }, { x: m * 0.199, y: 0.784, z: 0.055, rx: 0.002, rz: 0.002 }], 7, SLOT.skin, handW)
    }
  }
  return b.build()
}

/* ───────── Looks ───────── */

const FEMALE = new Set(['Lata', 'Meena', 'Kavya', 'Divya', 'Pooja', 'Asha', 'Nisha', 'Farah', 'Rekha', 'Sneha', 'Zoya', 'Shalini', 'Uma', 'Bindu', 'Geeta'])
const SKINS = [0xc68f6a, 0xb27a55, 0xd8a981, 0x9a6545, 0xa87250, 0xcb9a74]
const TROUSERS = [0x2b3140, 0x3a3f4a, 0x4a4238, 0x26303f, 0x55504a]
const ACCENTS = [0xd9a441, 0xc8553d, 0xe8e0d0, 0x2a9d8f, 0x8e4162]

export const PLAYER_LOOK: Look = { variant: 3, female: false, hairStyle: 'side', beard: false, glasses: false, outfit: 'hoodie', skin: 0xc08a64, hair: 0x1a1412, top: 0x2f4a66, trousers: 0x262b36, shoe: 0xd8dce4, accent: 0x9fb4c8, height: 1 }

export function lookOf(p: Person): Look {
  const r = rng(p.id * 131 + 17)
  for (let i = 0; i < 5; i++) r()
  const pick = <T,>(a: T[]) => a[Math.floor(r() * a.length)]
  const female = FEMALE.has(p.name.split(' ')[0])
  const old = p.age > 58
  const outfit: Outfit = p.role === 'caller' ? (female ? 'kurti' : pick<Outfit>(['jacket', 'jacket', 'hoodie'])) : female ? pick<Outfit>(old ? ['saree', 'saree', 'kurti'] : ['kurti', 'saree', 'shirt', 'kurti']) : pick<Outfit>(old ? ['kurta', 'shirt'] : ['shirt', 'shirt', 'hoodie', 'kurta', 'jacket'])
  const styles: HairStyle[] = female ? ['long', 'bun', 'long'] : ['short', 'side', 'short', 'curly']
  const top = new THREE.Color(p.color).lerp(new THREE.Color(0xffffff), r() * 0.12).getHex()
  return {
    variant: Math.floor(r() * 5),
    female,
    hairStyle: old && female ? 'bun' : pick(styles),
    beard: !female && r() < 0.35,
    glasses: r() < (old ? 0.6 : 0.2),
    outfit,
    skin: pick(SKINS),
    hair: old ? pick([0x8f8b88, 0xb9b4ae, 0x5b5654]) : pick([0x17110f, 0x1d1614, 0x2a1b14]),
    top,
    trousers: outfit === 'kurta' ? 0xcfc6b4 : outfit === 'saree' ? new THREE.Color(top).offsetHSL(0.08, 0.05, -0.12).getHex() : pick(TROUSERS),
    shoe: pick([0x1c1c20, 0x4a3020, 0xb9bcc4, 0x33363e]),
    accent: outfit === 'jacket' ? pick([0xb8bcc6, 0x6d2f38, 0x39424f]) : pick(ACCENTS),
    height: (female ? 0.93 : 0.99) + (r() - 0.5) * 0.08,
  }
}

/* ───────── Assembled figure ───────── */

const bodies = new Map<string, Built>()
const heads = new Map<string, Built>()
let cloth: THREE.MeshStandardMaterial | null = null

function clothMaterial() {
  if (cloth) return cloth
  const r = rng(9)
  const weave = canvasTexture(128, 128, (g) => {
    g.fillStyle = '#e8e8e8'
    g.fillRect(0, 0, 128, 128)
    for (let i = 0; i < 128; i += 2) {
      g.fillStyle = `rgba(0,0,0,${0.02 + r() * 0.05})`
      g.fillRect(i, 0, 1, 128)
      g.fillStyle = `rgba(0,0,0,${0.03 + r() * 0.08})`
      g.fillRect(0, i, 128, 1)
    }
    for (let i = 0; i < 260; i++) {
      g.fillStyle = r() < 0.5 ? 'rgba(0,0,0,0.05)' : 'rgba(255,255,255,0.09)'
      g.fillRect(r() * 128, r() * 128, 2 + r() * 8, 2 + r() * 8)
    }
  }, { repeat: true })
  cloth = selfLit(new THREE.MeshStandardMaterial({ map: weave, vertexColors: true, roughness: 0.86, side: THREE.DoubleSide, envMapIntensity: 0.6 }))
  return cloth
}

const skinMaterial = selfLit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, side: THREE.DoubleSide, envMapIntensity: 0.9 }))
const phoneGeo = new THREE.BoxGeometry(0.012, 0.15, 0.072)
const phoneBody = new THREE.MeshStandardMaterial({ color: 0x15171c, roughness: 0.3, metalness: 0.4 })

export interface Figure {
  group: THREE.Group
  bones: THREE.Bone[]
  near: THREE.Object3D[]
  far: THREE.Object3D[]
  phone: THREE.Object3D
  /** Smoothed gait: 0 idle, about 0.45 walking, 1 running. */
  gait: number
  call: number
  phase: number
}

export function makeFigure(look: Look, opts: { screen?: number; pack?: boolean } = {}): Figure {
  const group = new THREE.Group()
  const bones = JOINTS.map(() => new THREE.Bone())
  JOINTS.forEach(([x, y, z, parent], i) => {
    const q = parent < 0 ? [0, 0, 0] : JOINTS[parent]
    bones[i].position.set(x - q[0], y - q[1], z - q[2])
    if (parent < 0) group.add(bones[i])
    else bones[parent].add(bones[i])
  })
  group.updateMatrixWorld(true)
  const skeleton = new THREE.Skeleton(bones)
  const palette = [look.skin, look.hair, look.top, look.trousers, look.shoe, 0xffffff, 0x120d0d, look.accent, look.outfit === 'hoodie' ? 0xe6e8ec : 0x1a1a1c].map((c) => new THREE.Color(c))
  const near: THREE.Object3D[] = []
  const far: THREE.Object3D[] = []

  for (const lod of [0, 1] as const) {
    const key = `${look.outfit}${look.female}${lod}`
    let b = bodies.get(key)
    if (!b) bodies.set(key, (b = buildBody(look.outfit, look.female, lod)))
    const mesh = new THREE.SkinnedMesh(recolour(b, palette, lod === 0), lod ? clothMaterial() : [clothMaterial(), skinMaterial])
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 0.9, 0), 1.4)
    mesh.bind(skeleton, new THREE.Matrix4())
    mesh.castShadow = lod === 1 ? false : true
    mesh.receiveShadow = true
    group.add(mesh)
    ;(lod ? far : near).push(mesh)
  }
  for (const lod of [0, 2] as const) {
    const key = `${look.variant}${look.female}${look.hairStyle}${look.beard}${look.glasses}${lod}`
    let h = heads.get(key)
    if (!h) heads.set(key, (h = buildHead(look, lod).build()))
    const geo = recolour(h, palette)
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 0.3)
    const mesh = new THREE.Mesh(geo, headMaterial(look))
    mesh.position.set(0, EYE_Y - JOINTS[B.head][1], 0.012)
    mesh.scale.setScalar(1.05)
    mesh.castShadow = lod === 0
    mesh.receiveShadow = true
    bones[B.head].add(mesh)
    ;(lod ? far : near).push(mesh)
  }

  // Phone in the right hand (hidden unless in use).
  const phone = new THREE.Group()
  phone.add(new THREE.Mesh(phoneGeo, phoneBody))
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(0.064, 0.138), new THREE.MeshBasicMaterial({ color: opts.screen ?? 0xbfe6ff }))
  screen.rotation.y = -Math.PI / 2
  screen.position.x = -0.0068
  phone.add(screen)
  phone.position.set(-0.02, -0.33, 0.012)
  phone.visible = opts.screen !== undefined
  bones[B.foreR].add(phone)

  if (opts.pack) bones[B.spine].add(backpack())
  group.scale.setScalar(look.height)
  far.forEach((o) => (o.visible = false))
  return { group, bones, near, far, phone, gait: 0, call: 0, phase: 0 }
}

function backpack() {
  const g = new THREE.Group()
  const fabric = new THREE.MeshStandardMaterial({ color: 0x30343d, roughness: 0.8 })
  const trim = new THREE.MeshStandardMaterial({ color: 0x4d5563, roughness: 0.6 })
  const box = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material, round = 0.35) => {
    const geo = new THREE.SphereGeometry(0.5, 22, 16)
    const p = geo.getAttribute('position') as THREE.BufferAttribute
    for (let i = 0; i < p.count; i++) p.setXYZ(i, pw(p.getX(i) * 2, round) * w * 0.5, pw(p.getY(i) * 2, round) * h * 0.5, pw(p.getZ(i) * 2, round) * d * 0.5)
    geo.computeVertexNormals()
    const o = new THREE.Mesh(geo, m)
    o.position.set(x, y, z)
    o.castShadow = true
    g.add(o)
  }
  box(0.29, 0.42, 0.13, 0, 0.17, -0.185, fabric)
  box(0.23, 0.2, 0.06, 0, 0.09, -0.255, trim)
  box(0.24, 0.018, 0.02, 0, 0.285, -0.248, trim, 0.6)
  const strap = (m: number) => {
    const c = new THREE.CatmullRomCurve3([new THREE.Vector3(m * 0.09, 0.34, -0.13), new THREE.Vector3(m * 0.1, 0.415, -0.03), new THREE.Vector3(m * 0.108, 0.35, 0.1), new THREE.Vector3(m * 0.122, 0.2, 0.138), new THREE.Vector3(m * 0.165, 0.06, 0.06), new THREE.Vector3(m * 0.13, 0.02, -0.13)])
    const o = new THREE.Mesh(new THREE.TubeGeometry(c, 26, 0.015, 6), trim)
    g.add(o)
  }
  strap(1)
  strap(-1)
  const led = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.012, 0.006), new THREE.MeshBasicMaterial({ color: 0x36e2ff }))
  led.position.set(0, 0.205, -0.285)
  g.add(led)
  return g
}

/** Shows the detailed or the simple version. */
export function setDetail(f: Figure, close: boolean) {
  if (f.near[0].visible === close) return
  f.near.forEach((o) => (o.visible = close))
  f.far.forEach((o) => (o.visible = !close))
}

/**
 * Moves the joints. `speed` in m/s drives the gait, `call` lifts the phone to
 * the ear. `t` is a running clock for breathing.
 */
export function animate(f: Figure, speed: number, onCall: boolean, t: number, dt: number) {
  const k = 1 - Math.exp(-dt * 9)
  const want = speed < 0.1 ? 0 : speed < 2.5 ? 0.3 + speed * 0.09 : Math.min(1, 0.5 + speed * 0.055)
  f.gait += (want - f.gait) * k
  f.call += ((onCall ? 1 : 0) - f.call) * k
  f.phase += (speed * dt * Math.PI * 2) / (1.15 + speed * 0.27)
  const g = f.gait
  const run = smooth(0.55, 0.95, g)
  const s = Math.sin(f.phase)
  const c = Math.cos(f.phase)
  const b = f.bones
  const breathe = Math.sin(t * 1.7 + f.phase) * 0.012
  b[B.hips].position.y = JOINTS[0][1] - g * 0.025 + Math.cos(f.phase * 2) * g * (0.02 + run * 0.025)
  b[B.hips].rotation.y = s * g * 0.14
  b[B.spine].rotation.set(0.02 + g * 0.05 + run * 0.13 + breathe, -s * g * 0.26, 0)
  b[B.head].rotation.set(-g * 0.03 - run * 0.1 - breathe + f.call * 0.05, s * g * 0.12 + Math.sin(t * 0.5 + f.group.id) * 0.12 * (1 - g), -f.call * 0.13)
  const swing = g * 0.78
  b[B.thighL].rotation.x = -s * swing - g * 0.06 - run * 0.12
  b[B.thighR].rotation.x = s * swing - g * 0.06 - run * 0.12
  b[B.shinL].rotation.x = 0.04 + g * (0.14 + (1.05 + run * 0.6) * Math.max(0, c * 0.94 - s * 0.34))
  b[B.shinR].rotation.x = 0.04 + g * (0.14 + (1.05 + run * 0.6) * Math.max(0, -c * 0.94 + s * 0.34))
  const elbow = 0.18 + g * 0.35 + run * 1.0
  b[B.armL].rotation.set(s * g * 0.72 + 0.03, 0, -0.07 - run * 0.08)
  b[B.foreL].rotation.set(-elbow - Math.max(0, -s) * g * 0.3, 0, 0)
  const L = (a: number, d: number) => a + (d - a) * f.call
  // Solved so the phone rests against the ear.
  b[B.armR].rotation.set(L(-s * g * 0.72 + 0.03, -1.5), L(0, -0.33), L(0.07 + run * 0.08, 0.1))
  b[B.foreR].rotation.set(L(-elbow - Math.max(0, s) * g * 0.3, -2.31), L(0, -0.06), 0)
}
