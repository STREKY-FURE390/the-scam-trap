import { motion } from 'framer-motion'
import { Award, BookOpen, Clapperboard, Play, RotateCcw, Settings as Cog } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { CinematicVideo } from '../components/CinematicVideo'
import { CineButton } from '../components/ui'
import { MOMENTS } from '../data/assets'
import { ACHIEVEMENTS, DIFFICULTIES } from '../data/meta'
import type { CitySave } from '../game/storage'

export function MainMenu({
  save,
  achievements,
  onStart,
  onContinue,
  onHowTo,
  onSettings,
  onCredits,
}: {
  save: CitySave | null
  achievements: string[]
  onStart: () => void
  onContinue: () => void
  onHowTo: () => void
  onSettings: () => void
  onCredits: () => void
}) {
  const first = useRef<HTMLButtonElement>(null)
  const [videoOk, setVideoOk] = useState(true)
  useEffect(() => first.current?.focus(), [])
  return (
    <main className="relative min-h-dvh overflow-hidden">
      {videoOk ? (
        <CinematicVideo mode="loop" segment={MOMENTS.menuLoop} dim={0.35} onError={() => setVideoOk(false)} />
      ) : (
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_70%_30%,rgb(255_46_77/0.25),transparent_50%),radial-gradient(circle_at_20%_80%,rgb(54_226_255/0.15),transparent_45%)]" />
      )}
      <div className="absolute inset-0 bg-gradient-to-r from-black via-black/70 to-transparent" />
      <div className="relative z-10 flex min-h-dvh flex-col justify-center px-6 py-10 sm:px-14 lg:px-24">
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.3 }} className="label !text-alert">
          An open-world hacking game
        </motion.p>
        <motion.h1
          initial={{ opacity: 0, y: 30, filter: 'blur(12px)' }}
          animate={{ opacity: 1, y: 0, filter: 'blur(0px)' }}
          transition={{ duration: 1.2, delay: 0.2 }}
          className="title-glow mt-2 font-display text-[clamp(4.2rem,14vw,10rem)] leading-[0.85] tracking-wide text-white"
        >
          The Scam
          <br />
          <span className="text-alert">Trap</span>
        </motion.h1>
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.9 }} className="cyan-glow mt-4 font-mono text-sm tracking-[0.25em] text-cyan sm:text-base">
          “ONE CLICK CAN COST EVERYTHING.”
        </motion.p>

        <motion.nav
          aria-label="Main menu"
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: 1.1 }}
          className="mt-10 flex w-full max-w-sm flex-col gap-3"
        >
          <CineButton ref={first} variant="primary" onClick={onStart} icon={<Play size={18} />}>
            Start Game
          </CineButton>
          <CineButton onClick={onContinue} disabled={!save} icon={<RotateCcw size={18} />}>
            Continue Game
          </CineButton>
          {save && (
            <p className="-mt-1 text-center font-mono text-xs text-white/50">
              {DIFFICULTIES[save.world.difficulty].label} · {save.world.busted.length} rings offline · {new Date(save.savedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
            </p>
          )}
          <div className="grid grid-cols-3 gap-2">
            <CineButton className="!px-2 !text-base" onClick={onHowTo} icon={<BookOpen size={16} />}>
              How to play
            </CineButton>
            <CineButton className="!px-2 !text-base" onClick={onSettings} icon={<Cog size={16} />}>
              Settings
            </CineButton>
            <CineButton className="!px-2 !text-base" onClick={onCredits} icon={<Clapperboard size={16} />}>
              Credits
            </CineButton>
          </div>
        </motion.nav>

        <div className="mt-8 flex items-center gap-2 font-mono text-xs text-white/45">
          <Award size={14} className="text-amber" /> Achievements {achievements.length}/{ACHIEVEMENTS.length}
        </div>
      </div>
      <p className="absolute bottom-3 left-0 right-0 z-10 px-4 text-center font-mono text-[10px] uppercase tracking-widest text-white/30">
        A fictional simulation for cyber-safety education · no real banks · no data collected
      </p>
    </main>
  )
}
