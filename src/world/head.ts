/*
 * Sculpted heads. The face is a grid of points shaped by a skull profile plus
 * small bumps for brow, nose, cheekbones, lips and chin; eyes, lids, ears and
 * hair are separate pieces. Fine detail (brows, lips, stubble) is painted on a
 * texture that lines up with the grid. Units are metres, y = 0 is the eye line,
 * +z is forward.
 */
import * as THREE from 'three'
import { rng } from './city'
import { selfLit, GeoBuilder, SLOT, canvasTexture, smooth } from './geo'

export type HairStyle = 'short' | 'side' | 'curly' | 'long' | 'bun'

export interface FaceLook {
  variant: number
  female: boolean
  hairStyle: HairStyle
  beard: boolean
  glasses: boolean
}

interface FaceShape {
  noseW: number
  noseL: number
  jaw: number
  lips: number
  cheek: number
  chin: number
  brow: number
  eyes: number
}

const gauss = (d: number, s: number) => Math.exp(-(d * d) / (s * s))
const mix = (a: number, b: number, t: number) => a + (b - a) * t

/** Piecewise curve through [y, value] pairs, y descending. */
function curve(t: [number, number][], y: number) {
  if (y >= t[0][0]) return t[0][1]
  for (let i = 1; i < t.length; i++) if (y >= t[i][0]) return mix(t[i][1], t[i - 1][1], smooth(t[i][0], t[i - 1][0], y) * 0.4 + ((y - t[i][0]) / (t[i - 1][0] - t[i][0])) * 0.6)
  return t[t.length - 1][1]
}

const WIDTH: [number, number][] = [[0.025, 0.0735], [-0.01, 0.0725], [-0.035, 0.0695], [-0.06, 0.0645], [-0.085, 0.0555], [-0.1, 0.046], [-0.113, 0.03]]
const FRONT: [number, number][] = [[0.025, 0.089], [0, 0.0875], [-0.03, 0.0865], [-0.055, 0.0875], [-0.075, 0.087], [-0.09, 0.085], [-0.102, 0.084], [-0.113, 0.071]]
const BACK: [number, number][] = [[0.025, 0.1], [-0.02, 0.095], [-0.05, 0.08], [-0.08, 0.064], [-0.113, 0.05]]
const TOP = 0.113

export function faceShape(variant: number, female: boolean): FaceShape {
  const r = rng(variant * 977 + (female ? 31 : 7))
  for (let i = 0; i < 4; i++) r()
  const v = (a: number, b: number) => a + r() * (b - a)
  return female
    ? { noseW: v(0.78, 0.95), noseL: v(0.8, 0.95), jaw: v(0.86, 0.93), lips: v(1.15, 1.45), cheek: v(1, 1.4), chin: v(0.7, 1), brow: 0.35, eyes: v(1.06, 1.14) }
    : { noseW: v(0.95, 1.25), noseL: v(0.95, 1.2), jaw: v(0.96, 1.08), lips: v(0.85, 1.1), cheek: v(0.7, 1.1), chin: v(0.9, 1.3), brow: v(0.8, 1.25), eyes: v(0.96, 1.04) }
}

const capK = (y: number) => (y > 0.025 ? Math.sqrt(Math.max(0, 1 - ((y - 0.025) / (TOP - 0.025)) ** 2)) : 1)
const halfWidth = (f: FaceShape, y: number) => curve(WIDTH, y) * capK(y) ** 0.92 * mix(1, f.jaw, smooth(-0.02, -0.08, y))
const pow = (v: number, e: number) => Math.sign(v) * Math.abs(v) ** e

const EYE = { x: 0.032, y: 0, r: 0.0143 }

