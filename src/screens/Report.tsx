import { motion } from 'framer-motion'
import { Award, Home, RotateCcw, ShieldCheck } from 'lucide-react'
import { useEffect, useState } from 'react'
import { sound } from '../audio/sound'
import { CinematicVideo } from '../components/CinematicVideo'
import { CineButton, rupees } from '../components/ui'
import { MOMENTS } from '../data/assets'
import { ACHIEVEMENTS, DIFFICULTIES } from '../data/meta'
import { DAYS } from '../data/feed'
import { RINGS } from '../data/rings'
import { runReport } from '../game/sim'
import type { RunState } from '../game/types'

const GRADE_COLOR: Record<string, string> = { S: 'text-cyan', A: 'text-safe', B: 'text-safe', C: 'text-amber', D: 'text-amber', F: 'text-alert' }

export function Report({ run, earned, onReplay, onMenu }: { run: RunState; earned: string[]; onReplay: () => void; onMenu: () => void }) {
  const sum = runReport(run)
  const [phase, setPhase] = useState<'finale' | 'report'>('finale')
  const good = sum.ending.tone === 'good'
  useEffect(() => {
    if (phase === 'report') sound.play(good ? 'mission' : 'fail')
  }, [phase, good])

  if (phase === 'finale')
    return (
      <main className="relative h-dvh overflow-hidden" aria-label="Finale">
        <CinematicVideo mode="play" withSound segment={good ? MOMENTS.goodFinale : MOMENTS.badFinale} onEnd={() => setPhase('report')} onError={() => setPhase('report')} />
        <div className="absolute inset-0 z-10 flex flex-col items-center justify-end px-6 pb-28 text-center">
          <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.6 }} className="label !text-alert">
            Ending
          </motion.p>
          <motion.h1
            initial={{ opacity: 0, letterSpacing: '0.4em' }}
            animate={{ opacity: 1, letterSpacing: '0.08em' }}
            transition={{ delay: 0.8, duration: 1.6 }}
            className={`font-display text-6xl sm:text-8xl ${good ? 'cyan-glow text-white' : 'title-glow text-alert'}`}
          >
            {sum.ending.title}
          </motion.h1>
        </div>
        <div className="absolute bottom-6 right-6 z-20">
          <CineButton onClick={() => setPhase('report')}>Skip to report</CineButton>
        </div>
      </main>
    )

  const rows: [string, string, string?][] = [
    ['Total score', sum.score.toLocaleString('en-IN')],
    ['Savings protected', rupees(run.money), 'text-safe'],
    ['Money lost', rupees(sum.moneyLost), sum.moneyLost ? 'text-alert' : undefined],
    ['Amma lost', rupees(sum.familyLoss), sum.familyLoss ? 'text-alert' : undefined],
    ['Scams blocked', String(sum.scamsBlocked), 'text-safe'],
    ['Scams fallen for', String(sum.scamsFellFor), sum.scamsFellFor ? 'text-alert' : undefined],
    ['Real ones missed / blocked', String(sum.realMissed), sum.realMissed ? 'text-amber' : undefined],
    ['To-dos done', `${sum.tasksDone}/${sum.tasksTotal}`],
    ['Clues found', String(sum.flagsFound), 'text-amber'],
    ['Panic taps', String(sum.panicTaps), sum.panicTaps ? 'text-alert' : undefined],
    ['Days survived', `${sum.daysPlayed}/${DAYS.length}`],
    ['Scam rings taken down', `${sum.ringsBusted}/${RINGS.length}`, sum.ringsBusted ? 'text-safe' : undefined],
  ]

  return (
    <main className="relative min-h-dvh overflow-x-hidden">
      <CinematicVideo mode="freeze" freezeAt={good ? 30.6 : 21.5} dim={0.8} blur />
      <div className="relative z-10 mx-auto max-w-5xl px-4 py-10 sm:px-6">
        <motion.header initial={{ opacity: 0, y: -10 }} animate={{ opacity: 1, y: 0 }} className="border-b border-white/15 pb-5">
          <p className="label">{DIFFICULTIES[run.difficulty].label} · Final</p>
          <h1 className="mt-1 font-display text-5xl tracking-wide sm:text-7xl">Three days on your phone</h1>
        </motion.header>

        <div className="mt-6 grid gap-5 lg:grid-cols-[auto_1fr]">
          <motion.div
            initial={{ scale: 2, rotate: -20, opacity: 0 }}
            animate={{ scale: 1, rotate: -6, opacity: 1 }}
            transition={{ type: 'spring', damping: 11, stiffness: 120, delay: 0.3 }}
            className={`mx-auto grid h-44 w-44 place-items-center rounded-2xl border-4 border-current ${GRADE_COLOR[sum.grade]}`}
            aria-label={`Grade ${sum.grade}`}
          >
            <div className="text-center">
              <div className="font-display text-[7rem] leading-[0.8]">{sum.grade}</div>
              <div className="label !text-current">Grade</div>
            </div>
          </motion.div>
          <motion.section initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5 }} className="glass rounded-2xl p-5 sm:p-6">
            <div className="label !text-alert">Final ending</div>
            <h2 className={`font-display text-4xl tracking-wide sm:text-5xl ${good ? 'text-cyan' : sum.ending.tone === 'bad' ? 'text-alert' : 'text-amber'}`}>{sum.ending.title}</h2>
            <p className="mt-2 text-lg leading-relaxed text-white/85">{sum.ending.text}</p>
          </motion.section>
        </div>

        <motion.dl initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.7 }} className="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-5">
          {rows.map(([k, v, c]) => (
            <div key={k} className="rounded-xl border border-white/10 bg-black/45 p-3">
              <dt className="text-[11px] uppercase tracking-wider text-white/50">{k}</dt>
              <dd className={`mt-0.5 font-mono text-xl ${c ?? 'text-white'}`}>{v}</dd>
            </div>
          ))}
        </motion.dl>

        <div className="mt-5 grid gap-5 lg:grid-cols-2">
          <section className="glass rounded-2xl p-5">
            <h3 className="mb-3 flex items-center gap-2 font-display text-2xl tracking-wider">
              <ShieldCheck size={20} className="text-cyan" /> Cyber safety lessons learned
            </h3>
            <ul className="space-y-2">
              {sum.lessons.map((l) => (
                <li key={l} className="flex gap-2 text-white/85">
                  <span className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-cyan" />
                  {l}
                </li>
              ))}
            </ul>
            <p className="mt-4 rounded-lg border border-alert/30 bg-alert/5 p-3 text-sm text-white/80">
              In real life in India, report cyber fraud right away on the national helpline <strong className="text-white">1930</strong> or at <strong className="text-white">cybercrime.gov.in</strong>, and call your bank on the number printed on your card.
            </p>
          </section>
          <section className="glass rounded-2xl p-5">
            <h3 className="mb-3 flex items-center gap-2 font-display text-2xl tracking-wider">
              <Award size={20} className="text-amber" /> Achievements
            </h3>
            <ul className="grid gap-2 sm:grid-cols-2">
              {ACHIEVEMENTS.map((a) => {
                const got = earned.includes(a.id)
                return (
                  <li key={a.id} className={`rounded-lg border p-2.5 ${got ? 'border-amber/50 bg-amber/10' : 'border-white/10 opacity-45'}`}>
                    <div className={`text-sm font-semibold ${got ? 'text-amber' : 'text-white/70'}`}>
                      {got ? '★' : '☆'} {a.title}
                    </div>
                    <div className="text-xs text-white/60">{a.desc}</div>
                  </li>
                )
              })}
            </ul>
          </section>
        </div>

        <div className="mt-8 flex flex-wrap gap-3">
          <CineButton variant="primary" onClick={onReplay} icon={<RotateCcw size={18} />}>
            Play again
          </CineButton>
          <CineButton onClick={onMenu} icon={<Home size={18} />}>
            Main menu
          </CineButton>
        </div>
      </div>
    </main>
  )
}
