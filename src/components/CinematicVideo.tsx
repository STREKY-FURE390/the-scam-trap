import { motion } from 'framer-motion'
import { Film, HeartHandshake, ShieldAlert, ShieldCheck } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { LETTERBOX_UNTIL, MAIN_VIDEO } from '../data/assets'
import { useSettings } from '../settings'

interface Props {
  src?: string
  /** play: once through the segment; loop: repeat it; freeze: still frame. */
  mode: 'play' | 'loop' | 'freeze'
  segment?: [number, number]
  freezeAt?: number
  paused?: boolean
  withSound?: boolean
  dim?: number
  blur?: boolean
  onEnd?: () => void
  onTime?: (t: number) => void
  onError?: () => void
}

/**
 * Plays a moment of a (portrait) cinematic. A blurred copy fills the frame
 * behind it so the shot works on any screen shape.
 */
export function CinematicVideo({ src = MAIN_VIDEO, mode, segment, freezeAt = 0, paused, withSound, dim = 0, blur, onEnd, onTime, onError }: Props) {
  const fg = useRef<HTMLVideoElement>(null)
  const bg = useRef<HTMLVideoElement>(null)
  const ended = useRef(false)
  const { settings } = useSettings()
  const cbs = useRef({ onEnd, onTime, onError })
  cbs.current = { onEnd, onTime, onError }
  const [a, b] = segment ?? [0, Infinity]
  // The main video opens with a widescreen shot letterboxed inside a portrait
  // frame; fill the screen with it there, frame the portrait shots otherwise.
  const isLetterboxed = (t: number) => src === MAIN_VIDEO && t < LETTERBOX_UNTIL
  const [letterbox, setLetterbox] = useState(() => isLetterboxed(mode === 'freeze' ? freezeAt : a))

  // Seek to the start of the segment (or the freeze frame) once metadata is in.
  useEffect(() => {
    const v = fg.current
    if (!v) return
    ended.current = false
    const start = mode === 'freeze' ? freezeAt : a
    const init = () => {
      v.currentTime = start
      if (bg.current) bg.current.currentTime = start
    }
    if (v.readyState >= 1) init()
    else v.addEventListener('loadedmetadata', init, { once: true })
    return () => v.removeEventListener('loadedmetadata', init)
  }, [src, mode, a, freezeAt])

  // Sound follows settings; only "play" mode is ever unmuted.
  useEffect(() => {
    const v = fg.current
    if (!v) return
    v.muted = !withSound || settings.muted || mode !== 'play'
    v.volume = settings.volume
  }, [withSound, settings.muted, settings.volume, mode])

  // Play / pause.
  useEffect(() => {
    const v = fg.current
    if (!v) return
    const vids = [v, bg.current].filter(Boolean) as HTMLVideoElement[]
    if (mode === 'freeze' || paused) {
      vids.forEach((x) => x.pause())
      return
    }
    v.play().catch(() => {
      // Autoplay with sound refused: fall back to muted playback.
      v.muted = true
      v.play().catch(() => {})
    })
    bg.current?.play().catch(() => {})
  }, [paused, mode, src])

  const onTimeUpdate = () => {
    const v = fg.current!
    const t = v.currentTime
    cbs.current.onTime?.(t)
    if (isLetterboxed(t) !== letterbox) setLetterbox(!letterbox)
    if (bg.current && Math.abs(bg.current.currentTime - t) > 0.35) bg.current.currentTime = t
    if (t >= b - 0.05 || v.ended) {
      if (mode === 'loop') {
        v.currentTime = a
        if (bg.current) bg.current.currentTime = a
      } else if (mode === 'play' && !ended.current) {
        ended.current = true
        v.pause()
        bg.current?.pause()
        cbs.current.onEnd?.()
      }
    }
  }

  return (
    <div className="absolute inset-0 overflow-hidden bg-black" aria-hidden="true">
      <video
        ref={bg}
        src={src}
        muted
        playsInline
        preload="auto"
        tabIndex={-1}
        className="absolute inset-0 h-full w-full scale-125 object-cover opacity-60 blur-2xl"
      />
      <video
        ref={fg}
        src={src}
        playsInline
        preload="auto"
        tabIndex={-1}
        onTimeUpdate={onTimeUpdate}
        onEnded={onTimeUpdate}
        onError={() => cbs.current.onError?.()}
        className={`absolute inset-0 h-full w-full ${mode === 'freeze' || letterbox ? 'object-cover' : 'object-contain'} ${letterbox ? 'portrait:scale-[2.4]' : ''} ${blur ? 'scale-105 blur-sm' : ''}`}
      />
      <div className="absolute inset-0 bg-gradient-to-t from-black via-transparent to-black/60" />
      {dim > 0 && <div className="absolute inset-0 bg-black" style={{ opacity: dim }} />}
    </div>
  )
}

const MOODS = {
  family: { icon: HeartHandshake, glow: 'rgb(255 181 71 / 0.35)', accent: 'text-amber' },
  danger: { icon: ShieldAlert, glow: 'rgb(255 46 77 / 0.35)', accent: 'text-alert' },
  calm: { icon: ShieldCheck, glow: 'rgb(54 226 255 / 0.3)', accent: 'text-cyan' },
}

/** CSS-only "scene" used when an optional video clip is not supplied. */
export function SceneFallback({ title, subtitle, mood }: { title: string; subtitle: string; mood: keyof typeof MOODS }) {
  const M = MOODS[mood]
  const Icon = M.icon
  return (
    <div className="absolute inset-0 overflow-hidden bg-ink">
      <motion.div
        className="absolute -inset-1/4"
        style={{ background: `radial-gradient(circle at 30% 40%, ${M.glow}, transparent 45%), radial-gradient(circle at 75% 70%, rgb(54 226 255 / 0.12), transparent 40%)` }}
        animate={{ scale: [1, 1.15, 1], rotate: [0, 4, 0] }}
        transition={{ duration: 14, repeat: Infinity, ease: 'easeInOut' }}
      />
      <div className="scanlines absolute inset-0" />
      <div className="absolute inset-0 flex flex-col items-center justify-center px-6 text-center">
        <motion.div initial={{ scale: 0.8, opacity: 0 }} animate={{ scale: 1, opacity: 1 }} transition={{ duration: 1.2 }} className={`${M.accent} mb-6`}>
          <Icon size={72} strokeWidth={1.2} />
        </motion.div>
        <motion.h3 initial={{ opacity: 0, letterSpacing: '0.5em' }} animate={{ opacity: 1, letterSpacing: '0.15em' }} transition={{ duration: 1.6 }} className="font-display text-5xl text-white sm:text-7xl">
          {title}
        </motion.h3>
        <motion.p initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.9, duration: 1 }} className="mt-4 max-w-xl text-lg text-white/70">
          {subtitle}
        </motion.p>
      </div>
      <div className="label absolute bottom-4 left-4 flex items-center gap-2 !text-white/30">
        <Film size={14} /> Placeholder scene · add a clip in src/data/assets.ts
      </div>
    </div>
  )
}
