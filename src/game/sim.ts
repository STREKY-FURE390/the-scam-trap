import { DAYS, TEMPLATES } from '../data/feed'
import { DIFFICULTIES, ENDINGS, PLAYER, type Ending } from '../data/meta'
import type { DayState, DaySummary, Difficulty, FeedTemplate, LiveItem, Resolution, RunState, SimEvent, Verdict } from './types'
import { RING_OF, RINGS } from '../data/rings'

/* Real-time rules. Every function is pure: it takes a state and returns a new one. */

export const PANIC_MAX = 100
export const PANIC_AFTER_TAP = 60
export const MAX_ON_SCREEN = 6
export const CALL_TALK_SECONDS = 9

const P = {
  decay: 2.5, // calm returns on its own, but only while no scam is on screen
  decayBusy: 1, // calm still returns a little while scams wait
  urgentScam: 3.5, // per urgent scam waiting on screen, per second
  calmScam: 0.8, // per non-urgent scam waiting on screen, per second
  activeScamCall: 8, // per second while a scammer is talking to you
  overload: 1.5, // per card beyond 3, per second
  breathe: 30, // per second while holding breath
  wrong: 22,
  missed: 10,
  blockedReal: 8,
  good: -6,
  answeredScam: 10,
}

export const tplOf = (i: LiveItem | { tplId: string }): FeedTemplate => TEMPLATES[i.tplId]
export const flagIds = (t: FeedTemplate) => Object.keys(t.flags)

/** Small deterministic RNG so a day can be replayed in tests. */
function rand(seed: number): [number, number] {
  let x = (seed + 0x6d2b79f5) | 0
  x = Math.imul(x ^ (x >>> 15), x | 1)
  x ^= x + Math.imul(x ^ (x >>> 7), x | 61)
  return [((x ^ (x >>> 14)) >>> 0) / 4294967296, (seed + 0x6d2b79f5) | 0]
}

function clone(s: DayState): DayState {
  return { ...s, items: s.items.map((i) => ({ ...i, revealed: [...i.revealed] })), log: [...s.log], tasksDone: [...s.tasksDone], tasksFailed: [...s.tasksFailed], events: [...s.events] }
}

function emit(s: DayState, kind: SimEvent['kind'], text: string, money?: number) {
  s.events.push({ id: s.nextEventId++, kind, text, money })
  if (s.events.length > 12) s.events.splice(0, s.events.length - 12)
}

function spawn(s: DayState, id: string) {
  const t = TEMPLATES[id]
  const D = DIFFICULTIES[s.difficulty]
  s.items.push({
    uid: s.nextUid++,
    tplId: id,
    born: s.t,
    expires: s.t + t.life * D.lifeMult,
    revealed: D.hints ? [flagIds(t)[0]] : [],
    verifyUntil: null,
    verified: false,
    answered: false,
  })
  emit(s, t.channel === 'call' ? 'call' : 'arrive', `${t.sender}: ${t.preview}`)
}

export function startDay(dayIdx: number, difficulty: Difficulty, money: number, seed = 1, busted: string[] = []): DayState {
  const day = DAYS[dayIdx]
  const offline = RINGS.filter((r) => busted.includes(r.id)).flatMap((r) => r.templates)
  return {
    offline,
    dayIdx,
    difficulty,
    t: 0,
    money,
    moneyStart: money,
    panic: 0,
    items: [],
    nextUid: 1,
    scriptIdx: 0,
    nextFillerAt: day.fillerEvery[0] * DIFFICULTIES[difficulty].spawnMult + 6,
    seed,
    log: [],
    tasksDone: [],
    tasksFailed: [],
    panicTaps: 0,
    verifies: 0,
    peakPanic: 0,
    events: [],
    nextEventId: 1,
    over: null,
  }
}

const clampPanic = (n: number) => Math.max(0, Math.min(PANIC_MAX, n))

