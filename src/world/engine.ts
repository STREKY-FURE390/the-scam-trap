/*
 * The 3D open city: rendering, player and car movement, crowd, traffic,
 * aiming, and the minimap. Game rules live in rules.ts; this class feeds
 * them time and player actions, then draws the result.
 */
import gsap from 'gsap'
import * as THREE from 'three'
import { RINGS } from '../data/rings'
import type { Difficulty } from '../game/types'
import { BLOCK, GRID, HALF, ROAD, SIZE, blockMin, collide, makeCity, rng, roadCenter, type City, type Person } from './city'
import { CITY_DIFF, breachHideout, hackCaller, hackCamera, newWorld, resolveVictim, tickWorld, type WorldState } from './rules'

export type TargetKind = 'victim' | 'caller' | 'citizen' | 'camera' | 'hideout'

export interface Target {
  kind: TargetKind
  key: string
  personId?: number
  victimId?: number
  camId?: string
  ringId?: string
  title: string
  sub: string
  fact: string
  status: string
  tone: 'alert' | 'cyan' | 'safe' | 'amber' | 'plain'
  /** What F does here, or null when there is nothing to hack. */
  action: string | null
  dist: number
  sx: number
  sy: number
}

export interface VictimHud {
  id: number
  name: string
  amount: number
  left: number
  total: number
  dist: number
  /** Degrees clockwise from straight ahead. */
  bearing: number
}

export interface Hud {
  world: WorldState
  target: Target | null
  victims: VictimHud[]
  driving: boolean
  nearCar: boolean
  kmh: number
}

interface Figure {
  group: THREE.Group
  legL: THREE.Object3D
  legR: THREE.Object3D
  armR: THREE.Object3D
}

interface Npc {
  p: Person
  x: number
  z: number
  from: number
  to: number
  side: number
  phase: number
  fig: Figure
  marker?: THREE.Object3D
}

interface Traffic {
  axis: 'x' | 'z'
  road: number
  dir: 1 | -1
  at: number
  cruise: number
  v: number
  mesh: THREE.Object3D
}

interface ParkedCar {
  x: number
  z: number
  h: number
  v: number
  mesh: THREE.Object3D
}

const CYAN = 0x36e2ff
const ALERT = 0xff2e4d
const AMBER = 0xffb547
const FOG = 0x131a2e
const NEON = [CYAN, 0xff4fa3, AMBER]
const LANE = 3.4

export class CityGame {
  readonly city: City
  world: WorldState
  paused = true
  readonly names: Record<number, string>

  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(62, 1, 0.1, 420)
  private clock = performance.now()
  private raf = 0
  private fly = { k: 1 }
  private sweep: gsap.core.Tween | null = null
  private hudAt = 0
  private time = 0

  private px = roadCenter(3) + ROAD / 2 + 2
  private pz = roadCenter(3) + ROAD / 2 + 2
  private facing = Math.PI
  private yaw = 0
  private pitch = 0.16
  private lookedAt = -10
  private player: Figure
  private walk = 0

  private keys = new Set<string>()
  private stick = { x: 0, y: 0 }
  private npcs: Npc[] = []
  private traffic: Traffic[] = []
  private cars: ParkedCar[] = []
  private driving: ParkedCar | null = null
  private camHeads = new Map<string, THREE.Mesh>()
  private doorMarks = new Map<string, THREE.Object3D>()
  private beams: THREE.Object3D[] = []
  private rain: THREE.LineSegments | null = null
  private target: Target | null = null

