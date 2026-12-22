/*
 * Street life on top of the scenery: the metro line, cash machines, shop QR
 * boards, tea stalls, fruit carts, billboards, power boxes, scooters, dogs,
 * festival lights and steam. Everything repeated is instanced.
 */
import * as THREE from 'three'
import { HALF, ROAD, blockMin, rng, roadCenter, type City } from './city'
import { canvasTexture, mergeColoured, tiled } from './geo'
import { DECK_Y, METRO_Z, PILLARS, STATION, type Places, type Spot } from './places'
import type { Post } from './scenery'

type M4 = THREE.Matrix4
type Part = { geo: THREE.BufferGeometry; color: number; shade?: number }
const at = (x: number, y: number, z: number, ry = 0, sx = 1, sy = sx, sz = sx): M4 =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), ry), new THREE.Vector3(sx, sy, sz))
const box = (w: number, h: number, d: number, x: number, y: number, z: number) => new THREE.BoxGeometry(w, h, d).translate(x, y, z)
const cyl = (r0: number, r1: number, h: number, x: number, y: number, z: number, seg = 10) => new THREE.CylinderGeometry(r0, r1, h, seg).translate(x, y, z)
const ball = (r: number, x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, seg = 10) => new THREE.SphereGeometry(r, seg, Math.ceil(seg * 0.7)).scale(sx, sy, sz).translate(x, y, z)
const ZERO = new THREE.Matrix4().makeScale(0, 0, 0)

export interface PropState {
  t: number
  skimmers: string[]
  posters: string[]
  boards: string[]
  sims: string[]
  tripped: Record<string, number>
  signals: Record<string, number>
}

export interface Props {
  posts: Post[]
  /** Where the lamps under stalls are, for looks only. */
  update: (time: number, s: PropState) => void
  dispose: () => void
}

export const BOARD_Y = 9.6

