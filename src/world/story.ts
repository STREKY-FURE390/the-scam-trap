/*
 * Missions and street hacks. Pure functions over WorldState, like rules.ts:
 * the engine reports what happened in the city and these decide what it means.
 */
import { NIGHTS, type Mission, type Night, type Step, type StepKind } from '../data/nights'
import { RINGS } from '../data/rings'
import type { Difficulty } from '../game/types'
import type { Vec2 } from './city'
import { CITY, PLACES, placeAt } from './places'
import { XP, clone, emit, newWorld, perksOf, type WorldState } from './rules'

export type StreetHack = 'skimmer' | 'poster' | 'board' | 'sim' | 'warn' | 'dog' | 'chai' | 'signal' | 'alarm' | 'power' | 'jam'

/** Battery bars each hack uses. Things you do by hand are free. */
export const COST: Record<StreetHack, number> = { skimmer: 0, poster: 0, board: 1, sim: 0, warn: 0, dog: 0, chai: 0, signal: 1, alarm: 1, power: 2, jam: 1 }

export const canAfford = (s: WorldState, k: StreetHack) => s.battery >= COST[k]

/* ───────── Side jobs ───────── */

export interface Job {
  id: 'skimmers' | 'posters' | 'boards' | 'sims' | 'warned' | 'dogs'
  title: string
  desc: string
  total: number
}

export const JOBS: Job[] = [
  { id: 'skimmers', title: 'Clean machines', desc: 'Pull the skimmer off every cash machine.', total: PLACES.atms.length },
  { id: 'posters', title: 'Honest codes', desc: 'Peel every fake QR sticker off the shop walls.', total: PLACES.posters.length },
  { id: 'boards', title: 'In lights', desc: 'Put a scam warning on every billboard.', total: PLACES.boards.length },
  { id: 'sims', title: 'Thrown away', desc: 'Pick up the SIM cards the callers dumped.', total: PLACES.sims.length },
  { id: 'warned', title: 'Pass it on', desc: 'Send a warning to 20 people. Nobody can scam them tonight.', total: 20 },
  { id: 'dogs', title: 'Good dog', desc: 'Pet every street dog.', total: PLACES.dogs.length },
]

const jobDone = (s: WorldState, id: Job['id'], before: number) => {
  const j = JOBS.find((q) => q.id === id)!
  if (before < j.total && s[id].length >= j.total) {
    s.xp += XP.job
    emit(s, 'good', `Side job done: ${j.title}`, `+${XP.job} XP`)
  }
}

/** One of the quick things you can do in the street. Returns the same world if it could not happen. */
export function streetHack(prev: WorldState, kind: StreetHack, id: string): WorldState {
  if (prev.over || !canAfford(prev, kind)) return prev
  const s = clone(prev)
  s.battery -= COST[kind]
  const add = (list: 'skimmers' | 'posters' | 'boards' | 'sims' | 'dogs', xp: number) => {
    if (s[list].includes(id)) return false
    s[list] = [...s[list], id]
    s.xp += xp
    return true
  }
  if (kind === 'skimmer') {
    if (!add('skimmers', XP.skimmer)) return prev
    emit(s, 'good', 'Skimmer pulled', 'It copied cards. Cover the keypad and tug the slot before you use a machine.')
    jobDone(s, 'skimmers', prev.skimmers.length)
  } else if (kind === 'poster') {
    if (!add('posters', XP.poster)) return prev
    emit(s, 'good', 'Fake QR peeled off', 'Check the shop’s name on your screen before you pay.')
    jobDone(s, 'posters', prev.posters.length)
  } else if (kind === 'board') {
    if (!add('boards', XP.board)) return prev
    emit(s, 'good', 'Billboard hacked', 'The whole street can read the warning.')
    jobDone(s, 'boards', prev.boards.length)
  } else if (kind === 'sim') {
    if (!add('sims', XP.sim)) return prev
    jobDone(s, 'sims', prev.sims.length)
  } else if (kind === 'dog') {
    if (!add('dogs', XP.dog)) return prev
    jobDone(s, 'dogs', prev.dogs.length)
  } else if (kind === 'warn') {
    const n = Number(id)
    if (s.warned.includes(n) || s.victims.some((v) => v.personId === n)) return prev
    s.warned = [...s.warned, n]
    s.xp += XP.warn
    jobDone(s, 'warned', prev.warned.length)
  } else if (kind === 'chai') {
    s.battery = perksOf(s).battery
    emit(s, 'info', 'Chai and a charging point', 'Battery full.')
  } else if (kind === 'signal') s.signals = { ...s.signals, [id]: s.t + 9 }
  else if (kind === 'power') s.tripped = { ...s.tripped, [id]: s.t + 25 }
  const step = STEP_FOR[kind]
  return step ? storyEvent(s, step, id) : s
}

