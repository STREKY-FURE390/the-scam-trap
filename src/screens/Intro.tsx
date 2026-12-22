import { AnimatePresence, motion } from 'framer-motion'
import { ArrowRight, Briefcase, FastForward, MapPin, Pause, Play, User, Volume2, VolumeX } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { sound } from '../audio/sound'
import { CinematicVideo } from '../components/CinematicVideo'
import { Caption, CineButton, IconButton } from '../components/ui'
import { DIFFICULTIES, PLAYER } from '../data/meta'
import { DAYS } from '../data/feed'
import type { RunState } from '../game/types'
import { useSettings } from '../settings'

const INTRO_CAPTIONS = [
  { at: 0, text: 'Bengaluru. 9:40 PM.' },
  { at: 4.4, text: 'Arjun Mehta, 24. Just another night scrolling his phone.' },
  { at: 8.4, text: '[Notification] “URGENT: Your bank account will be blocked today.”' },
  { at: 15.5, text: '[Phone ringing] Unknown number.' },
  { at: 18.2, text: '“Sir, I’m calling from your bank…”' },
  { at: 23.4, text: 'Fake payments. Fake websites. Real losses.' },
  { at: 27.2, text: 'This time, he fights back.' },
  { at: 29.5, text: 'THE SCAM TRAP' },
]

export function Intro({ paused, onDone }: { paused: boolean; onDone: () => void }) {
  const { settings, update } = useSettings()
  const [t, setT] = useState(0)
  const [dur] = useState(31.2)
  const [playing, setPlaying] = useState(true)
  const [phase, setPhase] = useState<'video' | 'tagline'>('video')
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    sound.duck(phase === 'video')
    return () => sound.duck(false)
  }, [phase])
  useEffect(() => {
    if (phase !== 'tagline') return
    sound.play('whoosh')
    const tm = window.setTimeout(onDone, 6500)
    return () => clearTimeout(tm)
  }, [phase, onDone])

  const toTagline = () => setPhase('tagline')
  const caption = [...INTRO_CAPTIONS].reverse().find((c) => t >= c.at)?.text ?? null

  return (
    <main className="relative h-dvh overflow-hidden bg-black" aria-label="Cinematic introduction">
      <AnimatePresence mode="wait">
        {phase === 'video' ? (
          <motion.div key="v" className="absolute inset-0" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 1.2 }}>
            {!failed ? (
              <CinematicVideo mode="play" withSound paused={paused || !playing} onTime={setT} onEnd={toTagline} onError={() => setFailed(true)} />
            ) : (
              <div className="absolute inset-0 grid place-items-center p-8 text-center text-white/60">
                <p>
                  The cinematic video could not be loaded.
                  <br />
                  <span className="font-mono text-xs">Expected at public/videos/scam-trap-cinematic.mp4</span>
                </p>
              </div>
            )}
            <Caption text={failed ? null : caption} show={settings.captions} />
            <div className="absolute inset-x-0 bottom-0 z-30 bg-gradient-to-t from-black to-transparent px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-10 sm:px-8">
              <div className="mx-auto flex max-w-5xl items-center gap-3">
                <IconButton label={playing ? 'Pause video' : 'Play video'} onClick={() => setPlaying((p) => !p)}>
                  {playing ? <Pause size={18} /> : <Play size={18} />}
                </IconButton>
                <IconButton label={settings.muted ? 'Unmute' : 'Mute'} onClick={() => update({ muted: !settings.muted })}>
                  {settings.muted ? <VolumeX size={18} /> : <Volume2 size={18} />}
                </IconButton>
                <div className="h-1 flex-1 overflow-hidden rounded-full bg-white/15" role="progressbar" aria-label="Intro progress" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round((t / dur) * 100)}>
                  <div className="h-full bg-alert" style={{ width: `${(t / dur) * 100}%` }} />
                </div>
                <CineButton onClick={toTagline} icon={<FastForward size={17} />}>
                  Skip intro
                </CineButton>
              </div>
            </div>
          </motion.div>
        ) : (
          <motion.section key="t" className="absolute inset-0 flex items-center justify-center px-6 text-center" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 1 }}>
            <div className="max-w-3xl">
              {['An ordinary day.', 'An unexpected message.', 'A dangerous mistake.'].map((line, i) => (
                <motion.p
                  key={line}
                  initial={{ opacity: 0, y: 16, filter: 'blur(8px)' }}
                  animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
                  transition={{ delay: 0.4 + i * 1.3, duration: 1 }}
                  className={`font-display text-5xl leading-tight tracking-wide sm:text-7xl ${i === 2 ? 'title-glow text-alert' : 'text-white'}`}
                >
                  {line}
                </motion.p>
              ))}
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 4.2 }}>
                <CineButton className="mt-10" onClick={onDone} icon={<ArrowRight size={18} />}>
                  Continue
                </CineButton>
              </motion.div>
            </div>
          </motion.section>
        )}
      </AnimatePresence>
    </main>
  )
}

