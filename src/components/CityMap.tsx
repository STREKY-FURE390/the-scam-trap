import { useEffect, useRef } from 'react'
import { sound } from '../audio/sound'
import type { MoodId } from '../data/nights'
import { BLOCK, GRID, HALF, blockMin, rng, roadCenter, type Vec2 } from '../world/city'
import { MOODS } from '../world/moods'
import { CITY, DECK_Y, METRO_Z, PLACES, STATION } from '../world/places'

/*
 * The opening picture: the real city plan, seen from above. Every building,
 * street and hideout is where it stands in the game. Scam calls arc from the
 * hideouts to people's homes, and clicking one cuts it.
 */

const K = 4.2 // pixels per metre in the painted picture
const W = Math.ceil((HALF * 2 + 60) * 2 * 0.866 * K)
const H = Math.ceil((HALF * 2 + 60) * K + 340)
/** World to picture. */
const iso = (x: number, z: number, y = 0): [number, number] => [W / 2 + (x - z) * 0.866 * K, H / 2 + 90 + (x + z) * 0.5 * K - y * 0.92 * K]

const HIDE = '#000'
const css = (c: number[], a = 1) => `rgba(${c.map((v) => Math.round(Math.max(0, Math.min(255, v)))).join(',')},${a})`
const hex = (n: number) => [(n >> 16) & 255, (n >> 8) & 255, n & 255]
const mix = (a: number[], b: number[], t: number) => a.map((v, i) => v + (b[i] - v) * t)

/** Painted where the street, or the metro deck, is not behind a building. The same for every mood. */
interface Masks {
  streets: HTMLCanvasElement
  deck: HTMLCanvasElement
}
let masks: Masks | null = null

const canvas = (scale = 1) => Object.assign(document.createElement('canvas'), { width: W * scale, height: H * scale })