function finish(s: DayState, item: LiveItem, verdict: Verdict, money: number, familyLoss: number, text: string, hungUp = false) {
  const t = tplOf(item)
  s.items = s.items.filter((i) => i.uid !== item.uid)
  const flagsFound = item.revealed.length
  const r: Resolution = { uid: item.uid, tplId: item.tplId, verdict, money, familyLoss, flagsFound, at: s.t, text, hungUp }
  s.log.push(r)
  s.money = Math.max(0, s.money + money)
  if (t.task) {
    if (verdict === 'good') {
      if (!s.tasksDone.includes(t.task)) s.tasksDone.push(t.task)
      s.tasksFailed = s.tasksFailed.filter((x) => x !== t.task)
    } else if ((verdict === 'missed' || verdict === 'blocked-real') && !s.tasksDone.includes(t.task) && !s.tasksFailed.includes(t.task)) s.tasksFailed.push(t.task)
  }
  if (familyLoss > 0 && !s.tasksFailed.includes('amma-safe')) s.tasksFailed.push('amma-safe')
  const kind = verdict === 'good' ? 'good' : verdict === 'expired' ? 'info' : verdict === 'panic' ? 'panic' : 'bad'
  emit(s, kind, text, money || (familyLoss ? -familyLoss : undefined))
  if (s.money <= 0) s.over = 'broke'
}

/** Do what the item asks (trust it). */
function doAct(s: DayState, item: LiveItem, viaPanic: boolean) {
  const t = tplOf(item)
  if (t.truth === 'real') {
    s.panic = clampPanic(s.panic + P.good)
    finish(s, item, viaPanic ? 'panic' : 'good', 0, 0, viaPanic ? `Panic tap: ${t.actLabel}. Lucky, it was real.` : `${t.actLabel} ✓`)
    return
  }
  s.panic = clampPanic(s.panic + P.wrong)
  if (t.channel === 'amma') {
    const fl = t.familyLoss ?? 0
    finish(s, item, viaPanic ? 'panic' : 'bad', 0, fl, `Amma believed you and paid scammers ₹${fl.toLocaleString('en-IN')}.`)
  } else {
    const loss = t.loss ?? 0
    finish(s, item, viaPanic ? 'panic' : 'bad', -loss, 0, `${viaPanic ? 'Panic tap! ' : ''}${t.actLabel}: scammers took ₹${loss.toLocaleString('en-IN')}.`)
  }
}

export function act(prev: DayState, uid: number): DayState {
  const s = clone(prev)
  const item = s.items.find((i) => i.uid === uid)
  if (!item || s.over) return prev
  const t = tplOf(item)
  // A real call must be answered first; for scam calls “act” means giving in.
  if (t.channel === 'call' && t.truth === 'real') return answer(prev, uid)
  doAct(s, item, false)
  return s
}

/** Block, decline, hang up or tell Amma it's a scam. */
export function report(prev: DayState, uid: number): DayState {
  const s = clone(prev)
  const item = s.items.find((i) => i.uid === uid)
  if (!item || s.over) return prev
  const t = tplOf(item)
  if (t.truth === 'scam') {
    s.panic = clampPanic(s.panic + P.good - (item.answered ? 4 : 0))
    const clues = item.revealed.length
    const how = item.answered ? `Hung up on ${t.sender}` : t.channel === 'amma' ? 'Amma is safe: you told her it’s a scam' : `${t.reportLabel}: ${t.sender}`
    finish(s, item, 'good', 0, 0, `${how} ✓${clues ? ` · ${clues} clue${clues > 1 ? 's' : ''} filed` : ''}`, item.answered)
  } else {
    s.panic = clampPanic(s.panic + P.blockedReal)
    const what = t.task ? 'and failed a to-do' : ''
    finish(s, item, 'blocked-real', 0, 0, `That was real! You blocked ${t.sender} ${what}`.trim())
  }
  return s
}