/** Screen 3: who you are and what the next three days look like. */
export function Dossier({ run, onBegin }: { run: RunState; onBegin: () => void }) {
  const btn = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const t = window.setTimeout(() => btn.current?.focus(), 600)
    return () => clearTimeout(t)
  }, [])
  return (
    <main className="relative min-h-dvh overflow-hidden">
      <CinematicVideo mode="freeze" freezeAt={5.4} dim={0.7} blur />
      <div className="relative z-10 mx-auto flex min-h-dvh max-w-4xl flex-col justify-center px-4 py-10 sm:px-6">
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} className="label !text-alert">
          Difficulty: {DIFFICULTIES[run.difficulty].label}
        </motion.p>
        <motion.h1 initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="mt-1 font-display text-6xl tracking-wide sm:text-7xl">
          This is you
        </motion.h1>
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 }} className="glass mt-6 grid gap-5 rounded-2xl p-5 sm:grid-cols-[auto_1fr] sm:p-7">
          <div className="grid h-24 w-24 place-items-center rounded-xl border border-white/15 bg-black/40">
            <User size={48} className="text-white/70" />
          </div>
          <div>
            <div className="font-display text-4xl tracking-wide">{PLAYER.name}</div>
            <div className="mt-1 flex flex-wrap gap-x-5 gap-y-1 text-sm text-white/70">
              <span className="flex items-center gap-1.5">
                <MapPin size={14} /> {PLAYER.city}
              </span>
              <span className="flex items-center gap-1.5">
                <Briefcase size={14} /> {PLAYER.job}, {PLAYER.age}
              </span>
            </div>
            <p className="mt-3 max-w-xl text-white/75">
              Your phone buzzes all day. Most messages are real: your bank, your boss, your mum. Some are scams built to look exactly like them. You have to keep your life running <i>and</i> keep the scammers out, in real time, while the panic builds.
            </p>
          </div>
        </motion.div>
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.45 }} className="mt-4 grid gap-2 sm:grid-cols-3">
          <div className="glass rounded-xl p-3">
            <div className="label">Savings</div>
            <div className="font-mono text-2xl text-safe">₹{run.money.toLocaleString('en-IN')}</div>
            <div className="text-xs text-white/55">Hits ₹0 and the game is over.</div>
          </div>
          <div className="glass rounded-xl p-3">
            <div className="label">Panic</div>
            <div className="font-mono text-2xl text-cyan">0 / 100</div>
            <div className="text-xs text-white/55">At 100 your thumb taps before you think.</div>
          </div>
          <div className="glass rounded-xl p-3">
            <div className="label">To-dos</div>
            <div className="font-mono text-2xl text-amber">9</div>
            <div className="text-xs text-white/55">Real errands. Blocking everything fails them.</div>
          </div>
        </motion.div>
        <motion.ol initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.7 }} className="mt-4 grid gap-2 sm:grid-cols-3">
          {DAYS.map((d) => (
            <li key={d.id} className="rounded-lg border border-white/10 bg-black/40 px-3 py-2">
              <div className="font-mono text-[10px] text-alert">DAY {d.number}</div>
              <div className="text-sm leading-tight">{d.title}</div>
            </li>
          ))}
        </motion.ol>
        <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.9 }}>
          <CineButton ref={btn} variant="primary" className="mt-8 w-full sm:w-auto" onClick={onBegin} icon={<ArrowRight size={18} />}>
            Start Day 1
          </CineButton>
        </motion.div>
      </div>
    </main>
  )
}