export function buildProps(scene: THREE.Scene, city: City, places: Places): Props {
  const r = rng(91)
  for (let i = 0; i < 5; i++) r()
  const posts: Post[] = []
  const std = (o: THREE.MeshStandardMaterialParameters) => new THREE.MeshStandardMaterial({ roughness: 0.7, ...o })
  const vcol = (roughness = 0.65, metalness = 0.1) => std({ vertexColors: true, roughness, metalness })
  const glow = (r: number, g: number, b: number) => new THREE.MeshBasicMaterial({ color: new THREE.Color(r, g, b) })
  const inst = (geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], list: M4[], o: { shadow?: boolean; mirror?: boolean } = {}) => {
    const m = new THREE.InstancedMesh(geo, mat, Math.max(1, list.length))
    m.count = list.length
    list.forEach((x, i) => m.setMatrixAt(i, x))
    m.frustumCulled = false
    m.castShadow = !!o.shadow
    m.receiveShadow = true
    if (!o.mirror) m.layers.set(1) // small things are left out of the road's mirror
    scene.add(m)
    return m
  }
  const tint = (m: THREE.InstancedMesh, colors: number[]) => {
    const c = new THREE.Color()
    for (let i = 0; i < m.count; i++) m.setColorAt(i, c.set(colors[i % colors.length]))
  }
  const place = (list: Spot[], y = 0.12) => list.map((s) => at(s.x, y, s.z, s.ry))
  /** A point `f` metres in front of a spot and `u` metres along it. */
  const off = (s: Spot, f: number, u: number) => ({ x: s.x + Math.sin(s.ry) * f + Math.cos(s.ry) * u, z: s.z + Math.cos(s.ry) * f - Math.sin(s.ry) * u })

  /* ───────── Cash machines ───────── */
  inst(mergeColoured([
    { geo: box(1.06, 2.2, 0.72, 0, 1.1, 0), color: 0x27324a },
    { geo: box(1.2, 0.12, 0.95, 0, 2.26, 0.06), color: 0x12316b },
    { geo: box(0.8, 0.06, 0.3, 0, 0.98, 0.42), color: 0x9aa3b2 },
    { geo: box(0.08, 1.2, 0.3, -0.56, 1.5, 0.42), color: 0x1c2740 },
    { geo: box(0.08, 1.2, 0.3, 0.56, 1.5, 0.42), color: 0x1c2740 },
    { geo: box(1.2, 0.1, 0.9, 0, 0.05, 0.04), color: 0x5a5f69 },
  ]), vcol(0.45, 0.25), place(places.atms), { shadow: true, mirror: true })
  const atmFace = canvasTexture(256, 512, (g) => {
    g.fillStyle = '#1a2338'
    g.fillRect(0, 0, 256, 512)
    g.fillStyle = '#1f4fb0'
    g.fillRect(0, 0, 256, 86)
    g.fillStyle = '#fff'
    g.textAlign = 'center'
    g.font = '700 58px Arial'
    g.fillText('ATM', 128, 50)
    g.font = '600 17px Arial'
    g.fillText('Kaveri National Bank', 128, 74)
    const q = g.createLinearGradient(0, 110, 0, 250)
    q.addColorStop(0, '#9fdcff')
    q.addColorStop(1, '#3f86d8')
    g.fillStyle = q
    g.fillRect(34, 108, 188, 130)
    g.fillStyle = '#07204a'
    g.font = '700 20px Arial'
    g.fillText('Insert your card', 128, 146)
    g.font = '600 13px Arial'
    g.fillText('Cover the keypad', 128, 172)
    for (let i = 0; i < 3; i++) {
      g.fillStyle = 'rgba(7,32,74,0.55)'
      g.fillRect(44, 188 + i * 15, 60, 10)
      g.fillRect(152, 188 + i * 15, 60, 10)
    }
    g.fillStyle = '#0b101c'
    g.fillRect(34, 268, 100, 104)
    for (let i = 0; i < 12; i++) {
      g.fillStyle = i === 9 ? '#c33' : i === 11 ? '#3a6' : '#b9c0cc'
      g.fillRect(42 + (i % 3) * 30, 276 + Math.floor(i / 3) * 24, 24, 18)
    }
    g.fillStyle = '#000'
    g.fillRect(152, 286, 70, 9)
    g.fillStyle = '#33ff9a'
    g.fillRect(152, 300, 70, 4)
    g.fillStyle = '#0b101c'
    g.fillRect(40, 400, 176, 22)
  })
  inst(new THREE.PlaneGeometry(0.98, 1.98).translate(0, 1.16, 0.365), new THREE.MeshBasicMaterial({ map: atmFace, color: new THREE.Color(1.15, 1.15, 1.2) }), place(places.atms), { mirror: true })
  const skimmers = inst(mergeColoured([{ geo: box(0.34, 0.13, 0.09, 0, 0, 0), color: 0x9b1c2c }, { geo: box(0.28, 0.02, 0.1, 0, -0.01, 0), color: 0x050505 }]), std({ vertexColors: true, roughness: 0.35, emissive: 0x7a1020, emissiveIntensity: 0.7 }), places.atms.map((s) => at(off(s, 0.4, 0.24).x, 1.17, off(s, 0.4, 0.24).z, s.ry)))
  const skimAt = places.atms.map((s) => at(off(s, 0.4, 0.24).x, 1.17, off(s, 0.4, 0.24).z, s.ry))
  for (const s of places.atms) posts.push({ x: s.x, z: s.z, r: 0.55 })

  /* ───────── Shop QR boards, with a fake code stuck on top ───────── */
  const qr = (g: CanvasRenderingContext2D, x: number, y: number, size: number, ink: string, paper: string) => {
    // A picture of a code, not a working one: random dots with three corner squares.
    const n = 21
    const k = size / n
    g.fillStyle = paper
    g.fillRect(x - k, y - k, size + 2 * k, size + 2 * k)
    g.fillStyle = ink
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) if (r() < 0.48) g.fillRect(x + i * k, y + j * k, k + 0.4, k + 0.4)
    for (const [a, b] of [[0, 0], [14, 0], [0, 14]]) {
      g.fillStyle = paper
      g.fillRect(x + a * k - k * 0.2, y + b * k - k * 0.2, 7.9 * k, 7.9 * k)
      g.fillStyle = ink
      g.fillRect(x + a * k, y + b * k, 7 * k, 7 * k)
      g.fillStyle = paper
      g.fillRect(x + (a + 1) * k, y + (b + 1) * k, 5 * k, 5 * k)
      g.fillStyle = ink
      g.fillRect(x + (a + 2) * k, y + (b + 2) * k, 3 * k, 3 * k)
    }
  }
  const payBoard = canvasTexture(256, 340, (g) => {
    g.fillStyle = '#f4f7f5'
    g.fillRect(0, 0, 256, 340)
    g.fillStyle = '#0a7a43'
    g.fillRect(0, 0, 256, 62)
    g.fillStyle = '#fff'
    g.textAlign = 'center'
    g.font = '700 30px Arial'
    g.fillText('Scan & pay', 128, 42)
    qr(g, 42, 84, 172, '#101418', '#ffffff')
    g.fillStyle = '#0a7a43'
    g.font = '700 22px Arial'
    g.fillText('PayNow accepted here', 128, 304)
  })
  const fakeCode = canvasTexture(160, 160, (g) => {
    g.fillStyle = '#fffbe8'
    g.fillRect(0, 0, 160, 160)
    qr(g, 14, 14, 132, '#8c1020', '#fffbe8')
    g.fillStyle = 'rgba(0,0,0,0.12)'
    g.beginPath()
    g.moveTo(160, 120)
    g.lineTo(160, 160)
    g.lineTo(118, 160)
    g.fill()
  })
  inst(box(0.78, 1.02, 0.05, 0, 1.5, 0), std({ color: 0x2c3036 }), place(places.posters))
  inst(new THREE.PlaneGeometry(0.7, 0.93).translate(0, 1.5, 0.03), new THREE.MeshBasicMaterial({ map: payBoard, color: new THREE.Color(0.78, 0.78, 0.76) }), place(places.posters))
  const stickerAt = places.posters.map((s, i) => at(off(s, 0.045, 0).x, 1.56, off(s, 0.045, 0).z, s.ry).multiply(new THREE.Matrix4().makeRotationZ((i % 2 ? 1 : -1) * 0.12)))
  const stickers = inst(new THREE.PlaneGeometry(0.52, 0.52), new THREE.MeshBasicMaterial({ map: fakeCode, color: new THREE.Color(1, 0.95, 0.9) }), stickerAt)

  /* ───────── Tea stalls ───────── */
  const stall: Part[] = [
    { geo: box(2.1, 0.86, 0.75, 0, 0.5, 0), color: 0x7a3d22 },
    { geo: box(2.2, 0.05, 0.85, 0, 0.95, 0), color: 0xb9bec7 },
    { geo: box(0.5, 0.42, 0.02, -0.65, 0.5, 0.385), color: 0xd9a441 },
    { geo: box(0.5, 0.42, 0.02, 0, 0.5, 0.385), color: 0x2a7d74 },
    { geo: box(0.5, 0.42, 0.02, 0.65, 0.5, 0.385), color: 0xd9a441 },
    // Kettle on a stove.
    { geo: box(0.44, 0.1, 0.4, -0.6, 1.02, 0), color: 0x33373d },
    { geo: ball(0.17, -0.6, 1.2, 0, 1, 0.8, 1, 16), color: 0xc9cfd8 },
    { geo: cyl(0.05, 0.07, 0.07, -0.6, 1.36, 0), color: 0x8f959e },
    { geo: cyl(0.018, 0.03, 0.2, 0, 0, 0).rotateZ(-0.9).translate(-0.4, 1.24, 0), color: 0xc9cfd8 },
    { geo: new THREE.TorusGeometry(0.13, 0.012, 6, 16, Math.PI).translate(-0.6, 1.33, 0), color: 0x33373d },
  ]
  for (const x of [-1.05, 1.05]) for (const z of [-0.36, 0.36]) stall.push({ geo: cyl(0.025, 0.025, 1.5, x, 1.7, z, 6), color: 0x5d6470 })
  // Glass jars of biscuits, and rows of tea glasses.
  for (let i = 0; i < 4; i++) stall.push({ geo: cyl(0.085, 0.085, 0.24, 0.1 + i * 0.22, 1.1, -0.18, 12), color: [0xc98a4a, 0xd9b36a, 0x9c5a2e, 0xe0c58a][i] }, { geo: cyl(0.09, 0.09, 0.04, 0.1 + i * 0.22, 1.24, -0.18, 12), color: 0xb03030 })
  for (let i = 0; i < 6; i++) stall.push({ geo: cyl(0.032, 0.026, 0.085, 0.02 + (i % 3) * 0.1, 1.02, 0.12 + Math.floor(i / 3) * 0.1, 8), color: 0xa8622c })
  inst(mergeColoured(stall), vcol(0.5, 0.2), place(places.stalls), { shadow: true, mirror: true })
  // Striped canopy.
  const canopy: Part[] = []
  for (let i = 0; i < 12; i++) {
    const g = box(0.2, 0.02, 1.7, -1.1 + i * 0.2, 0, 0)
    canopy.push({ geo: g.rotateX(0.16).translate(0, 2.5, 0.2), color: i % 2 ? 0xe9dfc9 : 0xa32e2e }, { geo: box(0.2, 0.16, 0.02, -1.1 + i * 0.2, 2.29, 1.03), color: i % 2 ? 0xe9dfc9 : 0xa32e2e })
  }
  inst(mergeColoured(canopy), std({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide, emissive: 0x3a2210, emissiveIntensity: 0.6 }), place(places.stalls), { shadow: true, mirror: true })
  const chaiSign = canvasTexture(256, 96, (g) => {
    g.fillStyle = '#5b1212'
    g.fillRect(0, 0, 256, 96)
    g.fillStyle = '#ffd27a'
    g.textAlign = 'center'
    g.font = '700 54px Georgia, serif'
    g.fillText('Chai ₹10', 128, 66)
  })
  inst(new THREE.PlaneGeometry(1.15, 0.42).translate(0.3, 2.08, 0.42), new THREE.MeshBasicMaterial({ map: chaiSign, color: new THREE.Color(1.3, 1.2, 1.1), side: THREE.DoubleSide }), place(places.stalls), { mirror: true })
  inst(ball(0.06, -0.45, 2.02, 0.1), glow(5, 3.4, 1.6), place(places.stalls), { mirror: true })
  const stools = places.stalls.flatMap((s) => [-0.9, 0.75].map((u) => ({ ...off(s, 1.05, u) })))
  inst(mergeColoured([{ geo: cyl(0.17, 0.17, 0.04, 0, 0.44, 0, 14), color: 0x2060a8 }, ...[0, 1, 2, 3].map((i) => ({ geo: cyl(0.016, 0.016, 0.44, Math.cos(i * 1.57 + 0.78) * 0.12, 0.22, Math.sin(i * 1.57 + 0.78) * 0.12, 5), color: 0x2060a8 }))]), vcol(0.5, 0), stools.map((q) => at(q.x, 0.12, q.z)))
  for (const s of places.stalls) for (const u of [-0.75, 0, 0.75]) posts.push({ ...off(s, 0, u), r: 0.5, low: true })

  /* ───────── Fruit carts ───────── */
  const cart: Part[] = [
    { geo: box(1.9, 0.08, 1.0, 0, 0.82, 0), color: 0x2a6f8a },
    { geo: box(1.9, 0.16, 0.04, 0, 0.92, 0.5), color: 0xc9a23a },
    { geo: box(1.9, 0.16, 0.04, 0, 0.92, -0.5), color: 0xc9a23a },
    { geo: box(0.04, 0.16, 1.0, 0.95, 0.92, 0), color: 0xc9a23a },
    { geo: box(0.04, 0.16, 1.0, -0.95, 0.92, 0), color: 0xc9a23a },
    { geo: cyl(0.02, 0.02, 1.7, 0.7, 1.7, -0.3, 6), color: 0x5d6470 },
  ]
  for (const x of [-0.65, 0.65]) for (const z of [-0.45, 0.45]) {
    cart.push({ geo: new THREE.TorusGeometry(0.33, 0.035, 6, 20).translate(x, 0.36, z), color: 0x17181b })
    for (let k = 0; k < 4; k++) cart.push({ geo: box(0.62, 0.02, 0.02, 0, 0, 0).rotateZ((k * Math.PI) / 4).translate(x, 0.36, z), color: 0x8d8f94 })
  }
  // A patched umbrella.
  for (let k = 0; k < 8; k++) cart.push({ geo: new THREE.ConeGeometry(1.25, 0.42, 1, 1, true, (k * Math.PI) / 4, Math.PI / 4).translate(0.7, 2.62, -0.3), color: k % 2 ? 0x2f7f4f : 0xe0b23c })
  inst(mergeColoured(cart), std({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide }), place(places.carts), { shadow: true, mirror: true })
  const fruit: M4[] = []
  const fruitTone: number[] = []
  places.carts.forEach((s, n) => {
    const kinds = [[0xe8791a, 0.062], [0xb3202a, 0.058], [0xd9b02a, 0.07], [0x5d9a2c, 0.06]] as const
    for (let k = 0; k < 3; k++) {
      const [tone, size] = kinds[(n + k) % 4]
      for (let l = 0; l < 3; l++)
        for (let i = 0; i < 4 - l; i++)
          for (let j = 0; j < 5 - l; j++) {
            const p = off(s, (j - (4 - l) / 2) * size * 2, -0.6 + k * 0.6 + (i - (3 - l) / 2) * size * 2)
            fruit.push(at(p.x, 0.12 + 0.88 + l * size * 1.55, p.z, r() * 6, size * (0.92 + r() * 0.16)))
            fruitTone.push(tone)
          }
    }
    for (const u of [-0.6, 0, 0.6]) posts.push({ ...off(s, 0, u), r: 0.5, low: true })
  })
  tiled(scene, new THREE.IcosahedronGeometry(1, 1), std({ roughness: 0.4 }), fruit, { small: true, colors: fruitTone })

  /* ───────── Billboards ───────── */
  const ADS: [string, string, string, string, string][] = [
    ['Nila Silks', 'Every thread tells a wedding', '#5a1240', '#f1b04a', '#ffe9c4'],
    ['Airwave 5G', 'Bars in every corner', '#8f0f2b', '#ff5a6e', '#ffffff'],
    ['Mysuru Sweets', 'Box of 24, still warm', '#d98a1f', '#fff0c2', '#5a1a08'],
    ['BazaarHub', 'The big monsoon sale', '#e2571a', '#ffd166', '#ffffff'],
    ['Kaveri Home Loans', 'Keys by Diwali', '#0d2f66', '#4fb4ff', '#ffffff'],
    ['Chai No. 9', 'Stronger than Monday', '#17402f', '#e0b070', '#fff3da'],
    ['Starfield Cinemas', 'Midnight shows, all week', '#120f2e', '#a06bff', '#ffffff'],
    ['Raptor Scooters', '92 km on one charge', '#0b3a44', '#29e0c0', '#eafffb'],
  ]
  const WARN = [
    ['Never read out an OTP.', 'Not to your bank. Not to anyone.'],
    ['Police do not arrest', 'people on video calls.'],
    ['You never enter a PIN', 'to receive money.'],
    ['Scammed? Call 1930.', 'The first hour matters most.'],
  ]
  const W = 1024
  const H = 512
  const sheet = canvasTexture(W * 2, H * 6, (g) => {
    ADS.forEach(([name, line, a, b, ink], i) => {
      g.save()
      g.translate((i % 2) * W, Math.floor(i / 2) * H)
      g.beginPath()
      g.rect(0, 0, W, H)
      g.clip()
      const q = g.createLinearGradient(0, 0, W, H)
      q.addColorStop(0, a)
      q.addColorStop(1, '#0a0a12')
      g.fillStyle = q
      g.fillRect(0, 0, W, H)
      // Each brand gets its own pattern on the right-hand side.
      g.translate(770, 256)
      for (let k = 0; k < 9; k++) {
        g.save()
        g.strokeStyle = g.fillStyle = b
        g.globalAlpha = 0.9 - k * 0.08
        g.lineWidth = 9
        if (i === 0) {
          g.rotate(k * 0.7)
          g.beginPath()
          g.ellipse(0, 105, 34, 92, 0, 0, 7)
          g.stroke()
        } else if (i === 1) g.fillRect(-190 + k * 46, 130 - k * 34, 30, 60 + k * 34)
        else if (i === 2) {
          g.fillRect(-160 + (k % 3) * 112, -150 + Math.floor(k / 3) * 104, 92, 84)
          g.fillStyle = '#b9481a'
          g.beginPath()
          g.arc(-114 + (k % 3) * 112, -108 + Math.floor(k / 3) * 104, 22, 0, 7)
          g.fill()
        } else if (i === 3) {
          g.rotate(-0.4)
          g.fillRect(-240, -230 + k * 52, 520, 24)
        } else if (i === 4) {
          g.beginPath()
          g.moveTo(-180 + k * 12, 40)
          g.lineTo(0, -170 + k * 20)
          g.lineTo(180 - k * 12, 40)
          g.stroke()
          if (!k) g.strokeRect(-130, 40, 260, 140)
        } else if (i === 5) {
          g.beginPath()
          for (let x = -70; x <= 70; x += 4) g.lineTo(x * 0.3 + Math.sin(k + x * 0.05) * 26 - 80 + k * 20, -40 - (x + 70) * 1.2)
          g.stroke()
          if (!k) g.fillRect(-110, 10, 220, 170)
        } else if (i === 6) {
          g.rotate(k * 0.698)
          g.beginPath()
          g.moveTo(0, 0)
          g.lineTo(-26, 210)
          g.lineTo(26, 210)
          g.fill()
        } else {
          g.beginPath()
          g.arc(0, 0, 30 + k * 22, 0.5 + k * 0.2, 4 + k * 0.2)
          g.stroke()
        }
        g.restore()
      }
      g.restore()
      g.save()
      g.translate((i % 2) * W, Math.floor(i / 2) * H)
      g.fillStyle = ink
      g.font = `700 ${name.length > 12 ? 84 : 104}px Georgia, serif`
      g.fillText(name, 56, 250, 560)
      g.font = '500 42px Arial'
      g.fillText(line, 60, 322, 540)
      g.restore()
    })
    WARN.forEach(([a, b], i) => {
      const x = (i % 2) * W
      const y = (4 + Math.floor(i / 2)) * H
      g.fillStyle = '#06131a'
      g.fillRect(x, y, W, H)
      g.fillStyle = '#ffd400'
      g.fillRect(x, y, 34, H)
      g.fillStyle = '#ffffff'
      g.font = '800 92px Arial'
      g.fillText(a, x + 84, y + 220, 900)
      g.fillStyle = '#7ff0ff'
      g.font = '600 54px Arial'
      g.fillText(b, x + 86, y + 316, 880)
      g.fillStyle = 'rgba(255,255,255,0.05)'
      for (let l = 0; l < H; l += 8) g.fillRect(x, y + l, W, 3)
    })
  })
  sheet.repeat.set(0.5, 1 / 6)
  const cell = (t: THREE.Texture, i: number) => t.offset.set((i % 2) * 0.5, 1 - (Math.floor(i / 2) + 1) / 6)
  const boards = places.boards.map((s, i) => {
    const map = sheet.clone()
    cell(map, i % 8)
    const m = new THREE.Mesh(new THREE.PlaneGeometry(8.4, 4.2), new THREE.MeshBasicMaterial({ map, color: new THREE.Color(1.15, 1.15, 1.15) }))
    m.position.set(s.x + Math.sin(s.ry) * 0.24, BOARD_Y, s.z + Math.cos(s.ry) * 0.24)
    m.rotation.y = s.ry
    scene.add(m)
    return { id: s.id, i, map, mat: m.material, since: -1 }
  })
  const boardFrame: Part[] = [{ geo: box(8.8, 4.6, 0.3, 0, 0, 0), color: 0x24272d }, { geo: box(9, 0.1, 0.9, 0, -2.5, 0.35), color: 0x3c4149 }]
  for (const x of [-3, -1, 1, 3]) boardFrame.push({ geo: box(0.05, 0.05, 1, x, 2.45, 0.6), color: 0x3c4149 }, { geo: box(0.4, 0.12, 0.2, x, 2.42, 1.1), color: 0x15171b })
  inst(mergeColoured(boardFrame), vcol(0.6, 0.4), places.boards.map((s) => at(s.x, BOARD_Y, s.z, s.ry)), { mirror: true })
  const lampRow: Part[] = [-3, -1, 1, 3].map((x) => ({ geo: box(0.34, 0.03, 0.14, x, 2.35, 1.1), color: 0xffffff }))
  inst(mergeColoured(lampRow), glow(3.4, 3.2, 2.8), places.boards.map((s) => at(s.x, BOARD_Y, s.z, s.ry)))

  /* ───────── Street power boxes ───────── */
  inst(mergeColoured([
    { geo: box(1.1, 0.16, 0.6, 0, 0.08, 0), color: 0x7f8187 },
    { geo: box(0.98, 1.3, 0.48, 0, 0.8, 0), color: 0x4d6b5c },
    { geo: box(1.06, 0.06, 0.56, 0, 1.48, 0), color: 0x3d564a },
    { geo: box(0.02, 1.16, 0.02, 0, 0.8, 0.245), color: 0x22312a },
    { geo: box(0.05, 0.2, 0.05, 0.08, 0.85, 0.26), color: 0xb9bec7 },
    ...[0, 1, 2, 3].map((i) => ({ geo: box(0.3, 0.02, 0.02, -0.26, 1.15 + i * 0.06, 0.246), color: 0x22312a })),
    { geo: cyl(0.05, 0.05, 0.5, -0.4, 1.7, -0.1, 8), color: 0x3a3f48 },
  ]), vcol(0.6, 0.3), place(places.boxes), { shadow: true, mirror: true })
  const danger = canvasTexture(128, 128, (g) => {
    g.fillStyle = '#ffd21f'
    g.fillRect(0, 0, 128, 128)
    g.fillStyle = '#111'
    g.beginPath()
    for (const [x, y] of [[74, 10], [34, 70], [60, 70], [50, 118], [96, 52], [68, 52], [88, 10]]) g.lineTo(x, y)
    g.fill()
  })
  inst(new THREE.PlaneGeometry(0.26, 0.26).translate(0.26, 1.12, 0.248), std({ map: danger, emissive: 0xffffff, emissiveMap: danger, emissiveIntensity: 0.12 }), place(places.boxes))
  const leds = inst(ball(0.035, -0.3, 1.42, 0.26), new THREE.MeshBasicMaterial(), place(places.boxes))
  tint(leds, [0x33ff99])
  for (const s of places.boxes) posts.push({ x: s.x, z: s.z, r: 0.5, low: true })

  /* ───────── Parked scooters ───────── */
  const scooter: Part[] = [
    { geo: box(0.26, 0.07, 0.5, 0, 0.3, 0.05), color: 0xffffff, shade: 0.8 },
    { geo: ball(0.24, 0, 0.5, -0.42, 0.72, 0.82, 1.35, 14), color: 0xffffff },
    { geo: ball(0.17, 0, 0.74, -0.38, 0.85, 0.42, 2.0, 12), color: 0x17181b },
    { geo: box(0.36, 0.52, 0.06, 0, 0.6, 0).rotateX(-0.16).translate(0, 0, 0.42), color: 0xffffff },
    { geo: ball(0.15, 0, 0.98, 0.37, 1.1, 0.8, 0.9, 12), color: 0xffffff },
    { geo: new THREE.SphereGeometry(0.075, 10, 8).scale(1.1, 0.9, 0.5).translate(0, 0.98, 0.5), color: 0xf4f0d8, shade: 1.6 },
    { geo: new THREE.CylinderGeometry(0.018, 0.018, 0.62, 6).rotateZ(Math.PI / 2).translate(0, 1.05, 0.3), color: 0x17181b },
    { geo: ball(0.13, 0, 0.36, 0.62, 0.55, 0.7, 1.4, 10), color: 0xffffff, shade: 0.92 },
    { geo: box(0.1, 0.06, 0.03, 0, 0.58, -0.76), color: 0xd01828, shade: 1.5 },
    { geo: box(0.2, 0.12, 0.01, 0, 0.42, -0.78), color: 0xe8c832 },
    { geo: cyl(0.012, 0.012, 0.26, 0.12, 0.13, 0.02, 5), color: 0x5d6470 },
  ]
  for (const z of [-0.52, 0.62]) scooter.push({ geo: new THREE.TorusGeometry(0.17, 0.055, 8, 18).rotateY(Math.PI / 2).translate(0, 0.225, z), color: 0x101113 }, { geo: new THREE.CylinderGeometry(0.1, 0.1, 0.06, 12).rotateZ(Math.PI / 2).translate(0, 0.225, z), color: 0x9aa0aa })
  for (const x of [-0.2, 0.2]) scooter.push({ geo: cyl(0.01, 0.01, 0.1, x, 1.1, 0.3, 4), color: 0x17181b }, { geo: ball(0.036, x * 1.08, 1.155, 0.3, 1.25, 0.8, 0.35, 8), color: 0x17181b })
  tiled(scene, mergeColoured(scooter), std({ vertexColors: true, roughness: 0.32, metalness: 0.25 }), places.scooters.map((s) => at(s.x, 0, s.z, s.ry)), { shadow: true, small: true, colors: [0x9a2230, 0x2a4f7c, 0x8f949c, 0x26282d, 0xc9a227, 0x2f6e55, 0xe4e2da, 0x5c2d63] })
  for (const s of places.scooters) posts.push({ x: s.x, z: s.z, r: 0.42, low: true })

  /* ───────── Street dogs ───────── */
  const lying = places.dogs.map((_, i) => i % 3 === 1)
  const dogBody = (down: boolean): Part[] =>
    down
      ? [
          { geo: ball(0.17, 0, 0.17, 0, 0.95, 0.9, 1.9, 16), color: 0xffffff },
          { geo: ball(0.15, 0, 0.16, -0.24, 1.15, 0.95, 1.05, 14), color: 0xffffff, shade: 0.95 },
          ...[-1, 1].flatMap((m) => [{ geo: ball(0.045, m * 0.1, 0.05, 0.36, 0.9, 0.9, 3.0, 8), color: 0xffffff, shade: 0.9 }, { geo: ball(0.06, m * 0.17, 0.07, -0.16, 0.9, 0.9, 2.0, 8), color: 0xffffff, shade: 0.85 }]),
        ]
      : [
          { geo: ball(0.16, 0, 0.3, 0, 0.95, 1.55, 1.05, 16).rotateX(0.32), color: 0xffffff },
          { geo: ball(0.17, 0, 0.16, -0.13, 1.1, 0.9, 1.15, 14), color: 0xffffff, shade: 0.94 },
          ...[-1, 1].flatMap((m) => [{ geo: cyl(0.032, 0.026, 0.36, m * 0.075, 0.18, 0.16, 8), color: 0xffffff, shade: 0.92 }, { geo: ball(0.035, m * 0.075, 0.025, 0.19, 1, 0.7, 1.6, 8), color: 0xffffff, shade: 0.8 }, { geo: ball(0.04, m * 0.15, 0.035, 0.02, 0.9, 0.7, 2.4, 8), color: 0xffffff, shade: 0.85 }]),
        ]
  const dogHead = mergeColoured([
    { geo: ball(0.105, 0, 0.06, 0, 0.95, 0.95, 1.1, 16), color: 0xffffff },
    { geo: ball(0.055, 0, 0.03, 0.12, 0.85, 0.75, 1.5, 12), color: 0xffffff, shade: 0.88 },
    { geo: ball(0.02, 0, 0.05, 0.2, 1.2, 0.9, 0.9, 8), color: 0x0c0a0a },
    ...[-1, 1].flatMap((m) => [
      { geo: ball(0.014, m * 0.045, 0.085, 0.092, 1, 1, 0.8, 8), color: 0x0c0a0a },
      { geo: new THREE.ConeGeometry(0.042, 0.11, 6).scale(1, 1, 0.45).rotateZ(-m * 0.5).translate(m * 0.075, 0.16, -0.01), color: 0xffffff, shade: 0.7 },
    ]),
  ])
  const dogTones = [0xb98a55, 0x8a6a4a, 0xd8c3a0, 0x4a4038, 0xa87442, 0xc7a67a, 0x6e5a48]
  const fur = std({ vertexColors: true, roughness: 0.95 })
  for (const down of [true, false]) {
    const idx = places.dogs.map((_, i) => i).filter((i) => lying[i] === down)
    tint(inst(mergeColoured(dogBody(down)), fur, idx.map((i) => at(places.dogs[i].x, 0.12, places.dogs[i].z, places.dogs[i].ry)), { shadow: true }), idx.map((i) => dogTones[i % 7]))
  }
  const heads = inst(dogHead, fur, place(places.dogs), { shadow: true })
  tint(heads, dogTones)
  const tails = inst(mergeColoured([{ geo: cyl(0.012, 0.026, 0.26, 0, 0.13, 0, 7).rotateX(-0.9), color: 0xffffff, shade: 0.85 }]), fur, place(places.dogs))
  tint(tails, dogTones)

  /* ───────── Dumped SIM cards ───────── */
  const simGeo = new THREE.BoxGeometry(0.22, 0.02, 0.32)
  const simMat = std({ color: 0xf2c24a, emissive: 0xffa21a, emissiveIntensity: 1.1, metalness: 0.4, roughness: 0.3 })
  const sims = inst(simGeo, simMat, place(places.sims, 0.5))

  /* ───────── Paper posters on the walls ───────── */
  scene.add(wallPaper(city, places, r))

  /* ───────── Festival lights over a few streets ───────── */
  const bulbs: M4[] = []
  const bulbTone: number[] = []
  const flags: number[] = []
  const flagTone: number[] = []
  const cords: number[] = []
  const FEST = [0xffb14a, 0xff5a6e, 0x59d8ff, 0x7dffa0, 0xffe07a]
  const c = new THREE.Color()
  const street = (alongX: boolean, k: number, i: number) => {
    const fixed = roadCenter(k)
    for (let n = 0; n < 5; n++) {
      const u = blockMin(i) + 5 + n * 8.5
      const p = (t: number, drop: number) => {
        const across = -11.6 + t * 23.2
        const y = 7.3 - 4 * t * (1 - t) * 1.15 - drop
        return alongX ? [u, y, fixed + across] : [fixed + across, y, u]
      }
      const steps = 22
      for (let j = 0; j < steps; j++) cords.push(...p(j / steps, 0), ...p((j + 1) / steps, 0))
      if (n % 2 === 0)
        for (let j = 1; j < steps; j++) {
          const [x, y, z] = p(j / steps, 0.09)
          bulbs.push(at(x, y, z))
          bulbTone.push(FEST[(j + n) % 5])
        }
      else
        for (let j = 0; j < steps * 1.5; j++) {
          const a = p((j + 0.1) / (steps * 1.5), 0)
          const b = p((j + 0.9) / (steps * 1.5), 0)
          const m = p((j + 0.5) / (steps * 1.5), 0.34)
          flags.push(...a, ...b, ...m)
          c.set([0xe07a1f, 0xd43d51, 0xf2c14e, 0x2a9d8f, 0xe9e4d4][j % 5])
          for (let q = 0; q < 3; q++) flagTone.push(c.r, c.g, c.b)
        }
    }
  }
  street(true, 3, 2)
  street(true, 3, 1)
  street(false, 3, 1)
  street(false, 4, 3)
  street(true, 5, 2)
  const bulbMesh = inst(new THREE.SphereGeometry(0.062, 6, 5), new THREE.MeshBasicMaterial(), bulbs, { mirror: true })
  bulbTone.forEach((k, i) => bulbMesh.setColorAt(i, c.set(k).multiplyScalar(2.6)))
  const lines = new THREE.BufferGeometry()
  lines.setAttribute('position', new THREE.Float32BufferAttribute(cords, 3))
  const cordMesh = new THREE.LineSegments(lines, new THREE.LineBasicMaterial({ color: 0x0c0e12 }))
  cordMesh.layers.set(1)
  scene.add(cordMesh)
  const fg = new THREE.BufferGeometry()
  fg.setAttribute('position', new THREE.Float32BufferAttribute(flags, 3))
  fg.setAttribute('color', new THREE.Float32BufferAttribute(flagTone, 3))
  fg.computeVertexNormals()
  const flagMesh = new THREE.Mesh(fg, std({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.9, emissive: 0x332a22 }))
  flagMesh.layers.set(1)
  scene.add(flagMesh)

  /* ───────── Steam from the drains ───────── */
  const steam = steamCloud(places.vents, r)
  scene.add(steam)

  /* ───────── Metro ───────── */
  const trains = metro(scene, inst, vcol, glow, posts)

  /* ───────── Per frame ───────── */
  const m4 = new THREE.Matrix4()
  const q4 = new THREE.Quaternion()
  const e = new THREE.Euler()
  const one = new THREE.Vector3(1, 1, 1)
  const v = new THREE.Vector3()
  let seen = ''
  return {
    posts,
    update(time, s) {
      // Things that only change when somebody uses them.
      const key = `${s.skimmers.length},${s.posters.length},${s.sims.length},${Object.values(s.tripped).filter((x) => x > s.t).length}`
      if (key !== seen) {
        seen = key
        places.atms.forEach((q, i) => skimmers.setMatrixAt(i, s.skimmers.includes(q.id) ? ZERO : skimAt[i]))
        places.posters.forEach((q, i) => stickers.setMatrixAt(i, s.posters.includes(q.id) ? ZERO : stickerAt[i]))
        places.boxes.forEach((q, i) => leds.setColorAt(i, c.set((s.tripped[q.id] ?? 0) > s.t ? 0xff2030 : 0x33ff99).multiplyScalar(2.5)))
        skimmers.instanceMatrix.needsUpdate = stickers.instanceMatrix.needsUpdate = leds.instanceColor!.needsUpdate = true
      }
      places.sims.forEach((q, i) => sims.setMatrixAt(i, s.sims.includes(q.id) ? ZERO : m4.compose(v.set(q.x, 0.5 + Math.sin(time * 2 + i) * 0.06, q.z), q4.setFromEuler(e.set(0.9, time * 1.4 + i, 0, 'YXZ')), one)))
      sims.instanceMatrix.needsUpdate = true
      // Dogs look about and wag.
      places.dogs.forEach((d, i) => {
        const low = lying[i]
        const f = low ? 0.33 : 0.2
        const h = off(d, f, 0)
        heads.setMatrixAt(i, m4.compose(v.set(h.x, 0.12 + (low ? 0.22 : 0.52), h.z), q4.setFromEuler(e.set(Math.sin(time * 0.7 + i) * 0.1, d.ry + Math.sin(time * 0.45 + i * 2) * 0.7, Math.max(0, Math.sin(time * 0.3 + i)) * 0.22, 'YXZ')), one))
        const b = off(d, low ? -0.36 : -0.27, 0)
        tails.setMatrixAt(i, m4.compose(v.set(b.x, 0.12 + 0.12, b.z), q4.setFromEuler(e.set(low ? -0.6 : 0, d.ry + Math.sin(time * 9 + i) * 0.5 * (Math.sin(time * 0.6 + i) > 0 ? 1 : 0.1), 0, 'YXZ')), one))
      })
      heads.instanceMatrix.needsUpdate = tails.instanceMatrix.needsUpdate = true
      for (const b of boards) {
        if (s.boards.includes(b.id)) {
          if (b.since < 0) b.since = time
          const k = time - b.since
          // The picture tears for a moment, then the warning is up.
          const torn = k < 0.9 && Math.sin(time * 71) > 0
          cell(b.map, torn ? (b.i + Math.floor(time * 30)) % 8 : 8 + (b.i % 4))
          b.mat.color.setScalar(torn ? 1.9 : 1.2)
        } else b.mat.color.setScalar(1.05 + Math.sin(time * 13 + b.i * 5) * 0.02)
      }
      ;(steam.material as THREE.ShaderMaterial).uniforms.uTime.value = time
      trains(time)
    },
    dispose: () => sheet.dispose(),
  }
}