function paint(mood: MoodId, rings: string[]): HTMLCanvasElement {
  const M = MOODS[mood]
  const r = rng(12)
  const night = mix(hex(M.zenith), [22, 28, 66], 0.62)
  const haze = mix(hex(M.fog), [40, 46, 96], 0.35)
  const glow = hex(M.glow)
  const sun = Math.min(1, M.glowPower * 0.55)
  const city = canvas()
  // Half size is plenty for the masks. Once they exist, later paintings skip them.
  const first = !masks
  const { streets, deck } = (masks ??= { streets: canvas(0.5), deck: canvas(0.5) })
  const g = city.getContext('2d')!
  const gs = streets.getContext('2d')!
  const gd = deck.getContext('2d')!
  if (first) for (const c of [gs, gd]) c.scale(0.5, 0.5)
  const quad = (c: CanvasRenderingContext2D, pts: [number, number][], fill: string | CanvasGradient) => {
    if (c !== g) {
      if (!first) return
      c.globalCompositeOperation = fill === HIDE ? 'destination-out' : 'source-over'
    }
    c.fillStyle = fill
    c.beginPath()
    pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)))
    c.closePath()
    c.fill()
  }
  const ground = (c: CanvasRenderingContext2D, x0: number, z0: number, x1: number, z1: number, fill: string, y = 0) => quad(c, [iso(x0, z0, y), iso(x1, z0, y), iso(x1, z1, y), iso(x0, z1, y)], fill)

  // Streets, blocks and parks.
  ground(g, -HALF, -HALF, HALF, HALF, css(mix(night, [58, 62, 96], 0.42)))
  ground(gs, -HALF, -HALF, HALF, HALF, '#fff')
  for (let k = 0; k <= GRID; k++)
    for (let a = -HALF + 4; a < HALF; a += 9) {
      ground(g, roadCenter(k) - 0.25, a, roadCenter(k) + 0.25, a + 3.4, css([232, 222, 200], 0.4))
      ground(g, a, roadCenter(k) - 0.25, a + 3.4, roadCenter(k) + 0.25, css([232, 222, 200], 0.4))
    }
  for (let i = 0; i < GRID; i++)
    for (let j = 0; j < GRID; j++) {
      const x = blockMin(i)
      const z = blockMin(j)
      const park = CITY.parks.some((p) => Math.abs(p.x - x - BLOCK / 2) < 1 && Math.abs(p.z - z - BLOCK / 2) < 1)
      ground(g, x, z, x + BLOCK, z + BLOCK, css(mix(night, [96, 98, 136], 0.4)))
      if (park) ground(g, x + 4, z + 4, x + BLOCK - 4, z + BLOCK - 4, css(mix(night, [38, 110, 78], 0.62)))
    }

  // Lamp light on the ground, before anything stands on it.
  g.globalCompositeOperation = 'lighter'
  for (let i = 0; i < GRID; i++)
    for (let j = 0; j < GRID; j++) {
      const x = blockMin(i)
      const z = blockMin(j)
      for (const [a, b] of [[-0.9, 14], [BLOCK + 0.9, 30], [30, -0.9], [14, BLOCK + 0.9]]) {
        const [sx, sy] = iso(x + a, z + b)
        const q = g.createRadialGradient(sx, sy, 0, sx, sy, 58)
        q.addColorStop(0, 'rgba(255,176,86,0.34)')
        q.addColorStop(0.35, 'rgba(255,160,78,0.13)')
        q.addColorStop(1, 'rgba(255,150,70,0)')
        g.save()
        g.translate(0, sy * 0.45)
        g.scale(1, 0.55)
        g.fillStyle = q
        g.fillRect(sx - 60, sy - 60, 120, 120)
        g.restore()
      }
    }
  g.globalCompositeOperation = 'source-over'

  // Everything with height, from the back of the picture to the front.
  const things: { key: number; draw: () => void }[] = []
  for (const p of CITY.parks)
    for (let k = 0; k < 15; k++) {
      const x = p.x + (r() - 0.5) * (BLOCK - 12)
      const z = p.z + (r() - 0.5) * (BLOCK - 12)
      const s = 2.2 + r() * 1.4
      things.push({
        key: x + z,
        draw: () => {
          const [sx, sy] = iso(x, z, 4)
          const q = g.createRadialGradient(sx - s, sy - s * 2, 1, sx, sy, s * K)
          q.addColorStop(0, css(mix([92, 158, 104], glow, sun * 0.3)))
          q.addColorStop(1, css(mix(night, [30, 84, 62], 0.7)))
          g.fillStyle = q
          g.beginPath()
          g.ellipse(sx, sy, s * K * 0.9, s * K * 0.8, 0, 0, 7)
          g.fill()
        },
      })
    }
  for (const b of CITY.buildings) {
    const target = b.hideoutOf && rings.includes(b.hideoutOf)
    const x0 = b.x - b.w / 2
    const x1 = b.x + b.w / 2
    const z0 = b.z - b.d / 2
    const z1 = b.z + b.d / 2
    const tone = mix([[96, 92, 142], [120, 98, 124], [84, 104, 148], [128, 112, 126]][b.id % 4], night, 0.36)
    things.push({
      key: x1 + z1 - 6,
      draw: () => {
        const wall = (left: boolean) => {
          const len = left ? b.w : b.d
          const at = (u: number, y: number) => (left ? iso(x0 + u, z1, y) : iso(x1, z1 - u, y))
          const body: [number, number][] = [at(0, 0), at(len, 0), at(len, b.h), at(0, b.h)]
          const q = g.createLinearGradient(0, at(0, b.h)[1], 0, at(0, 0)[1])
          const base = left ? mix(tone, glow, sun * 0.42) : mix(tone, night, 0.45)
          q.addColorStop(0, css(base))
          q.addColorStop(1, css(mix(mix(base, haze, 0.35), [255, 166, 92], 0.16)))
          quad(g, body, q)
          quad(gs, body, HIDE)
          quad(gd, body, HIDE)
          const n = Math.max(1, Math.floor(len / 2.7))
          for (let f = 0; f * 3.2 + 5.4 < b.h; f++)
            for (let k = 0; k < n; k++) {
              const v = r()
              if (v < 0.5) continue
              const u = ((k + 0.24) / n) * len
              const w = (0.52 / n) * len
              const y = 3.9 + f * 3.2
              const c = target ? [255, 70, 88] : v > 0.93 ? [168, 214, 255] : v > 0.72 ? [255, 206, 132] : [240, 156, 84]
              quad(g, [at(u, y), at(u + w, y), at(u + w, y + 1.7), at(u, y + 1.7)], css(c, target ? 0.95 : 0.4 + v * 0.5))
            }
          // Lit shopfronts at street level.
          quad(g, [at(len * 0.08, 0.4), at(len * 0.92, 0.4), at(len * 0.92, 2.7), at(len * 0.08, 2.7)], css(target ? [255, 60, 80] : [255, 190, 110], 0.55))
        }
        wall(true)
        wall(false)
        const top: [number, number][] = [iso(x0, z0, b.h), iso(x1, z0, b.h), iso(x1, z1, b.h), iso(x0, z1, b.h)]
        const roof = target ? [150, 30, 52] : mix(mix(tone, haze, 0.3), glow, sun * 0.2)
        quad(g, top, css(roof))
        quad(gs, top, HIDE)
        quad(gd, top, HIDE)
        g.strokeStyle = target ? 'rgba(255,120,134,0.95)' : css(mix(roof, [255, 240, 220], 0.28), 0.8)
        g.lineWidth = target ? 2.4 : 1.2
        g.stroke()
        // A water tank on top of most of them.
        if (b.id % 3) {
          const [sx, sy] = iso(b.x - b.w * 0.18, b.z - b.d * 0.12, b.h + 1.5)
          g.fillStyle = css(mix(night, [20, 22, 40], 0.6))
          g.fillRect(sx - 4, sy - 5, 8, 9)
          g.beginPath()
          g.ellipse(sx, sy - 5, 4, 2, 0, 0, 7)
          g.fill()
        }
      },
    })
  }
  // The metro, one short span at a time so buildings in front cover it.
  for (let x = -HALF - 18; x < HALF + 18; x += 7.25)
    things.push({
      key: x + METRO_Z + 4,
      draw: () => {
        const span = 7.4
        const side: [number, number][] = [iso(x, METRO_Z + 4, DECK_Y - 1), iso(x + span, METRO_Z + 4, DECK_Y - 1), iso(x + span, METRO_Z + 4, DECK_Y + 1.2), iso(x, METRO_Z + 4, DECK_Y + 1.2)]
        quad(g, side, css(mix(mix([150, 140, 170], night, 0.3), glow, sun * 0.3)))
        ground(g, x, METRO_Z - 4, x + span, METRO_Z + 4, css(mix([112, 106, 140], night, 0.25)), DECK_Y + 1.2)
        quad(gs, side, HIDE)
        ground(gs, x, METRO_Z - 4, x + span, METRO_Z + 4, HIDE, DECK_Y + 1.2)
        quad(gd, [iso(x, METRO_Z + 4, DECK_Y - 1), iso(x + span, METRO_Z + 4, DECK_Y - 1), iso(x + span, METRO_Z - 4, DECK_Y + 6), iso(x, METRO_Z - 4, DECK_Y + 6)], '#fff')
        g.strokeStyle = 'rgba(190,226,255,0.75)'
        g.lineWidth = 1.4
        g.beginPath()
        g.moveTo(...iso(x + 1, METRO_Z + 4.1, DECK_Y + 0.6))
        g.lineTo(...iso(x + 5, METRO_Z + 4.1, DECK_Y + 0.6))
        g.stroke()
        if (Math.abs(x + 3.6 - STATION.x) < 28) ground(g, x, METRO_Z - 6, x + span, METRO_Z + 6, css(mix([214, 220, 236], glow, sun * 0.3), 0.92), DECK_Y + 6.5)
      },
    })
  for (const b of PLACES.boards)
    things.push({
      key: b.x + b.z + 14,
      draw: () => {
        if (Math.sin(b.ry) < -0.5 || Math.cos(b.ry) < -0.5) return // faces away
        const c = Math.cos(b.ry) * 4.2
        const s = Math.sin(b.ry) * 4.2
        const p = (u: number, y: number) => iso(b.x + c * u + Math.sin(b.ry) * 0.6, b.z - s * u + Math.cos(b.ry) * 0.6, y)
        quad(g, [p(-1, 7.5), p(1, 7.5), p(1, 11.7), p(-1, 11.7)], ['#ffb14a', '#ff6a82', '#6fd0ff', '#9f7dff'][Number(b.id.slice(6)) % 4])
      },
    })
  things.sort((a, b) => a.key - b.key).forEach((t) => t.draw())

  return city
}