/** A point on the head at angle phi (0 = front) and height y. */
function skull(f: FaceShape, phi: number, y: number, out = new THREE.Vector3()) {
  const s = Math.sin(phi)
  const c = Math.cos(phi)
  const w = halfWidth(f, y)
  const k = capK(y)
  const x = w * pow(s, 0.9)
  let z = c > 0 ? curve(FRONT, y) * k ** 0.95 * pow(c, 0.76) : curve(BACK, y) * k * pow(c, 0.9)
  // The jaw line climbs from the chin towards the ears.
  const yy = y + 0.05 * smooth(-0.045, -0.113, y) * ((1 - c) / 2) ** 0.8
  const front = smooth(0.1, 0.5, c)
  if (front > 0) {
    const ax = Math.abs(x)
    let d = 0
    d += 0.0042 * f.brow * gauss(ax - 0.028, 0.018) * gauss(y - 0.0175, 0.0065)
    d -= 0.0125 * gauss(ax - EYE.x, 0.0165) * gauss(y - 0.0005, 0.0115)
    const t = Math.max(0, Math.min(1, (0.018 - y) / 0.058))
    const ridge = mix(0.0045, 0.0205 * f.noseL, t ** 1.1) * smooth(0.03, 0.01, y) * smooth(-0.0505, -0.0435, y)
    d += ridge * gauss(x, mix(0.0068, 0.0088, t) * f.noseW)
    d += 0.0055 * f.noseL * gauss(x, 0.0088 * f.noseW) * gauss(y + 0.039, 0.0075)
    d += 0.0092 * gauss(ax - 0.0122 * f.noseW, 0.0056) * gauss(y + 0.0415, 0.0062)
    d += 0.0045 * f.cheek * gauss(ax - 0.043, 0.016) * gauss(y + 0.022, 0.014)
    d -= 0.0032 * gauss(ax - 0.045, 0.013) * gauss(y + 0.06, 0.017)
    d -= 0.0016 * gauss(ax - (0.02 + Math.max(0, -y - 0.045) * 0.35), 0.0035) * smooth(-0.036, -0.048, y) * smooth(-0.078, -0.066, y)
    d += 0.004 * gauss(x, 0.024) * gauss(y + 0.068, 0.018)
    d -= 0.0012 * gauss(x, 0.0035) * gauss(y + 0.057, 0.005)
    d += 0.0044 * f.lips * gauss(x, 0.0175) * gauss(y + 0.0655, 0.0038)
    d += 0.0054 * f.lips * gauss(x, 0.015) * gauss(y + 0.0768, 0.0043)
    d -= 0.005 * gauss(x, 0.0205) * gauss(y + 0.0709, 0.0019)
    d -= 0.003 * gauss(x, 0.016) * gauss(y + 0.0875, 0.005)
    d += 0.0058 * f.chin * gauss(x, 0.014) * gauss(y + 0.1, 0.009)
    z += d * front
  }
  return out.set(x, yy, z)
}

/* Columns are packed towards the face; the texture uses the same spacing. */
const warp = (s: number) => Math.PI * (0.42 * s + 0.58 * s * s * s)
function unwarp(phi: number) {
  let s = phi / Math.PI
  for (let i = 0; i < 12; i++) s -= (warp(s) - phi) / (Math.PI * (0.42 + 1.74 * s * s))
  return s
}

/** Heights of the grid rows: tight around the eyes, nose and mouth. */
function rowHeights(step: number) {
  const ys: number[] = [TOP]
  for (let a = 1; a <= 9 / step; a++) ys.push(0.025 + (TOP - 0.025) * Math.cos((a / (9 / step)) * 1.36))
  let y = 0.04
  while (y > -0.113) {
    ys.push(y)
    const fine = (y < -0.034 && y > -0.052) || (y < -0.058 && y > -0.085) ? 0.0021 : y < 0.026 && y > -0.02 ? 0.0036 : 0.0048
    y -= fine * step
  }
  ys.push(-0.113)
  return ys
}

/* ───────── Atlas ───────── */

const TW = 1024
const TH = 640
const FACE_H = 512 // face painting on top, eye and hair swatches underneath
const vOf = (y: number) => 1 - ((0.13 - y) / 0.26) * (FACE_H / TH)
const tile = (x: number, y: number, w: number, h: number) => ({ u0: x / TW, u1: (x + w) / TW, v0: 1 - (y + h) / TH, v1: 1 - y / TH })
const T_EYE = tile(4, 516, 120, 120)
const T_HAIR = tile(136, 516, 380, 120)
const T_WHITE = tile(540, 530, 90, 90)

