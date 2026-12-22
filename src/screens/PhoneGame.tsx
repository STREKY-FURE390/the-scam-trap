import { AnimatePresence, motion } from 'framer-motion'
import { CheckCircle2, Circle, Wind, XCircle } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { sound } from '../audio/sound'
import { formatClock, GameHud } from '../components/Hud'
import { CallScreen, FeedCard, InspectSheet } from '../components/Phone'
import { DAYS } from '../data/feed'
import { act, answer, CALL_TALK_SECONDS, flagIds, report, revealFlag, startDay, summarizeDay, tick, tplOf, verify } from '../game/sim'
import type { DayState, DaySummary, Difficulty, SimEvent } from '../game/types'
import { useSettings } from '../settings'

interface Props {
  dayIdx: number
  difficulty: Difficulty
  money: number
  paused: boolean
  onPause: () => void
  onDayEnd: (s: DaySummary) => void
  /** Rings taken down at night: their scams never arrive. */
  busted?: string[]
}

interface Floater {
  id: number
  text: string
  tone: 'good' | 'bad' | 'panic'
}

export function PhoneGame({ dayIdx, difficulty, money, paused, onPause, onDayEnd, busted = [] }: Props) {
  const day = DAYS[dayIdx]
  const [s, setS] = useState<DayState>(() => startDay(dayIdx, difficulty, money, Math.floor(Math.random() * 1e9), busted))
  const [openUid, setOpenUid] = useState<number | null>(null)
  const [selUid, setSelUid] = useState<number | null>(null)
  const [breathing, setBreathing] = useState(false)
  const [floaters, setFloaters] = useState<Floater[]>([])
  const { settings } = useSettings()
  const breathRef = useRef(false)
  breathRef.current = breathing
  const pausedRef = useRef(paused)
  pausedRef.current = paused

  // ── Game loop: real time, about 30 updates a second. ──
  useEffect(() => {
    let last = performance.now()
    const id = window.setInterval(() => {
      const now = performance.now()
      const dt = Math.min(0.25, (now - last) / 1000)
      last = now
      if (!pausedRef.current) setS((prev) => tick(prev, dt, breathRef.current))
    }, 33)
    return () => clearInterval(id)
  }, [])

  // Switching tabs pauses the day.
  const pauseCb = useRef(onPause)
  pauseCb.current = onPause
  useEffect(() => {
    const fn = () => document.visibilityState === 'hidden' && !pausedRef.current && pauseCb.current()
    document.addEventListener('visibilitychange', fn)
    return () => document.removeEventListener('visibilitychange', fn)
  }, [])

  // ── Day over → summary after a beat. ──
  const ended = useRef(false)
  const endCb = useRef(onDayEnd)
  endCb.current = onDayEnd
  useEffect(() => {
    if (!s.over || ended.current) return
    ended.current = true
    sound.play(s.over === 'broke' ? 'fail' : 'mission')
    const summary = summarizeDay(s)
    window.setTimeout(() => endCb.current(summary), 1600)
  }, [s])

  // ── Sounds + floating text for new events. ──
  const seen = useRef(0)
  useEffect(() => {
    const fresh = s.events.filter((e) => e.id > seen.current)
    if (!fresh.length) return
    seen.current = fresh[fresh.length - 1].id
    const add: Floater[] = []
    for (const e of fresh) {
      playFor(e)
      if (e.money) add.push({ id: e.id, text: `${e.money < 0 ? '−' : '+'}₹${Math.abs(e.money).toLocaleString('en-IN')}`, tone: 'bad' })
      else if (e.kind === 'good') add.push({ id: e.id, text: '✓', tone: 'good' })
      else if (e.kind === 'panic') add.push({ id: e.id, text: 'PANIC TAP', tone: 'panic' })
    }
    if (add.length) {
      setFloaters((f) => [...f, ...add])
      window.setTimeout(() => setFloaters((f) => f.filter((x) => !add.includes(x))), 1400)
    }
  }, [s.events])

  // ── Ringtone while a call is waiting. ──
  const ringing = s.items.find((i) => tplOf(i).channel === 'call' && !i.answered && i.verifyUntil === null)
  useEffect(() => {
    if (!ringing || paused) return
    return sound.ring(20000)
  }, [ringing?.uid, paused]) // eslint-disable-line react-hooks/exhaustive-deps

  // ── Heartbeat speeds up with panic. ──
  const panicRef = useRef(s.panic)
  panicRef.current = s.panic
  useEffect(() => {
    let id = 0
    const beat = () => {
      const p = panicRef.current
      if (p > 45 && !pausedRef.current) sound.play('heart')
      id = window.setTimeout(beat, 1300 - Math.min(1, p / 100) * 800)
    }
    beat()
    return () => clearTimeout(id)
  }, [])

  // ── Derived view. ──
  const feed = useMemo(() => [...s.items].filter((i) => !(tplOf(i).channel === 'call' && i.verifyUntil === null)).sort((a, b) => b.born - a.born), [s.items])
  const activeCall = s.items.find((i) => tplOf(i).channel === 'call' && i.answered) ?? ringing
  const open = openUid !== null ? s.items.find((i) => i.uid === openUid) : undefined
  const selected = feed.find((i) => i.uid === selUid) ?? feed[0]
  useEffect(() => {
    if (openUid !== null && !open) setOpenUid(null)
  }, [open, openUid])
  // Keep the highlighted card stable when new ones arrive; only move when it leaves.
  useEffect(() => {
    if (!feed.some((i) => i.uid === selUid)) setSelUid(feed[0]?.uid ?? null)
  }, [feed, selUid])

  const busy = breathing || !!s.over
  const run = useCallback((fn: (st: DayState) => DayState) => {
    if (busy) return
    setS((prev) => fn(prev))
  }, [busy])
  const trust = (uid: number) => run((st) => act(st, uid))
  const block = (uid: number) => {
    sound.play('swipe')
    run((st) => report(st, uid))
  }

  // ── Keyboard. ──
  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      if (paused) return
      const k = e.key
      if (k === ' ') {
        e.preventDefault()
        if (!e.repeat) setBreathing(true)
        return
      }
      if (busy) return
      const left = k === 'ArrowLeft' || k === 'a' || k === 'A'
      const right = k === 'ArrowRight' || k === 'd' || k === 'D'
      if (activeCall) {
        if (left) run((st) => report(st, activeCall.uid))
        if (right) run((st) => (activeCall.answered ? act(st, activeCall.uid) : answer(st, activeCall.uid)))
        if (left || right) e.preventDefault()
        return
      }
      if (open) {
        if (k === 'Escape' || k === 'Enter') {
          e.preventDefault()
          e.stopImmediatePropagation()
          setOpenUid(null)
        } else if (left) block(open.uid)
        else if (right) trust(open.uid)
        else if (k === 'v' || k === 'V') run((st) => verify(st, open.uid))
        else if (/^[1-9]$/.test(k)) {
          const ids = flagIds(tplOf(open))
          // number keys follow the order clues appear in the text
          const order = [...tplOf(open).body.matchAll(/\[\[(\w+)\|/g)].map((m) => m[1]).filter((f) => ids.includes(f))
          const f = order[Number(k) - 1]
          if (f) {
            sound.play('clue')
            run((st) => revealFlag(st, open.uid, f))
          }
        }
        return
      }
      if (!selected) return
      const idx = feed.indexOf(selected)
      if (k === 'ArrowDown' || k === 's' || k === 'S') {
        e.preventDefault()
        setSelUid(feed[Math.min(feed.length - 1, idx + 1)]?.uid ?? null)
      } else if (k === 'ArrowUp' || k === 'w' || k === 'W') {
        e.preventDefault()
        setSelUid(feed[Math.max(0, idx - 1)]?.uid ?? null)
      } else if (k === 'Enter') {
        e.preventDefault()
        setOpenUid(selected.uid)
      } else if (left) block(selected.uid)
      else if (right) trust(selected.uid)
      else if (k === 'v' || k === 'V') run((st) => verify(st, selected.uid))
    }
    const up = (e: KeyboardEvent) => {
      if (e.key === ' ') setBreathing(false)
    }
    window.addEventListener('keydown', down, true)
    window.addEventListener('keyup', up)
    return () => {
      window.removeEventListener('keydown', down, true)
      window.removeEventListener('keyup', up)
    }
  })
  useEffect(() => {
    if (paused) setBreathing(false)
  }, [paused])

  const progress = Math.min(1, s.t / day.duration)
  const clock = day.clockStart + (day.clockEnd - day.clockStart) * progress
  const blur = settings.reducedMotion === 'on' ? 0 : Math.max(0, (s.panic - 60) / 40) * 2.2
  const shaking = s.panic >= 80 && !breathing
  const familyLoss = s.log.reduce((a, r) => a + r.familyLoss, 0)
  const taskState = (id: string) => (s.tasksDone.includes(id) ? 'done' : s.tasksFailed.includes(id) || (id === 'amma-safe' && familyLoss > 0) ? 'failed' : 'pending')

  return (
    <main className="flex h-dvh flex-col overflow-hidden bg-[radial-gradient(ellipse_at_top,#141a26,#07080a_70%)]" aria-label={`Day ${day.number}: ${day.title}`}>
      <GameHud dayLabel={`Day ${day.number}/3 · ${day.title}`} clockMins={clock} progress={progress} money={s.money} panic={s.panic} onPause={onPause} />

      <div className="mx-auto flex w-full max-w-6xl flex-1 gap-5 overflow-hidden px-3 py-3 sm:px-5 sm:py-4">
        {/* To-do list: the real life you’re trying to run. */}
        <aside className="hidden w-64 shrink-0 flex-col gap-3 lg:flex">
          <section className="glass rounded-2xl p-4">
            <h2 className="label mb-3">Today’s to-do</h2>
            <ul className="space-y-3">
              {day.tasks.map((t) => {
                const st = taskState(t.id)
                return (
                  <li key={t.id} className="flex gap-2.5">
                    {st === 'done' ? <CheckCircle2 size={18} className="mt-0.5 shrink-0 text-safe" /> : st === 'failed' ? <XCircle size={18} className="mt-0.5 shrink-0 text-alert" /> : <Circle size={18} className="mt-0.5 shrink-0 text-white/35" />}
                    <span>
                      <span className={`block text-sm font-semibold ${st === 'done' ? 'text-safe line-through decoration-safe/50' : st === 'failed' ? 'text-alert' : ''}`}>{t.label}</span>
                      <span className="block text-xs leading-snug text-white/50">{t.hint}</span>
                    </span>
                  </li>
                )
              })}
            </ul>
          </section>
          <section className="glass rounded-2xl p-4 text-xs leading-relaxed text-white/60">
            <h2 className="label mb-2">Controls</h2>
            <p>
              <b className="text-safe">→ / drag right</b> trust it · <b className="text-alert">← / drag left</b> block it
            </p>
            <p>
              <b className="text-white">Tap / Enter</b> read it · <b className="text-white">1–9</b> mark clues
            </p>
            <p>
              <b className="text-cyan">V</b> verify on the official number · <b className="text-white">↑↓</b> select
            </p>
            <p>
              <b className="text-white">Hold Space</b> breathe (lowers panic, but you can’t act)
            </p>
          </section>
        </aside>

        {/* The phone. */}
        <div className="relative mx-auto flex h-full w-full max-w-[400px] flex-col">
          <MobileTasks tasks={day.tasks} state={taskState} />
          <div
            className={`relative flex-1 overflow-hidden rounded-[2.2rem] border-[6px] border-[#232833] bg-[#0b0d12] shadow-[0_30px_80px_-20px_rgba(0,0,0,0.9)] ${shaking && settings.reducedMotion !== 'on' ? 'shake' : ''}`}
          >
            <div className="flex items-center justify-between px-5 pb-1 pt-2.5 font-mono text-[0.7rem] text-white/60">
              <span>{formatClock(clock)}</span>
              <span className="h-4 w-20 rounded-full bg-black" aria-hidden />
              <span>{s.items.length ? `${s.items.length} new` : 'all clear'}</span>
            </div>
            <div className="h-[calc(100%-2rem)] transition-[filter] duration-300" style={{ filter: blur ? `blur(${blur}px)` : undefined }}>
              {feed.length === 0 && !activeCall ? (
                <div className="grid h-full place-items-center px-8 text-center text-sm text-white/35">
                  {s.over ? (s.over === 'broke' ? 'Account empty.' : 'Day over.') : 'Quiet for now. Something will buzz soon…'}
                </div>
              ) : (
                <ul className="no-scrollbar h-full space-y-2.5 overflow-y-auto px-3 pb-24 pt-2" aria-label="Notifications">
                  <AnimatePresence initial={false}>
                    {feed.map((it) => (
                      <FeedCard
                        key={it.uid}
                        item={it}
                        now={s.t}
                        selected={selected?.uid === it.uid}
                        disabled={busy}
                        onOpen={() => {
                          setSelUid(it.uid)
                          setOpenUid(it.uid)
                          sound.play('click')
                        }}
                        onTrust={() => trust(it.uid)}
                        onBlock={() => block(it.uid)}
                      />
                    ))}
                  </AnimatePresence>
                </ul>
              )}
            </div>

            {/* Panic tint. */}
            <div className="pointer-events-none absolute inset-0 z-10" style={{ background: `radial-gradient(ellipse at center, transparent 40%, rgba(255,46,77,${Math.max(0, (s.panic - 40) / 60) * 0.45}) 100%)` }} />

            <AnimatePresence>
              {open && !activeCall && (
                <InspectSheet
                  key={open.uid}
                  item={open}
                  now={s.t}
                  difficulty={difficulty}
                  onClose={() => setOpenUid(null)}
                  onFlag={(f) => {
                    sound.play('clue')
                    run((st) => revealFlag(st, open.uid, f))
                  }}
                  onVerify={() => run((st) => verify(st, open.uid))}
                  onTrust={() => trust(open.uid)}
                  onBlock={() => block(open.uid)}
                />
              )}
            </AnimatePresence>
            <AnimatePresence>
              {activeCall && (
                <CallScreen
                  key={activeCall.uid}
                  item={activeCall}
                  now={s.t}
                  talkSeconds={CALL_TALK_SECONDS}
                  onDecline={() => block(activeCall.uid)}
                  onAnswer={() => run((st) => answer(st, activeCall.uid))}
                  onGiveIn={() => run((st) => act(st, activeCall.uid))}
                />
              )}
            </AnimatePresence>

            {/* Breathing overlay. */}
            <AnimatePresence>
              {breathing && (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="absolute inset-0 z-40 grid place-items-center bg-[#06131a]/85 backdrop-blur-sm">
                  <div className="text-center">
                    <div className="breathe-circle mx-auto h-36 w-36 rounded-full border-2 border-cyan/70 bg-cyan/10 shadow-[0_0_60px_rgba(54,226,255,0.35)]" />
                    <p className="mt-6 font-display text-3xl tracking-widest text-cyan">Breathe</p>
                    <p className="mt-1 text-sm text-white/60">The phone can wait a few seconds. Scammers count on you not waiting.</p>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>

            {/* Floating results. */}
            <div className="pointer-events-none absolute inset-x-0 top-1/3 z-50 flex flex-col items-center">
              <AnimatePresence>
                {floaters.map((f) => (
                  <motion.div
                    key={f.id}
                    initial={{ opacity: 0, y: 20, scale: 0.8 }}
                    animate={{ opacity: 1, y: -30, scale: 1 }}
                    exit={{ opacity: 0, y: -70 }}
                    transition={{ duration: 0.5 }}
                    className={`font-display text-5xl tracking-wider drop-shadow-[0_4px_20px_rgba(0,0,0,0.9)] ${f.tone === 'good' ? 'text-safe' : 'text-alert'}`}
                  >
                    {f.text}
                  </motion.div>
                ))}
              </AnimatePresence>
            </div>

            <AnimatePresence>
              {s.over && (
                <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="absolute inset-0 z-[60] grid place-items-center bg-black/80">
                  <div className="text-center">
                    <p className="font-display text-5xl tracking-wider">{s.over === 'broke' ? 'Account drained' : 'Day over'}</p>
                    <p className="mt-2 font-mono text-sm text-white/60">{formatClock(clock)}</p>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </div>

          <button
            type="button"
            onPointerDown={(e) => {
              e.preventDefault()
              setBreathing(true)
            }}
            onPointerUp={() => setBreathing(false)}
            onPointerLeave={() => setBreathing(false)}
            onPointerCancel={() => setBreathing(false)}
            onContextMenu={(e) => e.preventDefault()}
            aria-label="Hold to breathe (or hold Space)"
            className={`mt-3 flex min-h-14 select-none items-center justify-center gap-2 rounded-2xl border font-display text-xl tracking-widest transition ${
              breathing ? 'border-cyan bg-cyan/25 text-cyan' : s.panic >= 75 ? 'border-alert bg-alert/15 text-white pulse-ring' : 'border-white/15 bg-white/[0.04] text-white/80'
            }`}
          >
            <Wind size={20} /> {breathing ? 'Breathing…' : 'Hold to breathe'} <span className="hidden font-mono text-xs opacity-60 sm:inline">(space)</span>
          </button>
        </div>

        {/* Live log. */}
        <aside className="hidden w-64 shrink-0 flex-col lg:flex">
          <section className="glass flex min-h-0 flex-1 flex-col rounded-2xl p-4">
            <h2 className="label mb-3">What just happened</h2>
            <ul className="no-scrollbar min-h-0 flex-1 space-y-2 overflow-y-auto" aria-live="polite">
              {[...s.events]
                .reverse()
                .filter((e) => e.kind !== 'arrive' && e.kind !== 'call')
                .map((e) => (
                  <motion.li
                    key={e.id}
                    initial={{ opacity: 0, x: 12 }}
                    animate={{ opacity: 1, x: 0 }}
                    className={`rounded-lg border px-2.5 py-2 text-xs leading-snug ${
                      e.kind === 'good' ? 'border-safe/30 text-[#b4ffdc]' : e.kind === 'bad' || e.kind === 'panic' ? 'border-alert/40 text-[#ffc2cb]' : e.kind === 'clue' ? 'border-amber/30 text-[#ffe0a8]' : 'border-white/10 text-white/60'
                    }`}
                  >
                    {e.text}
                  </motion.li>
                ))}
            </ul>
          </section>
        </aside>
      </div>
    </main>
  )
}

function MobileTasks({ tasks, state }: { tasks: { id: string; label: string }[]; state: (id: string) => 'done' | 'failed' | 'pending' }) {
  return (
    <ul className="mb-2 flex gap-1.5 overflow-x-auto no-scrollbar lg:hidden" aria-label="Today’s to-do">
      {tasks.map((t) => {
        const st = state(t.id)
        return (
          <li key={t.id} className={`flex shrink-0 items-center gap-1 rounded-full border px-2.5 py-1 text-[0.7rem] ${st === 'done' ? 'border-safe/50 text-safe' : st === 'failed' ? 'border-alert/50 text-alert' : 'border-white/15 text-white/70'}`}>
            {st === 'done' ? <CheckCircle2 size={12} /> : st === 'failed' ? <XCircle size={12} /> : <Circle size={12} />}
            {t.label}
          </li>
        )
      })}
    </ul>
  )
}

function playFor(e: SimEvent) {
  switch (e.kind) {
    case 'arrive':
      sound.play('notify')
      break
    case 'good':
      sound.play('success')
      break
    case 'bad':
      sound.play(e.money ? 'cash' : 'fail')
      break
    case 'panic':
      sound.play('warning')
      break
    case 'info':
      sound.play('buzz')
      break
    case 'call':
    case 'clue':
      break
  }
}
