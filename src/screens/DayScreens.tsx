import { motion } from 'framer-motion'
import { ArrowRight, CheckCircle2, Crosshair, Gamepad2, ListTodo, Moon, RotateCcw, Skull } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { CinematicVideo } from '../components/CinematicVideo'
import { CineButton, rupees } from '../components/ui'
import { DAYS } from '../data/feed'
import { RINGS } from '../data/rings'
import type { DaySummary } from '../game/types'

const FREEZE = [9.6, 19.5, 26.0]

/** Before each day: what you need to get done and what's new. */
export function DayBriefing({ dayIdx, money, onStart, busted = [] }: { dayIdx: number; money: number; onStart: () => void; busted?: string[] }) {
  const day = DAYS[dayIdx]
  const down = RINGS.filter((r) => busted.includes(r.id))
  const btn = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const t = window.setTimeout(() => btn.current?.focus(), 500)
    return () => clearTimeout(t)
  }, [])
  return (
    <main className="relative min-h-dvh overflow-hidden">
      <CinematicVideo mode="freeze" freezeAt={FREEZE[dayIdx]} dim={0.72} blur />
      <div className="relative z-10 mx-auto flex min-h-dvh max-w-3xl flex-col justify-center px-4 py-10 sm:px-6">
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="label !text-alert">
          Day {day.number} of {DAYS.length} · savings {rupees(money)}
        </motion.p>
        <motion.h1 initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="mt-1 font-display text-5xl leading-none tracking-wide sm:text-7xl">
          {day.title}
        </motion.h1>
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.2 }} className="mt-2 font-mono text-sm text-cyan">
          {day.subtitle}
        </motion.p>
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 }} className="mt-4 max-w-2xl text-lg text-white/80">
          {day.briefing}
        </motion.p>
        <div className="mt-6 grid gap-3 sm:grid-cols-2">
          <motion.section initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.4 }} className="glass rounded-2xl p-4">
            <h2 className="label mb-2 flex items-center gap-1.5">
              <ListTodo size={13} /> Get these done
            </h2>
            <ul className="space-y-2">
              {day.tasks.map((t) => (
                <li key={t.id} className="text-sm">
                  <b>{t.label}</b>
                  <span className="block text-xs text-white/55">{t.hint}</span>
                </li>
              ))}
            </ul>
          </motion.section>
          <motion.section initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.5 }} className="glass rounded-2xl p-4">
            <h2 className="label mb-2 flex items-center gap-1.5">
              <Gamepad2 size={13} /> New today
            </h2>
            <ul className="space-y-2 text-sm text-white/80">
              {day.teaches.map((t) => (
                <li key={t} className="flex gap-2">
                  <span className="text-alert">▸</span>
                  {t}
                </li>
              ))}
            </ul>
          </motion.section>
        </div>
        {down.length > 0 && (
          <motion.section initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.6 }} className="mt-3 rounded-2xl border border-safe/30 bg-safe/5 p-4">
            <h2 className="label mb-2 flex items-center gap-1.5 !text-safe">
              <Skull size={13} /> Offline because of you
            </h2>
            <p className="text-sm text-white/80">{down.map((r) => r.name).join(', ')}. Their scams won’t reach your phone today.</p>
          </motion.section>
        )}
        <p className="mt-4 font-mono text-xs text-white/45">The day lasts about {Math.round(day.duration / 60 * 10) / 10} minutes in real time. The clock doesn’t stop while you read.</p>
        <CineButton ref={btn} variant="primary" className="mt-6 w-full sm:w-auto" onClick={onStart} icon={<ArrowRight size={18} />}>
          Unlock the phone
        </CineButton>
      </div>
    </main>
  )
}

