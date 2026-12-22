/*
 * People and cars with a part to play in missions: guards who hunt you, the
 * courier you follow, the runner's car, and passengers. Works out where they
 * go and reports back what the mission rules need to know.
 */
import * as THREE from 'three'
import { currentStep, findsFor, type Sense } from './story'
import { GRID, ROAD, collide, roadCenter, type Vec2 } from './city'
import { driveWheels, makeCar, type CarMesh } from './cars'
import { animate, makeFigure, setDetail, type Figure, type Look } from './figure'
import { CITY, METRO_ROAD, placeAt } from './places'
import type { WorldState } from './rules'

export interface PlayerNow extends Vec2 {
  driving: boolean
  /** Speed in m/s. */
  speed: number
}

/* ───────── Finding the way ───────── */

const nearestPoint = (p: Vec2) => {
  let best = 0
  let bd = 1e9
  CITY.waypoints.forEach((w, i) => {
    const d = (w.x - p.x) ** 2 + (w.z - p.z) ** 2
    if (d < bd) {
      bd = d
      best = i
    }
  })
  return best
}

/** Walks the pavement graph from one point to another. */
export function walkRoute(from: Vec2, to: Vec2): Vec2[] {
  const a = nearestPoint(from)
  const b = nearestPoint(to)
  const prev = new Map<number, number>([[a, -1]])
  const queue = [a]
  while (queue.length && !prev.has(b)) {
    const k = queue.shift()!
    for (const n of CITY.links[k]) if (!prev.has(n)) {
      prev.set(n, k)
      queue.push(n)
    }
  }
  const out: Vec2[] = []
  for (let k = b; k >= 0; k = prev.get(k)!) out.unshift(CITY.waypoints[k])
  out.push(to)
  return out
}

/* ───────── The runner's car ───────── */

/** How far left of the centre line it drives: between the lanes, past the traffic. */
const GAP = 1.1

export class Runner {
  x = 0
  z = 0
  h = 0
  v = 0
  /** Set once the engine is dead. */
  stopped = false
  waiting = true
  private i = 3
  private j = 3
  private dx = 1
  private dz = 0
  private path: Vec2[] = []
  private held = 0
  /** The crossing straight ahead, and whether it will turn there. */
  private ahead: [number, number] = [3, 3]
  private bend = false

  constructor(private pace: number, near: Vec2, private pick: () => number = Math.random) {
    // Start at a crossing a short drive away, not on the metro road.
    let best = 1e9
    for (let i = 1; i < GRID; i++)
      for (let j = 1; j < GRID; j++) {
        if (j === METRO_ROAD) continue
        const d = Math.abs(Math.hypot(roadCenter(i) - near.x, roadCenter(j) - near.z) - 62)
        if (d < best) {
          best = d
          this.i = i
          this.j = j
        }
      }
    this.dx = this.i < GRID / 2 ? 1 : -1
    this.ahead = [this.i, this.j]
    // Wait at the kerb just before the crossing.
    const s = this.lane(this.dx, 0)
    this.x = roadCenter(this.i) - this.dx * (ROAD / 2 + 6) + s.x
    this.z = roadCenter(this.j) + s.z
    this.h = Math.atan2(this.dx, 0)
    this.path = [{ x: roadCenter(this.i) - this.dx * (ROAD / 2) + s.x, z: this.z }]
  }

  private lane(dx: number, dz: number): Vec2 {
    return { x: dz * GAP, z: -dx * GAP }
  }

  /** The crossing it is heading for, named like the signals there. */
  get next() {
    return `${this.ahead[0]}-${this.ahead[1]}`
  }
  /** Metres to that crossing. */
  get toNext() {
    return Math.hypot(roadCenter(this.ahead[0]) - this.x, roadCenter(this.ahead[1]) - this.z)
  }

