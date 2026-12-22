/*
 * The 3D open city: rendering, player and car movement, crowd, traffic,
 * aiming, and the minimap. Game rules live in rules.ts; this class feeds
 * them time and player actions, then draws the result.
 */
import gsap from 'gsap'
import * as THREE from 'three'
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js'
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js'
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js'
import type { Sfx } from '../audio/sound'
import { NIGHTS } from '../data/nights'
import { RINGS } from '../data/rings'
import { Cast, DARK_RADIUS } from './cast'
import { BLOCK, GRID, HALF, ROAD, SIZE, blockMin, collide, rng, roadCenter, type City, type Person, type Vec2 } from './city'
import { driveWheels, makeCar, type CarKind, type CarMesh } from './cars'
import { animate, lookOf, makeFigure, PLAYER_LOOK, setDetail, type Figure } from './figure'
import { canvasTexture, mergeColoured, smooth } from './geo'
import { MOODS, type Mood } from './moods'
import { CITY, METRO_Z, PLACES, STATION, placeAt } from './places'
import { BOARD_Y, buildProps, type Props } from './props'
import { FOG, buildScenery, type Post, type Scenery } from './scenery'
import { CITY_DIFF, breachHideout, hackCaller, hackCamera, perksOf, resolveVictim, tickWorld, type WorldState } from './rules'
import { COST, canAfford, caught, currentStep, ram, storyEvent, storyTick, streetHack, timeLeft, type StreetHack } from './story'

export type TargetKind = 'victim' | 'caller' | 'citizen' | 'camera' | 'hideout' | 'atm' | 'poster' | 'board' | 'power' | 'signal' | 'stall' | 'dog' | 'guard' | 'alarm' | 'runner' | 'actor'

export interface Target {
  kind: TargetKind
  key: string
  personId?: number
  victimId?: number
  camId?: string
  ringId?: string
  /** For street hacks: what it is called in the rules. */
  hack?: StreetHack
  hackId?: string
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
  /** Close-up picture of this person, once taken. */
  face?: string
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
  face?: string
}

/** Where the current objective is on screen. */
export interface GoalHud {
  /** 0 to 1 across and down the screen, clamped to the edges. */
  sx: number
  sy: number
  /** Off screen: point an arrow this way (degrees clockwise from up). */
  arrow: number | null
  dist: number
}

export interface Hud {
  goal: GoalHud | null
  /** Seconds left on the current step, if it has a limit. */
  timeLeft: number | null
  /** What the person being followed is doing. */
  tail: { dist: number; looking: boolean } | null
  /** Guards know where you are. */
  hunted: boolean
  world: WorldState
  target: Target | null
  victims: VictimHud[]
  driving: boolean
  nearCar: boolean
  kmh: number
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
  car: CarMesh
  beam: THREE.Object3D
}

interface ParkedCar {
  x: number
  z: number
  h: number
  v: number
  car: CarMesh
}

export type Quality = 'auto' | 'high' | 'low'

/** A real light that hops between the street lamps nearest the player. */
interface LampSlot {
  light: THREE.SpotLight | THREE.PointLight
  lamp: number
  k: number
}

const CYAN = 0x36e2ff
const ALERT = 0xff2e4d
const AMBER = 0xffb547
const LANE = 3.4
/** Traffic drives on past the edge of town before it loops round. */
const OUT = HALF + 95
const UP = new THREE.Vector3(0, 1, 0)

export class CityGame {
  readonly city: City
  world: WorldState
  paused = true
  readonly names: Record<number, string>

  private renderer: THREE.WebGLRenderer
  private scene = new THREE.Scene()
  private camera = new THREE.PerspectiveCamera(58, 1, 0.1, 460)
  private composer: EffectComposer | null = null
  private level = 3
  private slow = 0
  private auto = true
  private scenery: Scenery
  private posts: Post[] = []
  private slots: LampSlot[] = []
  private headlight = new THREE.SpotLight(0xfff0d0, 0, 46, 0.52, 0.7, 1.3)
  private shadows: THREE.InstancedMesh | null = null
  private studio = new THREE.Scene()
  private studioCam = new THREE.PerspectiveCamera(24, 1, 0.05, 10)
  private faces = new Map<number, string>()
  private wanted: number[] = []
  private envMap: THREE.Texture | null = null
  private disposed = false
  private sorted = { x: 1e9, z: 0 }
  private camDist = 3.3
  private camAt = -9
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

  private keys = new Set<string>()
  private stick = { x: 0, y: 0 }
  private npcs: Npc[] = []
  private traffic: Traffic[] = []
  private cars: ParkedCar[] = []
  private driving: ParkedCar | null = null
  private camHeads = new Map<string, THREE.Mesh>()
  private doorMarks = new Map<string, THREE.Object3D>()
  private beams: THREE.Object3D[] = []
  private rain: THREE.LineSegments<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null
  private target: Target | null = null
  private props: Props
  private cast: Cast
  private mood: Mood
  private sky = { hemi: new THREE.HemisphereLight(), moon: new THREE.DirectionalLight() }
  private goalMark: THREE.Object3D
  private goal: (Vec2 & { y: number }) | null = null
  private flashAt = 4
  private rammed = -9
  private police: { x: number; z: number; h: number; id: string; car: CarMesh; blue: THREE.Mesh; red: THREE.Mesh }[] = []
  /** Cars that stand in the way this frame, besides moving traffic. */
  private solids: { x: number; z: number; h: number }[] = []
  private sellers: { fig: Figure; x: number; z: number }[] = []
  private umbrellas: THREE.InstancedMesh | null = null
  private carried: Npc[] = []
  private alarms = new Map<ParkedCar, number>()
  private seen = { hunted: false, tail: null as Hud['tail'] }
  private play: (s: Sfx) => void
  private flashes = false

  constructor(
    private canvas: HTMLCanvasElement,
    world: WorldState,
    private onHud: (h: Hud) => void,
    opts: { reducedMotion?: boolean; quality?: Quality; onReady?: () => void; onSound?: (s: Sfx) => void; resume?: { x: number; z: number } } = {},
  ) {
    this.play = opts.onSound ?? (() => {})
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' })
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping
    this.renderer.toneMappingExposure = 1.25
    this.renderer.shadowMap.enabled = true
    this.renderer.shadowMap.type = THREE.PCFShadowMap
    this.city = CITY
    this.names = Object.fromEntries(this.city.people.map((p) => [p.id, p.name]))
    this.world = world
    const story = world.mode === 'story'
    const start = story ? placeAt(`corner:${NIGHTS[world.night].start}`) : { x: this.px, z: this.pz }
    this.px = opts.resume?.x ?? start.x
    this.pz = opts.resume?.z ?? start.z
    this.mood = MOODS[story ? NIGHTS[world.night].mood : 'night']
    this.scene.background = new THREE.Color(FOG)
    this.scene.fog = new THREE.FogExp2(FOG, 0.0058)
    this.scenery = buildScenery(this.scene, this.city)
    this.camera.layers.enable(1)
    this.posts = this.scenery.posts
    this.buildLights()
    this.buildCameras()
    this.buildDoors()
    this.buildPeople()
    this.buildCars()
    this.props = buildProps(this.scene, this.city, PLACES)
    this.posts.push(...this.props.posts)
    this.cast = new Cast(this.scene, (ax, az, bx, bz) => !this.wallBetween(ax, az, bx, bz), (x, z) => this.groundAt(x, z))
    this.cast.boxes = Object.fromEntries(PLACES.boxes.map((b) => [b.id, b]))
    this.goalMark = this.beam(AMBER, 34)
    this.buildSellers()
    this.scenery.setMood(this.mood)
    if (this.mood.rain) this.buildUmbrellas()
    if (!opts.reducedMotion && this.mood.rain) this.buildRain()
    this.flashes = !opts.reducedMotion && this.mood.lightning
    this.syncPolice()

    this.player = makeFigure(PLAYER_LOOK, { screen: CYAN, pack: true })
    this.player.near[1].name = 'player-head'
    this.scene.add(this.player.group)
    this.player.group.position.set(this.px, 0.12, this.pz)
    this.player.group.rotation.y = this.facing
    this.setQuality(opts.quality ?? 'auto')
    this.moveLights(10)
    // Opening shot: from the skyline down to Arjun's face, then round behind him.
    if (!opts.reducedMotion && !opts.resume) this.sweep = gsap.fromTo(this.fly, { k: 1 }, { k: 0, duration: 7.5, ease: 'none', paused: true })
    else this.fly.k = 0
    this.placeCamera()
    this.loop = this.loop.bind(this)
    void this.warmUp(opts.onReady)
  }