const atlasCache = new Map<string, THREE.Texture>()

function faceAtlas(look: FaceLook) {
  const key = `${look.variant}${look.female}${look.beard}`
  const hit = atlasCache.get(key)
  if (hit) return hit
  const f = faceShape(look.variant, look.female)
  const r = rng(look.variant * 71 + (look.female ? 3 : 1))
  const tex = canvasTexture(TW, TH, (g) => {
    // Colours multiply the skin tone, so white means "plain skin".
    g.fillStyle = '#fff'
    g.fillRect(0, 0, TW, TH)
    const P = (x: number, y: number): [number, number] => {
      const w = halfWidth(f, y)
      const s = Math.min(1, Math.abs(x) / w) ** (1 / 0.9)
      return [((unwarp(Math.sign(x) * Math.asin(s)) + 1) / 2) * TW, ((0.13 - y) / 0.26) * FACE_H]
    }
    const blob = (x: number, y: number, rx: number, ry: number, color: string, a: number) => {
      const [px, py] = P(x, y)
      const w = Math.abs(P(x + rx, y)[0] - P(x - rx, y)[0]) / 2
      const h = (ry / 0.26) * FACE_H
      g.save()
      g.translate(px, py)
      g.scale(w, h)
      const q = g.createRadialGradient(0, 0, 0, 0, 0, 1)
      q.addColorStop(0, `rgba(${color},${a})`)
      q.addColorStop(1, `rgba(${color},0)`)
      g.fillStyle = q
      g.fillRect(-1, -1, 2, 2)
      g.restore()
    }
    const line = (pts: [number, number][], width: number, style: string) => {
      g.strokeStyle = style
      g.lineWidth = width
      g.lineCap = 'round'
      g.beginPath()
      pts.forEach(([x, y], i) => (i ? g.lineTo(...P(x, y)) : g.moveTo(...P(x, y))))
      g.stroke()
    }
    // Skin mottling and pores.
    for (let i = 0; i < 2600; i++) {
      const v = r()
      g.fillStyle = v < 0.5 ? `rgba(150,80,60,${0.02 + r() * 0.05})` : `rgba(90,50,40,${0.02 + r() * 0.05})`
      const s = 1 + r() * 3
      g.fillRect(r() * TW, r() * FACE_H, s, s)
    }
    for (const m of [-1, 1]) {
      blob(m * 0.042, -0.027, 0.024, 0.02, '205,95,80', look.female ? 0.3 : 0.2)
      blob(m * EYE.x, 0.005, 0.021, 0.014, '130,75,60', 0.3)
      blob(m * 0.03, -0.018, 0.018, 0.007, '120,70,65', 0.22)
      blob(m * 0.012, -0.044, 0.007, 0.007, '120,55,45', 0.32)
      blob(m * 0.0068, -0.0485, 0.0048, 0.0032, '40,14,10', 0.85)
      blob(m * 0.06, -0.045, 0.02, 0.05, '110,65,50', 0.22)
      g.filter = 'blur(3px)'
      line([[m * 0.0185, -0.043], [m * 0.0235, -0.054], [m * 0.0275, -0.066]], 5, 'rgba(110,60,45,0.24)')
      g.filter = 'none'
      // Eyebrow: many short hairs along an arch.
      const thick = look.female ? 0.0024 : 0.0042
      for (let i = 0; i < 210; i++) {
        const t = r()
        const bx = mix(0.0135, 0.0505, t)
        const by = 0.0165 + Math.sin(t * 2.5) * (look.female ? 0.0075 : 0.0052) + (r() - 0.5) * thick * (1.15 - t * 0.75)
        line([[m * bx, by], [m * (bx + 0.0035 + r() * 0.002), by + mix(0.0028, -0.001, t)]], 1.7, `rgba(22,14,12,${0.45 + r() * 0.4})`)
      }
    }
    blob(0, -0.038, 0.012, 0.01, '200,90,75', 0.2)
    // Lips.
    const lip = (pts: [number, number][], style: string) => {
      g.fillStyle = style
      g.beginPath()
      pts.forEach(([x, y], i) => (i ? g.lineTo(...P(x, y)) : g.moveTo(...P(x, y))))
      g.closePath()
      g.fill()
    }
    const up: [number, number][] = [[-0.0235, -0.0708], [-0.015, -0.0655], [-0.005, -0.0615], [0, -0.063], [0.005, -0.0615], [0.015, -0.0655], [0.0235, -0.0708]]
    const low: [number, number][] = [[0.0235, -0.0708], [0.0155, -0.078], [0.007, -0.0822], [0, -0.083], [-0.007, -0.0822], [-0.0155, -0.078], [-0.0235, -0.0708]]
    g.filter = 'blur(1.6px)'
    lip([...up, ...low.slice(1, -1)], look.female ? 'rgba(178,62,72,0.8)' : 'rgba(168,104,92,0.38)')
    g.filter = 'none'
    blob(0, -0.077, 0.011, 0.0035, '255,215,205', 0.35)
    line([[-0.0225, -0.0707], [-0.012, -0.0712], [0, -0.0706], [0.012, -0.0712], [0.0225, -0.0707]], 2.6, 'rgba(50,14,14,0.8)')
    blob(0, -0.088, 0.018, 0.005, '100,55,45', 0.26)
    blob(0, -0.112, 0.05, 0.012, '70,35,30', 0.35)
    if (!look.female) {
      // Stubble, or the skin shade under a beard.
      const n = look.beard ? 11000 : 4200
      for (let i = 0; i < n; i++) {
        const x = (r() - 0.5) * 0.132
        const y = -0.05 - r() * 0.062
        const ax = Math.abs(x)
        const moustache = ax < 0.026 && y > -0.0625
        if (ax < 0.026 && y < -0.0615 && y > -0.085) continue
        if (!moustache && y > -0.05 - (0.066 - ax) * 0.42) continue
        const [px, py] = P(x, y)
        g.fillStyle = `rgba(28,20,20,${look.beard ? 0.6 : 0.26})`
        g.fillRect(px, py, 1.6, 1.8)
      }
    }
    // Eye swatch.
    g.save()
    g.translate(64, 576)
    g.fillStyle = '#efe9e4'
    g.fillRect(-60, -60, 120, 120)
    const shade = g.createRadialGradient(0, 0, 26, 0, 0, 58)
    shade.addColorStop(0, 'rgba(120,70,60,0)')
    shade.addColorStop(1, 'rgba(120,70,60,0.55)')
    g.fillStyle = shade
    g.fillRect(-60, -60, 120, 120)
    const iris = g.createRadialGradient(0, 0, 9, 0, 0, 29)
    iris.addColorStop(0, '#8a5a2e')
    iris.addColorStop(0.7, '#54301a')
    iris.addColorStop(1, '#1c0f0a')
    g.fillStyle = iris
    g.beginPath()
    g.arc(0, 0, 29, 0, 7)
    g.fill()
    for (let i = 0; i < 46; i++) {
      const a = (i / 46) * 6.283
      g.strokeStyle = `rgba(210,150,90,${0.08 + r() * 0.25})`
      g.lineWidth = 1
      g.beginPath()
      g.moveTo(Math.cos(a) * 12, Math.sin(a) * 12)
      g.lineTo(Math.cos(a) * 25, Math.sin(a) * 25)
      g.stroke()
    }
    g.fillStyle = '#050304'
    g.beginPath()
    g.arc(0, 0, 11.5, 0, 7)
    g.fill()
    g.fillStyle = 'rgba(255,255,255,0.95)'
    g.beginPath()
    g.arc(8, -10, 5, 0, 7)
    g.fill()
    g.restore()
    // Hair strands.
    g.fillStyle = '#b8b8b8'
    g.fillRect(130, 512, 392, 128)
    for (let i = 0; i < 520; i++) {
      const v = Math.floor(90 + r() * 165)
      g.strokeStyle = `rgba(${v},${v},${v},0.5)`
      g.lineWidth = 0.7 + r() * 1.4
      const x = 130 + r() * 392
      g.beginPath()
      g.moveTo(x, 512)
      g.bezierCurveTo(x + (r() - 0.5) * 12, 550, x + (r() - 0.5) * 12, 600, x + (r() - 0.5) * 16, 640)
      g.stroke()
    }
  })
  atlasCache.set(key, tex)
  return tex
}