/** Pick up a call. Real calls are done; a scam call starts talking and panic climbs. */
export function answer(prev: DayState, uid: number): DayState {
  const s = clone(prev)
  const item = s.items.find((i) => i.uid === uid)
  if (!item || s.over) return prev
  const t = tplOf(item)
  if (t.channel !== 'call') return act(prev, uid)
  if (t.truth === 'real') {
    s.panic = clampPanic(s.panic + P.good)
    finish(s, item, 'good', 0, 0, `Talked to ${t.sender} ✓`)
    return s
  }
  if (item.answered) return prev
  item.answered = true
  item.expires = s.t + CALL_TALK_SECONDS
  s.panic = clampPanic(s.panic + P.answeredScam)
  emit(s, 'bad', `${t.sender} is talking fast… panic rising`)
  return s
}

export function revealFlag(prev: DayState, uid: number, flag: string): DayState {
  const item = prev.items.find((i) => i.uid === uid)
  if (!item || item.revealed.includes(flag) || !(flag in tplOf(item).flags)) return prev
  const s = clone(prev)
  const it = s.items.find((i) => i.uid === uid)!
  it.revealed.push(flag)
  emit(s, 'clue', tplOf(it).flags[flag])
  return s
}

/** Call the official number. Freezes this card's timer, but the rest of the phone keeps going. */
export function verify(prev: DayState, uid: number): DayState {
  const item = prev.items.find((i) => i.uid === uid)
  if (!item || item.verified || item.verifyUntil !== null || prev.over) return prev
  const s = clone(prev)
  const it = s.items.find((i) => i.uid === uid)!
  const d = DIFFICULTIES[s.difficulty].verify
  it.verifyUntil = s.t + d
  it.expires += d
  s.verifies++
  emit(s, 'info', `Calling the official number to check ${tplOf(it).sender}…`)
  return s
}

function pickTapTarget(s: DayState): LiveItem | undefined {
  return [...s.items].filter((i) => i.verifyUntil === null).sort((a, b) => a.expires - b.expires)[0]
}