  constructor(
    private canvas: HTMLCanvasElement,
    difficulty: Difficulty,
    private onHud: (h: Hud) => void,
    opts: { reducedMotion?: boolean; seed?: number; resume?: { world: WorldState; x: number; z: number } } = {},
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' })
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5))
    this.city = makeCity(7)
    this.names = Object.fromEntries(this.city.people.map((p) => [p.id, p.name]))
    this.world = newWorld(difficulty, opts.seed ?? Math.floor(Math.random() * 1e9))
    if (opts.resume) {
      this.world = opts.resume.world
      this.px = opts.resume.x
      this.pz = opts.resume.z
    }
    this.scene.background = new THREE.Color(FOG)
    this.scene.fog = new THREE.FogExp2(FOG, 0.0062)
    this.scene.add(new THREE.HemisphereLight(0xb9c4e2, 0x57485a, 1.9))
    const moon = new THREE.DirectionalLight(0xffe2bd, 1.0)
    moon.position.set(60, 120, 40)
    this.scene.add(moon)

    this.buildGround()
    this.buildBuildings()
    this.buildStreetLights()
    this.buildCameras()
    this.buildDoors()
    this.buildPeople()
    this.buildCars()
    if (!opts.reducedMotion) this.buildRain()

    this.player = makeFigure(0x34506e, 0xb98a66, CYAN)
    this.scene.add(this.player.group)
    this.player.group.position.set(this.px, 0.12, this.pz)
    this.player.group.rotation.y = this.facing
    this.resize()
    // Opening shot: sweep down from the skyline to the player.
    if (!opts.reducedMotion && !opts.resume) this.sweep = gsap.fromTo(this.fly, { k: 1 }, { k: 0, duration: 4.2, ease: 'power3.inOut' })
    else this.fly.k = 0
    this.placeCamera()
    this.loop = this.loop.bind(this)
    this.raf = requestAnimationFrame(this.loop)
  }

  /* ───────── Input ───────── */

  key(code: string, down: boolean) {
    if (down) this.keys.add(code)
    else this.keys.delete(code)
  }
  releaseKeys() {
    this.keys.clear()
    this.stick = { x: 0, y: 0 }
  }
  setStick(x: number, y: number) {
    this.stick = { x, y }
  }
  look(dx: number, dy: number) {
    this.yaw -= dx * 0.0026
    this.pitch = Math.max(-0.25, Math.min(0.85, this.pitch + dy * 0.0022))
    this.lookedAt = this.time
  }
  skipSweep() {
    this.sweep?.progress(1)
  }
  get sweeping() {
    return this.fly.k > 0
  }
  snapshot() {
    return { world: this.world, x: this.px, z: this.pz, savedAt: Date.now() }
  }
  getTarget() {
    return this.target
  }

  toggleCar() {
    if (this.driving) {
      const c = this.driving
      c.v = 0
      this.driving = null
      // Step out on the driver's side, never inside a wall.
      const out = collide(this.city, { x: c.x + Math.cos(c.h) * 2.2, z: c.z - Math.sin(c.h) * 2.2 }, 0.4)
      this.px = out.x
      this.pz = out.z
      this.player.group.visible = true
      return
    }
    const c = this.nearestCar()
    if (!c) return
    this.driving = c
    this.player.group.visible = false
    this.yaw = c.h + Math.PI
  }

  private nearestCar() {
    let best: ParkedCar | null = null
    let bd = 4.5
    for (const c of this.cars) {
      const d = Math.hypot(c.x - this.px, c.z - this.pz)
      if (d < bd) {
        bd = d
        best = c
      }
    }
    return best
  }

  /* ───────── Actions from the hacking screen ───────── */

  finishHack(t: Target, ok: boolean) {
    const w = this.world
    if (t.kind === 'victim' && t.victimId !== undefined) this.world = resolveVictim(w, t.victimId, ok, t.title)
    else if (t.kind === 'caller' && t.personId !== undefined && t.ringId) this.world = hackCaller(w, t.personId, t.ringId, ok)
    else if (t.kind === 'hideout' && t.ringId) this.world = breachHideout(w, t.ringId, ok)
    this.pushHud()
  }

  /** Cameras are instant: no puzzle. */
  tapCamera(t: Target) {
    const cam = this.city.cameras.find((c) => c.id === t.camId)
    if (!cam) return
    const R = CITY_DIFF[this.world.difficulty].camRadius
    const seen = this.npcs.filter((n) => n.p.role === 'caller' && !this.world.busted.includes(n.p.ringId!) && Math.hypot(n.x - cam.x, n.z - cam.z) < R).map((n) => n.p.id)
    this.world = hackCamera(this.world, cam.id, seen)
    this.pushHud()
  }

  /* ───────── Loop ───────── */

  private loop(now: number) {
    this.raf = requestAnimationFrame(this.loop)
    const dt = Math.min(0.06, (now - this.clock) / 1000)
    this.clock = now
    if (this.fly.k > 0) {
      if (this.paused) this.sweep?.pause()
      else {
        this.sweep?.resume()
        this.placeCamera()
      }
    } else if (!this.paused) this.step(dt)
    this.renderer.render(this.scene, this.camera)
  }

  step(dt: number) {
    this.time += dt
    if (this.driving) this.drive(this.driving, dt)
    else this.moveOnFoot(dt)
    this.moveCrowd(dt)
    this.moveTraffic(dt)
    const near = this.npcs
      .filter((n) => {
        if (n.p.role !== 'citizen') return false
        const d = Math.hypot(n.x - this.px, n.z - this.pz)
        return d > 25 && d < 130
      })
      .map((n) => n.p.id)
    this.world = tickWorld(this.world, dt, near, this.names)
    this.placeCamera()
    this.updateMarkers(dt)
    this.target = this.findTarget()
    if (this.time - this.hudAt > 0.08 || this.world.over) {
      this.hudAt = this.time
      this.pushHud()
    }
  }

  private axis() {
    const k = this.keys
    const x = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0) + this.stick.x
    const y = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0) + this.stick.y
    return { x: Math.max(-1, Math.min(1, x)), y: Math.max(-1, Math.min(1, y)) }
  }

  private moveOnFoot(dt: number) {
    const turn = (this.keys.has('ArrowLeft') ? 1 : 0) - (this.keys.has('ArrowRight') ? 1 : 0)
    if (turn) this.yaw += turn * 2.1 * dt
    const { x, y } = this.axis()
    const len = Math.hypot(x, y)
    if (len > 0.1) {
      const speed = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || Math.hypot(this.stick.x, this.stick.y) > 0.9 ? 9.5 : 5) * Math.min(1, len)
      const s = Math.sin(this.yaw)
      const c = Math.cos(this.yaw)
      const mx = (-s * y + c * x) / len
      const mz = (-c * y - s * x) / len
      let next = collide(this.city, { x: this.px + mx * speed * dt, z: this.pz + mz * speed * dt }, 0.45)
      for (const o of [...this.cars, ...this.traffic.map((t) => this.trafficPos(t))]) next = pushOut(next, o, 1.7)
      this.px = next.x
      this.pz = next.z
      this.facing = turnTo(this.facing, Math.atan2(mx, mz), dt * 12)
      this.walk += speed * dt * 1.6
      animate(this.player, this.walk, 0.7)
    } else animate(this.player, this.walk, 0)
    this.player.group.position.set(this.px, 0.12, this.pz)
    this.player.group.rotation.y = this.facing
  }

  private drive(c: ParkedCar, dt: number) {
    const { x, y } = this.axis()
    const steer = x + (this.keys.has('ArrowRight') ? 1 : 0) - (this.keys.has('ArrowLeft') ? 1 : 0)
    if (y > 0) c.v += (c.v < 0 ? 30 : 13) * y * dt
    else if (y < 0) c.v += (c.v > 0 ? 34 : 9) * y * dt
    else c.v -= Math.sign(c.v) * Math.min(Math.abs(c.v), 7 * dt)
    if (this.keys.has('Space')) c.v -= Math.sign(c.v) * Math.min(Math.abs(c.v), 40 * dt)
    c.v = Math.max(-8, Math.min(26, c.v))
    const grip = Math.min(1, Math.abs(c.v) / 6) * (1 - Math.abs(c.v) / 60)
    c.h -= Math.max(-1, Math.min(1, steer)) * 2.1 * grip * Math.sign(c.v || 1) * dt
    const want = { x: c.x + Math.sin(c.h) * c.v * dt, z: c.z + Math.cos(c.h) * c.v * dt }
    let next = collide(this.city, want, 1.5)
    for (const o of [...this.cars.filter((q) => q !== c), ...this.traffic.map((t) => this.trafficPos(t))]) next = pushOut(next, o, 3)
    if (Math.hypot(next.x - want.x, next.z - want.z) > 0.02) c.v *= Math.max(0, 1 - 6 * dt)
    c.x = this.px = next.x
    c.z = this.pz = next.z
    c.mesh.position.set(c.x, 0, c.z)
    c.mesh.rotation.y = c.h
    // The camera settles behind the car unless the player is looking around.
    if (Math.abs(c.v) > 2 && this.time - this.lookedAt > 1.2) this.yaw = turnTo(this.yaw, c.h + Math.PI, dt * 2.6)
  }

  private moveCrowd(dt: number) {
    const w = this.world
    const { waypoints, links } = this.city
    for (const n of this.npcs) {
      const gone = n.p.role === 'caller' && w.busted.includes(n.p.ringId!)
      const d = Math.hypot(n.x - this.px, n.z - this.pz)
      n.fig.group.visible = !gone && d < 130
      const onCall = n.p.role === 'caller' || w.victims.some((v) => v.personId === n.p.id)
      n.fig.armR.rotation.x = onCall ? -2.5 : 0
      if (onCall) {
        animate(n.fig, 0, 0)
        n.fig.group.rotation.y += Math.sin(this.time * 0.6 + n.phase) * 0.15 * dt
      } else {
        const b = waypoints[n.to]
        const dx = b.x - n.x
        const dz = b.z - n.z
        const left = Math.hypot(dx, dz)
        if (left < 0.8 + Math.abs(n.side)) {
          const opts = links[n.to].filter((k) => k !== n.from)
          n.phase = (n.phase * 7.13 + 1.7) % 6.28
          const next = opts[Math.floor((n.phase / 6.28) * opts.length)]
          n.from = n.to
          n.to = next
        } else {
          n.x += (dx / left) * n.p.speed * dt
          n.z += (dz / left) * n.p.speed * dt
          n.fig.group.rotation.y = turnTo(n.fig.group.rotation.y, Math.atan2(dx, dz), dt * 6)
          if (d < 130) animate(n.fig, this.time * n.p.speed * 3.4 + n.phase, 0.5)
        }
        // People step out of the way of the player and the player's car.
        const free = pushOut(n, { x: this.px, z: this.pz }, this.driving ? 2.6 : 0.8)
        n.x = free.x
        n.z = free.z
      }
      n.fig.group.position.set(n.x, 0.12, n.z)
    }
  }

  private trafficPos(t: Traffic) {
    // Traffic keeps left, as in India.
    const c = roadCenter(t.road)
    return t.axis === 'x' ? { x: t.at, z: c - t.dir * LANE } : { x: c + t.dir * LANE, z: t.at }
  }

  private moveTraffic(dt: number) {
    for (const t of this.traffic) {
      const p = this.trafficPos(t)
      const along = (o: { x: number; z: number }) => (t.axis === 'x' ? o.x - p.x : o.z - p.z) * t.dir
      const across = (o: { x: number; z: number }) => Math.abs(t.axis === 'x' ? o.z - p.z : o.x - p.x)
      let gap = 99
      const check = (o: { x: number; z: number }) => {
        const a = along(o)
        if (a > 0 && a < 14 && across(o) < 2.4) gap = Math.min(gap, a)
      }
      check({ x: this.px, z: this.pz })
      for (const o of this.traffic) {
        if (o === t) continue
        if (o.axis === t.axis) {
          if (o.road === t.road && o.dir === t.dir) check(this.trafficPos(o))
        } else if (t.axis === 'z') {
          // North–south traffic yields to east–west traffic at junctions.
          const q = this.trafficPos(o)
          const a = (roadCenter(o.road) - t.at) * t.dir
          if (a > 6 && a < 15 && Math.abs(q.x - p.x) < 13) gap = Math.min(gap, a - 3)
        }
      }
      for (const c of this.cars) check(c)
      const want = gap < 7 ? 0 : gap < 14 ? t.cruise * 0.45 : t.cruise
      t.v += Math.max(-26 * dt, Math.min(7 * dt, want - t.v))
      t.at += t.v * t.dir * dt
      if (t.at > HALF) t.at = -HALF
      if (t.at < -HALF) t.at = HALF
      const q = this.trafficPos(t)
      t.mesh.position.set(q.x, 0, q.z)
    }
  }

  /* ───────── Camera and aiming ───────── */

  private placeCamera() {
    const drive = !!this.driving
    const cp = Math.cos(this.pitch)
    const f = { x: -Math.sin(this.yaw) * cp, y: -Math.sin(this.pitch), z: -Math.cos(this.yaw) * cp }
    const shoulder = drive ? 0 : 0.8
    const tx = this.px + Math.cos(this.yaw) * shoulder
    const tz = this.pz - Math.sin(this.yaw) * shoulder
    const ty = drive ? 2.2 : 1.85
    // Pull the camera in when a building is in the way.
    const max = drive ? 9.5 : 5.2
    let dist = max
    for (let d = 0.6; d <= max; d += 0.4) {
      if (this.solidAt(tx - f.x * d, ty - f.y * d, tz - f.z * d, 0.35)) {
        dist = Math.max(0.6, d - 0.5)
        break
      }
    }
    this.camera.position.set(tx - f.x * dist, Math.max(0.5, ty - f.y * dist), tz - f.z * dist)
    if (this.fly.k > 0) {
      const k = this.fly.k
      const a = k * 1.6
      this.camera.position.set(this.camera.position.x + Math.sin(a) * 120 * k, this.camera.position.y + 95 * k, this.camera.position.z + Math.cos(a) * 110 * k)
      const s = 1 - k
      this.camera.lookAt(this.px + f.x * 20 * s, 1.8, this.pz + f.z * 20 * s)
      this.camera.updateMatrixWorld()
      return
    }
    this.camera.lookAt(this.camera.position.x + f.x, this.camera.position.y + f.y, this.camera.position.z + f.z)
    this.camera.updateMatrixWorld()
  }

  private solidAt(x: number, y: number, z: number, pad: number) {
    return this.city.buildings.some((b) => y < b.h && Math.abs(x - b.x) < b.w / 2 + pad && Math.abs(z - b.z) < b.d / 2 + pad)
  }

  private blocked(x: number, z: number) {
    const dx = x - this.px
    const dz = z - this.pz
    const n = Math.ceil(Math.hypot(dx, dz) / 1.5)
    for (let i = 1; i < n; i++) if (this.solidAt(this.px + (dx * i) / n, 1.5, this.pz + (dz * i) / n, 0)) return true
    return false
  }

  private findTarget(): Target | null {
    const w = this.world
    const dir = new THREE.Vector3()
    this.camera.getWorldDirection(dir)
    const cam = this.camera.position
    let best: { score: number; build: () => Omit<Target, 'sx' | 'sy'>; at: THREE.Vector3 } | null = null
    const consider = (x: number, y: number, z: number, range: number, cone: number, bonus: number, build: (dist: number) => Omit<Target, 'sx' | 'sy'>) => {
      const dist = Math.hypot(x - this.px, z - this.pz)
      if (dist > range) return
      const to = new THREE.Vector3(x - cam.x, y - cam.y, z - cam.z).normalize()
      const angle = Math.acos(Math.max(-1, Math.min(1, to.dot(dir))))
      const close = dist < 5 && bonus > 0 && angle < 1.1 // anything hackable right in front of you counts
      if (angle > cone && !close) return
      const score = angle + dist * 0.004 - bonus
      if (best && best.score <= score) return
      if (this.blocked(x, z)) return
      best = { score, build: () => build(dist), at: new THREE.Vector3(x, y, z) }
    }

    for (const n of this.npcs) {
      if (!n.fig.group.visible) continue
      const { p } = n
      const v = w.victims.find((q) => q.personId === p.id)
      const base = { personId: p.id, title: p.name, sub: `${p.age} · ${p.job}`, fact: p.fact }
      if (v) {
        consider(n.x, 1.6, n.z, 32, 0.2, 0.2, (dist) => ({ ...base, kind: 'victim', key: `v${v.id}`, victimId: v.id, ringId: v.ringId, fact: RINGS.find((r) => r.id === v.ringId)!.pitch, status: `Being scammed right now · ₹${v.amount.toLocaleString('en-IN')} at risk`, tone: 'alert', action: 'Cut the call', dist }))
      } else if (p.role === 'caller') {
        const known = w.hackedCallers.includes(p.id)
        const ring = RINGS.find((r) => r.id === p.ringId)!
        consider(n.x, 1.6, n.z, 26, 0.14, known ? 0 : 0.08, (dist) => ({
          ...base,
          kind: 'caller',
          key: `p${p.id}`,
          ringId: p.ringId!,
          status: known ? `Phone cloned · works for ${ring.name}` : 'Encrypted call in progress · suspicious',
          tone: known ? 'safe' : 'amber',
          action: known ? null : 'Clone phone',
          dist,
        }))
      } else consider(n.x, 1.6, n.z, 20, 0.09, 0, (dist) => ({ ...base, kind: 'citizen', key: `p${p.id}`, status: 'No threat found', tone: 'plain', action: null, dist }))
    }
    for (const c of this.city.cameras) {
      const done = w.hackedCams.includes(c.id)
      consider(c.x, 5.6, c.z, 34, 0.13, done ? 0 : 0.05, (dist) => ({ kind: 'camera', key: c.id, camId: c.id, title: 'Street camera', sub: 'City network', fact: 'Shows scam callers standing nearby on your map', status: done ? 'Already on your feed' : 'Unlocked port found', tone: done ? 'safe' : 'cyan', action: done ? null : 'Hack camera', dist }))
    }
    for (const h of this.city.hideouts) {
      if (!w.revealedHideouts.includes(h.ringId) || w.busted.includes(h.ringId)) continue
      const ring = RINGS.find((r) => r.id === h.ringId)!
      consider(h.door.x, 1.6, h.door.z, 9, 0.7, 0.3, (dist) => ({ kind: 'hideout', key: `h${ring.id}`, ringId: ring.id, title: ring.name, sub: `Hideout · ${ring.codename}`, fact: ring.profile[0], status: 'Server room behind this door', tone: 'cyan', action: 'Breach server', dist }))
    }

    if (!best) return null
    const b = best as { build: () => Omit<Target, 'sx' | 'sy'>; at: THREE.Vector3 }
    const s = b.at.clone().project(this.camera)
    return { ...b.build(), sx: (s.x + 1) / 2, sy: (1 - s.y) / 2 }
  }

  pushHud() {
    const w = this.world
    const total = CITY_DIFF[w.difficulty].victimTime
    this.onHud({
      world: w,
      target: this.target,
      driving: !!this.driving,
      nearCar: !this.driving && !!this.nearestCar(),
      kmh: this.driving ? Math.round(Math.abs(this.driving.v) * 3.6) : 0,
      victims: w.victims.map((v) => {
        const n = this.npcs.find((q) => q.p.id === v.personId)!
        const dx = n.x - this.px
        const dz = n.z - this.pz
        const s = Math.sin(this.yaw)
        const c = Math.cos(this.yaw)
        return { id: v.id, name: n.p.name, amount: v.amount, left: Math.max(0, v.expires - w.t), total, dist: Math.hypot(dx, dz), bearing: (Math.atan2(dx * c - dz * s, -(dx * s + dz * c)) * 180) / Math.PI }
      }),
    })
  }

  private updateMarkers(dt: number) {
    const w = this.world
    const pulse = 1 + Math.sin(this.time * 5) * 0.15
    this.beams.forEach((b, i) => {
      const v = w.victims[i]
      b.visible = !!v
      if (!v) return
      const n = this.npcs.find((q) => q.p.id === v.personId)!
      b.position.set(n.x, 0, n.z)
      b.scale.set(pulse, 1, pulse)
    })
    for (const n of this.npcs) {
      if (!n.marker) continue
      n.marker.visible = n.fig.group.visible && w.exposedCallers.includes(n.p.id)
      n.marker.position.set(n.x, 2.7 + Math.sin(this.time * 3) * 0.1, n.z)
      n.marker.rotation.y += dt * 2
    }
    for (const [id, m] of this.doorMarks) {
      m.visible = w.revealedHideouts.includes(id) && !w.busted.includes(id)
      m.scale.set(pulse, 1, pulse)
    }
    for (const [id, head] of this.camHeads) (head.material as THREE.MeshBasicMaterial).color.setHex(w.hackedCams.includes(id) ? 0x3dffa8 : Math.sin(this.time * 6) > 0 ? ALERT : 0x551018)
    if (this.rain) {
      this.rain.position.set(this.px, 0, this.pz)
      const a = this.rain.geometry.getAttribute('position') as THREE.BufferAttribute
      const arr = a.array as Float32Array
      for (let i = 1; i < arr.length; i += 6) {
        arr[i] -= 26 * dt
        if (arr[i] < 0) arr[i] += 24
        arr[i + 3] = arr[i] + 0.55
      }
      a.needsUpdate = true
    }
  }

  /* ───────── Maps ───────── */

  /** Draws the city around the player. `range` is metres from centre to edge. */
  drawMap(ctx: CanvasRenderingContext2D, size: number, range: number, full = false) {
    const k = size / 2 / range
    const w = this.world
    ctx.save()
    ctx.clearRect(0, 0, size, size)
    ctx.fillStyle = '#0a0e16'
    ctx.fillRect(0, 0, size, size)
    ctx.translate(size / 2, size / 2)
    if (!full) {
      ctx.rotate(this.yaw)
      ctx.translate(-this.px * k, -this.pz * k)
    }
    ctx.fillStyle = '#2a3242'
    ctx.fillRect(-HALF * k, -HALF * k, SIZE * k, SIZE * k)
    for (let i = 0; i < GRID; i++) for (let j = 0; j < GRID; j++) {
      ctx.fillStyle = '#121824'
      ctx.fillRect(blockMin(i) * k, blockMin(j) * k, BLOCK * k, BLOCK * k)
    }
    ctx.fillStyle = '#14392a'
    for (const p of this.city.parks) ctx.fillRect((p.x - BLOCK / 2) * k, (p.z - BLOCK / 2) * k, BLOCK * k, BLOCK * k)
    ctx.fillStyle = '#3b465c'
    for (const b of this.city.buildings) ctx.fillRect((b.x - b.w / 2) * k, (b.z - b.d / 2) * k, b.w * k, b.d * k)
    const m = full ? 2.2 : 1 // bigger markers on the full map
    const dot = (x: number, z: number, r: number, color: string) => {
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.arc(x * k, z * k, r * m, 0, Math.PI * 2)
      ctx.fill()
    }
    for (const c of this.city.cameras) dot(c.x, c.z, 2.5, w.hackedCams.includes(c.id) ? '#3dffa8' : '#7b8aa8')
    for (const c of this.cars) dot(c.x, c.z, 3, '#ffffff')
    for (const n of this.npcs) if (n.p.role === 'caller' && w.exposedCallers.includes(n.p.id) && !w.busted.includes(n.p.ringId!)) dot(n.x, n.z, 4, w.hackedCallers.includes(n.p.id) ? '#8a7440' : '#ffb547')
    // Goals stay visible at the edge of the minimap.
    const edge = (x: number, z: number) => {
      const dx = x - this.px
      const dz = z - this.pz
      const d = Math.hypot(dx, dz)
      const lim = range * 0.88
      return full || d < lim ? { x, z } : { x: this.px + (dx / d) * lim, z: this.pz + (dz / d) * lim }
    }
    for (const h of this.city.hideouts) {
      if (!w.revealedHideouts.includes(h.ringId) || w.busted.includes(h.ringId)) continue
      const e = edge(h.door.x, h.door.z)
      ctx.save()
      ctx.translate(e.x * k, e.z * k)
      ctx.rotate(Math.PI / 4)
      ctx.fillStyle = '#36e2ff'
      ctx.fillRect(-5 * m, -5 * m, 10 * m, 10 * m)
      ctx.restore()
    }
    for (const v of w.victims) {
      const n = this.npcs.find((q) => q.p.id === v.personId)!
      const e = edge(n.x, n.z)
      dot(e.x, e.z, 5 + Math.sin(this.time * 6) * 1.5, '#ff2e4d')
    }
    ctx.translate(this.px * k, this.pz * k)
    ctx.rotate(-this.yaw)
    ctx.scale(m, m)
    ctx.fillStyle = '#ffffff'
    ctx.beginPath()
    ctx.moveTo(0, -8)
    ctx.lineTo(5.5, 6)
    ctx.lineTo(0, 3)
    ctx.lineTo(-5.5, 6)
    ctx.fill()
    ctx.restore()
  }

  /* ───────── Building the scene ───────── */

  private buildGround() {
    const lam = (color: number) => new THREE.MeshLambertMaterial({ color })
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(SIZE + 240, SIZE + 240), lam(0x23262e))
    ground.rotation.x = -Math.PI / 2
    this.scene.add(ground)
    const walkGeo = new THREE.BoxGeometry(BLOCK, 0.12, BLOCK)
    const walk = lam(0x4d505a)
    const grass = lam(0x2a5c3a)
    for (let i = 0; i < GRID; i++) for (let j = 0; j < GRID; j++) {
      const x = blockMin(i) + BLOCK / 2
      const z = blockMin(j) + BLOCK / 2
      const m = new THREE.Mesh(walkGeo, walk)
      m.position.set(x, 0.06, z)
      this.scene.add(m)
      if (this.city.parks.some((p) => p.x === x && p.z === z)) {
        const g = new THREE.Mesh(new THREE.BoxGeometry(BLOCK - 8, 0.06, BLOCK - 8), grass)
        g.position.set(x, 0.15, z)
        this.scene.add(g)
      }
    }
    // Lane dashes on every road.
    const dashes: THREE.Matrix4[] = []
    for (let k = 0; k <= GRID; k++) for (let a = -HALF + 4; a < HALF; a += 9) {
      if (Array.from({ length: GRID + 1 }, (_, q) => roadCenter(q)).some((c) => Math.abs(a - c) < ROAD / 2 + 1)) continue
      dashes.push(new THREE.Matrix4().makeTranslation(roadCenter(k), 0.03, a))
      dashes.push(new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(a, 0.03, roadCenter(k)))
    }
    this.addInstances(new THREE.BoxGeometry(0.22, 0.02, 3.4), new THREE.MeshBasicMaterial({ color: 0x8d96ab }), dashes)
    // Zebra crossings where the sidewalks meet the road.
    const zebra: THREE.Matrix4[] = []
    for (let i = 0; i <= GRID; i++) for (let j = 0; j <= GRID; j++) for (const s of [-1, 1]) for (let q = -2.5; q <= 2.5; q++) {
      const o = s * (ROAD / 2 + 2)
      zebra.push(new THREE.Matrix4().makeTranslation(roadCenter(i) + q * 2.2, 0.025, roadCenter(j) + o))
      zebra.push(new THREE.Matrix4().makeRotationY(Math.PI / 2).setPosition(roadCenter(i) + o, 0.025, roadCenter(j) + q * 2.2))
    }
    this.addInstances(new THREE.BoxGeometry(1, 0.02, 2.6), new THREE.MeshLambertMaterial({ color: 0xaeb3bd }), zebra)
    // Park trees.
    const r = rng(5)
    const trunks: THREE.Matrix4[] = []
    const crowns: THREE.Matrix4[] = []
    for (const p of this.city.parks) for (let i = 0; i < 16; i++) {
      const x = p.x + (r() - 0.5) * (BLOCK - 12)
      const z = p.z + (r() - 0.5) * (BLOCK - 12)
      const s = 0.8 + r() * 0.7
      trunks.push(new THREE.Matrix4().makeScale(s, s, s).setPosition(x, 1.2 * s, z))
      crowns.push(new THREE.Matrix4().makeScale(s, s, s).setPosition(x, 4 * s, z))
    }
    this.addInstances(new THREE.CylinderGeometry(0.18, 0.25, 2.4, 6), lam(0x5a4030), trunks)
    this.addInstances(new THREE.IcosahedronGeometry(1.9, 0), lam(0x2f7d4f), crowns)
  }

  private addInstances(geo: THREE.BufferGeometry, mat: THREE.Material, at: THREE.Matrix4[]) {
    const m = new THREE.InstancedMesh(geo, mat, at.length)
    at.forEach((x, i) => m.setMatrixAt(i, x))
    m.frustumCulled = false
    this.scene.add(m)
    return m
  }

  private buildBuildings() {
    const mat = new THREE.ShaderMaterial({
      fog: true,
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {}]),
      vertexShader: `
        #include <common>
        #include <fog_pars_vertex>
        varying vec3 vP; varying vec3 vN; varying vec3 vTint;
        void main() {
          vec4 wp = modelMatrix * instanceMatrix * vec4(position, 1.0);
          vP = wp.xyz; vN = normal; vTint = instanceColor;
          vec4 mvPosition = viewMatrix * wp;
          gl_Position = projectionMatrix * mvPosition;
          #include <fog_vertex>
        }`,
      fragmentShader: `
        #include <common>
        #include <fog_pars_fragment>
        varying vec3 vP; varying vec3 vN; varying vec3 vTint;
        float h(vec3 p) { return fract(sin(dot(p, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }
        void main() {
          vec3 col;
          if (abs(vN.y) > 0.5) col = vTint * 0.35;
          else {
            float side = step(0.5, abs(vN.x));
            float u = mix(vP.x, vP.z, side);
            vec2 g = vec2(u / 2.4, (vP.y - 0.6) / 3.2);
            vec2 f = fract(g);
            float win = step(0.18, f.x) * step(f.x, 0.82) * step(0.28, f.y) * step(f.y, 0.8) * step(0.0, g.y);
            float fixedAxis = floor(mix(vP.z, vP.x, side) / 4.0);
            float r = h(vec3(floor(g), fixedAxis + side * 17.0));
            vec3 lit = mix(vec3(1.0, 0.78, 0.45), vec3(0.55, 0.8, 1.0), step(0.82, r));
            float on = step(0.52, r);
            col = vTint * (0.42 + 0.22 * side);
            col = mix(col, mix(vec3(0.05, 0.07, 0.12), lit * (0.45 + 0.5 * r), on), win);
            col += vec3(0.16, 0.13, 0.09) * smoothstep(7.0, 0.0, vP.y);
          }
          gl_FragColor = vec4(col, 1.0);
          #include <colorspace_fragment>
          #include <fog_fragment>
        }`,
    })
    const bs = this.city.buildings
    const mesh = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), mat, bs.length)
    const c = new THREE.Color()
    bs.forEach((b, i) => {
      mesh.setMatrixAt(i, new THREE.Matrix4().makeScale(b.w, b.h, b.d).setPosition(b.x, b.h / 2, b.z))
      mesh.setColorAt(i, c.setHSL(0.58 + b.hue * 0.14, 0.22, 0.2 + b.hue * 0.12))
      if (b.neon !== null) {
        const band = new THREE.Mesh(new THREE.BoxGeometry(b.w + 0.3, 0.5, b.d + 0.3), new THREE.MeshBasicMaterial({ color: NEON[b.neon] }))
        band.position.set(b.x, b.h - 1.2, b.z)
        this.scene.add(band)
      }
    })
    mesh.frustumCulled = false
    this.scene.add(mesh)
  }

  private buildStreetLights() {
    const poles: THREE.Matrix4[] = []
    const lamps: THREE.Matrix4[] = []
    const pools: THREE.Matrix4[] = []
    const flat = new THREE.Matrix4().makeRotationX(-Math.PI / 2)
    for (let i = 0; i < GRID; i++) for (let j = 0; j < GRID; j++) {
      const x0 = blockMin(i)
      const z0 = blockMin(j)
      for (const [x, z] of [[x0 + 0.6, z0 + 14], [x0 + BLOCK - 0.6, z0 + 30], [x0 + 30, z0 + 0.6], [x0 + 14, z0 + BLOCK - 0.6]]) {
        poles.push(new THREE.Matrix4().makeTranslation(x, 3, z))
        lamps.push(new THREE.Matrix4().makeTranslation(x, 6.1, z))
        pools.push(flat.clone().setPosition(x, 0.16, z))
      }
    }
    this.addInstances(new THREE.CylinderGeometry(0.07, 0.1, 6, 5), new THREE.MeshLambertMaterial({ color: 0x4a5268 }), poles)
    this.addInstances(new THREE.SphereGeometry(0.26, 8, 6), new THREE.MeshBasicMaterial({ color: 0xffd9a0 }), lamps)
    const cv = document.createElement('canvas')
    cv.width = cv.height = 64
    const g = cv.getContext('2d')!
    const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32)
    grad.addColorStop(0, 'rgba(255,200,130,0.55)')
    grad.addColorStop(1, 'rgba(255,200,130,0)')
    g.fillStyle = grad
    g.fillRect(0, 0, 64, 64)
    this.addInstances(new THREE.PlaneGeometry(17, 17), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cv), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }), pools)
  }

  private buildCameras() {
    const poleGeo = new THREE.CylinderGeometry(0.08, 0.1, 5.6, 5)
    const poleMat = new THREE.MeshLambertMaterial({ color: 0x9aa4ba })
    for (const c of this.city.cameras) {
      const pole = new THREE.Mesh(poleGeo, poleMat)
      pole.position.set(c.x, 2.8, c.z)
      const box = new THREE.Mesh(new THREE.BoxGeometry(0.35, 0.3, 0.8), new THREE.MeshLambertMaterial({ color: 0xdfe6f2 }))
      box.position.set(c.x, 5.6, c.z)
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), new THREE.MeshBasicMaterial({ color: ALERT }))
      eye.position.set(c.x, 5.9, c.z)
      this.scene.add(pole, box, eye)
      this.camHeads.set(c.id, eye)
    }
  }

  private beam(color: number, height: number) {
    const g = new THREE.Group()
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.5, 0.5, height, 12, 1, true), new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.28, depthWrite: false, side: THREE.DoubleSide, fog: false }))
    b.position.y = height / 2
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.1, 1.4, 24), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, fog: false }))
    ring.rotation.x = -Math.PI / 2
    ring.position.y = 0.2
    g.add(b, ring)
    g.visible = false
    this.scene.add(g)
    return g
  }

  private buildDoors() {
    for (const h of this.city.hideouts) {
      const m = this.beam(CYAN, 45)
      m.position.set(h.door.x, 0, h.door.z)
      this.doorMarks.set(h.ringId, m)
      // The door itself, set into the wall behind the marker.
      const b = this.city.buildings[h.building]
      const door = new THREE.Group()
      const slab = new THREE.Mesh(new THREE.BoxGeometry(1.7, 2.7, 0.16), new THREE.MeshLambertMaterial({ color: 0x2b3242 }))
      slab.position.y = 1.47
      const light = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.14, 0.24), new THREE.MeshBasicMaterial({ color: CYAN }))
      light.position.y = 2.95
      door.add(slab, light)
      const sideX = Math.abs(h.door.x - b.x) > b.w / 2
      door.position.set(sideX ? b.x + Math.sign(h.door.x - b.x) * (b.w / 2 + 0.05) : h.door.x, 0, sideX ? h.door.z : b.z + Math.sign(h.door.z - b.z) * (b.d / 2 + 0.05))
      door.rotation.y = sideX ? Math.PI / 2 : 0
      this.scene.add(door)
    }
    for (let i = 0; i < 3; i++) this.beams.push(this.beam(ALERT, 60))
  }

  private buildPeople() {
    const r = rng(21)
    const skins = [0x8d5f42, 0xa8764f, 0xc49a74, 0x6f4a33]
    for (const p of this.city.people) {
      const fig = makeFigure(p.color, skins[p.id % skins.length], p.role === 'caller' ? AMBER : null)
      this.scene.add(fig.group)
      let x: number
      let z: number
      let from = 0
      let to = 0
      if (p.role === 'caller') ({ x, z } = this.city.callerSpots[p.start])
      else {
        from = p.start
        to = this.city.links[from][Math.floor(r() * this.city.links[from].length)]
        const a = this.city.waypoints[from]
        const b = this.city.waypoints[to]
        const t = r()
        x = a.x + (b.x - a.x) * t
        z = a.z + (b.z - a.z) * t
      }
      const n: Npc = { p, x, z, from, to, side: (r() - 0.5) * 1.6, phase: r() * 6.28, fig }
      if (p.role === 'caller') {
        n.marker = new THREE.Mesh(new THREE.OctahedronGeometry(0.28), new THREE.MeshBasicMaterial({ color: AMBER, fog: false }))
        n.marker.visible = false
        this.scene.add(n.marker)
      }
      fig.group.position.set(x, 0.12, z)
      fig.group.rotation.y = r() * 6.28
      this.npcs.push(n)
    }
  }

  private buildCars() {
    const r = rng(33)
    const colors = [0xb23a48, 0xd8dde6, 0x2f6690, 0xe0a030, 0x3a3f4b, 0x4c956c]
    for (let i = 0; i < 16; i++) {
      const axis = i % 2 ? 'x' : 'z'
      const dir = r() < 0.5 ? 1 : -1
      const mesh = makeCar(colors[i % colors.length])
      mesh.rotation.y = axis === 'x' ? (dir * Math.PI) / 2 : dir > 0 ? 0 : Math.PI
      this.scene.add(mesh)
      const cruise = 8 + r() * 4
      this.traffic.push({ axis, road: Math.floor(r() * (GRID + 1)), dir, at: (r() - 0.5) * SIZE, cruise, v: cruise, mesh })
    }
    // Cars you can take, parked at kerbs. The first is yours, next to the start.
    const spots: [number, number][] = [[3, 3], [1, 2], [5, 2], [2, 5], [4, 4], [1, 5], [5, 5]]
    spots.forEach(([i, k], n) => {
      const mesh = makeCar(n === 0 ? 0x14b8d4 : 0x6c7a96)
      const c: ParkedCar = { x: roadCenter(i) + ROAD / 2 - 1.3, z: roadCenter(k) + ROAD / 2 + 9, h: 0, v: 0, mesh }
      mesh.position.set(c.x, 0, c.z)
      this.scene.add(mesh)
      this.cars.push(c)
    })
  }

  private buildRain() {
    const r = rng(3)
    const pos = new Float32Array(500 * 6)
    for (let i = 0; i < pos.length; i += 6) {
      pos[i] = pos[i + 3] = (r() - 0.5) * 46
      pos[i + 1] = r() * 24
      pos[i + 4] = pos[i + 1] + 0.55
      pos[i + 2] = pos[i + 5] = (r() - 0.5) * 46
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3))
    this.rain = new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: 0x9db7e0, transparent: true, opacity: 0.28 }))
    this.rain.frustumCulled = false
    this.scene.add(this.rain)
  }

  resize() {
    const w = this.canvas.clientWidth || 1
    const h = this.canvas.clientHeight || 1
    this.renderer.setSize(w, h, false)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  dispose() {
    this.sweep?.kill()
    cancelAnimationFrame(this.raf)
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh
      m.geometry?.dispose()
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : []
      mats.forEach((x) => x.dispose())
    })
    this.renderer.dispose()
  }
}