const matCache = new Map<THREE.Texture, THREE.MeshStandardMaterial>()

export function headMaterial(look: FaceLook) {
  const map = faceAtlas(look)
  let m = matCache.get(map)
  if (!m) {
    m = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.62, metalness: 0, side: THREE.DoubleSide, envMapIntensity: 0.9 })
    selfLit(m)
    matCache.set(map, m)
  }
  return m
}

/* ───────── Geometry ───────── */

/** How far the hair sits above the scalp; negative tucks it under the skin. */
function hairline(phi: number) {
  const a = Math.abs(phi)
  if (a < 0.75) return 0.066 - a * a * 0.012
  if (a < 1.2) return mix(0.059, 0.036, (a - 0.75) / 0.45)
  if (a < 1.42) return mix(0.036, -0.014, smooth(1.2, 1.32, a))
  if (a < 1.62) return mix(-0.014, 0.03, smooth(1.42, 1.55, a))
  if (a < 2.0) return 0.03
  return mix(0.03, -0.07, smooth(2.0, 2.3, a))
}

export function buildHead(look: FaceLook, lod: 0 | 1 | 2): GeoBuilder {
  const f = faceShape(look.variant, look.female)
  const b = new GeoBuilder()
  const step = [1, 2.1, 4][lod]
  const cols = [84, 40, 20][lod]
  const ys = rowHeights(step)
  const p = new THREE.Vector3()

  // Face and skull.
  b.grid(ys.length, cols, true, (i, j) => {
    const s = (j / cols) * 2 - 1
    skull(f, warp(s), ys[i], p)
    return { x: p.x, y: p.y, z: p.z, u: j / cols, v: vOf(ys[i]), slot: SLOT.skin, shade: 1 }
  })

  // Eyes: ball plus almond-shaped lids.
  const seg = [14, 8, 5][lod]
  const ez = skull(f, Math.asin((EYE.x / halfWidth(f, 0)) ** (1 / 0.9)), 0.0005).z - 0.0042
  for (const m of [-1, 1]) {
    const cx = m * EYE.x
    const R = EYE.r * f.eyes
    b.grid(seg, seg * 2, true, (i, j) => {
      const a = (i / (seg - 1)) * 1.65
      const t = (j / (seg * 2)) * Math.PI * 2
      const x = Math.sin(a) * Math.cos(t)
      const y = Math.sin(a) * Math.sin(t)
      return { x: cx + x * R, y: EYE.y + y * R, z: ez + Math.cos(a) * R, u: mix(T_EYE.u0, T_EYE.u1, 0.5 + x * 0.49), v: mix(T_EYE.v0, T_EYE.v1, 0.5 + y * 0.49), slot: SLOT.white, shade: 1 }
    })
    if (lod === 2) continue
    for (const up of [1, -1]) {
      const n = [9, 5][lod]
      b.grid(n, seg, false, (i, j) => {
        const a = mix(0.06, Math.PI - 0.06, j / (seg - 1))
        const e0 = up > 0 ? (look.female ? 0.36 : 0.26) : 0.33
        const e = up * mix(e0, 1.75, i / (n - 1))
        const rr = R * (i === 0 ? 1.05 : 1.12)
        const x = rr * Math.cos(a)
        // Outer corner a little higher than the inner one.
        return {
          x: cx + x,
          y: EYE.y + rr * Math.sin(a) * Math.sin(e) + x * m * 0.09,
          z: ez + rr * Math.sin(a) * Math.cos(e),
          u: mix(T_WHITE.u0, T_WHITE.u1, 0.5),
          v: mix(T_WHITE.v0, T_WHITE.v1, 0.5),
          slot: i <= (look.female && up > 0 ? 1 : 0) && up > 0 ? SLOT.dark : SLOT.skin,
          shade: i === 0 ? 0.55 : up > 0 ? 0.8 : 0.88,
        }
      })
    }
  }

  // Ears.
  const er = [7, 5, 3][lod]
  const ec = [20, 12, 8][lod]
  for (const m of [-1, 1])
    b.grid(er, ec, true, (i, j) => {
      const q = i / (er - 1)
      const a = (j / ec) * Math.PI * 2
      const dy = Math.sin(a) * q * (Math.sin(a) > 0 ? 0.03 : 0.028)
      const dz = Math.cos(a) * q * mix(0.014, 0.019, (Math.sin(a) + 1) / 2)
      const relief = 0.005 * gauss(q - 0.82, 0.16) - 0.004 * gauss(q - 0.25, 0.3) - (q > 0.97 ? 0.004 : 0)
      const w = halfWidth(f, -0.005)
      return { x: m * (w - 0.004 + relief + Math.max(0, -dz + 0.012) * 0.55), y: -0.006 + dy, z: -0.012 + dz - dy * 0.18, u: mix(T_WHITE.u0, T_WHITE.u1, 0.5), v: mix(T_WHITE.v0, T_WHITE.v1, 0.5), slot: SLOT.skin, shade: 0.72 + 0.28 * smooth(0.2, 0.8, q) }
    })

  // Hair: a shell over the scalp that dives under the skin at the hairline.
  const r = rng(look.variant * 13 + 5)
  const noise = Array.from({ length: 97 }, () => r())
  const hc = [96, 44, 20][lod]
  const hr = [38, 20, 10][lod]
  const curly = look.hairStyle === 'curly'
  const thick = { short: 0.009, side: 0.013, curly: 0.02, long: 0.011, bun: 0.008 }[look.hairStyle]
  const centre = new THREE.Vector3(0, 0.02, 0)
  const at = (phi: number, y: number, off: number) => {
    skull(f, phi, y, p)
    const d = p.clone().sub(centre).normalize()
    return p.addScaledVector(d, off)
  }
  b.grid(hr, hc, true, (i, j) => {
    const phi = (j / hc) * Math.PI * 2 - Math.PI
    const t = i / (hr - 1)
    const y = t < 0.4 ? 0.025 + (TOP - 0.025) * Math.cos((t / 0.4) * 1.4) : mix(0.04, -0.08, (t - 0.4) / 0.6)
    const strand = noise[(j * 7 + (curly ? i * 31 : 0)) % 97] - 0.5
    const inside = smooth(-0.004, 0.012, y - hairline(phi) + strand * 0.0045)
    let off = thick * (1 + strand * (curly ? 0.7 : 0.28)) * mix(0.4, 1, smooth(-0.03, 0.055, y))
    if (look.hairStyle === 'side') off += 0.011 * gauss(phi - 0.35, 0.8) * smooth(0.045, 0.08, y) * smooth(0.114, 0.095, y)
    if (look.hairStyle === 'short') off += 0.006 * gauss(phi, 0.8) * smooth(0.05, 0.08, y) * smooth(0.114, 0.095, y)
    at(phi, y, mix(-0.005, off, inside))
    return { x: p.x, y: p.y, z: p.z, u: mix(T_HAIR.u0, T_HAIR.u1, (j / hc) * 0.98 + 0.01), v: mix(T_HAIR.v0, T_HAIR.v1, 1 - t), slot: SLOT.hair, shade: 0.75 + 0.5 * noise[(j * 5 + i * (curly ? 11 : 0)) % 97] }
  })
  if (look.hairStyle === 'long') {
    const lr = [16, 9, 5][lod]
    b.grid(lr, hc / 2, false, (i, j) => {
      const q = j / (hc / 2 - 1)
      const phi = Math.PI + mix(-1.72, 1.72, q)
      const t = i / (lr - 1)
      const y = mix(0.03, -0.215, t)
      at(phi, Math.max(-0.045, y), 0.012 + (noise[(j * 7) % 97] - 0.5) * 0.004)
      const flare = 1 + 0.12 * Math.sin(t * Math.PI)
      return { x: p.x * flare, y: y + (noise[(j * 3) % 97] - 0.5) * 0.02 * t, z: p.z * flare - 0.012 * t, u: mix(T_HAIR.u0, T_HAIR.u1, q), v: mix(T_HAIR.v0, T_HAIR.v1, 1 - t), slot: SLOT.hair, shade: 0.7 + 0.5 * noise[(j * 5) % 97] }
    })
  }
  if (look.hairStyle === 'bun')
    b.grid(8, 14, true, (i, j) => {
      const a = (i / 7) * Math.PI
      const t = (j / 14) * Math.PI * 2
      return { x: Math.sin(a) * Math.cos(t) * 0.036, y: 0.02 + Math.cos(a) * 0.034, z: -0.122 + Math.sin(a) * Math.sin(t) * 0.028, u: mix(T_HAIR.u0, T_HAIR.u1, j / 14), v: mix(T_HAIR.v0, T_HAIR.v1, i / 7), slot: SLOT.hair, shade: 0.75 + 0.4 * noise[(j * 9) % 97] }
    })
  if (look.beard && lod < 2) {
    const bc = [56, 26][lod]
    const br = [26, 13][lod]
    b.grid(br, bc, false, (i, j) => {
      const phi = mix(-1.5, 1.5, j / (bc - 1))
      const y = mix(-0.02, -0.113, i / (br - 1))
      skull(f, phi, y, p)
      const ax = Math.abs(p.x)
      const n = noise[(j * 7 + i * 3) % 97]
      const cheek = smooth(-0.004, 0.006, -0.05 - (0.07 - ax) * 0.45 - y)
      const mouth = smooth(0.7, 1.15, Math.hypot(p.x / 0.027, (y + 0.0725) / 0.0125))
      const tache = gauss(y + 0.0565, 0.0045) * smooth(0.028, 0.022, ax) * smooth(0.0012, 0.004, ax)
      at(phi, y, mix(-0.004, 0.0035 + n * 0.0025, Math.max(cheek * mouth, tache)))
      return { x: p.x, y: p.y, z: p.z, u: mix(T_HAIR.u0, T_HAIR.u1, j / (bc - 1)), v: mix(T_HAIR.v0, T_HAIR.v1, 1 - i / (br - 1)), slot: SLOT.hair, shade: 0.7 + n * 0.5 }
    })
  }
  if (look.glasses && lod < 2) {
    const wu = mix(T_WHITE.u0, T_WHITE.u1, 0.5)
    const wv = mix(T_WHITE.v0, T_WHITE.v1, 0.5)
    const tube = (n: number, path: (t: number) => [number, number, number], rad: number, closed: boolean) => {
      b.grid(n + 1, 6, true, (i, j) => {
        const c = path(i / n)
        const e = path(Math.min(1, i / n + 0.01))
        const s = path(Math.max(0, i / n - 0.01))
        const dir = new THREE.Vector3(e[0] - s[0], e[1] - s[1], e[2] - s[2])
        if (closed && dir.lengthSq() < 1e-9) dir.set(1, 0, 0)
        dir.normalize()
        const u = new THREE.Vector3(0.01, 0.02, 1).cross(dir).normalize()
        const w = dir.clone().cross(u)
        const a = (j / 6) * Math.PI * 2
        return { x: c[0] + (u.x * Math.cos(a) + w.x * Math.sin(a)) * rad, y: c[1] + (u.y * Math.cos(a) + w.y * Math.sin(a)) * rad, z: c[2] + (u.z * Math.cos(a) + w.z * Math.sin(a)) * rad, u: wu, v: wv, slot: SLOT.dark, shade: 1.4 }
      })
    }
    const gz = ez + 0.0275
    for (const m of [-1, 1]) {
      tube(24, (t) => {
        const a = t * Math.PI * 2
        return [m * 0.0325 + pow(Math.cos(a), 0.7) * 0.0215, -0.002 + pow(Math.sin(a), 0.7) * 0.0165, gz - Math.abs(m * 0.0325 + Math.cos(a) * 0.0215) * 0.1]
      }, 0.0013, true)
      tube(4, (t) => [m * mix(0.054, 0.0775, Math.min(1, t * 2)), 0.006, mix(gz - 0.006, -0.012, t)], 0.0012, false)
    }
    tube(4, (t) => [mix(-0.011, 0.011, t), 0.002 + Math.sin(t * Math.PI) * 0.002, gz - 0.001], 0.0012, false)
  }
  return b
}