export function tick(prev: DayState, dt: number, breathing: boolean): DayState {
  if (prev.over) return prev
  const s = clone(prev)
  const day = DAYS[s.dayIdx]
  const D = DIFFICULTIES[s.difficulty]
  s.t += dt

  // Arrivals.
  while (s.scriptIdx < day.script.length && day.script[s.scriptIdx].at <= s.t) {
    const id = day.script[s.scriptIdx++].id
    if (!s.offline.includes(id)) spawn(s, id)
  }
  if (s.t >= s.nextFillerAt) {
    const [r1, seed1] = rand(s.seed)
    const [r2, seed2] = rand(seed1)
    s.seed = seed2
    const [lo, hi] = day.fillerEvery
    s.nextFillerAt = s.t + (lo + (hi - lo) * r1) * D.spawnMult
    if (s.t < day.duration - 18 && s.items.length < MAX_ON_SCREEN - 1) {
      const live = new Set(s.items.map((i) => i.tplId))
      const pool = day.fillers.filter((f) => !live.has(f) && !s.offline.includes(f))
      if (pool.length) spawn(s, pool[Math.floor(r2 * pool.length)])
    }
  }

  // Verification calls finishing.
  for (const it of s.items) {
    if (it.verifyUntil !== null && s.t >= it.verifyUntil) {
      it.verifyUntil = null
      it.verified = true
      const t = tplOf(it)
      emit(s, t.truth === 'real' ? 'good' : 'bad', t.truth === 'real' ? `Verified: ${t.sender} is genuine.` : `Verified: ${t.sender} is a SCAM. The real company never sent it.`)
    }
  }

  // Timeouts.
  for (const it of [...s.items]) {
    if (it.verifyUntil !== null || s.t < it.expires) continue
    const t = tplOf(it)
    if (t.truth === 'real') {
      s.panic = clampPanic(s.panic + P.missed)
      finish(s, it, 'missed', 0, 0, t.task ? `Missed: ${t.preview}. To-do failed.` : `Missed ${t.sender}.`)
    } else if (t.channel === 'amma') {
      s.panic = clampPanic(s.panic + P.wrong)
      const fl = t.familyLoss ?? 0
      finish(s, it, 'bad', 0, fl, `You didn’t answer Amma in time. She paid ₹${fl.toLocaleString('en-IN')}.`)
    } else if (it.answered) {
      finish(s, it, 'expired', 0, 0, `${t.sender} hung up. You gave nothing away, but they’ll call someone else.`)
    } else finish(s, it, 'expired', 0, 0, `Ignored: ${t.preview}. Not reported.`)
    if (s.over) return s
  }

  // Panic.
  let rate = 0
  let scamsOnScreen = 0
  for (const it of s.items) {
    const t = tplOf(it)
    if (t.truth !== 'scam' || it.verifyUntil !== null) continue
    scamsOnScreen++
    if (it.answered) rate += P.activeScamCall * D.panicMult
    else rate += (t.urgent ? P.urgentScam : P.calmScam) * D.panicMult
  }
  rate -= scamsOnScreen ? P.decayBusy : P.decay
  rate += Math.max(0, s.items.length - 3) * P.overload * D.panicMult
  if (breathing) rate = -P.breathe
  s.panic = clampPanic(s.panic + rate * dt)
  s.peakPanic = Math.max(s.peakPanic, s.panic)

  // Panic tap: at 100 your thumb acts before your head does.
  if (s.panic >= PANIC_MAX) {
    s.panicTaps++
    s.panic = PANIC_AFTER_TAP
    const target = pickTapTarget(s)
    if (target) doAct(s, target, true)
    else emit(s, 'panic', 'Your hands are shaking. Breathe.')
    if (s.over) return s
  }

  // End of day.
  if (s.t >= day.duration) {
    for (const it of [...s.items]) {
      const t = tplOf(it)
      if (t.truth === 'real' && t.task) finish(s, it, 'missed', 0, 0, `Day over: ${t.preview} never got done.`)
      else finish(s, it, 'expired', 0, 0, `Day over: ${t.sender} left unanswered.`)
    }
    if (!s.over) s.over = 'time'
  }
  return s
}

/* ───────── Scoring ───────── */

/** What one resolved card is worth, and what it would have been worth handled perfectly. */
export function valueOf(r: Resolution): { got: number; ideal: number } {
  const t = TEMPLATES[r.tplId]
  if (t.truth === 'scam') {
    const ideal = 145
    if (r.verdict === 'good') return { got: 100 + Math.min(3, r.flagsFound) * 15, ideal }
    if (r.verdict === 'expired') return { got: 30, ideal }
    return { got: -150, ideal }
  }
  const ideal = 100
  if (r.verdict === 'good') return { got: 100, ideal }
  if (r.verdict === 'panic') return { got: 60, ideal }
  if (r.verdict === 'blocked-real') return { got: -50, ideal }
  return { got: 0, ideal }
}