const STEP_FOR: Partial<Record<StreetHack, StepKind>> = { skimmer: 'skimmer', poster: 'poster', board: 'board', signal: 'signal', power: 'power' }

/* ───────── Missions ───────── */

export function newNight(difficulty: Difficulty, night: number, seed: number, baseXp: number): WorldState {
  const s = newWorld(difficulty, seed)
  s.mode = 'story'
  s.night = night
  s.baseXp = baseXp
  s.battery = perksOf(s).battery
  // Rings from earlier nights stay shut.
  s.busted = NIGHTS.slice(0, night).flatMap((n) => n.rings)
  s.nextVictimAt = 25
  s.story = { mission: 0, step: 0, count: 0, done: [], since: 0, meter: 0, away: 0, tries: 0 }
  enter(s)
  return s
}

export interface Current {
  night: Night
  mission: Mission
  step: Step
  need: number
}

export function currentStep(s: WorldState): Current | null {
  if (!s.story || s.over) return null
  const night = NIGHTS[s.night]
  const mission = night.missions[s.story.mission]
  const step = mission.steps[s.story.step]
  return { night, mission, step, need: step.count ?? 1 }
}

export const timeLeft = (s: WorldState) => {
  const c = currentStep(s)
  return c?.step.seconds ? Math.max(0, c.step.seconds * EASE[s.difficulty] - (s.t - s.story!.since)) : null
}
const EASE: Record<Difficulty, number> = { rookie: 1.25, detective: 1, cybercop: 0.85 }

const callersOf = (ring: string) => CITY.people.filter((p) => p.ringId === ring).map((p) => p.id)

/** Sets up the step the player has just reached. */
function enter(s: WorldState) {
  const st = s.story!
  Object.assign(st, { count: 0, done: [], since: s.t, meter: 0, away: 0 })
  const c = currentStep(s)
  if (!c) return
  const { step, need } = c
  const reveal = (ring: string) => {
    if (!s.revealedHideouts.includes(ring)) s.revealedHideouts = [...s.revealedHideouts, ring]
  }
  if (step.at?.startsWith('door:') && step.do === 'goto') reveal(step.at.slice(5))
  if (step.do === 'breach') reveal(step.ring!)
  if (step.do === 'cut') s.nextVictimAt = Math.min(s.nextVictimAt, s.t + 3)
  if (step.do === 'clone') s.exposedCallers = [...new Set([...s.exposedCallers, ...callersOf(step.ring!)])]
  // Work already done around town counts, so a step can never run out of things to do.
  const left: Partial<Record<StepKind, number>> = {
    camera: CITY.cameras.length - s.hackedCams.length,
    skimmer: PLACES.atms.length - s.skimmers.length,
    poster: PLACES.posters.length - s.posters.length,
    board: PLACES.boards.length - s.boards.length,
    clone: step.do === 'clone' ? callersOf(step.ring!).filter((p) => !s.hackedCallers.includes(p)).length : 0,
    breach: s.busted.includes(step.ring ?? '') ? 0 : 1,
  }
  const pool = left[step.do]
  if (pool !== undefined) st.count = Math.max(0, need - pool)
  if (st.count >= need) advance(s)
}

function advance(s: WorldState) {
  const st = s.story!
  const night = NIGHTS[s.night]
  const m = night.missions[st.mission]
  st.tries = 0
  if (++st.step >= m.steps.length) {
    s.xp += XP.mission
    st.step = 0
    st.mission++
    if (st.mission >= night.missions.length) {
      st.mission--
      st.step = m.steps.length - 1
      s.xp += XP.night
      emit(s, 'good', `${night.title}: complete`)
      s.over = 'win'
      return
    }
    emit(s, 'good', `Mission complete: ${m.title}`, `+${XP.mission} XP`)
  }
  enter(s)
}

/** Something happened in the city. Moves the mission on if it is what the step asks for. */
export function storyEvent(prev: WorldState, kind: StepKind, id: string, ring?: string): WorldState {
  const c = currentStep(prev)
  if (!c || c.step.do !== kind || prev.story!.done.includes(id) || (c.step.ring && c.step.ring !== ring)) return prev
  const s = clone(prev)
  const st = s.story!
  st.done = [...st.done, id]
  st.count++
  if (kind === 'cut') s.nextVictimAt = Math.min(s.nextVictimAt, s.t + 4)
  if (st.count >= c.need) advance(s)
  return s
}

