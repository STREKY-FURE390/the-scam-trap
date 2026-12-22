/*
 * Open-city rules. Pure functions over WorldState so they can be tested
 * without a renderer. The 3D engine calls these and draws the result.
 */
import { RINGS } from '../data/rings'
import type { Difficulty } from '../game/types'

export interface CityDifficulty {
  goal: number // rings to take down
  lossLimit: number // city loses when this much is stolen
  victimEvery: [number, number]
  victimTime: number
  leadsNeeded: number
  quick: { size: number; seconds: number } // interrupt a call / hack a phone
  breach: { size: number; seconds: number } // hideout server
  camRadius: number
}

export const CITY_DIFF: Record<Difficulty, CityDifficulty> = {
  rookie: { goal: 3, lossLimit: 600000, victimEvery: [38, 55], victimTime: 55, leadsNeeded: 1, quick: { size: 3, seconds: 30 }, breach: { size: 4, seconds: 55 }, camRadius: 90 },
  detective: { goal: 4, lossLimit: 500000, victimEvery: [24, 36], victimTime: 38, leadsNeeded: 2, quick: { size: 4, seconds: 32 }, breach: { size: 5, seconds: 50 }, camRadius: 75 },
  cybercop: { goal: 5, lossLimit: 400000, victimEvery: [15, 24], victimTime: 28, leadsNeeded: 2, quick: { size: 4, seconds: 25 }, breach: { size: 5, seconds: 38 }, camRadius: 60 },
}

export interface Victim {
  id: number
  personId: number
  ringId: string
  amount: number
  expires: number
  born: number
}

export interface CityEvent {
  id: number
  t: number
  tone: 'good' | 'bad' | 'info'
  title: string
  body?: string
}

export interface WorldState {
  difficulty: Difficulty
  t: number
  seed: number
  stolen: number
  saved: number
  leads: Record<string, number>
  busted: string[]
  revealedHideouts: string[]
  hackedCams: string[]
  hackedCallers: number[]
  /** Callers shown on the map (by camera or by scanning). */
  exposedCallers: number[]
  victims: Victim[]
  nextVictimAt: number
  nextId: number
  events: CityEvent[]
  lessons: string[]
  callsCut: number
  victimsLost: number
  over: null | 'win' | 'lose'
}

export function newWorld(difficulty: Difficulty, seed = 1): WorldState {
  return {
    difficulty,
    t: 0,
    seed,
    stolen: 0,
    saved: 0,
    leads: {},
    busted: [],
    revealedHideouts: [],
    hackedCams: [],
    hackedCallers: [],
    exposedCallers: [],
    victims: [],
    nextVictimAt: 12,
    nextId: 1,
    events: [],
    lessons: [],
    callsCut: 0,
    victimsLost: 0,
    over: null,
  }
}

function rand(s: WorldState) {
  s.seed = (s.seed * 1664525 + 1013904223) >>> 0
  return s.seed / 4294967296
}

function emit(s: WorldState, tone: CityEvent['tone'], title: string, body?: string) {
  s.events = [...s.events.slice(-30), { id: s.nextId++, t: s.t, tone, title, body }]
}

const clone = (s: WorldState): WorldState => ({ ...s, leads: { ...s.leads }, victims: [...s.victims], events: [...s.events] })

export const activeRings = (s: WorldState) => RINGS.filter((r) => !s.busted.includes(r.id))

/**
 * Advance time. `candidates` are citizen ids that may become the next
 * victim (the engine passes people within reach and not already busy).
 */
export function tickWorld(prev: WorldState, dt: number, candidates: number[], names: Record<number, string> = {}): WorldState {
  if (prev.over) return prev
  const s = clone(prev)
  const D = CITY_DIFF[s.difficulty]
  s.t += dt

  // Calls that ran out: the scammer got the money.
  for (const v of [...s.victims]) {
    if (s.t < v.expires) continue
    s.victims = s.victims.filter((x) => x.id !== v.id)
    s.stolen += v.amount
    s.victimsLost++
    const ring = RINGS.find((r) => r.id === v.ringId)!
    if (!s.lessons.includes(ring.lesson)) s.lessons.push(ring.lesson)
    emit(s, 'bad', `${names[v.personId] ?? 'Someone'} lost ₹${v.amount.toLocaleString('en-IN')}`, ring.lesson)
  }
  if (s.stolen >= D.lossLimit) {
    s.over = 'lose'
    return s
  }

  // New scam calls.
  const rings = activeRings(s)
  if (s.t >= s.nextVictimAt && rings.length) {
    const [lo, hi] = D.victimEvery
    s.nextVictimAt = s.t + lo + (hi - lo) * rand(s)
    const free = candidates.filter((c) => !s.victims.some((v) => v.personId === c))
    if (free.length && s.victims.length < 3) {
      const ring = rings[Math.floor(rand(s) * rings.length)]
      const [a, b] = ring.amount
      const amount = Math.round((a + (b - a) * rand(s)) / 500) * 500
      const personId = free[Math.floor(rand(s) * free.length)]
      s.victims.push({ id: s.nextId++, personId, ringId: ring.id, amount, born: s.t, expires: s.t + D.victimTime })
      emit(s, 'info', `Scam call in progress: ${names[personId] ?? 'a citizen'}`, ring.pitch)
    }
  }
  return s
}