export function summarizeDay(s: DayState): DaySummary {
  const day = DAYS[s.dayIdx]
  const scams = s.log.filter((r) => TEMPLATES[r.tplId].truth === 'scam')
  const reals = s.log.filter((r) => TEMPLATES[r.tplId].truth === 'real')
  const fell = scams.filter((r) => r.verdict === 'bad' || r.verdict === 'panic')
  const familyLoss = s.log.reduce((a, r) => a + r.familyLoss, 0)
  const tasksDone = s.tasksDone.length + (day.tasks.some((t) => t.id === 'amma-safe') && familyLoss === 0 && s.over === 'time' ? 1 : 0)
  let got = 0
  let ideal = 0
  for (const r of s.log) {
    const v = valueOf(r)
    got += v.got
    ideal += v.ideal
  }
  got -= s.panicTaps * 40
  const mistakes = [...fell, ...reals.filter((r) => r.verdict === 'missed' || r.verdict === 'blocked-real')]
  const lessons = [...new Set(mistakes.map((r) => TEMPLATES[r.tplId].lesson))].slice(0, 4)
  if (lessons.length < 2) for (const r of scams) if (lessons.length < 2 && !lessons.includes(TEMPLATES[r.tplId].lesson)) lessons.push(TEMPLATES[r.tplId].lesson)
  return {
    dayIdx: s.dayIdx,
    moneyStart: s.moneyStart,
    moneyEnd: s.money,
    scamsBlocked: scams.filter((r) => r.verdict === 'good').length,
    scamsFellFor: fell.length,
    realHandled: reals.filter((r) => r.verdict === 'good' || r.verdict === 'panic').length,
    realMissed: reals.filter((r) => r.verdict === 'missed' || r.verdict === 'blocked-real').length,
    tasksDone,
    tasksTotal: day.tasks.length,
    flagsFound: s.log.reduce((a, r) => a + r.flagsFound, 0),
    panicTaps: s.panicTaps,
    verifies: s.verifies,
    peakPanic: Math.round(s.peakPanic),
    familyLoss,
    hungUp: s.log.filter((r) => r.hungUp).length,
    perfectClues: scams.filter((r) => r.verdict === 'good' && r.flagsFound >= flagIds(TEMPLATES[r.tplId]).length).length,
    lessons,
    score: Math.round(got * DIFFICULTIES[s.difficulty].scoreMult),
    ratio: ideal ? Math.max(0, got) / ideal : 0,
    broke: s.over === 'broke',
    leads: [...new Set(scams.filter((r) => r.verdict === 'good' && r.flagsFound > 0).map((r) => RING_OF[r.tplId]?.id).filter((x): x is string => !!x))],
  }
}

/* ───────── The three-day run ───────── */

export function newRun(difficulty: Difficulty): RunState {
  return { version: 2, difficulty, dayIdx: 0, money: PLAYER.startMoney, days: [], finished: false, savedAt: Date.now(), busted: [], burned: [], nights: [] }
}

export function applyDay(run: RunState, d: DaySummary): RunState {
  const days = [...run.days.filter((x) => x.dayIdx !== d.dayIdx), d]
  const finished = d.broke || d.dayIdx >= DAYS.length - 1
  return { ...run, days, money: d.moneyEnd, dayIdx: finished ? run.dayIdx : d.dayIdx + 1, finished, savedAt: Date.now() }
}

export interface RunReport {
  score: number
  grade: 'S' | 'A' | 'B' | 'C' | 'D' | 'F'
  ending: Ending
  moneyLost: number
  familyLoss: number
  scamsBlocked: number
  scamsFellFor: number
  realMissed: number
  tasksDone: number
  tasksTotal: number
  flagsFound: number
  panicTaps: number
  verifies: number
  daysPlayed: number
  lessons: string[]
  ringsBusted: number
}