/** What the engine can see of the person or car being followed. */
export interface Sense {
  /** Metres to them, or null while they have not set off yet. */
  dist: number | null
  /** They are looking back and nothing is in the way. */
  watched: boolean
  /** They reached where they were going. */
  arrived: boolean
  /** Guards still know where you are. */
  hunted: boolean
}

export function storyTick(prev: WorldState, dt: number, now: Sense): WorldState {
  const c = currentStep(prev)
  if (!c) return prev
  const s = clone(prev)
  const st = s.story!
  const { step } = c
  // No new scam calls while you are tied to somebody and cannot go to them.
  if (step.do === 'tail' || step.do === 'chase' || step.do === 'drop' || step.do === 'escape') s.nextVictimAt = Math.max(s.nextVictimAt, s.t + 5)
  const left = timeLeft(s)
  if (left === 0) return fail(s, 'Too late', step.do === 'drop' ? 'The transfer went through. Try again.' : 'They cleared out before you were done. Try again.')

  if (step.do === 'tail' && now.dist !== null) {
    if (now.arrived) return storyEvent(s, 'tail', 'arrived')
    const pushy = now.dist < 7 ? 0.45 : now.watched && now.dist < 24 ? 0.4 : 0
    st.meter = Math.max(0, st.meter + (pushy || -0.09) * dt)
    st.away = now.dist > 48 ? st.away + dt : 0
    if (st.meter >= 1) return fail(s, 'He saw you', 'Hang back, and stand still or step behind a wall when he turns round.')
    if (st.away > 7) return fail(s, 'You lost him', 'Stay within 45 metres.')
  } else if (step.do === 'chase' && now.dist !== null) {
    st.meter = Math.max(0, st.meter + (now.dist < 32 ? 0.1 : now.dist > 60 ? -0.02 : 0) * dt)
    st.away = now.dist > 170 ? st.away + dt : 0
    if (st.meter >= 1) return storyEvent(s, 'chase', 'stopped')
    if (st.away > 8) return fail(s, 'They got away', 'They will try again. Be in a car when they do.')
  } else if (step.do === 'escape') {
    st.meter = now.hunted ? Math.max(0, st.meter - dt * 0.25) : st.meter + dt / 6
    if (st.meter >= 1) return storyEvent(s, 'escape', 'clear')
  }
  return s
}

/** Ramming the car you are chasing hurries things along. */
export function ram(prev: WorldState): WorldState {
  if (currentStep(prev)?.step.do !== 'chase') return prev
  const s = clone(prev)
  s.story!.meter = Math.min(0.999, s.story!.meter + 0.14)
  return s
}

function fail(s: WorldState, title: string, body: string): WorldState {
  const st = s.story!
  emit(s, 'bad', title, body)
  // Dropping somebody off too late means picking them up again.
  if (currentStep(s)!.step.do === 'drop') st.step--
  st.tries++
  enter(s)
  return s
}

export const CAUGHT_COST = 15000

export function caught(prev: WorldState): WorldState {
  if (prev.over) return prev
  const s = clone(prev)
  s.stolen += CAUGHT_COST
  s.battery = Math.min(s.battery, 1)
  s.caught++
  emit(s, 'bad', 'The guards caught you', `They held you up while the ring took another ₹${CAUGHT_COST.toLocaleString('en-IN')}.`)
  if (currentStep(s)) {
    s.story!.tries++
    enter(s)
  }
  return s
}

/** Where the things to pick up lie: near the start of the night, on different corners. */
export function findsFor(s: WorldState): (Vec2 & { id: string })[] {
  const c = currentStep(s)
  if (c?.step.do !== 'collect' || c.step.at) return []
  const [i, k] = c.night.start
  const o = placeAt(`corner:${i},${k}`)
  const out: (Vec2 & { id: string })[] = []
  for (const w of [...CITY.waypoints].sort((a, b) => Math.hypot(a.x - o.x, a.z - o.z) - Math.hypot(b.x - o.x, b.z - o.z))) {
    if (Math.hypot(w.x - o.x, w.z - o.z) < 25 || out.some((q) => Math.hypot(q.x - w.x, q.z - w.z) < 36)) continue
    out.push({ ...w, id: `find-${out.length}` })
    if (out.length >= c.need + 2) break
  }
  return out
}

export const ringName = (id: string) => RINGS.find((r) => r.id === id)!.name