function addLead(s: WorldState, ringId: string) {
  s.leads[ringId] = (s.leads[ringId] ?? 0) + 1
  const ring = RINGS.find((r) => r.id === ringId)!
  if (!s.revealedHideouts.includes(ringId) && s.leads[ringId] >= CITY_DIFF[s.difficulty].leadsNeeded) {
    s.revealedHideouts = [...s.revealedHideouts, ringId]
    emit(s, 'good', `Hideout found: ${ring.name}`, `${ring.district}. Go to the marked door and breach their server.`)
  }
}

/** Player tried to cut a scam call. */
export function resolveVictim(prev: WorldState, victimId: number, ok: boolean, name = 'They'): WorldState {
  const s = clone(prev)
  const v = s.victims.find((x) => x.id === victimId)
  if (!v || s.over) return prev
  const ring = RINGS.find((r) => r.id === v.ringId)!
  if (ok) {
    s.victims = s.victims.filter((x) => x.id !== victimId)
    s.saved += v.amount
    s.callsCut++
    emit(s, 'good', `Call cut. ${name} kept ₹${v.amount.toLocaleString('en-IN')}`, `Traced to ${ring.codename}.`)
    addLead(s, ring.id)
  } else {
    // A failed hack costs time: the call keeps going.
    const expires = Math.max(s.t + 3, v.expires - 8)
    s.victims = s.victims.map((x) => (x.id === victimId ? { ...x, expires } : x))
    emit(s, 'bad', 'Hack failed', 'The call is still going. Try again, fast.')
  }
  return s
}

/** Player hacked a scam caller's phone. */
export function hackCaller(prev: WorldState, personId: number, ringId: string, ok: boolean): WorldState {
  if (prev.hackedCallers.includes(personId) || prev.over) return prev
  const s = clone(prev)
  if (!ok) {
    emit(s, 'bad', 'Hack failed', 'They didn’t notice. Try again.')
    return s
  }
  s.hackedCallers = [...s.hackedCallers, personId]
  s.exposedCallers = [...new Set([...s.exposedCallers, personId])]
  const ring = RINGS.find((r) => r.id === ringId)!
  emit(s, 'good', `Phone cloned: ${ring.codename}`, `This caller works for ${ring.name}.`)
  addLead(s, ringId)
  return s
}

/** Player hacked a street camera: callers nearby show on the map. */
export function hackCamera(prev: WorldState, camId: string, callersInView: number[]): WorldState {
  if (prev.hackedCams.includes(camId) || prev.over) return prev
  const s = clone(prev)
  s.hackedCams = [...s.hackedCams, camId]
  const fresh = callersInView.filter((c) => !s.exposedCallers.includes(c))
  s.exposedCallers = [...s.exposedCallers, ...fresh]
  emit(s, fresh.length ? 'good' : 'info', 'Camera hacked', fresh.length ? `${fresh.length} scam caller${fresh.length > 1 ? 's' : ''} spotted nearby. Marked on your map.` : 'No scam callers in view.')
  return s
}

/** Player breached a ring's hideout server. */
export function breachHideout(prev: WorldState, ringId: string, ok: boolean): WorldState {
  if (prev.busted.includes(ringId) || prev.over) return prev
  const s = clone(prev)
  const ring = RINGS.find((r) => r.id === ringId)!
  if (!ok) {
    emit(s, 'bad', 'Breach failed', 'Their firewall held. Try again.')
    return s
  }
  s.busted = [...s.busted, ringId]
  s.victims = s.victims.filter((v) => v.ringId !== ringId)
  emit(s, 'good', `${ring.name}: OFFLINE`, ring.takedown)
  if (s.busted.length >= CITY_DIFF[s.difficulty].goal) s.over = 'win'
  return s
}

export interface CityReport {
  grade: 'S' | 'A' | 'B' | 'C' | 'D' | 'F'
  title: string
  line: string
}

export function cityReport(s: WorldState): CityReport {
  const D = CITY_DIFF[s.difficulty]
  if (s.over !== 'win') return { grade: 'F', title: 'The City Paid', line: 'The rings kept calling and the city kept paying. Every call you couldn’t reach was someone’s savings.' }
  const share = s.stolen / D.lossLimit
  const grade = share === 0 ? 'S' : share < 0.15 ? 'A' : share < 0.35 ? 'B' : share < 0.6 ? 'C' : 'D'
  return grade === 'S' || grade === 'A'
    ? { grade, title: 'Signal Clean', line: 'You found them, traced them and pulled the plug, and almost nobody paid for it.' }
    : { grade, title: 'Rings Down', line: 'The networks are offline, but the city paid along the way. Faster to the calls next time.' }
}