/* ───────── Helpers ───────── */

function pushOut<T extends { x: number; z: number }>(p: T, o: { x: number; z: number }, rad: number): { x: number; z: number } {
  const dx = p.x - o.x
  const dz = p.z - o.z
  const d = Math.hypot(dx, dz)
  if (d >= rad || d < 0.001) return { x: p.x, z: p.z }
  return { x: o.x + (dx / d) * rad, z: o.z + (dz / d) * rad }
}

function turnTo(a: number, b: number, step: number) {
  const d = Math.atan2(Math.sin(b - a), Math.cos(b - a))
  return a + d * Math.min(1, step)
}

const G = {
  torso: new THREE.CapsuleGeometry(0.25, 0.4, 4, 10).scale(1.12, 1, 0.8),
  head: new THREE.SphereGeometry(0.19, 10, 8),
  hair: new THREE.SphereGeometry(0.205, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.55),
  leg: new THREE.BoxGeometry(0.17, 0.78, 0.2).translate(0, -0.39, 0),
  arm: new THREE.BoxGeometry(0.13, 0.62, 0.14).translate(0, -0.29, 0),
  phone: new THREE.BoxGeometry(0.09, 0.17, 0.03),
}

function makeFigure(cloth: number, skin: number, phone: number | null): Figure {
  const group = new THREE.Group()
  const top = new THREE.MeshLambertMaterial({ color: cloth })
  const trousers = new THREE.MeshLambertMaterial({ color: 0x3a4052 })
  const skinM = new THREE.MeshLambertMaterial({ color: skin })
  const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z = 0, parent: THREE.Object3D = group) => {
    const o = new THREE.Mesh(g, m)
    o.position.set(x, y, z)
    parent.add(o)
    return o
  }
  add(G.torso, top, 0, 1.17)
  add(G.head, skinM, 0, 1.68)
  add(G.hair, new THREE.MeshLambertMaterial({ color: 0x15131a }), 0, 1.7)
  const legL = add(G.leg, trousers, -0.12, 0.8)
  const legR = add(G.leg, trousers, 0.12, 0.8)
  const armL = add(G.arm, top, -0.32, 1.44)
  armL.rotation.z = -0.08
  const armR = add(G.arm, top, 0.32, 1.44)
  if (phone !== null) add(G.phone, new THREE.MeshBasicMaterial({ color: phone }), 0, -0.62, 0.08, armR)
  return { group, legL, legR, armR }
}