  private turn(away: Vec2) {
    const options = [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([dx, dz]) => {
      if (dx === -this.dx && dz === -this.dz) return false // no U-turns
      const i = this.i + dx
      const j = this.j + dz
      if (i < 0 || j < 0 || i > GRID || j > GRID) return false
      return !(dx && this.j === METRO_ROAD) // the metro's pillars stand in that road
    })
    // Prefers roads that lead away from you.
    const score = ([dx, dz]: number[]) => Math.hypot(roadCenter(this.i + dx) - away.x, roadCenter(this.j + dz) - away.z) + this.pick() * 46
    const [dx, dz] = options.sort((a, b) => score(b) - score(a))[0]
    const cx = roadCenter(this.i)
    const cz = roadCenter(this.j)
    this.ahead = [this.i, this.j]
    this.bend = dx !== this.dx || dz !== this.dz
    const s0 = this.lane(this.dx, this.dz)
    const s1 = this.lane(dx, dz)
    const a = { x: cx - this.dx * (ROAD / 2) + s0.x, z: cz - this.dz * (ROAD / 2) + s0.z }
    const b = { x: cx + dx * (ROAD / 2) + s1.x, z: cz + dz * (ROAD / 2) + s1.z }
    const m = dx === this.dx && dz === this.dz ? { x: (a.x + b.x) / 2, z: (a.z + b.z) / 2 } : { x: cx + s0.x + s1.x, z: cz + s0.z + s1.z }
    for (let k = 1; k <= 8; k++) {
      const t = k / 8
      const q = (p: 'x' | 'z') => (1 - t) ** 2 * a[p] + 2 * t * (1 - t) * m[p] + t * t * b[p]
      this.path.push({ x: q('x'), z: q('z') })
    }
    this.dx = dx
    this.dz = dz
    this.i += dx
    this.j += dz
    this.path.push({ x: roadCenter(this.i) - dx * (ROAD / 2) + s1.x, z: roadCenter(this.j) - dz * (ROAD / 2) + s1.z })
  }

  step(dt: number, player: Vec2, red: (junction: string) => boolean) {
    let want = this.waiting || this.stopped ? 0 : this.pace
    const d = Math.hypot(player.x - this.x, player.z - this.z)
    if (want && d < 14) want += 2.2
    if (want && d > 110) want *= 0.72 // never so far ahead that the chase is over
    const far = this.toNext
    if (want && red(this.next) && far > ROAD / 2 && far < 34 && this.held < 6) {
      want = far < 13 ? 0 : 6
      if (this.v < 1) this.held += dt
    } else if (!red(this.next)) this.held = 0
    // Slow for the corner itself.
    if (want && this.bend && (far < 15 || (this.path.length > 1 && this.path.length < 10))) want = Math.min(want, 9)
    this.v += Math.max(-16 * dt, Math.min(7 * dt, want - this.v))
    let go = this.v * dt
    while (go > 0) {
      if (this.path.length < 2) this.turn(player)
      const p = this.path[0]
      const l = Math.hypot(p.x - this.x, p.z - this.z)
      if (l > 0.01) {
        const aim = Math.atan2(p.x - this.x, p.z - this.z)
        this.h += Math.atan2(Math.sin(aim - this.h), Math.cos(aim - this.h)) * Math.min(1, dt * 9)
      }
      if (l <= go) {
        this.x = p.x
        this.z = p.z
        this.path.shift()
        go -= l
      } else {
        this.x += ((p.x - this.x) / l) * go
        this.z += ((p.z - this.z) / l) * go
        go = 0
      }
    }
  }
}

/* ───────── People ───────── */

const base: Look = { variant: 1, female: false, hairStyle: 'short', beard: true, glasses: false, outfit: 'jacket', skin: 0xa87250, hair: 0x14100e, top: 0x15171c, trousers: 0x1b1e25, shoe: 0x101114, accent: 0x5a1c26, height: 1.05 }
const GUARDS: Look[] = [base, { ...base, variant: 2, beard: false, skin: 0xb27a55, accent: 0x33363e, height: 1.08 }, { ...base, variant: 4, hairStyle: 'side', skin: 0x9a6545, height: 1.02 }]
const COURIER: Look = { ...base, variant: 0, beard: false, outfit: 'hoodie', top: 0xc65f1c, trousers: 0x2b3140, shoe: 0xd8dce4, accent: 0xf0c27a, height: 0.99 }
const RAO: Look = { ...base, variant: 2, female: true, hairStyle: 'bun', beard: false, glasses: true, outfit: 'saree', skin: 0xb27a55, hair: 0xb9b4ae, top: 0x7a2f52, trousers: 0x5e2440, accent: 0xd9a441, height: 0.92 }

export interface Guard extends Vec2 {
  id: number
  fig: Figure
  mode: 'post' | 'hunt' | 'lured'
  /** Earpiece jammed until this time. */
  jammed: number
  seen: Vec2
  lost: number
  path: Vec2[]
  home: Vec2
  plan: number
  yaw: number
}