/* ───────── Metro line ───────── */

const HALF_RUN = HALF + 95

/** Where a train is, in metres from the station, or null while the line is empty. */
export function trainAt(time: number, dir: 1 | -1): number | null {
  const t = (((time + (dir > 0 ? 0 : 31)) % 62) + 62) % 62
  const far = HALF_RUN + 60
  if (t < 20) return -far * (1 - t / 20) ** 2 * dir
  if (t < 27) return 0
  if (t < 47) return far * ((t - 27) / 20) ** 2 * dir
  return null
}

function metro(scene: THREE.Scene, inst: (g: THREE.BufferGeometry, m: THREE.Material | THREE.Material[], l: M4[], o?: { shadow?: boolean; mirror?: boolean }) => THREE.InstancedMesh, vcol: (a?: number, b?: number) => THREE.Material, glow: (r: number, g: number, b: number) => THREE.Material, posts: Post[]) {
  const L = HALF_RUN * 2
  // A box girder: wide on top, narrow underneath.
  const shape = new THREE.Shape([[-4.1, 0.9], [-4.1, 0.55], [-2.1, -0.1], [-1.7, -0.9], [1.7, -0.9], [2.1, -0.1], [4.1, 0.55], [4.1, 0.9]].map(([a, b]) => new THREE.Vector2(a, b)))
  const girder = new THREE.ExtrudeGeometry(shape, { depth: L, bevelEnabled: false }).rotateY(Math.PI / 2).translate(-L / 2, DECK_Y, METRO_Z)
  const deck: Part[] = [
    { geo: girder, color: 0x8d8b88 },
    ...[-1, 1].map((s) => ({ geo: box(L, 0.95, 0.16, 0, DECK_Y + 1.35, METRO_Z + s * 4.02), color: 0x9a9894 })),
    ...[-2.75, -1.25, 1.25, 2.75].map((z) => ({ geo: box(L, 0.14, 0.09, 0, DECK_Y + 1, METRO_Z + z), color: 0x55585e })),
  ]
  for (let x = -L / 2 + 10; x < L / 2; x += 29) deck.push({ geo: box(0.12, 4.6, 0.12, x, DECK_Y + 3.2, METRO_Z), color: 0x4b5058 }, { geo: box(0.1, 0.1, 5, x, DECK_Y + 5.3, METRO_Z), color: 0x4b5058 })
  // Joints between spans.
  for (let x = -L / 2; x < L / 2; x += 29) deck.push({ geo: box(0.08, 1.7, 8.24, x, DECK_Y + 0.1, METRO_Z), color: 0x3d3d3f })
  // The station: two platforms, a curved roof and a lift down to the street.
  const S = STATION
  for (const s of [-1, 1]) {
    deck.push(
      { geo: box(56, 1.1, 2.7, S.x, DECK_Y + 1.35, S.z + s * 5.2), color: 0xb4b1ab },
      { geo: box(56, 0.03, 0.3, S.x, DECK_Y + 1.92, S.z + s * 4.05), color: 0xe0b92e },
      { geo: box(56, 2.4, 0.08, S.x, DECK_Y + 3.1, S.z + s * 6.5), color: 0x33424f },
    )
    for (let i = -3; i <= 3; i++) deck.push({ geo: box(0.18, 4.4, 0.18, S.x + i * 8.6, DECK_Y + 4, S.z + s * 6.3), color: 0xd4d6da })
  }
  const roof = new THREE.CylinderGeometry(9.4, 9.4, 58, 24, 1, true, -0.78, 1.56).rotateX(-Math.PI / 2).rotateY(Math.PI / 2)
  deck.push({ geo: roof.translate(S.x, DECK_Y - 0.4, S.z), color: 0xc3c7cd })
  const shaft = { x: S.x + 9, z: S.z + ROAD / 2 - 0.95 }
  deck.push({ geo: box(1.7, DECK_Y + 4, 1.7, shaft.x, (DECK_Y + 4) / 2, shaft.z), color: 0x5b7482 }, { geo: box(1.9, 0.2, 1.9, shaft.x, 2.7, shaft.z), color: 0xd4d6da })
  posts.push({ ...shaft, r: 1.15 })
  const deckMesh = new THREE.Mesh(mergeColoured(deck), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide }))
  deckMesh.frustumCulled = false
  scene.add(deckMesh)

  const pillar = mergeColoured([
    { geo: cyl(0.62, 0.68, DECK_Y - 1.6, 0, (DECK_Y - 1.6) / 2, 0, 20), color: 0x8d8b88 },
    { geo: cyl(1.7, 0.64, 0.9, 0, DECK_Y - 1.25, 0, 20), color: 0x9a9894 },
    { geo: box(1.6, 0.5, 1.6, 0, 0.25, 0), color: 0x77746f },
    ...[0, 1, 2, 3].map((i) => ({ geo: cyl(0.7, 0.7, 0.16, 0, 0.7 + i * 0.34, 0, 20), color: i % 2 ? 0x14151a : 0xd9ab23 })),
  ])
  inst(pillar, vcol(0.8, 0), PILLARS.map((p) => at(p.x, 0, p.z)), { shadow: true, mirror: true })
  for (const p of PILLARS) posts.push({ ...p, r: 0.85 })

  // Light strips along the parapet and under the station roof.
  const strips: Part[] = []
  for (const s of [-1, 1]) {
    for (let x = -L / 2 + 6; x < L / 2; x += 7.25) strips.push({ geo: box(2.6, 0.05, 0.05, x, DECK_Y + 0.62, METRO_Z + s * 4.13), color: 0xffffff })
    for (let i = -6; i <= 6; i++) strips.push({ geo: box(3, 0.06, 0.3, S.x + i * 4.2, DECK_Y + 5.9, S.z + s * 5), color: 0xffffff })
  }
  strips.push({ geo: box(1.2, 2.1, 0.05, shaft.x, 1.2, shaft.z + 0.87), color: 0xffffff })
  const stripMesh = new THREE.Mesh(mergeColoured(strips), glow(1.5, 2.1, 2.7))
  stripMesh.frustumCulled = false
  scene.add(stripMesh)
  const name = canvasTexture(1024, 128, (g) => {
    g.fillStyle = '#0c3b8f'
    g.fillRect(0, 0, 1024, 128)
    g.fillStyle = '#fff'
    g.font = '700 74px Arial'
    g.textAlign = 'center'
    g.fillText('Central Market', 560, 88)
    g.fillStyle = '#ffcf3a'
    g.beginPath()
    g.arc(190, 64, 40, 0, 7)
    g.fill()
    g.fillStyle = '#0c3b8f'
    g.font = '800 58px Arial'
    g.fillText('M', 190, 85)
  })
  const nameMat = new THREE.MeshBasicMaterial({ map: name, color: new THREE.Color(1.4, 1.4, 1.4) })
  for (const s of [-1, 1]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(12, 1.5), nameMat)
    m.position.set(S.x, DECK_Y + 3.3, S.z + s * 6.6)
    m.rotation.y = s > 0 ? 0 : Math.PI
    scene.add(m)
  }

  // Trains: three cars each, with people standing inside.
  const CAR = 17
  const profile = new THREE.Shape()
  profile.moveTo(-1.25, 0.25)
  profile.lineTo(1.25, 0.25)
  profile.lineTo(1.36, 0.6)
  profile.lineTo(1.36, 2.6)
  profile.quadraticCurveTo(1.3, 3.25, 0.7, 3.35)
  profile.lineTo(-0.7, 3.35)
  profile.quadraticCurveTo(-1.3, 3.25, -1.36, 2.6)
  profile.lineTo(-1.36, 0.6)
  const body: Part[] = []
  for (let i = -1; i <= 1; i++) {
    body.push({ geo: new THREE.ExtrudeGeometry(profile, { depth: CAR - 0.6, bevelEnabled: true, bevelSize: 0.12, bevelThickness: 0.2, bevelSegments: 2 }).translate(0, 0, -(CAR - 0.6) / 2).rotateY(Math.PI / 2).translate(i * CAR, 0, 0), color: 0xd9dde3 })
    for (const s of [-1, 1]) body.push({ geo: box(CAR - 0.7, 0.42, 0.04, i * CAR, 0.95, s * 1.5), color: 0x7b2d8e }, { geo: box(CAR - 0.7, 0.1, 0.04, i * CAR, 1.24, s * 1.5), color: 0xe6a72a })
    body.push({ geo: box(3, 0.3, 1.6, i * CAR, 3.55, 0), color: 0x8b9099 })
  }
  const bodyGeo = mergeColoured(body)
  const panes = canvasTexture(1024, 96, (g) => {
    g.fillStyle = '#20242c'
    g.fillRect(0, 0, 1024, 96)
    for (let i = 0; i < 9; i++) {
      const x = 18 + i * 112
      const door = i % 3 === 1
      g.fillStyle = door ? '#cfe6f2' : '#ffeccb'
      g.fillRect(x, door ? 4 : 10, 92, door ? 92 : 66)
      if (door) {
        g.fillStyle = '#20242c'
        g.fillRect(x + 44, 4, 4, 92)
      }
      for (let k = 0; k < 3; k++) {
        const px = x + 14 + k * 30 + ((i * 37 + k * 17) % 9)
        const h = 34 + ((i * 13 + k * 29) % 14)
        g.fillStyle = `rgba(${20 + ((i * 31) % 50)},${22 + k * 8},34,0.8)`
        g.beginPath()
        g.arc(px, 96 - h - 6, 7, 0, 7)
        g.fill()
        g.fillRect(px - 10, 96 - h, 20, h - (door ? 0 : 20))
      }
    }
  })
  const pane = (s: number) => new THREE.PlaneGeometry(CAR - 1, 1.5).rotateY(s > 0 ? 0 : Math.PI).translate(0, 2.05, s * 1.5)
  const paneMat = new THREE.MeshBasicMaterial({ map: panes, color: new THREE.Color(1.5, 1.45, 1.35) })
  const paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.3 })
  const lampMat = glow(5, 5, 4.4)
  const tailMat = glow(4, 0.2, 0.2)
  const trains = ([1, -1] as const).map((dir) => {
    const g = new THREE.Group()
    g.add(new THREE.Mesh(bodyGeo, paint))
    for (let i = -1; i <= 1; i++) for (const s of [-1, 1]) {
      const p = new THREE.Mesh(pane(s), paneMat)
      p.position.x = i * CAR
      g.add(p)
    }
    for (const s of [-1, 1]) {
      const head = new THREE.Mesh(mergeColoured([{ geo: box(0.05, 0.2, 0.34, s * (CAR * 1.5 - 0.02), 0.95, 0.85), color: 0xffffff }, { geo: box(0.05, 0.2, 0.34, s * (CAR * 1.5 - 0.02), 0.95, -0.85), color: 0xffffff }]), s === dir ? lampMat : tailMat)
      g.add(head)
    }
    // Traffic keeps left, trains too.
    g.position.set(0, DECK_Y + 1.0, METRO_Z - dir * 2)
    g.visible = false
    scene.add(g)
    return { g, dir }
  })
  return (time: number) => {
    for (const { g, dir } of trains) {
      const x = trainAt(time, dir)
      g.visible = x !== null
      if (x !== null) g.position.x = S.x + x
    }
  }
}