function animate(f: Figure, phase: number, amount: number) {
  f.legL.rotation.x = Math.sin(phase) * amount
  f.legR.rotation.x = -Math.sin(phase) * amount
}

function makeCar(color: number) {
  const g = new THREE.Group()
  const add = (w: number, h: number, d: number, x: number, y: number, z: number, m: THREE.Material) => {
    const o = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m)
    o.position.set(x, y, z)
    g.add(o)
  }
  const paint = new THREE.MeshLambertMaterial({ color })
  const glass = new THREE.MeshLambertMaterial({ color: 0x18202e })
  const tyre = new THREE.MeshLambertMaterial({ color: 0x101216 })
  add(1.85, 0.6, 4.1, 0, 0.62, 0, paint)
  add(1.6, 0.55, 2.1, 0, 1.18, -0.25, glass)
  add(1.62, 0.08, 1.9, 0, 1.48, -0.25, paint)
  for (const x of [-0.86, 0.86]) for (const z of [-1.3, 1.3]) add(0.24, 0.62, 0.62, x, 0.31, z, tyre)
  const front = new THREE.MeshBasicMaterial({ color: 0xfff3d0 })
  const back = new THREE.MeshBasicMaterial({ color: 0xff2436 })
  for (const x of [-0.62, 0.62]) {
    add(0.4, 0.18, 0.06, x, 0.68, 2.06, front)
    add(0.4, 0.16, 0.06, x, 0.72, -2.06, back)
  }
  return g
}