const pictures = new Map<string, HTMLCanvasElement>()
const pictureOf = (mood: MoodId, rings: string[]) => {
  const key = `${mood}/${rings.join()}`
  let p = pictures.get(key)
  if (!p) {
    if (pictures.size > 2) pictures.delete(pictures.keys().next().value!)
    pictures.set(key, (p = paint(mood, rings)))
  }
  return p
}

interface Call {
  from: Vec2 & { h: number }
  to: Vec2 & { h: number }
  born: number
  life: number
  amount: number
  /** When it was cut, and how far along. */
  cut?: { at: number; k: number }
}

export interface MapView {
  mood: MoodId
  /** Rings to light up red. None: every ring. */
  rings: string[]
  /** What the picture is centred on, and how close. */
  at: Vec2
  zoom: number
  /** Where on the screen that point sits, 0 to 1. */
  anchor: [number, number]
}

export function CityMap({ view, still, onCut }: { view: MapView; still: boolean; onCut: (amount: number) => void }) {
  const ref = useRef<HTMLCanvasElement>(null)
  const now = useRef({ view, still, onCut })
  now.current = { view, still, onCut }
  const calls = useRef<Call[]>([])
  /** Seconds on the drawing clock. */
  const clock = useRef(0)
  const cursor = useRef<{ x: number; y: number } | null>(null)
  const project = useRef<(x: number, z: number, y?: number) => [number, number]>(() => [0, 0])

  useEffect(() => {
    const cv = ref.current!
    const g = cv.getContext('2d')!
    const layer = document.createElement('canvas')
    const gl = layer.getContext('2d')!
    const r = rng(Date.now() % 100000)
    const cars = Array.from({ length: 46 }, (_, i) => ({ axis: i % 2, road: Math.floor(r() * (GRID + 1)), dir: r() < 0.5 ? 1 : -1, at: r(), speed: 0.02 + r() * 0.018 }))
    const drops = Array.from({ length: 150 }, () => [r(), r(), 0.5 + r() * 0.5])
    const cam = { x: view.at.x, z: view.at.z, zoom: view.zoom, ax: view.anchor[0], ay: view.anchor[1] }
    let shown = pictureOf(view.mood, view.rings)
    let before: HTMLCanvasElement | null = null
    let shownKey = ''
    let fade = 1
    let last = performance.now()
    let nextCall = 0.4
    let t = 0
    let raf = 0

    const frame = (time: number) => {
      raf = requestAnimationFrame(frame)
      const dt = Math.min(0.05, (time - last) / 1000)
      last = time
      const { view, still } = now.current
      t += dt
      clock.current = t
      const key = `${view.mood}/${view.rings.join()}`
      if (key !== shownKey) {
        if (shownKey) {
          before = shown
          fade = still ? 1 : 0
          calls.current = []
        }
        shownKey = key
        shown = pictureOf(view.mood, view.rings)
      }
      fade = Math.min(1, fade + dt * 1.8)
      const dpr = Math.min(1.5, window.devicePixelRatio)
      const w = cv.clientWidth
      const h = cv.clientHeight
      if (!w || !h) return
      if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
        cv.width = layer.width = Math.round(w * dpr)
        cv.height = layer.height = Math.round(h * dpr)
      }
      const ease = still ? 1 : 1 - Math.exp(-dt * 3.2)
      cam.x += (view.at.x - cam.x) * ease
      cam.z += (view.at.z - cam.z) * ease
      cam.zoom += (view.zoom - cam.zoom) * ease
      cam.ax += (view.anchor[0] - cam.ax) * ease
      cam.ay += (view.anchor[1] - cam.ay) * ease
      // Fill the frame whatever its shape.
      const s = cam.zoom * Math.max(w / 1500, h / 950)
      const drift = still ? 0 : Math.sin(t * 0.09) * 10
      const [fx, fy] = iso(cam.x, cam.z)
      const ox = w * cam.ax - fx * s + drift
      const oy = h * cam.ay - fy * s + drift * 0.4
      const place = (c: CanvasRenderingContext2D) => c.setTransform(dpr * s, 0, 0, dpr * s, dpr * ox, dpr * oy)
      project.current = (x, z, y) => {
        const [a, b] = iso(x, z, y)
        return [a * s + ox, b * s + oy]
      }

      const M = MOODS[view.mood]
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      const sky = g.createLinearGradient(0, 0, 0, h)
      sky.addColorStop(0, css(mix(hex(M.fog), hex(M.glow), Math.min(0.5, M.glowPower * 0.3))))
      sky.addColorStop(0.55, css(mix(hex(M.zenith), [24, 30, 70], 0.6)))
      sky.addColorStop(1, css(mix(hex(M.zenith), [16, 20, 52], 0.7)))
      g.fillStyle = sky
      g.fillRect(0, 0, w, h)
      place(g)
      if (before && fade < 1) g.drawImage(before, 0, 0)
      g.globalAlpha = fade
      g.drawImage(shown, 0, 0)
      g.globalAlpha = 1

      // Traffic and trains, hidden where a building stands in front.
      gl.setTransform(1, 0, 0, 1, 0, 0)
      gl.clearRect(0, 0, layer.width, layer.height)
      place(gl)
      for (const c of cars) {
        if (!still) c.at = (c.at + c.speed * dt + 1) % 1
        const a = (c.at - 0.5) * 2 * HALF * c.dir
        const lane = roadCenter(c.road)
        const p = (d: number) => (c.axis ? iso(a + d * c.dir, lane - c.dir * 3.4, 0.8) : iso(lane + c.dir * 3.4, a + d * c.dir, 0.8))
        gl.lineCap = 'round'
        gl.lineWidth = 5
        gl.strokeStyle = 'rgba(30,26,46,0.95)'
        gl.beginPath()
        gl.moveTo(...p(-2))
        gl.lineTo(...p(2))
        gl.stroke()
        gl.fillStyle = '#fff3d0'
        gl.beginPath()
        gl.arc(...p(2.3), 2.1, 0, 7)
        gl.fill()
        gl.fillStyle = '#ff4a56'
        gl.beginPath()
        gl.arc(...p(-2.3), 1.7, 0, 7)
        gl.fill()
      }
      gl.globalCompositeOperation = 'destination-in'
      gl.drawImage(masks!.streets, 0, 0, W, H)
      gl.globalCompositeOperation = 'source-over'
      g.setTransform(1, 0, 0, 1, 0, 0)
      g.drawImage(layer, 0, 0)

      gl.setTransform(1, 0, 0, 1, 0, 0)
      gl.clearRect(0, 0, layer.width, layer.height)
      place(gl)
      for (const dir of [1, -1]) {
        const run = still ? STATION.x + dir * 40 : (((t * 24 + (dir > 0 ? 0 : 260)) % 620) - 310) * dir
        for (let c = -1; c <= 1; c++) {
          const a = run + c * 17
          const z = METRO_Z - dir * 2
          gl.fillStyle = '#ece8f4'
          gl.beginPath()
          for (const q of [iso(a - 8, z + 1.4, DECK_Y + 1.4), iso(a + 8, z + 1.4, DECK_Y + 1.4), iso(a + 8, z + 1.4, DECK_Y + 4.6), iso(a - 8, z + 1.4, DECK_Y + 4.6)]) gl.lineTo(...q)
          gl.fill()
          gl.fillStyle = '#cfc8e0'
          gl.beginPath()
          for (const q of [iso(a - 8, z + 1.4, DECK_Y + 4.6), iso(a + 8, z + 1.4, DECK_Y + 4.6), iso(a + 8, z - 1.4, DECK_Y + 4.6), iso(a - 8, z - 1.4, DECK_Y + 4.6)]) gl.lineTo(...q)
          gl.fill()
          gl.fillStyle = '#ffd98a'
          gl.beginPath()
          for (const q of [iso(a - 7, z + 1.5, DECK_Y + 2.6), iso(a + 7, z + 1.5, DECK_Y + 2.6), iso(a + 7, z + 1.5, DECK_Y + 3.9), iso(a - 7, z + 1.5, DECK_Y + 3.9)]) gl.lineTo(...q)
          gl.fill()
        }
      }
      gl.globalCompositeOperation = 'destination-in'
      gl.drawImage(masks!.deck, 0, 0, W, H)
      gl.globalCompositeOperation = 'source-over'
      g.setTransform(1, 0, 0, 1, 0, 0)
      g.drawImage(layer, 0, 0)

      // New calls, from the rings on show to anybody's roof.
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      if (t > nextCall && calls.current.filter((c) => !c.cut).length < 4) {
        nextCall = t + (calls.current.length < 2 ? 0.35 : 1.1 + r() * 1.6)
        // Only between roofs you can see, clear of the words.
        const wide = w >= 900
        const seen = CITY.buildings.filter((b) => {
          const [x, y] = project.current(b.x, b.z, b.h)
          return x > w * (wide ? 0.42 : 0.06) && x < w * 0.95 && y > h * (wide ? 0.14 : 0.06) && y < h * (wide ? 0.82 : 0.36)
        })
        const homes = seen.filter((b) => !b.hideoutOf)
        const own = CITY.buildings.filter((b) => b.hideoutOf && view.rings.includes(b.hideoutOf))
        const some = seen.filter((b) => b.hideoutOf)
        const dens = own.length ? own : some.length ? some : homes.slice(0, 3)
        if (homes.length && dens.length) {
          const a = dens[Math.floor(r() * dens.length)]
          const b = homes[Math.floor(r() * homes.length)]
          calls.current.push({ from: { x: a.x, z: a.z, h: a.h }, to: { x: b.x, z: b.z, h: b.h }, born: t, life: 9 + r() * 4, amount: 1000 * Math.round(8 + r() * 140) })
        }
      }
      calls.current = calls.current.filter((c) => (c.cut ? t - c.cut.at < 1.6 : t - c.born < c.life))
      for (const c of calls.current) {
        const path = arc(c, project.current)
        const age = t - c.born
        const near = !c.cut && cursor.current && nearest(path, cursor.current).d < 22
        const reach = still ? 1 : Math.min(1, age / 0.9)
        const out = c.cut ? Math.max(0, 1 - (t - c.cut.at) * 2.2) : Math.min(1, (c.life - age) * 1.5)
        const line = (from: number, to: number, color: string, width: number) => {
          if (to - from < 0.01) return
          g.strokeStyle = color
          g.lineWidth = width
          g.lineCap = 'round'
          g.beginPath()
          for (let i = 0; i <= 26; i++) {
            const [x, y] = path(from + ((to - from) * i) / 26)
            if (i) g.lineTo(x, y)
            else g.moveTo(x, y)
          }
          g.stroke()
        }
        if (c.cut) {
          // Both ends pull back from where it was cut.
          line(0, c.cut.k * out, `rgba(255,70,88,${out})`, 3)
          line(1 - (1 - c.cut.k) * out, 1, `rgba(120,240,200,${out})`, 3)
          const [x, y] = path(c.cut.k)
          const age2 = t - c.cut.at
          g.font = '600 17px "Inter Variable", sans-serif'
          g.textAlign = 'center'
          g.fillStyle = `rgba(190,255,222,${Math.min(1, 2.4 - age2 * 1.6)})`
          g.strokeStyle = `rgba(10,14,40,${Math.min(0.85, 2 - age2 * 1.5)})`
          g.lineWidth = 4
          const text = `₹${c.amount.toLocaleString('en-IN')} kept`
          g.strokeText(text, x, y - 14 - age2 * 16)
          g.fillText(text, x, y - 14 - age2 * 16)
          continue
        }
        line(0, reach, `rgba(255,61,82,${0.2 * out})`, near ? 18 : 10)
        line(0, reach, near ? `rgba(255,235,225,${out})` : `rgba(255,74,92,${0.95 * out})`, near ? 4 : 2.6)
        // The voice travelling down the line.
        for (let i = 0; i < 3; i++) {
          const k = still ? 0.3 + i * 0.2 : (t * 0.55 + i / 3) % 1
          if (k > reach) continue
          const [x, y] = path(k)
          g.fillStyle = `rgba(255,226,214,${out})`
          g.beginPath()
          g.arc(x, y, 3.2, 0, 7)
          g.fill()
        }
        if (reach >= 1) {
          const [x, y] = path(1)
          const p = still ? 0.5 : (t * 1.2) % 1
          g.strokeStyle = `rgba(255,90,106,${(1 - p) * out})`
          g.lineWidth = 2
          g.beginPath()
          g.ellipse(x, y, 6 + p * 22, (6 + p * 22) * 0.58, 0, 0, 7)
          g.stroke()
        }
      }

      if (M.rain && !still) {
        g.strokeStyle = 'rgba(190,206,240,0.3)'
        g.lineWidth = 1
        g.beginPath()
        for (const d of drops) {
          const y = ((d[1] + t * d[2] * 1.5) % 1.1) * h
          const x = d[0] * w - y * 0.06
          g.moveTo(x, y)
          g.lineTo(x - 1.6, y + 20 * d[2])
        }
        g.stroke()
      }
      cv.style.cursor = calls.current.some((c) => !c.cut && cursor.current && nearest(arc(c, project.current), cursor.current).d < 22) ? 'pointer' : 'default'
    }
    raf = requestAnimationFrame(frame)
    return () => cancelAnimationFrame(raf)
    // One loop for the life of the screen; it reads the latest view from the ref.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const spot = (e: React.PointerEvent) => {
    const b = e.currentTarget.getBoundingClientRect()
    return { x: e.clientX - b.left, y: e.clientY - b.top }
  }
  return (
    <canvas
      ref={ref}
      className="absolute inset-0 h-full w-full touch-manipulation"
      aria-hidden
      onPointerMove={(e) => (cursor.current = spot(e))}
      onPointerLeave={() => (cursor.current = null)}
      onPointerDown={(e) => {
        const p = spot(e)
        let best: { c: Call; k: number; d: number } | null = null
        for (const c of calls.current) {
          if (c.cut) continue
          const n = nearest(arc(c, project.current), p)
          if (n.d < (e.pointerType === 'mouse' ? 22 : 34) && (!best || n.d < best.d)) best = { c, ...n }
        }
        if (!best) return
        best.c.cut = { at: clock.current, k: best.k }
        sound.play('success')
        now.current.onCut(best.c.amount)
      }}
    />
  )
}

type Path = (k: number) => [number, number]

function arc(c: Call, project: (x: number, z: number, y?: number) => [number, number]): Path {
  const [ax, ay] = project(c.from.x, c.from.z, c.from.h)
  const [bx, by] = project(c.to.x, c.to.z, c.to.h)
  const lift = 60 + Math.hypot(bx - ax, by - ay) * 0.36
  const mx = (ax + bx) / 2
  const my = Math.min(ay, by) - lift
  return (k) => [(1 - k) ** 2 * ax + 2 * k * (1 - k) * mx + k * k * bx, (1 - k) ** 2 * ay + 2 * k * (1 - k) * my + k * k * by]
}

function nearest(path: Path, p: { x: number; y: number }) {
  let d = 1e9
  let k = 0
  for (let i = 0; i <= 40; i++) {
    const [x, y] = path(i / 40)
    const q = Math.hypot(x - p.x, y - p.y)
    if (q < d) {
      d = q
      k = i / 40
    }
  }
  return { d, k }
}