interface Walker extends Vec2 {
  fig: Figure
  path: Vec2[]
  going: boolean
  arrived: boolean
  /** Counts down to the next look over the shoulder, then through it. */
  look: number
  looking: boolean
  yaw: number
}

const turnTo = (a: number, b: number, k: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * Math.min(1, k)
const dist = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z)

export class Cast {
  guards: Guard[] = []
  courier: Walker | null = null
  runner: Runner | null = null
  runnerCar: CarMesh
  passenger: (Vec2 & { inCar: boolean }) | null = null
  finds: (Vec2 & { id: string })[] = []
  private figs: { guards: Figure[]; courier: Figure; rao: Figure }
  private findMesh: THREE.InstancedMesh
  private findGlow: THREE.InstancedMesh
  private touch = 0
  private key = ''

  constructor(scene: THREE.Scene, private clear: (ax: number, az: number, bx: number, bz: number) => boolean, private ground: (x: number, z: number) => number) {
    // Everyone is built up front, so nobody causes a hitch when they turn up.
    const make = (l: Look, pack = false) => {
      const f = makeFigure(l, { screen: 0xffc46b, pack })
      f.group.visible = false
      f.phone.visible = false
      scene.add(f.group)
      return f
    }
    this.figs = { guards: GUARDS.map((g) => make(g)), courier: make(COURIER, true), rao: make(RAO) }
    this.runnerCar = makeCar(0x14161c, 'sedan')
    this.runnerCar.group.visible = false
    scene.add(this.runnerCar.group)
    this.findMesh = new THREE.InstancedMesh(new THREE.BoxGeometry(0.42, 0.16, 0.3), new THREE.MeshStandardMaterial({ color: 0x2a3038, roughness: 0.4, metalness: 0.5 }), 10)
    this.findGlow = new THREE.InstancedMesh(new THREE.BoxGeometry(0.36, 0.05, 0.31), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 3, 3.6) }), 10)
    for (const m of [this.findMesh, this.findGlow]) {
      m.count = 0
      m.frustumCulled = false
      scene.add(m)
    }
  }

  /** People and cars that other things should not walk or drive through. */
  get solidRunner() {
    return this.runner && this.runnerCar.group.visible ? this.runner : null
  }

  /** Sets the stage whenever the mission moves to another step, or starts one again. */
  private stage(w: WorldState, p: PlayerNow) {
    const c = currentStep(w)
    const key = c ? `${w.night}/${w.story!.mission}/${w.story!.step}/${w.story!.tries}` : 'none'
    if (key === this.key) return
    this.key = key
    this.touch = 0
    const step = c?.step
    // Guards.
    this.guards.forEach((g) => (g.fig.group.visible = false))
    this.guards = []
    if (step?.guards) {
      const hunting = step.do === 'escape'
      const centre = step.do === 'breach' ? placeAt(`door:${step.ring}`) : p
      const lo = hunting ? 26 : 9
      const spots = CITY.waypoints.filter((q) => dist(q, centre) > lo && dist(q, p) > 24).sort((a, b) => dist(a, centre) - dist(b, centre))
      for (let i = 0; i < step.guards; i++) {
        const s = spots[i * 2 + (i % 2)] ?? CITY.waypoints[0]
        this.guards.push({ id: i, fig: this.figs.guards[i], x: s.x, z: s.z, mode: hunting ? 'hunt' : 'post', jammed: 0, seen: { x: p.x, z: p.z }, lost: 0, path: [], home: s, plan: 0, yaw: i * 2 })
      }
    }
    // The person to follow.
    if (this.courier) this.courier.fig.group.visible = false
    this.courier = null
    if (step?.do === 'tail') {
      // He sets off from the corner, but always from well ahead of you.
      const from = { ...placeAt(step.from!) }
      const path = walkRoute(from, placeAt(step.at!))
      while (path.length > 1 && dist(from, p) < 28) {
        const l = dist(from, path[0])
        if (l < 2) path.shift()
        else {
          from.x += ((path[0].x - from.x) / l) * 2
          from.z += ((path[0].z - from.z) / l) * 2
        }
      }
      this.courier = { fig: this.figs.courier, ...from, path, going: false, arrived: false, look: 7, looking: false, yaw: 0 }
    }
    // The car to chase. It stays where it stopped until the next chase.
    if (step?.do === 'chase') {
      const pace = { rookie: 12.5, detective: 14.5, cybercop: 16.5 }[w.difficulty]
      this.runner = new Runner(pace, p)
    }
    if (step?.do === 'collect' && step.at === 'runner') {
      // Picked up from a save: the car is parked close by.
      if (!this.runner) this.runner = new Runner(0, p)
      this.runner.stopped = true
    }
    // The passenger.
    this.figs.rao.group.visible = false
    this.passenger = step?.do === 'lift' ? { ...placeAt(step.at!), inCar: false } : step?.do === 'drop' ? { x: 0, z: 0, inCar: true } : null
    if (this.passenger && !this.passenger.inCar) {
      this.figs.rao.group.visible = true
      this.figs.rao.group.position.set(this.passenger.x, 0.12, this.passenger.z)
    }
    this.finds = findsFor(w)
  }

  step(dt: number, t: number, w: WorldState, p: PlayerNow, eye: Vec2): Sense & { caught: boolean } {
    this.stage(w, p)
    const c = currentStep(w)
    const sense = { dist: null as number | null, watched: false, arrived: false, hunted: false, caught: false }
    const dark = (q: Vec2) => Object.entries(w.tripped).some(([id, until]) => until > t && this.nearBox(id, q))

    /* Guards */
    const speed = { rookie: 6.1, detective: 6.8, cybercop: 7.5 }[w.difficulty]
    let grabbing = false
    for (const g of this.guards) {
      const d = dist(g, p)
      const jammed = g.jammed > t
      const sees = !jammed && d < (dark(p) ? 9 : g.mode === 'hunt' ? 38 : 24) && this.clear(g.x, g.z, p.x, p.z) && (d < 8 || g.mode === 'hunt' || Math.sin(g.yaw) * (p.x - g.x) + Math.cos(g.yaw) * (p.z - g.z) > d * 0.25)
      if (sees) {
        g.mode = 'hunt'
        g.seen = { x: p.x, z: p.z }
        g.lost = 0
      } else if (g.mode === 'hunt') {
        g.lost += dt
        if (g.lost > 6 || jammed) {
          g.mode = 'post'
          g.path = []
        }
      }
      let pace = 0
      let goal: Vec2 | null = null
      if (!jammed) {
        if (g.mode === 'hunt') {
          pace = speed
          g.plan -= dt
          if (sees) {
            goal = p
            g.path = []
          } else {
            if (g.plan <= 0 || !g.path.length) {
              g.plan = 1.2
              g.path = this.clear(g.x, g.z, g.seen.x, g.seen.z) ? [g.seen] : walkRoute(g, g.seen)
            }
            goal = g.path[0]
          }
        } else {
          pace = g.mode === 'lured' ? 3.4 : 1.4
          if (!g.path.length) {
            if (g.mode === 'lured') g.mode = 'post'
            // Paces the corners near the door.
            const near = CITY.waypoints.filter((q) => dist(q, g.home) < 34 && dist(q, g) > 4)
            const to = near[Math.floor(Math.abs(Math.sin(t * 7 + g.id * 3)) * near.length) % Math.max(1, near.length)] ?? g.home
            g.path = walkRoute(g, to)
          }
          goal = g.path[0]
        }
      }
      let moved = 0
      if (goal) {
        const l = dist(g, goal)
        if (l < 0.7 && goal !== p) g.path.shift()
        else if (l > 1.05 || goal !== p) {
          const k = Math.min(l, pace * dt) / Math.max(l, 0.01)
          const free = collide(CITY, { x: g.x + (goal.x - g.x) * k, z: g.z + (goal.z - g.z) * k }, 0.4)
          moved = Math.hypot(free.x - g.x, free.z - g.z) / Math.max(dt, 0.001)
          g.x = free.x
          g.z = free.z
        }
        g.yaw = turnTo(g.yaw, Math.atan2(goal.x - g.x, goal.z - g.z), dt * 7)
      }
      if (g.mode === 'hunt') sense.hunted = true
      if (d < 1.35 && !p.driving && !jammed) grabbing = true
      this.pose(g.fig, g, Math.min(pace, moved), jammed, t, dt, p, eye)
    }
    this.touch = grabbing ? this.touch + dt : 0
    sense.caught = this.touch > 0.45

    /* Courier */
    const k = this.courier
    if (k) {
      const d = dist(k, p)
      if (!k.going && d < 36) k.going = true
      let pace = 0
      if (k.going && !k.arrived) {
        k.look -= dt
        if (k.look < 0) k.look = 7.5 + 3 * Math.abs(Math.sin(t))
        k.looking = k.look < 1.7
        if (k.looking) k.yaw = turnTo(k.yaw, Math.atan2(p.x - k.x, p.z - k.z), dt * 8)
        else {
          pace = 2.9
          const goal = k.path[0]
          const l = dist(k, goal)
          if (l < 0.5) {
            k.path.shift()
            if (!k.path.length) k.arrived = true
          } else {
            k.x += ((goal.x - k.x) / l) * pace * dt
            k.z += ((goal.z - k.z) / l) * pace * dt
            k.yaw = turnTo(k.yaw, Math.atan2(goal.x - k.x, goal.z - k.z), dt * 7)
          }
        }
      }
      sense.dist = k.going ? d : null
      sense.watched = k.looking && this.clear(k.x, k.z, p.x, p.z)
      sense.arrived = k.arrived
      this.pose(k.fig, k, pace, !k.going, t, dt, p, eye)
    }

    /* Runner */
    const r = this.runner
    if (r) {
      if (r.waiting && p.driving && c?.step.do === 'chase') r.waiting = false
      const before = r.v
      r.step(dt, p, (j) => (w.signals[j] ?? 0) > t)
      if (c?.step.do === 'chase' && !r.waiting) sense.dist = dist(r, p)
      const g = this.runnerCar.group
      g.visible = c?.step.do === 'chase' || (c?.step.do === 'collect' && c.step.at === 'runner') || (g.visible && dist(r, p) < 90)
      g.position.set(r.x, 0, r.z)
      g.rotation.y = r.h
      driveWheels(this.runnerCar, r.v * dt, 0, r.v < before - 0.01 || r.v < 0.3)
    }

    /* Passenger */
    if (this.passenger && !this.passenger.inCar) {
      const q = this.passenger
      this.pose(this.figs.rao, { ...q, yaw: Math.atan2(p.x - q.x, p.z - q.z) }, 0, false, t, dt, p, eye)
    }

    /* Things to pick up */
    const left = this.finds.filter((f) => !w.story?.done.includes(f.id))
    const m = new THREE.Matrix4()
    left.forEach((f, i) => {
      m.makeRotationY(t * 1.3 + i).setPosition(f.x, 0.62 + Math.sin(t * 2.4 + i) * 0.08, f.z)
      this.findMesh.setMatrixAt(i, m)
      this.findGlow.setMatrixAt(i, m)
    })
    this.findMesh.count = this.findGlow.count = left.length
    this.findMesh.instanceMatrix.needsUpdate = this.findGlow.instanceMatrix.needsUpdate = true
    return sense
  }

  private nearBox(id: string, q: Vec2) {
    const b = this.boxes[id]
    return !!b && dist(b, q) < DARK_RADIUS
  }
  /** Filled in by the engine: where each power box stands. */
  boxes: Record<string, Vec2> = {}

  private pose(f: Figure, at: Vec2 & { yaw: number }, speed: number, onCall: boolean, t: number, dt: number, p: Vec2, eye: Vec2) {
    const far = dist(at, p)
    f.group.visible = far < 140
    setDetail(f, dist(at, eye) < 24)
    f.phone.visible = onCall
    animate(f, speed, onCall, t, dt)
    f.group.position.set(at.x, this.ground(at.x, at.z), at.z)
    f.group.rotation.y = at.yaw
  }

  /** Noise somewhere: guards who are not chasing you go to look. */
  lure(at: Vec2) {
    for (const g of this.guards) if (dist(g, at) < 45 && g.mode !== 'hunt') {
      g.mode = 'lured'
      g.path = walkRoute(g, at)
    }
  }
  jam(id: number, until: number) {
    const g = this.guards.find((q) => q.id === id)
    if (!g) return
    g.jammed = until
    g.mode = 'post'
    g.path = []
  }
  /** Everyone back to their places, for example after you were caught. */
  reset() {
    this.key = ''
  }
}

/** How far a tripped power box darkens the street. */
export const DARK_RADIUS = 36