export function runReport(run: RunState): RunReport {
  const sum = (f: (d: DaySummary) => number) => run.days.reduce((a, d) => a + f(d), 0)
  const scamsFellFor = sum((d) => d.scamsFellFor)
  const familyLoss = sum((d) => d.familyLoss)
  const panicTaps = sum((d) => d.panicTaps)
  const realMissed = sum((d) => d.realMissed)
  const broke = run.days.some((d) => d.broke)
  const daysPlayed = run.days.length
  const avgRatio = daysPlayed ? run.days.reduce((a, d) => a + d.ratio, 0) / DAYS.length : 0
  const pct = avgRatio * 0.8 + (run.money / PLAYER.startMoney) * 0.2

  let grade: RunReport['grade'] = 'F'
  if (!broke) {
    if (pct >= 0.9 && scamsFellFor === 0 && familyLoss === 0) grade = 'S'
    else if (pct >= 0.78) grade = 'A'
    else if (pct >= 0.62) grade = 'B'
    else if (pct >= 0.45) grade = 'C'
    else if (pct >= 0.25) grade = 'D'
  }

  let ending: Ending
  if (broke || run.money < 5000) ending = ENDINGS.trapped
  else if (scamsFellFor === 0 && familyLoss === 0 && realMissed <= 1 && panicTaps === 0) ending = ENDINGS.guardian
  else if (scamsFellFor === 0 && familyLoss === 0 && realMissed >= 3) ending = ENDINGS.overblocker
  else if (panicTaps >= 3) ending = ENDINGS.burnout
  else if (scamsFellFor <= 2 && familyLoss === 0 && run.money >= 15000) ending = ENDINGS.closecall
  else ending = ENDINGS.hardlesson

  return {
    score: sum((d) => d.score) + Math.round((run.busted?.length ?? 0) * RING_BONUS * DIFFICULTIES[run.difficulty].scoreMult),
    ringsBusted: run.busted?.length ?? 0,
    grade,
    ending,
    moneyLost: PLAYER.startMoney - run.money,
    familyLoss,
    scamsBlocked: sum((d) => d.scamsBlocked),
    scamsFellFor,
    realMissed,
    tasksDone: sum((d) => d.tasksDone),
    tasksTotal: DAYS.reduce((a, d) => a + d.tasks.length, 0),
    flagsFound: sum((d) => d.flagsFound),
    panicTaps,
    verifies: sum((d) => d.verifies),
    daysPlayed,
    lessons: [...new Set(run.days.flatMap((d) => d.lessons))].slice(0, 6),
  }
}

/* ───────── Night Ops ───────── */

export const RING_BONUS = 250
export const TRACES_PER_NIGHT = 2

/** Leads you can still act on: found on any day, not yet busted or burned. */
export function openLeads(run: RunState): string[] {
  const done = new Set([...(run.busted ?? []), ...(run.burned ?? [])])
  return [...new Set(run.days.flatMap((d) => d.leads ?? []))].filter((id) => !done.has(id))
}

export function resolveBreach(run: RunState, ringId: string, success: boolean): RunState {
  if (success) return { ...run, busted: [...new Set([...(run.busted ?? []), ringId])], savedAt: Date.now() }
  return { ...run, burned: [...new Set([...(run.burned ?? []), ringId])], savedAt: Date.now() }
}

export function endNight(run: RunState, dayIdx: number): RunState {
  return { ...run, nights: [...new Set([...(run.nights ?? []), dayIdx])], savedAt: Date.now() }
}

export function earnedAchievements(run: RunState): string[] {
  const out: string[] = []
  const d = run.days
  if (d.some((x) => x.scamsBlocked > 0)) out.push('first_block')
  if (d.some((x) => x.perfectClues > 0)) out.push('eagle_eye')
  if (d.some((x) => x.hungUp > 0)) out.push('hang_up')
  if (d.reduce((a, x) => a + x.verifies, 0) >= 3) out.push('verifier')
  if (d.some((x) => x.panicTaps === 0 && !x.broke)) out.push('zen')
  if (d.some((x) => x.tasksDone === x.tasksTotal)) out.push('all_tasks')
  if (d.some((x) => x.dayIdx === 2 && x.familyLoss === 0 && !x.broke)) out.push('family_shield')
  const all = run.finished && d.length === DAYS.length && !d.some((x) => x.broke)
  if (all && d.every((x) => x.scamsFellFor === 0)) out.push('flawless')
  if (all && run.difficulty === 'cybercop') out.push('cybercop')
  if ((run.busted?.length ?? 0) >= 1) out.push('first_trace')
  if ((run.busted?.length ?? 0) >= 5) out.push('network_down')
  return out
}