/* ───────── Steam ───────── */

function steamCloud(vents: { x: number; z: number }[], r: () => number) {
  const N = 9
  const pos: number[] = []
  const seed: number[] = []
  for (const v of vents) for (let i = 0; i < N; i++) {
    pos.push(v.x, 0.1, v.z)
    seed.push((i + r() * 0.6) / N, r())
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('seed', new THREE.Float32BufferAttribute(seed, 2))
  const m = new THREE.Points(g, new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: { value: 0 } },
    vertexShader: `
      attribute vec2 seed; uniform float uTime; varying float vA; varying float vR;
      void main() {
        float k = fract(uTime * 0.13 + seed.x);
        vec3 p = position + vec3(sin(seed.y * 40.0 + k * 3.0) * k * 0.7 + k * k * 0.8, k * 3.4, cos(seed.y * 30.0 + k * 2.0) * k * 0.6);
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vA = smoothstep(0.0, 0.12, k) * (1.0 - k) * (1.0 - k) * 0.3 * smoothstep(70.0, 40.0, -mv.z) * smoothstep(1.0, 4.0, -mv.z);
        vR = seed.y * 6.0 + k;
        gl_PointSize = min(420.0, (0.7 + k * 2.6) * 620.0 / max(1.0, -mv.z));
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: `
      varying float vA; varying float vR;
      void main() {
        vec2 q = gl_PointCoord - 0.5;
        float a = atan(q.y, q.x);
        float d = length(q) * (1.0 + 0.16 * sin(a * 3.0 + vR * 5.0) + 0.1 * sin(a * 5.0 - vR * 3.0));
        gl_FragColor = vec4(0.62, 0.6, 0.62, vA * smoothstep(0.42, 0.0, d));
      }`,
  }))
  m.frustumCulled = false
  m.layers.set(1)
  return m
}

/* ───────── Paper posters ───────── */

function wallPaper(city: City, places: Places, r: () => number) {
  const SHEETS: [string, string, string, string][] = [
    ['TO LET', '2 BHK, ground floor', '#f3efe2', '#a31621'],
    ['Maths Tuition', 'Class 8 to 12', '#ffe27a', '#1d2a5a'],
    ['Monsoon Express', 'In cinemas Friday', '#7c1d2e', '#ffd98a'],
    ['Blood Camp', 'Sunday, City Hospital', '#ffffff', '#c1121f'],
    ['Yoga at 6 am', 'Lakeside Park', '#cfe8d5', '#1b4d3e'],
    ['Lost: Bruno', 'Brown dog, red collar', '#f7f3e8', '#222222'],
    ['Beware of', 'fake police calls', '#0f2f57', '#ffffff'],
    ['Folk Night', 'Town Hall, free entry', '#e2711d', '#1a1a1a'],
  ]
  const map = canvasTexture(1024, 768, (g) => {
    SHEETS.forEach(([a, b, bg, ink], i) => {
      const x = (i % 4) * 256
      const y = Math.floor(i / 4) * 384
      g.fillStyle = bg
      g.fillRect(x, y, 256, 384)
      g.fillStyle = ink
      g.textAlign = 'center'
      g.font = '800 46px Georgia, serif'
      a.split(' ').forEach((w, k) => g.fillText(w, x + 128, y + 90 + k * 50, 230))
      g.font = '600 22px Arial'
      g.fillText(b, x + 128, y + 268, 230)
      g.fillRect(x + 28, y + 300, 200, 4)
      g.font = '500 17px Arial'
      g.fillText('Enquire at the shop below', x + 128, y + 334, 220)
      // Rain stains and torn edges.
      for (let k = 0; k < 26; k++) {
        g.fillStyle = `rgba(60,45,30,${r() * 0.12})`
        g.fillRect(x + r() * 250, y + r() * 200, 2 + r() * 10, 60 + r() * 180)
      }
      g.fillStyle = '#4a4038'
      for (let k = 0; k < 8; k++) g.fillRect(x + k * 32 + r() * 10, y + 384 - r() * 22, 14 + r() * 14, 24)
    })
  })
  const pos: number[] = []
  const uv: number[] = []
  const nor: number[] = []
  const idx: number[] = []
  const taken = [...city.hideouts.map((h) => h.door), ...places.atms, ...places.posters]
  let n = 0
  for (const b of city.buildings)
    for (const [nx, nz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      if (r() < 0.45) continue
      const half = nx ? b.w / 2 : b.d / 2
      const len = nx ? b.d : b.w
      // Posters go in clusters near the corners, where there is wall between shops.
      const base = (r() < 0.5 ? -1 : 1) * (len / 2 - 0.55)
      const count = 1 + Math.floor(r() * 2)
      for (let k = 0; k < count; k++) {
        const u = base
        const x = b.x + nx * (half + 0.03 + k * 0.004) + nz * u
        const z = b.z + nz * (half + 0.03 + k * 0.004) - nx * u
        if (taken.some((q) => Math.hypot(q.x - x, q.z - z) < 2)) continue
        const w = 0.34 + r() * 0.06
        const y = 1.35 + k * 1.02 + r() * 0.1
        const tilt = (r() - 0.5) * 0.08
        const s = Math.floor(r() * 8)
        for (const [a, h] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
          const du = a * w - h * w * 1.4 * tilt
          const dy = h * w * 1.42 + a * w * tilt
          pos.push(x + nz * du, y + dy, z - nx * du)
          nor.push(nx, 0, nz)
          uv.push(((s % 4) + (a > 0 ? 0.985 : 0.015)) / 4, 1 - (Math.floor(s / 4) + (h > 0 ? 0.015 : 0.985)) / 2)
        }
        idx.push(n, n + 1, n + 2, n, n + 2, n + 3)
        n += 4
      }
    }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map, roughness: 0.95, emissive: 0xffffff, emissiveMap: map, emissiveIntensity: 0.06, side: THREE.DoubleSide }))
  m.layers.set(1)
  m.frustumCulled = false
  return m
}