  /** Compiles every shader off the main thread before the first frame, so the opening does not stutter. */
  private async warmUp(onReady?: () => void) {
    this.renderer.setRenderTarget(this.composer?.renderTarget1 ?? null)
    const job = this.renderer.compileAsync(this.scene, this.camera)
    this.renderer.setRenderTarget(null)
    await Promise.race([job, new Promise((r) => setTimeout(r, 12000))])
    if (this.disposed) return
    this.portrait(this.npcs[0].p.id)
    this.dress(0)
    this.draw()
    this.clock = performance.now()
    this.raf = requestAnimationFrame(this.loop)
    onReady?.()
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
    this.pitch = Math.max(this.driving ? -0.25 : -0.8, Math.min(0.85, this.pitch + dy * 0.0022))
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
      // If a wall is in the way there, use the other door.
      const side = (k: number) => ({ x: c.x + Math.cos(c.h) * 1.9 * k, z: c.z - Math.sin(c.h) * 1.9 * k })
      const free = [side(1), side(-1)].find((q) => !this.solidAt(q.x, 1, q.z, 0.4)) ?? side(1)
      const out = collide(this.city, free, 0.4)
      this.px = out.x
      this.pz = out.z
      this.facing = c.h
      this.player.group.visible = true
      driveWheels(c.car, 0, 0, false)
      return
    }
    const c = this.nearestCar()
    if (!c) return
    this.driving = c
    this.player.group.visible = false
    this.yaw = c.h + Math.PI
    this.pitch = Math.max(-0.1, this.pitch)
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
    if (t.kind === 'victim' && t.victimId !== undefined) {
      this.world = resolveVictim(w, t.victimId, ok, t.title)
      if (ok) this.world = storyEvent(this.world, 'cut', String(t.victimId))
    } else if (t.kind === 'caller' && t.personId !== undefined && t.ringId) {
      this.world = hackCaller(w, t.personId, t.ringId, ok)
      if (ok) this.world = storyEvent(this.world, 'clone', String(t.personId), t.ringId)
    } else if (t.kind === 'hideout' && t.ringId) {
      this.world = breachHideout(w, t.ringId, ok)
      if (ok) this.world = storyEvent(this.world, 'breach', t.ringId, t.ringId)
      this.syncPolice()
    }
    this.pushHud()
  }

  /** Everything that happens at once, without a circuit to solve. Returns false if there was not enough battery. */
  use(t: Target): boolean {
    if (t.kind === 'camera') {
      this.tapCamera(t)
      return true
    }
    if (t.kind === 'runner') {
      this.world = storyEvent(this.world, 'collect', 'runner')
      this.play('pickup')
      this.pushHud()
      return true
    }
    if (!t.hack || !t.hackId) return false
    if (!canAfford(this.world, t.hack)) return false
    const before = this.world
    this.world = streetHack(before, t.hack, t.hackId)
    if (this.world === before) return false
    this.play(({ skimmer: 'pickup', poster: 'peel', board: 'glitch', warn: 'clue', dog: 'bark', chai: 'success', signal: 'clue', alarm: 'alarm', power: 'powerdown', jam: 'buzz', sim: 'pickup' } as const)[t.hack])
    if (t.hack === 'jam') this.cast.jam(Number(t.hackId), this.world.t + 7)
    if (t.hack === 'alarm') {
      const c = this.cars[Number(t.hackId)]
      this.alarms.set(c, this.time + 7)
      this.cast.lure(c)
    }
    if (t.hack === 'power') this.cast.lure(PLACES.boxes.find((b) => b.id === t.hackId)!)
    this.pushHud()
    return true
  }

  /** Cameras are instant: no puzzle. */
  tapCamera(t: Target) {
    const cam = this.city.cameras.find((c) => c.id === t.camId)
    if (!cam) return
    const R = CITY_DIFF[this.world.difficulty].camRadius * perksOf(this.world).cameras
    const seen = this.npcs.filter((n) => n.p.role === 'caller' && !this.world.busted.includes(n.p.ringId!) && Math.hypot(n.x - cam.x, n.z - cam.z) < R).map((n) => n.p.id)
    this.world = storyEvent(hackCamera(this.world, cam.id, seen), 'camera', cam.id)
    this.pushHud()
  }

  /* ───────── Loop ───────── */

  private loop(now: number) {
    this.raf = requestAnimationFrame(this.loop)
    const gap = Math.max(0, (now - this.clock) / 1000)
    const dt = Math.min(0.06, gap)
    this.clock = now
    if (this.fly.k > 0) {
      if (this.paused) this.sweep?.pause()
      else {
        this.sweep?.resume()
        this.time += dt
        this.moveCrowd(dt)
        this.moveTraffic(dt)
        animate(this.player, 0, false, this.time, dt)
        this.placeCamera()
        this.dress(dt)
      }
    } else if (!this.paused) this.step(dt)
    if (this.auto && !this.paused) this.watchSpeed(gap)
    const want = this.wanted.pop()
    if (want !== undefined) this.portrait(want)
    this.draw()
  }

  /** Draws one frame at the current quality. */
  draw() {
    if (this.composer) this.composer.render()
    else this.renderer.render(this.scene, this.camera)
  }

  /** Lowers the quality on slow machines, and raises it again if there is room. */
  private watchSpeed(gap: number) {
    if (gap > 0.13) return // a hidden or throttled tab, not a slow computer
    this.slow = gap > 0.027 ? this.slow + gap : Math.max(0, this.slow - gap * 2)
    if (this.slow > 2.5 && this.level > 0) {
      this.setLevel(this.level - 1)
      this.auto = this.level > 0
    }
  }

  /** 4 and 3: everything. 2: the same in fewer pixels. 1: no reflections. 0: plain drawing for weak graphics chips. */
  setLevel(level: number) {
    this.level = level
    this.slow = 0
    this.renderer.shadowMap.enabled = level > 0
    this.slots.forEach((q, i) => (q.light.castShadow = i === 0 && level > 0))
    this.scenery.setReflection(level >= 2)
    this.composer?.dispose()
    this.composer = null
    if (level > 0) {
      const c = new EffectComposer(this.renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 2 }))
      c.addPass(new RenderPass(this.scene, this.camera))
      // Glow is soft anyway, so it is worked out at half size.
      const bloom = new UnrealBloomPass(new THREE.Vector2(256, 256), 0.34, 0.55, 1)
      const size = bloom.setSize.bind(bloom)
      bloom.setSize = (w, h) => size(w / 2, h / 2)
      c.addPass(bloom)
      c.addPass(new OutputPass())
      this.composer = c
    }
    this.resize()
  }
  setQuality(q: Quality) {
    this.auto = q === 'auto'
    this.setLevel(q === 'low' ? 0 : q === 'high' ? 4 : window.matchMedia('(pointer: coarse)').matches ? 1 : 3)
  }
  get quality() {
    return this.level
  }

  step(dt: number) {
    this.time += dt
    this.solids = [...this.cars, ...this.police]
    if (this.cast.solidRunner) this.solids.push(this.cast.solidRunner)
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
    this.playMission(dt)
    this.placeCamera()
    this.updateMarkers(dt)
    this.dress(dt)
    this.target = this.findTarget()
    if (this.time - this.hudAt > 0.08 || this.world.over) {
      this.hudAt = this.time
      this.pushHud()
    }
  }

  /** Mission characters, places to reach and things to pick up. */
  private playMission(dt: number) {
    const me = { x: this.px, z: this.pz, driving: !!this.driving, speed: this.driving ? Math.abs(this.driving.v) : 0 }
    const sense = this.cast.step(dt, this.world.t, this.world, me, this.camera.position)
    const c = this.cast.courier
    this.seen = { hunted: sense.hunted, tail: c?.going ? { dist: Math.hypot(c.x - this.px, c.z - this.pz), looking: c.looking } : null }
    if (this.world.over) return
    if (sense.caught) {
      this.world = caught(this.world)
      this.play('fail')
      // You come round on a corner well away from them.
      const guards = this.cast.guards
      const safe = this.city.waypoints
        .filter((q) => guards.every((g) => Math.hypot(g.x - q.x, g.z - q.z) > 55))
        .sort((a, b) => Math.hypot(a.x - this.px, a.z - this.pz) - Math.hypot(b.x - this.px, b.z - this.pz))[0]
      if (safe) {
        this.px = safe.x
        this.pz = safe.z
      }
      return
    }
    this.world = storyTick(this.world, dt, sense)
    // Loose SIM cards and dumped boxes: walk or drive over them.
    const reach = this.driving ? 3 : 1.7
    for (const q of PLACES.sims) if (!this.world.sims.includes(q.id) && Math.hypot(q.x - this.px, q.z - this.pz) < reach) {
      this.world = streetHack(this.world, 'sim', q.id)
      this.play('pickup')
    }
    for (const q of this.cast.finds) if (!this.world.story?.done.includes(q.id) && Math.hypot(q.x - this.px, q.z - this.pz) < reach) {
      this.world = storyEvent(this.world, 'collect', q.id)
      this.play('pickup')
    }
    const step = currentStep(this.world)?.step
    if (step?.at && (step.do === 'goto' || step.do === 'lift' || step.do === 'drop')) {
      const p = placeAt(step.at)
      const d = Math.hypot(p.x - this.px, p.z - this.pz)
      const here = step.do === 'goto' ? d < (me.driving ? 11 : 4.5) : me.driving && me.speed < 3 && d < (step.do === 'lift' ? 8.5 : 14)
      if (here) {
        this.world = storyEvent(this.world, step.do, step.at)
        this.play('clue')
      }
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
      const speed = (this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || Math.hypot(this.stick.x, this.stick.y) > 0.9 ? 9.5 * perksOf(this.world).run : 5) * Math.min(1, len)
      const s = Math.sin(this.yaw)
      const c = Math.cos(this.yaw)
      const mx = (-s * y + c * x) / len
      const mz = (-c * y - s * x) / len
      let next = { x: this.px + mx * speed * dt, z: this.pz + mz * speed * dt }
      for (const o of this.solids) next = pushOutOfCar(next, o.x, o.z, o.h, 0.35)
      for (const t of this.traffic) {
        const q = this.trafficPos(t)
        next = pushOutOfCar(next, q.x, q.z, heading(t), 0.35)
      }
      for (const o of this.posts) next = pushOut(next, o, o.r + 0.28)
      next = collide(this.city, next, 0.45) // walls last, so nothing can shove you through one
      const went = Math.hypot(next.x - this.px, next.z - this.pz) / Math.max(dt, 0.001)
      this.px = next.x
      this.pz = next.z
      this.facing = turnTo(this.facing, Math.atan2(mx, mz), dt * 12)
      animate(this.player, Math.min(speed, went), false, this.time, dt)
    } else animate(this.player, 0, false, this.time, dt)
    this.player.group.position.set(this.px, this.groundAt(this.px, this.pz), this.pz)
    this.player.group.rotation.y = this.facing
  }

  /** Pavement is a kerb higher than the road. */
  private groundAt(x: number, z: number) {
    const inBlock = (v: number) => {
      const a = v + HALF - ROAD
      const k = ((a % (BLOCK + ROAD)) + BLOCK + ROAD) % (BLOCK + ROAD)
      return a < 0 || a > SIZE - ROAD ? -1 : Math.min(k, BLOCK - k)
    }
    const d = Math.min(inBlock(x), inBlock(z))
    return 0.12 * smooth(-0.22, 0.02, d)
  }

  private drive(c: ParkedCar, dt: number) {
    const { x, y } = this.axis()
    const steer = x + (this.keys.has('ArrowRight') ? 1 : 0) - (this.keys.has('ArrowLeft') ? 1 : 0)
    if (y > 0) c.v += (c.v < 0 ? 30 : 13) * y * dt
    else if (y < 0) c.v += (c.v > 0 ? 34 : 9) * y * dt
    else c.v -= Math.sign(c.v) * Math.min(Math.abs(c.v), 7 * dt)
    const braking = this.keys.has('Space') || (y < 0 && c.v > 0.5)
    if (this.keys.has('Space')) c.v -= Math.sign(c.v) * Math.min(Math.abs(c.v), 40 * dt)
    c.v = Math.max(-8, Math.min(26, c.v))
    const grip = Math.min(1, Math.abs(c.v) / 6) * (1 - Math.abs(c.v) / 60)
    c.h -= Math.max(-1, Math.min(1, steer)) * 2.1 * grip * Math.sign(c.v || 1) * dt
    const want = { x: c.x + Math.sin(c.h) * c.v * dt, z: c.z + Math.cos(c.h) * c.v * dt }
    let next: { x: number; z: number } = want
    for (const o of [...this.solids.filter((q) => q !== c), ...this.traffic.map((t) => this.trafficPos(t))]) next = pushOut(next, o, 2.7)
    const prey = this.cast.solidRunner
    if (prey && !prey.stopped && Math.hypot(prey.x - want.x, prey.z - want.z) < 2.75 && Math.abs(c.v) > 4 && this.time - this.rammed > 1.1) {
      this.rammed = this.time
      this.world = ram(this.world)
      prey.v *= 0.55
      c.v *= 0.7
      this.play('crash')
    }
    for (const o of this.posts) next = pushOut(next, o, o.r + 1)
    next = collide(this.city, next, 1.35)
    if (Math.hypot(next.x - want.x, next.z - want.z) > 0.02) c.v *= Math.max(0, 1 - 6 * dt)
    c.x = this.px = next.x
    c.z = this.pz = next.z
    const m = c.car.group
    m.position.set(c.x, this.groundAt(c.x, c.z), c.z)
    m.rotation.set(0, c.h, 0)
    // The body leans in corners and dips under braking.
    m.rotateZ(Math.max(-1, Math.min(1, steer)) * grip * Math.min(1, Math.abs(c.v) / 18) * 0.035)
    m.rotateX(braking && c.v > 2 ? 0.018 : y > 0 && c.v < 18 ? -0.012 : 0)
    driveWheels(c.car, c.v * dt, -Math.max(-1, Math.min(1, steer)) * 0.45, braking)
    // The camera settles behind the car unless the player is looking around.
    if (Math.abs(c.v) > 2 && this.time - this.lookedAt > 1.2) this.yaw = turnTo(this.yaw, c.h + Math.PI, dt * 2.6)
  }

  private moveCrowd(dt: number) {
    const w = this.world
    const { waypoints, links } = this.city
    const cam = this.camera.position
    for (const n of this.npcs) {
      const gone = n.p.role === 'caller' && w.busted.includes(n.p.ringId!)
      const d = Math.hypot(n.x - this.px, n.z - this.pz)
      const eye = Math.hypot(n.x - cam.x, n.z - cam.z)
      n.fig.group.visible = !gone && d < 130 && (eye > 0.7 || cam.y > 2.2)
      setDetail(n.fig, eye < 24)
      const onCall = n.p.role === 'caller' || w.victims.some((v) => v.personId === n.p.id)
      n.fig.phone.visible = onCall
      let speed = 0
      // Someone who gets a call in the middle of the road walks to the kerb first.
      if (onCall && !(n.p.role === 'citizen' && this.groundAt(n.x, n.z) < 0.11)) {
        n.fig.group.rotation.y += Math.sin(this.time * 0.6 + n.phase) * 0.15 * dt
      } else {
        const b = waypoints[n.to]
        const dx = b.x + n.side - n.x
        const dz = b.z + n.side * 0.7 - n.z
        const left = Math.hypot(dx, dz)
        if (left < 0.6) {
          const opts = links[n.to].filter((k) => k !== n.from)
          n.phase = (n.phase * 7.13 + 1.7) % 6.28
          const next = opts[Math.floor((n.phase / 6.28) * opts.length)]
          n.from = n.to
          n.to = next
        }
        speed = n.p.speed
        n.x += (dx / Math.max(0.01, left)) * speed * dt
        n.z += (dz / Math.max(0.01, left)) * speed * dt
        n.fig.group.rotation.y = turnTo(n.fig.group.rotation.y, Math.atan2(dx, dz), dt * 6)
        // People step out of the way of the player and the player's car.
        let free = pushOut(n, { x: this.px, z: this.pz }, this.driving ? 2.4 : 0.7)
        for (const o of this.solids) free = pushOutOfCar(free, o.x, o.z, o.h, 0.35)
        for (const t of this.traffic) {
          const q = this.trafficPos(t)
          free = pushOutOfCar(free, q.x, q.z, heading(t), 0.3)
        }
        free = collide(this.city, free, 0.35)
        n.x = free.x
        n.z = free.z
      }
      if (n.fig.group.visible && (d < 60 || this.time % 0.1 < dt)) animate(n.fig, speed, onCall, this.time + n.phase, d < 60 ? dt : Math.max(dt, 0.1))
      n.fig.group.position.set(n.x, this.groundAt(n.x, n.z), n.z)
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
        // Two cars side by side need 1.9 m: one parked at the kerb is clear of the lane.
        if (a > 0 && a < 14 && across(o) < 2.1) gap = Math.min(gap, a)
      }
      // Somebody pressed against its side does not hold a car up, only somebody in front of it.
      const beside = (o: { x: number; z: number }) => along(o) < 2.4 && across(o) > 1.15
      const me = { x: this.px, z: this.pz }
      if (this.driving || !beside(me)) check(me)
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
      for (const c of this.solids) check(c)
      // Stop for people on the crossing.
      for (const n of this.npcs) {
        const a = along(n)
        if (a > 0 && a < 12 && across(n) < 1.9 && n.fig.group.visible && !beside(n)) gap = Math.min(gap, a + 1.5)
      }
      // Give way to the runner, and stop where the signals have been turned red.
      const runner = this.cast.solidRunner
      if (runner && runner.v > 1 && Math.hypot(runner.x - p.x, runner.z - p.z) < 17) gap = Math.min(gap, 6)
      for (const [id, until] of Object.entries(this.world.signals)) {
        if (until < this.world.t) continue
        const [i, j] = id.split('-').map(Number)
        const a = along({ x: roadCenter(i), z: roadCenter(j) })
        if (a > 8 && a < 24 && across({ x: roadCenter(i), z: roadCenter(j) }) < 5) gap = Math.min(gap, a - 6)
      }
      const want = gap < 7 ? 0 : gap < 14 ? t.cruise * 0.45 : t.cruise
      const before = t.v
      t.v = Math.max(0, t.v + Math.max(-26 * dt, Math.min(5 * dt, want - t.v)))
      t.at += t.v * t.dir * dt
      if (t.at > OUT) t.at = -OUT
      if (t.at < -OUT) t.at = OUT
      const q = this.trafficPos(t)
      t.car.group.position.set(q.x, 0, q.z)
      t.car.group.visible = Math.hypot(q.x - this.px, q.z - this.pz) < 190
      driveWheels(t.car, t.v * dt, 0, t.v < before - 0.01 || t.v < 0.3)
    }
  }

  /* ───────── Camera and aiming ───────── */

  private zoom(fov: number) {
    if (Math.abs(this.camera.fov - fov) < 0.01) return
    this.camera.fov = fov
    this.camera.updateProjectionMatrix()
  }

  private placeCamera() {
    const drive = !!this.driving
    const cp = Math.cos(this.pitch)
    const f = { x: -Math.sin(this.yaw) * cp, y: -Math.sin(this.pitch), z: -Math.cos(this.yaw) * cp }
    // Slide the over-the-shoulder point back in when it would sit inside a wall.
    let shoulder = drive ? 0 : 0.55
    while (shoulder > 0 && this.solidAt(this.px + Math.cos(this.yaw) * shoulder, 1.6, this.pz - Math.sin(this.yaw) * shoulder, 0.25)) shoulder -= 0.1
    shoulder = Math.max(0, shoulder)
    const tx = this.px + Math.cos(this.yaw) * shoulder
    const tz = this.pz - Math.sin(this.yaw) * shoulder
    const ty = drive ? 1.95 : 1.72
    // Pull the camera in when a building is in the way.
    // Looking up at signs, it also comes in close, so it never dips into the ground.
    const max = drive ? 7.6 : f.y > 0.2 ? Math.min(3.3, (ty - 0.62) / f.y) : 3.3
    let dist = max
    for (let d = 0.3; d <= max; d += 0.2) {
      if (this.solidAt(tx - f.x * d, ty - f.y * d, tz - f.z * d, 0.25)) {
        dist = Math.max(0.3, d - 0.25)
        break
      }
    }
    // Poles and trunks get the same treatment, but eased, because they flick past.
    let want = dist
    for (const o of this.posts) {
      if (o.low) continue
      const dx = o.x - tx
      const dz = o.z - tz
      const back = -(dx * f.x + dz * f.z) / cp
      const off = Math.abs(dx * Math.cos(this.yaw) - dz * Math.sin(this.yaw))
      if (back > 0.5 && back < dist * cp + 0.3 && off < o.r + 0.22) want = Math.min(want, Math.max(0.4, back / cp - o.r - 0.3))
    }
    const gone = this.time - this.camAt
    this.camAt = this.time
    this.camDist = gone > 0.3 || gone < 0 ? want : this.camDist + (want - this.camDist) * Math.min(1, gone * 9)
    dist = Math.min(dist, this.camDist)
    this.camera.position.set(tx - f.x * dist, Math.max(0.5, ty - f.y * dist), tz - f.z * dist)
    this.player.group.visible = !drive && (dist > 0.9 || this.fly.k > 0)
    if (this.fly.k > 0) {
      const t = 1 - this.fly.k
      const face = { x: Math.sin(this.facing), z: Math.cos(this.facing) }
      const end = this.camera.position.clone()
      const seen = new THREE.Vector3(end.x + f.x * 10, end.y + f.y * 10, end.z + f.z * 10)
      const eyes = new THREE.Vector3(this.px, 1.76, this.pz)
      // Slow drift past the face.
      const orbit = (a: number, r: number, y: number) => new THREE.Vector3(this.px + face.x * r, y, this.pz + face.z * r).sub(eyes).applyAxisAngle(UP, a).add(eyes)
      const cut = 0.45
      if (t < cut) {
        const k = 1 - smooth(0, cut, t)
        const a = k * 1.7 + 0.5
        this.zoom(58 - 22 * smooth(0.25, cut, t))
        const near = orbit(0.55, 1.05, 1.8)
        this.camera.position.set(near.x + Math.sin(a) * 125 * k * k, near.y + 95 * k * k, near.z + Math.cos(a) * 115 * k * k)
        this.camera.lookAt(eyes)
      } else {
        const q = (t - cut) / (1 - cut)
        const go = smooth(0.38, 1, q)
        this.zoom(36 + 22 * go)
        const r = 1.05 + go * (Math.hypot(end.x - this.px, end.z - this.pz) - 1.05)
        const turn = Math.atan2(end.x - this.px, end.z - this.pz) - this.facing
        const full = Math.atan2(Math.sin(turn), Math.cos(turn))
        const p = orbit(0.55 - q * 0.25 + go * (Math.abs(full) - 0.3), r, 1.8 + go * (end.y - 1.8))
        this.camera.position.copy(p).lerp(end, smooth(0.8, 1, go))
        this.camera.lookAt(eyes.lerp(seen, smooth(0.45, 1, go)))
      }
      this.camera.updateMatrixWorld()
      return
    }
    this.zoom(58)
    this.camera.lookAt(this.camera.position.x + f.x, this.camera.position.y + f.y, this.camera.position.z + f.z)
    this.camera.updateMatrixWorld()
  }

  private solidAt(x: number, y: number, z: number, pad: number) {
    return this.city.buildings.some((b) => y < b.h && Math.abs(x - b.x) < b.w / 2 + pad && Math.abs(z - b.z) < b.d / 2 + pad)
  }

  private blocked(x: number, z: number) {
    return this.wallBetween(this.px, this.pz, x, z)
  }
  private wallBetween(ax: number, az: number, bx: number, bz: number) {
    const dx = bx - ax
    const dz = bz - az
    const n = Math.ceil(Math.hypot(dx, dz) / 1.5)
    for (let i = 1; i < n; i++) if (this.solidAt(ax + (dx * i) / n, 1.5, az + (dz * i) / n, 0)) return true
    return false
  }

  private findTarget(): Target | null {
    const w = this.world
    const reach = perksOf(w).reach
    const step = currentStep(w)?.step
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
        consider(n.x, 1.6, n.z, 32 * reach, 0.2, 0.2, (dist) => ({ ...base, kind: 'victim', key: `v${v.id}`, victimId: v.id, ringId: v.ringId, fact: RINGS.find((r) => r.id === v.ringId)!.pitch, status: `Being scammed right now · ₹${v.amount.toLocaleString('en-IN')} at risk`, tone: 'alert', action: 'Cut the call', dist }))
      } else if (p.role === 'caller') {
        const known = w.hackedCallers.includes(p.id)
        const ring = RINGS.find((r) => r.id === p.ringId)!
        consider(n.x, 1.6, n.z, 26 * reach, 0.14, known ? 0 : 0.08, (dist) => ({
          ...base,
          kind: 'caller',
          key: `p${p.id}`,
          ringId: p.ringId!,
          status: known ? `Phone cloned · works for ${ring.name}` : 'Encrypted call in progress · suspicious',
          tone: known ? 'safe' : 'amber',
          action: known ? null : 'Clone phone',
          dist,
        }))
      } else {
        const told = w.warned.includes(p.id)
        consider(n.x, 1.6, n.z, 20 * reach, 0.09, 0, (dist) => ({ ...base, kind: 'citizen', key: `p${p.id}`, status: told ? 'Warned. Nobody will fool them tonight' : 'Has not heard about tonight’s scams', tone: told ? 'safe' : 'plain', action: told ? null : 'Send a warning', hack: 'warn', hackId: String(p.id), dist }))
      }
    }
    for (const c of this.city.cameras) {
      const done = w.hackedCams.includes(c.id)
      consider(c.x, 5.6, c.z, 34 * reach, 0.13, done ? 0 : 0.05, (dist) => ({ kind: 'camera', key: c.id, camId: c.id, title: 'Street camera', sub: 'City network', fact: 'Shows scam callers standing nearby on your map', status: done ? 'Already on your feed' : 'Unlocked port found', tone: done ? 'safe' : 'cyan', action: done ? null : 'Hack camera', dist }))
    }
    for (const h of this.city.hideouts) {
      if (!w.revealedHideouts.includes(h.ringId) || w.busted.includes(h.ringId)) continue
      const ring = RINGS.find((r) => r.id === h.ringId)!
      consider(h.door.x, 1.6, h.door.z, 9, 0.7, 0.3, (dist) => ({ kind: 'hideout', key: `h${ring.id}`, ringId: ring.id, title: ring.name, sub: `Hideout · ${ring.codename}`, fact: ring.profile[0], status: 'Server room behind this door', tone: 'cyan', action: 'Breach server', dist }))
    }

    // Street things. Each says what it is, what F does and what it costs.
    const bars = (k: StreetHack) => (COST[k] ? ` · ${COST[k]} bar${COST[k] > 1 ? 's' : ''}` : '')
    const street = (kind: TargetKind, hack: StreetHack, q: { id: string; x: number; z: number }, y: number, range: number, cone: number, done: boolean, text: { title: string; sub: string; fact: string; ready: string; done: string; action: string }) => {
      const flat = !canAfford(w, hack)
      consider(q.x, y, q.z, range, cone, done ? -0.05 : 0.06, (dist) => ({
        kind, key: `${kind}${q.id}`, hack, hackId: q.id, title: text.title, sub: text.sub, fact: text.fact, dist,
        status: done ? text.done : flat ? 'Phone battery too low. Wait, or stop for chai' : text.ready,
        tone: done ? 'safe' : flat ? 'amber' : 'cyan',
        action: done || flat ? null : text.action + bars(hack),
      }))
    }
    if (!this.driving) {
      for (const q of PLACES.atms) street('atm', 'skimmer', q, 1.2, 5, 0.5, w.skimmers.includes(q.id), { title: 'Cash machine', sub: 'Kaveri National Bank', fact: 'The card slot is loose, and sticks out more than it should', ready: 'Card skimmer fitted', done: 'Clean. Safe to use', action: 'Pull the skimmer off' })
      for (const q of PLACES.posters) street('poster', 'poster', q, 1.5, 4.5, 0.5, w.posters.includes(q.id), { title: 'Shop QR code', sub: 'PayNow accepted here', fact: 'A second sticker has been glued over the real code', ready: 'Pays a stranger, not the shop', done: 'The shop’s own code', action: 'Peel the sticker off' })
      for (const q of PLACES.stalls) street('stall', 'chai', q, 1.4, 4.5, 0.5, w.battery > perksOf(w).battery - 0.2, { title: 'Tea stall', sub: 'Chai ₹10, free charging', fact: 'The best filter gossip in the city', ready: 'Charges your phone while you drink', done: 'Your phone is full', action: 'Stop for chai' })
      for (const q of PLACES.dogs) street('dog', 'dog', q, 0.5, 3.6, 0.6, w.dogs.includes(q.id), { title: 'Street dog', sub: 'Everybody’s and nobody’s', fact: 'Has never fallen for a phone call', ready: 'Tail is going', done: 'Friend for life', action: 'Pet' })
      this.cars.forEach((c, i) => {
        if (Math.hypot(c.x - this.px, c.z - this.pz) > 6) street('alarm', 'alarm', { id: String(i), x: c.x, z: c.z }, 0.9, 38 * reach, 0.07, (this.alarms.get(c) ?? 0) > this.time, { title: 'Parked car', sub: 'Remote lock', fact: 'An alarm pulls guards away from where they stand', ready: 'Alarm can be set off from here', done: 'Alarm sounding', action: 'Set off the alarm' })
      })
    }
    for (const q of PLACES.boards) street('board', 'board', { id: q.id, x: q.x + Math.sin(q.ry) * 0.5, z: q.z + Math.cos(q.ry) * 0.5 }, BOARD_Y, 52 * reach, 0.16, w.boards.includes(q.id), { title: 'Billboard', sub: 'Digital, online', fact: 'Forty thousand people pass it every day', ready: 'Screen can be taken over', done: 'Showing your warning', action: 'Show a scam warning' })
    for (const q of PLACES.boxes) street('power', 'power', q, 1, 18 * reach, 0.13, (w.tripped[q.id] ?? 0) > w.t, { title: 'Street power box', sub: 'Feeds this block', fact: 'In the dark, guards lose sight of you', ready: 'Breaker can be tripped', done: 'Tripped. Back on in a moment', action: 'Cut the power' })
    for (const q of this.scenery.signals) street('signal', 'signal', q, 5.1, (this.driving ? 70 : 42) * reach, this.driving ? 0.2 : 0.09, (w.signals[q.id] ?? 0) > w.t, { title: 'Traffic signal', sub: 'City network', fact: 'Every car at this crossing has to stop', ready: 'Controller unlocked', done: 'Held on red', action: 'Turn it red' })
    for (const g of this.cast.guards) {
      const out = g.jammed > w.t
      const flat = !canAfford(w, 'jam')
      consider(g.x, 1.6, g.z, 34 * reach, 0.13, out ? 0 : 0.16, (dist) => ({ kind: 'guard', key: `g${g.id}`, hack: 'jam', hackId: String(g.id), title: 'Ring guard', sub: g.mode === 'hunt' ? 'Coming for you' : g.mode === 'lured' ? 'Checking a noise' : 'Watching the street', fact: 'Takes orders through an earpiece', status: out ? 'Earpiece screaming' : flat ? 'Phone battery too low' : 'Earpiece can be jammed', tone: out ? 'safe' : 'alert', action: out || flat ? null : `Jam the earpiece${bars('jam')}`, dist }))
    }
    const c = this.cast.courier
    if (c) consider(c.x, 1.6, c.z, 60, 0.12, 0.1, (dist) => ({ kind: 'actor', key: 'courier', title: 'The courier', sub: c.going ? 'On the move' : 'Waiting for a call', fact: 'Looks back every few seconds', status: c.looking ? 'Looking back. Keep still' : 'Has not noticed you', tone: c.looking ? 'alert' : 'amber', action: null, dist }))
    const rao = this.cast.passenger
    if (rao && !rao.inCar) consider(rao.x, 1.5, rao.z, 30, 0.2, 0.1, (dist) => ({ kind: 'actor', key: 'rao', title: 'Mrs Rao', sub: '67 · Retired teacher', fact: 'Six hours on a video call with a fake inspector', status: 'Stop beside her in a car', tone: 'cyan', action: null, dist }))
    const prey = this.cast.solidRunner
    if (prey) consider(prey.x, 1, prey.z, prey.stopped ? 6 : 60, prey.stopped ? 0.9 : 0.12, prey.stopped ? 0.3 : 0, (dist) => ({ kind: 'runner', key: 'runner', title: 'Runner’s car', sub: prey.stopped ? 'Engine dead' : prey.waiting ? 'Engine running' : `${Math.round(prey.v * 3.6)} km/h`, fact: prey.stopped ? 'The driver is long gone' : 'Stay close and your phone jams the engine', status: prey.stopped ? 'Back door open' : 'Stolen data on board', tone: prey.stopped ? 'cyan' : 'alert', action: prey.stopped && step?.do === 'collect' && step.at === 'runner' && !this.driving ? 'Search the car' : null, dist }))

    if (!best) return null
    const b = best as { build: () => Omit<Target, 'sx' | 'sy'>; at: THREE.Vector3 }
    const s = b.at.clone().project(this.camera)
    const t = b.build()
    return { ...t, sx: (s.x + 1) / 2, sy: (1 - s.y) / 2, face: this.faceOf(t.personId) }
  }

  /** The nearest thing that moves the current objective on. */
  private findGoal(): (Vec2 & { y: number }) | null {
    const w = this.world
    const near = (list: (Vec2 & { y?: number })[]) => {
      let best: (Vec2 & { y: number }) | null = null
      let bd = 1e9
      for (const q of list) {
        const d = Math.hypot(q.x - this.px, q.z - this.pz)
        if (d < bd) {
          bd = d
          best = { x: q.x, z: q.z, y: q.y ?? 2.4 }
        }
      }
      return best
    }
    const people = (ok: (n: Npc) => boolean) => near(this.npcs.filter(ok))
    const calls = () => people((n) => w.victims.some((v) => v.personId === n.p.id))
    const door = (id: string) => ({ ...this.city.hideouts.find((h) => h.ringId === id)!.door, y: 3 })
    const step = currentStep(w)?.step
    if (step)
      switch (step.do) {
        case 'cut':
          return calls()
        case 'camera':
          return near(this.city.cameras.filter((c) => !w.hackedCams.includes(c.id)).map((c) => ({ ...c, y: 6 })))
        case 'clone':
          return people((n) => n.p.ringId === step.ring && !w.hackedCallers.includes(n.p.id))
        case 'breach':
          return door(step.ring!)
        case 'skimmer':
          return near(PLACES.atms.filter((q) => !w.skimmers.includes(q.id)))
        case 'poster':
          return near(PLACES.posters.filter((q) => !w.posters.includes(q.id)))
        case 'board':
          return near(PLACES.boards.filter((q) => !w.boards.includes(q.id)).map((q) => ({ ...q, y: BOARD_Y })))
        case 'power':
          return near(PLACES.boxes.filter((q) => !w.story!.done.includes(q.id)))
        case 'signal':
          return near(this.scenery.signals.filter((q) => !w.story!.done.includes(q.id)).map((q) => ({ ...q, y: 5.4 })))
        case 'collect':
          return step.at === 'runner' ? (this.cast.runner ? { x: this.cast.runner.x, z: this.cast.runner.z, y: 2 } : null) : near(this.cast.finds.filter((q) => !w.story!.done.includes(q.id)).map((q) => ({ ...q, y: 1.4 })))
        case 'tail':
          return this.cast.courier ? { x: this.cast.courier.x, z: this.cast.courier.z, y: 2.3 } : null
        case 'chase':
          return this.cast.runner ? { x: this.cast.runner.x, z: this.cast.runner.z, y: 2.2 } : null
        case 'escape':
          return null
        default:
          return { ...placeAt(step.at!), y: 2.4 }
      }
    const open = w.revealedHideouts.filter((id) => !w.busted.includes(id)).map(door)
    return calls() ?? near(open) ?? people((n) => n.p.role === 'caller' && w.exposedCallers.includes(n.p.id) && !w.hackedCallers.includes(n.p.id) && !w.busted.includes(n.p.ringId!)) ?? near(this.city.cameras.filter((c) => !w.hackedCams.includes(c.id)).map((c) => ({ ...c, y: 6 })))
  }

  private goalHud(): GoalHud | null {
    const g = (this.goal = this.findGoal())
    if (!g) return null
    const p = new THREE.Vector3(g.x, g.y, g.z).project(this.camera)
    const behind = p.z > 1
    let x = behind ? -p.x : p.x
    let y = behind ? -Math.abs(p.y) - 0.4 : p.y
    const off = behind || Math.abs(x) > 0.9 || Math.abs(y) > 0.84
    const arrow = off ? (Math.atan2(x, y) * 180) / Math.PI : null
    if (off) {
      const k = Math.max(Math.abs(x) / 0.9, Math.abs(y) / 0.84)
      x /= k
      y /= k
    }
    return { sx: (x + 1) / 2, sy: (1 - y) / 2, arrow, dist: Math.hypot(g.x - this.px, g.z - this.pz) }
  }

  pushHud() {
    const w = this.world
    const total = CITY_DIFF[w.difficulty].victimTime * perksOf(w).patience
    this.onHud({
      goal: this.goalHud(),
      timeLeft: timeLeft(w),
      tail: this.seen.tail,
      hunted: this.seen.hunted,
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
        return { id: v.id, face: this.faceOf(n.p.id), name: n.p.name, amount: v.amount, left: Math.max(0, v.expires - w.t), total, dist: Math.hypot(dx, dz), bearing: (Math.atan2(dx * c - dz * s, -(dx * s + dz * c)) * 180) / Math.PI }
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
    // A lighter beam stands over places and things you are sent to.
    const kind = currentStep(w)?.step.do
    const g = this.goal
    this.goalMark.visible = !!g && !!kind && ['goto', 'lift', 'drop', 'collect', 'skimmer', 'poster', 'power'].includes(kind) && Math.hypot(g.x - this.px, g.z - this.pz) > 7
    if (g) {
      this.goalMark.position.set(g.x, 0, g.z)
      this.goalMark.scale.set(pulse, 1, pulse)
    }
    for (const [id, head] of this.camHeads) (head.material as THREE.MeshBasicMaterial).color.setHex(w.hackedCams.includes(id) ? 0x3dffa8 : Math.sin(this.time * 6) > 0 ? ALERT : 0x551018).multiplyScalar(3)
    if (this.rain) {
      this.rain.position.set(this.camera.position.x, 0, this.camera.position.z)
      this.rain.material.uniforms.uTime.value = this.time
      this.rain.material.uniforms.uAt.value.copy(this.rain.position)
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
    // The metro runs over the streets.
    ctx.fillStyle = 'rgba(150,98,190,0.55)'
    ctx.fillRect(-HALF * k, (METRO_Z - 3) * k, SIZE * k, 6 * k)
    ctx.fillStyle = '#c79be6'
    ctx.fillRect((STATION.x - 28) * k, (METRO_Z - 5.5) * k, 56 * k, 11 * k)
    const m = full ? 2.2 : 1 // bigger markers on the full map
    // The way there, along the streets.
    if (this.goal) {
      const cross = (v: number) => roadCenter(Math.max(0, Math.min(GRID, Math.round((v + HALF - ROAD / 2) / (BLOCK + ROAD)))))
      const g = this.goal
      const pts = [[this.px, this.pz]]
      if (Math.hypot(g.x - this.px, g.z - this.pz) > 40) {
        const a = { x: cross(this.px), z: cross(this.pz) }
        const b = { x: cross(g.x), z: cross(g.z) }
        // Start along the road you are nearest to.
        const onX = Math.abs(this.pz - a.z) < Math.abs(this.px - a.x)
        pts.push(onX ? [this.px, a.z] : [a.x, this.pz], onX ? [b.x, a.z] : [a.x, b.z], [b.x, b.z], Math.abs(g.x - b.x) < Math.abs(g.z - b.z) ? [b.x, g.z] : [g.x, b.z])
      }
      pts.push([g.x, g.z])
      ctx.strokeStyle = 'rgba(255,181,71,0.8)'
      ctx.lineWidth = 3.4 * m
      ctx.lineJoin = ctx.lineCap = 'round'
      ctx.beginPath()
      pts.forEach(([x, z], i) => (i ? ctx.lineTo(x * k, z * k) : ctx.moveTo(x * k, z * k)))
      ctx.stroke()
    }
    const dot = (x: number, z: number, r: number, color: string) => {
      ctx.fillStyle = color
      ctx.beginPath()
      ctx.arc(x * k, z * k, r * m, 0, Math.PI * 2)
      ctx.fill()
    }
    for (const c of this.city.cameras) dot(c.x, c.z, 2.5, w.hackedCams.includes(c.id) ? '#3dffa8' : '#7b8aa8')
    // Small squares: things in the street you have not dealt with yet.
    const square = (list: Vec2[], color: string) => {
      ctx.fillStyle = color
      for (const q of list) ctx.fillRect((q.x * k) - 2.6 * m, (q.z * k) - 2.6 * m, 5.2 * m, 5.2 * m)
    }
    square(PLACES.atms.filter((q) => !w.skimmers.includes(q.id)), '#5aa2ff')
    square(PLACES.posters.filter((q) => !w.posters.includes(q.id)), '#ff8fa0')
    square(PLACES.boards.filter((q) => !w.boards.includes(q.id)), '#c08bff')
    square(PLACES.boxes, '#ffe14d')
    square(PLACES.stalls, '#d98b4a')
    for (const c of this.cars) dot(c.x, c.z, 3, '#ffffff')
    for (const g of this.cast.guards) dot(g.x, g.z, 4, g.mode === 'hunt' ? '#ff2e4d' : '#ff8a5c')
    for (const f of this.cast.finds) if (!w.story?.done.includes(f.id)) dot(f.x, f.z, 3.6, '#36e2ff')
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
    if (this.goal) {
      const e = edge(this.goal.x, this.goal.z)
      ctx.strokeStyle = '#ffb547'
      ctx.lineWidth = 2.2 * m
      ctx.beginPath()
      ctx.arc(e.x * k, e.z * k, (7 + Math.sin(this.time * 4) * 1.2) * m, 0, 7)
      ctx.stroke()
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

  private buildLights() {
    const m = this.mood
    this.sky.hemi = new THREE.HemisphereLight(m.sky, m.ground, m.ambient)
    this.sky.moon = new THREE.DirectionalLight(m.moonColor, m.moon)
    this.sky.moon.position.set(42, 62, 30)
    this.scene.add(this.sky.hemi, this.sky.moon)
    // One lamp near the player casts real shadows; the next few only light.
    for (let i = 0; i < 4; i++) {
      const light = i === 0 ? new THREE.SpotLight(0xffc489, 0, 24, 1.15, 0.75, 1.6) : new THREE.PointLight(0xffc489, 0, 20, 1.7)
      if (light instanceof THREE.SpotLight) {
        light.castShadow = true
        light.shadow.mapSize.set(1024, 1024)
        light.shadow.camera.near = 0.5
        light.shadow.camera.far = 24
        light.shadow.bias = -0.0006
        light.shadow.normalBias = 0.02
        light.shadow.radius = 3
        this.scene.add(light.target)
      }
      this.scene.add(light)
      this.slots.push({ light, lamp: -1, k: 0 })
    }
    this.scene.add(this.headlight, this.headlight.target)

    // A small glowing street for shiny things to reflect.
    const env = new THREE.Scene()
    env.background = new THREE.Color(0x0c1120)
    const glow = (color: number, k: number, x: number, y: number, z: number, w: number, h: number, d: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(k) }))
      m.position.set(x, y, z)
      env.add(m)
    }
    glow(0x20232c, 1, 0, -6, 0, 60, 1, 60)
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * 6.283
      glow(0x1a1d28, 1, Math.sin(a) * 18, 3, Math.cos(a) * 18, 7, 18, 7)
      glow([0xffc78a, 0xffd9a8, 0x9cc8ff][i % 3], 2.2, Math.sin(a) * 13.8, 1 + (i % 4) * 2, Math.cos(a) * 13.8, 1.2, 1.4, 1.2)
      if (i % 2) glow(0xffc489, 9, Math.sin(a + 0.3) * 9, 6, Math.cos(a + 0.3) * 9, 0.9, 0.3, 0.9)
    }
    glow(0x3a4a78, 1.2, 0, 24, 0, 40, 1, 40)
    const pm = new THREE.PMREMGenerator(this.renderer)
    this.envMap = pm.fromScene(env, 0.03).texture
    pm.dispose()
    this.scene.environment = this.envMap
    this.scene.environmentIntensity = this.mood.env

    this.studio.background = new THREE.Color(0x1a2130)
    this.studio.environment = this.envMap
    this.studio.environmentIntensity = 0.9
    const key = new THREE.DirectionalLight(0xffe2c4, 2.6)
    key.position.set(-1.4, 2.6, 2.4)
    const rim = new THREE.DirectionalLight(0x55ccff, 2.2)
    rim.position.set(2, 2, -2)
    this.studio.add(key, rim, new THREE.HemisphereLight(0xaebcdc, 0x55453c, 1))
  }

  /** Per-frame dressing that is not game logic: lights, sky, contact shadows. */
  private dress(dt: number) {
    const u = this.scenery.uniforms
    u.time.value = this.time
    const cam = this.camera.position
    this.scenery.sky.position.copy(cam)
    if (Math.hypot(cam.x - this.sorted.x, cam.z - this.sorted.z) > 6) {
      this.sorted = { x: cam.x, z: cam.z }
      this.scenery.sortFor(cam.x, cam.z)
    }
    this.props.update(this.time, this.world)
    const t = this.world.t
    this.scenery.setSignals(new Set(Object.entries(this.world.signals).filter(([, until]) => until > t).map(([id]) => id)))
    const dark = PLACES.boxes.filter((b) => (this.world.tripped[b.id] ?? 0) > t).slice(-3)
    this.scenery.setDark(dark.map((b) => ({ x: b.x, z: b.z, r: DARK_RADIUS })))
    this.moveLights(dt, dark)
    // Lightning: two quick flashes, then the thunder.
    let flash = 0
    if (this.flashes) {
      const since = this.time - this.flashAt
      if (since > 0) {
        flash = Math.max(0, 1 - since * 7) + 0.8 * Math.max(0, 1 - Math.abs(since - 0.22) * 9)
        if (since > 0.7) {
          this.flashAt = this.time + 6 + ((this.time * 7.3) % 9)
          this.play('thunder')
        }
      }
    }
    u.flash.value = flash
    this.sky.hemi.intensity = this.mood.ambient + flash * 2.2
    // Blue and red lights on the police cars, and hazard lights on a car whose alarm is going.
    for (const q of this.police) {
      q.car.group.visible = Math.hypot(q.x - this.px, q.z - this.pz) < 120
      const on = (this.time * 2.6) % 1 < 0.5
      ;(q.blue.material as THREE.MeshBasicMaterial).color.setRGB(0.3, 0.8, 6).multiplyScalar(on ? 1 : 0.08)
      ;(q.red.material as THREE.MeshBasicMaterial).color.setRGB(6, 0.3, 0.4).multiplyScalar(on ? 0.08 : 1)
    }
    for (const [car, until] of this.alarms) {
      const going = until > this.time
      car.car.brake.visible = going && (this.time * 3) % 1 < 0.5
      if (!going) this.alarms.delete(car)
    }
    for (const q of this.sellers) {
      const d = Math.hypot(q.x - cam.x, q.z - cam.z)
      q.fig.group.visible = d < 70
      if (d > 70) continue
      setDetail(q.fig, d < 24)
      animate(q.fig, 0, false, this.time + q.x, dt)
      // Hands on the counter.
      for (const [arm, fore] of [[7, 8], [9, 10]]) {
        q.fig.bones[arm].rotation.x = -0.55 + Math.sin(this.time * 1.3 + arm) * 0.05
        q.fig.bones[fore].rotation.x = -0.8
      }
    }
    this.holdUmbrellas()
    const h = this.driving
    this.headlight.intensity = h ? 60 : 0
    if (h) {
      const s = Math.sin(h.h)
      const c = Math.cos(h.h)
      this.headlight.position.set(h.x + s * 2.2, 0.85, h.z + c * 2.2)
      this.headlight.target.position.set(h.x + s * 14, 0.1, h.z + c * 14)
    }
    const m = this.shadows
    if (!m) return
    const M = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    let i = 0
    const put = (x: number, y: number, z: number, ry: number, w: number, l: number) => m.setMatrixAt(i++, M.compose(new THREE.Vector3(x, y + 0.016, z), q.setFromAxisAngle(UP, ry), new THREE.Vector3(w, 1, l)))
    if (this.player.group.visible) put(this.px, this.player.group.position.y, this.pz, 0, 0.95, 0.95)
    for (const n of this.npcs) if (n.fig.group.visible) put(n.x, n.fig.group.position.y, n.z, 0, 0.95, 0.95)
    for (const c of this.cars) put(c.x, c.car.group.position.y, c.z, c.h, 2.7, 5.4)
    for (const q of this.police) if (q.car.group.visible) put(q.x, 0, q.z, q.h, 2.7, 5.4)
    for (const g of this.cast.guards) put(g.x, g.fig.group.position.y, g.z, 0, 0.95, 0.95)
    for (const q of this.sellers) if (q.fig.group.visible) put(q.x, 0.12, q.z, 0, 0.95, 0.95)
    const k = this.cast.courier
    if (k) put(k.x, k.fig.group.position.y, k.z, 0, 0.95, 0.95)
    if (this.cast.solidRunner) put(this.cast.solidRunner.x, 0, this.cast.solidRunner.z, this.cast.solidRunner.h, 2.7, 5.4)
    for (const t of this.traffic) if (t.car.group.visible) put(t.car.group.position.x, 0, t.car.group.position.z, heading(t), 2.6, 5.2)
    m.count = i
    m.instanceMatrix.needsUpdate = true
  }

  private moveLights(dt: number, dark: Vec2[] = []) {
    const L = this.scenery.lamps
    const near = L.map((l, i) => [dark.some((q) => Math.hypot(q.x - l.x, q.z - l.z) < DARK_RADIUS) ? 999 : Math.hypot(l.x - this.px, l.z - this.pz), i])
      .filter((a) => a[0] < 46)
      .sort((a, b) => a[0] - b[0])
      .slice(0, this.slots.length)
      .map((a) => a[1])
    // The opening close-up borrows two of the lights as a film-style key and rim on the face.
    const film = this.fly.k > 0 && this.fly.k < 0.999
    const fade = film ? smooth(0, 0.35, this.fly.k) : 0
    ;[2, 3].forEach((i) => {
      if (!film) return
      const s = this.slots[i]
      const a = this.facing + (i === 2 ? 1.0 : -2.3)
      s.lamp = -1
      s.k = 0
      s.light.position.set(this.px + Math.sin(a) * 1.5, i === 2 ? 2.35 : 2.2, this.pz + Math.cos(a) * 1.5)
      s.light.intensity = (i === 2 ? 5.5 : 6) * fade
    })
    for (const s of film ? this.slots.slice(0, 2) : this.slots) {
      const main = s === this.slots[0]
      const keep = main ? s.lamp === near[0] : near.slice(1).includes(s.lamp)
      s.k = Math.max(0, Math.min(1, s.k + (keep ? dt : -dt) * 5))
      if (!keep && s.k === 0) {
        const next = main ? near[0] : near.slice(1).find((i) => !this.slots.some((q) => q !== s && q.lamp === i))
        s.lamp = next ?? -1
        if (next !== undefined) {
          s.light.position.set(L[next].x, 6.1, L[next].z)
          if (s.light instanceof THREE.SpotLight) s.light.target.position.set(L[next].x, 0, L[next].z)
        }
      }
      s.light.intensity = s.lamp < 0 ? 0 : (main ? 78 : 52) * s.k
    }
  }

  /* ───────── Faces for the scan card ───────── */

  private faceOf(id?: number) {
    if (id === undefined) return undefined
    const f = this.faces.get(id)
    if (!f && !this.wanted.includes(id)) this.wanted.push(id)
    return f
  }

  /** Photographs one person against a plain backdrop, using the corner of the game canvas. */
  private portrait(id: number) {
    if (this.faces.has(id)) return
    const n = this.npcs.find((q) => q.p.id === id)
    if (!n) return
    const { group } = n.fig
    const was = { p: group.position.clone(), r: group.rotation.y, call: n.fig.call, gait: n.fig.gait, phone: n.fig.phone.visible, seen: group.visible, near: n.fig.near[0].visible }
    this.studio.add(group)
    group.position.set(0, 0, 0)
    group.rotation.y = 0
    group.visible = true
    n.fig.call = n.fig.gait = 0
    n.fig.phone.visible = false
    animate(n.fig, 0, false, 0, 0)
    n.fig.bones[2].rotation.set(0, 0, 0)
    setDetail(n.fig, true)
    const y = 1.6 * group.scale.y
    this.studioCam.position.set(0.22, y + 0.05, 1.15)
    this.studioCam.lookAt(0, y - 0.01, 0)
    const S = 144
    const px = Math.floor(S * this.renderer.getPixelRatio())
    this.renderer.setRenderTarget(null)
    this.renderer.setScissorTest(true)
    this.renderer.setScissor(0, 0, S, S)
    this.renderer.setViewport(0, 0, S, S)
    this.renderer.render(this.studio, this.studioCam)
    const cv = document.createElement('canvas')
    cv.width = cv.height = S
    cv.getContext('2d')!.drawImage(this.canvas, 0, this.canvas.height - px, px, px, 0, 0, S, S)
    this.faces.set(id, cv.toDataURL('image/jpeg', 0.85))
    this.renderer.setScissorTest(false)
    this.renderer.setViewport(0, 0, this.canvas.clientWidth || 1, this.canvas.clientHeight || 1)
    this.scene.add(group)
    group.position.copy(was.p)
    group.rotation.y = was.r
    group.visible = was.seen
    n.fig.call = was.call
    n.fig.gait = was.gait
    n.fig.phone.visible = was.phone
    setDetail(n.fig, was.near)
    animate(n.fig, 0, false, 0, 0)
  }

  private buildCameras() {
    const metal = new THREE.MeshStandardMaterial({ color: 0x8c939f, roughness: 0.45, metalness: 0.6 })
    const shellMat = new THREE.MeshStandardMaterial({ color: 0xdfe3ea, roughness: 0.35 })
    const lens = new THREE.MeshStandardMaterial({ color: 0x05070a, roughness: 0.05, metalness: 0.9 })
    const G = { pole: new THREE.CylinderGeometry(0.07, 0.1, 5.7, 10), foot: new THREE.CylinderGeometry(0.18, 0.2, 0.25, 10), arm: new THREE.BoxGeometry(0.06, 0.06, 0.7), body: new THREE.CapsuleGeometry(0.13, 0.42, 4, 12).rotateX(Math.PI / 2), hood: new THREE.BoxGeometry(0.32, 0.03, 0.8), lens: new THREE.CylinderGeometry(0.09, 0.09, 0.06, 14).rotateX(Math.PI / 2), eye: new THREE.SphereGeometry(0.055, 10, 8), cab: new THREE.BoxGeometry(0.34, 0.5, 0.2) }
    for (const c of this.city.cameras) {
      const g = new THREE.Group()
      const add = (geo: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, p: THREE.Object3D = g) => {
        const o = new THREE.Mesh(geo, m)
        o.position.set(x, y, z)
        p.add(o)
        return o
      }
      add(G.pole, metal, 0, 2.85, 0).castShadow = true
      add(G.foot, metal, 0, 0.2, 0)
      add(G.cab, shellMat, 0, 1.7, -0.16)
      add(G.arm, metal, 0, 5.6, 0.3)
      const headG = new THREE.Group()
      headG.position.set(0, 5.45, 0.62)
      headG.rotation.x = 0.35
      add(G.body, shellMat, 0, 0, 0, headG)
      add(G.hood, shellMat, 0, 0.15, 0.06, headG)
      add(G.lens, lens, 0, 0, 0.33, headG)
      const eye = add(G.eye, new THREE.MeshBasicMaterial({ color: ALERT }), 0, 0.2, 0.36, headG)
      g.add(headG)
      g.position.set(c.x, 0.1, c.z)
      g.rotation.y = Math.PI * 1.25 // look back over the junction
      this.scene.add(g)
      this.camHeads.set(c.id, eye)
      this.posts.push({ x: c.x, z: c.z, r: 0.16 })
    }
  }

  private beam(color: number, height: number) {
    const g = new THREE.Group()
    const fade = canvasTexture(4, 128, (x) => {
      const q = x.createLinearGradient(0, 0, 0, 128)
      q.addColorStop(0, 'rgba(255,255,255,0)')
      q.addColorStop(0.9, 'rgba(255,255,255,1)')
      q.addColorStop(1, 'rgba(255,255,255,0)')
      x.fillStyle = q
      x.fillRect(0, 0, 4, 128)
    })
    const b = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, height, 24, 1, true), new THREE.MeshBasicMaterial({ color, map: fade, transparent: true, opacity: 0.17, depthWrite: false, side: THREE.DoubleSide, fog: false, blending: THREE.AdditiveBlending }))
    b.position.y = height / 2 + 2.5 // starts above head height, so it never hides the person
    const ring = new THREE.Mesh(new THREE.RingGeometry(1.2, 1.32, 48), new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide, fog: false, transparent: true, opacity: 0.8 }))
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
      const put = (w: number, y0: number, h2: number, d: number, x: number, m: THREE.Material) => {
        const o = new THREE.Mesh(new THREE.BoxGeometry(w, h2, d), m)
        o.position.set(x, y0 + h2 / 2, 0)
        door.add(o)
      }
      const steel = new THREE.MeshStandardMaterial({ color: 0x2a3440, roughness: 0.45, metalness: 0.6 })
      const frame = new THREE.MeshStandardMaterial({ color: 0x14181f, roughness: 0.6 })
      put(2.0, 0.12, 2.75, 0.14, 0, frame)
      put(1.66, 0.14, 2.55, 0.2, 0, steel)
      for (const y of [0.45, 1.2, 1.95]) put(1.4, y, 0.55, 0.23, 0, frame)
      put(0.05, 1.05, 0.3, 0.34, 0.68, new THREE.MeshStandardMaterial({ color: 0xc4cad4, roughness: 0.2, metalness: 0.9 }))
      put(0.16, 1.25, 0.24, 0.16, 1.14, frame)
      put(0.1, 1.33, 0.06, 0.18, 1.14, new THREE.MeshBasicMaterial({ color: new THREE.Color(CYAN).multiplyScalar(2) }))
      put(2.0, 2.9, 0.1, 0.24, 0, new THREE.MeshBasicMaterial({ color: new THREE.Color(CYAN).multiplyScalar(1.6) }))
      const sideX = Math.abs(h.door.x - b.x) > b.w / 2
      door.position.set(sideX ? b.x + Math.sign(h.door.x - b.x) * (b.w / 2 + 0.05) : h.door.x, 0, sideX ? h.door.z : b.z + Math.sign(h.door.z - b.z) * (b.d / 2 + 0.05))
      door.rotation.y = sideX ? Math.PI / 2 : 0
      this.scene.add(door)
    }
    for (let i = 0; i < 3; i++) this.beams.push(this.beam(ALERT, 60))
  }

  private buildPeople() {
    const r = rng(21)
    for (const p of this.city.people) {
      const fig = makeFigure(lookOf(p), { screen: p.role === 'caller' ? 0xffc46b : 0xbfe6ff })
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
      const n: Npc = { p, x, z, from, to, side: (r() - 0.5) * 1.3, phase: r() * 6.28, fig }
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
    const colors = [0x8e1f2c, 0xc9ced6, 0x1d4766, 0xb8bcc2, 0x22262e, 0x5a6b3a, 0xe8e6df]
    const lightMap = canvasTexture(64, 128, (g) => {
      const q = g.createRadialGradient(32, 128, 4, 32, 118, 116)
      q.addColorStop(0, 'rgba(255,240,205,0.75)')
      q.addColorStop(1, 'rgba(255,235,200,0)')
      g.fillStyle = q
      g.beginPath()
      g.moveTo(20, 128)
      g.lineTo(0, 0)
      g.lineTo(64, 0)
      g.lineTo(44, 128)
      g.fill()
    })
    const beamMat = new THREE.MeshBasicMaterial({ map: lightMap, transparent: true, opacity: 0.42, depthWrite: false, blending: THREE.AdditiveBlending, polygonOffset: true, polygonOffsetFactor: -4 })
    const beamGeo = new THREE.PlaneGeometry(5, 11).rotateX(-Math.PI / 2).rotateY(Math.PI).translate(0, 0.03, 7.4)
    const kinds: CarKind[] = ['sedan', 'auto', 'hatch', 'sedan', 'auto', 'hatch', 'sedan']
    for (let i = 0; i < 18; i++) {
      const axis = i % 2 ? 'x' : 'z'
      const kind = kinds[i % kinds.length]
      const car = makeCar(kind === 'auto' ? 0x1f5c34 : colors[i % colors.length], kind)
      const beam = new THREE.Mesh(beamGeo, beamMat)
      car.group.add(beam)
      const cruise = kind === 'auto' ? 7 + r() * 1.5 : 8.5 + r() * 4
      // Keep a car's length and more between neighbours in the same lane.
      let road = 0
      let dir: 1 | -1 = 1
      let at = 0
      for (let k = 0; k < 40; k++) {
        road = Math.floor(r() * (GRID + 1))
        dir = r() < 0.5 ? 1 : -1
        at = (r() - 0.5) * SIZE
        if (!this.traffic.some((t) => t.axis === axis && t.road === road && t.dir === dir && Math.abs(t.at - at) < 20)) break
      }
      const t: Traffic = { axis, road, dir, at, cruise, v: cruise, car, beam }
      car.group.rotation.y = heading(t)
      this.scene.add(car.group)
      this.traffic.push(t)
    }
    // Cars you can take, parked at kerbs. The first is yours, next to the start.
    const spots: [number, number][] = [[3, 3], [1, 2], [5, 2], [2, 5], [4, 4], [1, 5], [5, 5]]
    spots.forEach(([i, k], n) => {
      const car = makeCar(n === 0 ? 0x0f8fa8 : [0x7a8290, 0x8a2f22, 0x37506e][n % 3], n % 2 ? 'hatch' : 'sedan')
      const c: ParkedCar = { x: roadCenter(i) + ROAD / 2 - 1.3, z: roadCenter(k) + ROAD / 2 + 9, h: 0, v: 0, car }
      car.group.position.set(c.x, 0, c.z)
      car.brake.visible = false
      this.scene.add(car.group)
      this.cars.push(c)
    })
    // Soft contact shadows under people and cars.
    const soft = canvasTexture(64, 64, (g) => {
      const q = g.createRadialGradient(32, 32, 2, 32, 32, 32)
      q.addColorStop(0, 'rgba(0,0,0,0.72)')
      q.addColorStop(0.45, 'rgba(0,0,0,0.42)')
      q.addColorStop(1, 'rgba(0,0,0,0)')
      g.fillStyle = q
      g.fillRect(0, 0, 64, 64)
    })
    const m = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: soft, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3 }), this.npcs.length + 1 + this.cars.length + this.traffic.length + 24)
    m.frustumCulled = false
    m.renderOrder = 1
    this.scene.add(m)
    this.shadows = m
  }

  /** People selling tea, one behind each stall. */
  private buildSellers() {
    PLACES.stalls.forEach((q, i) => {
      const p: Person = { id: 900 + i * 7, name: ['Raju', 'Asha', 'Imran', 'Meena', 'Gopal', 'Suresh'][i % 6], age: 34 + ((i * 13) % 30), job: 'Tea seller', fact: '', role: 'citizen', ringId: null, color: [0xd9d2c0, 0x3b7a8a, 0xb07a3a, 0x8a3b5b, 0x6b8a3b, 0x9a9a9a][i % 6], speed: 0, start: 0 }
      const fig = makeFigure(lookOf(p))
      const x = q.x - Math.sin(q.ry) * 0.62 + Math.cos(q.ry) * 0.3
      const z = q.z - Math.cos(q.ry) * 0.62 - Math.sin(q.ry) * 0.3
      fig.group.position.set(x, 0.12, z)
      fig.group.rotation.y = q.ry
      this.scene.add(fig.group)
      this.sellers.push({ fig, x, z })
    })
  }

  /** Half the people on foot carry an umbrella when it rains. */
  private buildUmbrellas() {
    this.carried = this.npcs.filter((n, i) => n.p.role === 'citizen' && i % 2 === 0)
    const parts: { geo: THREE.BufferGeometry; color: number; shade?: number }[] = []
    for (let k = 0; k < 8; k++) parts.push({ geo: new THREE.SphereGeometry(0.62, 1, 5, (k * Math.PI) / 4, Math.PI / 4, 0, 1.15).scale(1, 0.62, 1).translate(0, -0.12, 0), color: 0xffffff, shade: k % 2 ? 0.8 : 1 })
    parts.push({ geo: new THREE.CylinderGeometry(0.009, 0.009, 0.95, 5).translate(0, -0.2, 0), color: 0x33363c })
    const m = new THREE.InstancedMesh(mergeColoured(parts), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55, side: THREE.DoubleSide }), this.carried.length)
    const tones = [0x1b1d22, 0x7a1f2e, 0x1f3f66, 0x1b1d22, 0x2c5a43, 0xc9a227, 0x5c2d63]
    this.carried.forEach((_, i) => m.setColorAt(i, new THREE.Color(tones[i % tones.length])))
    m.frustumCulled = false
    this.scene.add(m)
    this.umbrellas = m
  }

  private holdUmbrellas() {
    const m = this.umbrellas
    if (!m) return
    const M = new THREE.Matrix4()
    const q = new THREE.Quaternion()
    const e = new THREE.Euler()
    this.carried.forEach((n, i) => {
      const g = n.fig.group
      if (!g.visible || n.fig.phone.visible) {
        m.setMatrixAt(i, M.makeScale(0, 0, 0))
        return
      }
      // The left hand holds the handle at chest height.
      n.fig.bones[7].rotation.set(-0.62, 0, 0.02)
      n.fig.bones[8].rotation.set(-1.75, 0.25, 0)
      const s = Math.sin(g.rotation.y)
      const c = Math.cos(g.rotation.y)
      const k = g.scale.y
      m.setMatrixAt(i, M.compose(new THREE.Vector3(g.position.x + (s * 0.24 - c * 0.16) * k, g.position.y + 1.86 * k, g.position.z + (c * 0.24 + s * 0.16) * k), q.setFromEuler(e.set(0.1, g.rotation.y, 0.04, 'YXZ')), new THREE.Vector3(1, 1, 1)))
    })
    m.instanceMatrix.needsUpdate = true
  }

  /** A police car parks outside every hideout that has been shut. */
  private syncPolice() {
    for (const id of this.world.busted) {
      if (this.police.some((q) => q.id === id)) continue
      const h = this.city.hideouts.find((q) => q.ringId === id)!
      const b = this.city.buildings[h.building]
      const sideX = Math.abs(h.door.x - b.x) > b.w / 2
      const out = Math.sign(sideX ? h.door.x - b.x : h.door.z - b.z)
      // The nearest road edge on the door's side of the block.
      const v = sideX ? h.door.x : h.door.z
      const i = Math.floor((v + HALF - ROAD) / (BLOCK + ROAD))
      const kerb = out > 0 ? blockMin(i) + BLOCK + 1.25 : blockMin(i) - 1.25
      const at = sideX ? { x: kerb, z: h.door.z, h: 0 } : { x: h.door.x, z: kerb, h: Math.PI / 2 }
      const car = makeCar(0xe9ecf0, 'sedan')
      const add = (w: number, hh: number, d: number, x: number, y: number, z: number, m: THREE.Material) => {
        const o = new THREE.Mesh(new THREE.BoxGeometry(w, hh, d), m)
        o.position.set(x, y, z)
        car.group.add(o)
        return o
      }
      const blue = add(0.42, 0.12, 0.24, -0.25, 1.58, -0.2, new THREE.MeshBasicMaterial())
      const red = add(0.42, 0.12, 0.24, 0.25, 1.58, -0.2, new THREE.MeshBasicMaterial())
      add(1.0, 0.04, 0.3, 0, 1.5, -0.2, new THREE.MeshStandardMaterial({ color: 0x1b1e24 }))
      const stripe = new THREE.MeshStandardMaterial({ color: 0x1f3f9a, roughness: 0.4 })
      for (const x of [-0.915, 0.915]) add(0.02, 0.16, 2.6, x, 0.72, -0.1, stripe)
      car.group.position.set(at.x, 0, at.z)
      car.group.rotation.y = at.h
      car.brake.visible = false
      this.scene.add(car.group)
      this.police.push({ ...at, id, car, blue, red })
    }
  }

  private buildRain() {
    const r = rng(3)
    const N = Math.round(500 + this.mood.rain * 1100)
    const seed = new Float32Array(N * 6)
    const end = new Float32Array(N * 2)
    for (let i = 0; i < N; i++) {
      const p = [r() * 40, r() * 18, r() * 40]
      seed.set([...p, ...p], i * 6)
      end[i * 2 + 1] = 1
    }
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.BufferAttribute(seed, 3))
    geo.setAttribute('tip', new THREE.BufferAttribute(end, 1))
    // Drops live in the world, not on the camera, so running through them looks right.
    const mat = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTime: { value: 0 }, uAt: { value: new THREE.Vector3() } },
      vertexShader: `
        attribute float tip; uniform float uTime; uniform vec3 uAt; varying float vA;
        void main() {
          vec3 p = position;
          p.xz = mod(p.xz - uAt.xz, 40.0) - 20.0;
          p.y = mod(p.y - uTime * 15.0, 18.0) + tip * 0.42;
          p.x += tip * 0.03;
          vA = (1.0 - tip) * 0.34 * (1.0 - smoothstep(9.0, 20.0, length(p.xz)));
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: 'varying float vA; void main(){ gl_FragColor = vec4(0.62, 0.72, 0.9, vA); }',
    })
    this.rain = new THREE.LineSegments(geo, mat)
    this.rain.frustumCulled = false
    this.scene.add(this.rain)
  }

  resize() {
    const w = this.canvas.clientWidth || 1
    const h = this.canvas.clientHeight || 1
    // Spend a fixed number of pixels, so a big window does not mean a slow game.
    const budget = [0.8, 1.2, 1.1, 1.8, 4][this.level] * 1e6
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5, Math.sqrt(budget / Math.max(1, w * h))))
    this.renderer.setSize(w, h, false)
    this.composer?.setPixelRatio(this.renderer.getPixelRatio())
    this.composer?.setSize(w, h)
    this.camera.aspect = w / h
    this.camera.updateProjectionMatrix()
  }

  dispose() {
    this.disposed = true
    this.sweep?.kill()
    cancelAnimationFrame(this.raf)
    this.scene.traverse((o) => {
      const m = o as THREE.Mesh
      m.geometry?.dispose()
      const mats = Array.isArray(m.material) ? m.material : m.material ? [m.material] : []
      mats.forEach((x) => {
        ;(x as THREE.MeshBasicMaterial).map?.dispose()
        x.dispose()
      })
    })
    this.scenery.dispose()
    this.props.dispose()
    this.composer?.dispose()
    this.envMap?.dispose()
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

const heading = (t: { axis: 'x' | 'z'; dir: 1 | -1 }) => (t.axis === 'x' ? (t.dir * Math.PI) / 2 : t.dir > 0 ? 0 : Math.PI)

/** Pushes a point out of a car's footprint, whichever side is nearest. */
function pushOutOfCar(p: { x: number; z: number }, cx: number, cz: number, h: number, pad: number) {
  const dx = p.x - cx
  const dz = p.z - cz
  if (dx * dx + dz * dz > 12) return p
  const s = Math.sin(h)
  const c = Math.cos(h)
  let side = dx * c - dz * s
  let along = dx * s + dz * c
  const hw = 0.95 + pad
  const hl = 2.15 + pad
  if (Math.abs(side) >= hw || Math.abs(along) >= hl) return p
  if (hw - Math.abs(side) < hl - Math.abs(along)) side = Math.sign(side || 1) * hw
  else along = Math.sign(along || 1) * hl
  return { x: cx + side * c + along * s, z: cz - side * s + along * c }
}
