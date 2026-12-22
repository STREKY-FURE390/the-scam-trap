import { motion } from 'framer-motion'
import { ArrowRight, Camera, Home, PhoneOff, RotateCcw, Server, Smartphone } from 'lucide-react'
import { useEffect, useRef } from 'react'
import { CinematicVideo } from '../components/CinematicVideo'
import { CineButton, rupees } from '../components/ui'
import { MOMENTS } from '../data/assets'
import { ACHIEVEMENTS, DIFFICULTIES } from '../data/meta'
import { RINGS } from '../data/rings'
import type { Difficulty } from '../game/types'
import { CITY_DIFF, cityReport, type WorldState } from '../world/rules'

/** Before the night: who you are, what to do, how to do it. */
export function CityBriefing({ difficulty, onStart }: { difficulty: Difficulty; onStart: () => void }) {
  const btn = useRef<HTMLButtonElement>(null)
  useEffect(() => btn.current?.focus(), [])
  const D = CITY_DIFF[difficulty]
  const steps = [
    { icon: PhoneOff, title: 'Cut scam calls', text: 'A red beam marks someone being scammed. Run or drive there, aim at them and hack the call before they pay.' },
    { icon: Camera, title: 'Hack street cameras', text: 'Cameras on corner poles show you nearby scam callers on the map.' },
    { icon: Smartphone, title: 'Clone callers’ phones', text: `Callers stand still with a phone to their ear. Cut calls and cloned phones are leads. ${D.leadsNeeded === 1 ? 'One lead finds' : `${D.leadsNeeded} leads find`} a ring’s hideout.` },
    { icon: Server, title: 'Breach the hideout', text: 'A cyan beam marks the door. Break into the server and the whole ring goes silent.' },
  ]
  return (
    <main className="relative min-h-dvh overflow-hidden">
      <CinematicVideo mode="freeze" freezeAt={26} dim={0.75} blur />
      <div className="relative z-10 mx-auto flex min-h-dvh max-w-4xl flex-col justify-center px-4 py-10 sm:px-6">
        <h1 className="font-display text-5xl leading-none tracking-wide sm:text-7xl">Tonight, you call them.</h1>
        <p className="mt-4 max-w-2xl text-lg text-white/80">
          You are Arjun Mehta. Last month a fake bank call nearly emptied your account. Eight scam rings are working this city, and the Cyber Cell gave you a phone that can get inside theirs. Take <b className="text-cyan">{D.goal} rings</b> offline before the city loses{' '}
          <b className="text-alert">{rupees(D.lossLimit)}</b>.
        </p>
        <ul className="mt-6 grid gap-3 sm:grid-cols-2">
          {steps.map((s, i) => (
            <motion.li key={s.title} initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 + i * 0.08 }} className="glass flex gap-3 rounded-2xl p-4">
              <s.icon size={22} className="mt-0.5 shrink-0 text-cyan" />
              <span>
                <b>{s.title}</b>
                <span className="block text-sm text-white/70">{s.text}</span>
              </span>
            </motion.li>
          ))}
        </ul>
        <CineButton ref={btn} variant="primary" className="mt-7 w-full sm:w-auto sm:self-start" onClick={onStart} icon={<ArrowRight size={18} />}>
          Enter the city
        </CineButton>
      </div>
    </main>
  )
}

/** After the night: result, numbers and the real-life rules behind each scam. */
export function CityEnd({ world, earned, onReplay, onMenu }: { world: WorldState; earned: string[]; onReplay: () => void; onMenu: () => void }) {
  const r = cityReport(world)
  const won = world.over === 'win'
  const mins = Math.floor(world.t / 60)
  const rows: [string, string, string?][] = [
    ['Rings offline', `${world.busted.length}/${CITY_DIFF[world.difficulty].goal}`, 'text-cyan'],
    ['Scam calls cut', String(world.callsCut), 'text-safe'],
    ['Victims who paid', String(world.victimsLost), world.victimsLost ? 'text-alert' : 'text-safe'],
    ['Money saved', rupees(world.saved), 'text-safe'],
    ['City losses', rupees(world.stolen), world.stolen ? 'text-alert' : 'text-safe'],
    ['Phones cloned', String(world.hackedCallers.length)],
    ['Cameras hacked', String(world.hackedCams.length)],
    ['Time on the street', `${mins}m ${Math.floor(world.t % 60)}s`],
  ]
  // Lessons from calls you missed first, then from rings you took down.
  const lessons = [...new Set([...world.lessons, ...RINGS.filter((x) => world.busted.includes(x.id)).map((x) => x.lesson)])].slice(0, 5)
  return (
    <main className="relative min-h-dvh overflow-hidden">
      <div className="fixed inset-0">
        <CinematicVideo mode="loop" segment={won ? MOMENTS.goodFinale : MOMENTS.badFinale} dim={0.8} />
      </div>
      <div className="relative z-10 mx-auto max-w-4xl px-4 py-10 sm:px-6">
        <div className="flex items-start justify-between gap-4">
          <div>
            <p className="text-sm text-white/60">{DIFFICULTIES[world.difficulty].label}</p>
            <h1 className={`font-display text-6xl leading-none tracking-wide sm:text-7xl ${won ? 'text-white' : 'text-alert'}`}>{r.title}</h1>
            <p className="mt-3 max-w-xl text-white/80">{r.line}</p>
          </div>
          <div className="glass grid h-28 w-28 shrink-0 place-items-center rounded-2xl" aria-label={`Grade ${r.grade}`}>
            <span className={`font-display text-7xl leading-none ${won ? 'text-safe' : 'text-alert'}`}>{r.grade}</span>
          </div>
        </div>
        <dl className="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-4">
          {rows.map(([k, v, c]) => (
            <div key={k} className="glass rounded-xl p-3">
              <dt className="text-xs text-white/60">{k}</dt>
              <dd className={`font-mono text-xl ${c ?? ''}`}>{v}</dd>
            </div>
          ))}
        </dl>
        {lessons.length > 0 && (
          <section className="glass mt-4 rounded-2xl p-4">
            <h2 className="font-display text-2xl tracking-wide">What beats these scams in real life</h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-sm text-white/85">
              {lessons.map((l) => (
                <li key={l}>{l}</li>
              ))}
            </ul>
            <p className="mt-3 text-sm text-white/70">
              In India, report cyber fraud right away: call <b className="text-white">1930</b> or visit <b className="text-white">cybercrime.gov.in</b>.
            </p>
          </section>
        )}
        <section className="mt-4">
          <h2 className="font-display text-2xl tracking-wide">
            Achievements {earned.length}/{ACHIEVEMENTS.length}
          </h2>
          <ul className="mt-2 grid gap-2 sm:grid-cols-2">
            {ACHIEVEMENTS.map((a) => (
              <li key={a.id} className={`rounded-xl border p-3 text-sm ${earned.includes(a.id) ? 'border-amber/50 bg-amber/10' : 'border-white/10 text-white/45'}`}>
                <b>{a.title}</b>
                <span className="block text-xs">{a.desc}</span>
              </li>
            ))}
          </ul>
        </section>
        <div className="mt-6 flex flex-col gap-3 sm:flex-row">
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