/** After each day: what happened, in numbers, plus the lessons from your mistakes. */
export function DayResult({ summary, onNext, onRetry }: { summary: DaySummary; last?: boolean; onNext: () => void; onRetry: () => void }) {
  const leads = RINGS.filter((r) => summary.leads?.includes(r.id))
  const day = DAYS[summary.dayIdx]
  const btn = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const t = window.setTimeout(() => btn.current?.focus(), 600)
    return () => clearTimeout(t)
  }, [])
  const lost = summary.moneyStart - summary.moneyEnd
  const rows: [string, string, string?][] = [
    ['Scams blocked', String(summary.scamsBlocked), 'text-safe'],
    ['Scams you fell for', String(summary.scamsFellFor), summary.scamsFellFor ? 'text-alert' : 'text-safe'],
    ['Money lost', lost ? `−${rupees(lost)}` : '₹0', lost ? 'text-alert' : 'text-safe'],
    ['To-dos done', `${summary.tasksDone}/${summary.tasksTotal}`, summary.tasksDone === summary.tasksTotal ? 'text-safe' : 'text-amber'],
    ['Real messages missed / blocked', String(summary.realMissed), summary.realMissed ? 'text-amber' : 'text-safe'],
    ['Clues found', String(summary.flagsFound), 'text-amber'],
    ['Panic taps', String(summary.panicTaps), summary.panicTaps ? 'text-alert' : 'text-safe'],
    ['Peak panic', `${summary.peakPanic}`, summary.peakPanic >= 75 ? 'text-alert' : undefined],
  ]
  if (summary.familyLoss) rows.splice(3, 0, ['Amma lost', `−${rupees(summary.familyLoss)}`, 'text-alert'])
  return (
    <main className="relative min-h-dvh overflow-y-auto">
      <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="label !text-alert">
          Day {day.number} · {summary.broke ? 'account drained' : 'complete'}
        </motion.p>
        <motion.h1 initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} className="mt-1 font-display text-5xl tracking-wide sm:text-6xl">
          {summary.broke ? 'They emptied it.' : summary.scamsFellFor === 0 && summary.familyLoss === 0 ? 'Not today, scammers.' : 'That one hurt.'}
        </motion.h1>
        <div className="mt-2 font-mono text-sm text-white/60">
          Score <span className="text-white">{summary.score.toLocaleString('en-IN')}</span> · Savings <span className="text-safe">{rupees(summary.moneyEnd)}</span>
        </div>
        <motion.dl initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }} className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-3">
          {rows.map(([k, v, c]) => (
            <div key={k} className="glass rounded-xl p-3">
              <dt className="text-xs text-white/55">{k}</dt>
              <dd className={`font-mono text-2xl ${c ?? 'text-white'}`}>{v}</dd>
            </div>
          ))}
        </motion.dl>
        <motion.section initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.4 }} className="glass mt-4 rounded-2xl p-4">
          <h2 className="label mb-2">What today taught you</h2>
          <ul className="space-y-2">
            {summary.lessons.map((l) => (
              <li key={l} className="flex gap-2 text-sm text-white/85">
                <CheckCircle2 size={16} className="mt-0.5 shrink-0 text-cyan" /> {l}
              </li>
            ))}
          </ul>
        </motion.section>
        {!summary.broke && (
          <motion.section initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 }} className="mt-4 rounded-2xl border border-cyan/30 bg-cyan/5 p-4">
            <h2 className="label mb-2 flex items-center gap-1.5 !text-cyan">
              <Crosshair size={13} /> Leads for tonight
            </h2>
            <p className="text-sm text-white/80">
              {leads.length
                ? `Your reports gave the Cyber Cell ${leads.length} lead${leads.length > 1 ? 's' : ''}: ${leads.map((r) => r.codename).join(', ')}.`
                : 'No new leads. Tap at least one clue on a scam before you block it, and the Cyber Cell can trace who sent it.'}
            </p>
          </motion.section>
        )}
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
          <CineButton ref={btn} variant="primary" onClick={onNext} icon={summary.broke ? <ArrowRight size={18} /> : <Moon size={18} />}>
            {summary.broke ? 'See final report' : 'Night Ops'}
          </CineButton>
          {!summary.broke && (
            <CineButton onClick={onRetry} icon={<RotateCcw size={18} />}>
              Replay this day
            </CineButton>
          )}
        </div>
      </div>
    </main>
  )
}
