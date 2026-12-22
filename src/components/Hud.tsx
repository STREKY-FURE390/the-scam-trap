import { animate } from 'framer-motion'
import { Activity, Clock, IndianRupee, Pause, Volume2, VolumeX } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { PLAYER } from '../data/meta'
import { useSettings } from '../settings'
import { IconButton } from './ui'

export function AnimatedNumber({ value, format }: { value: number; format: (n: number) => string }) {
  const [shown, setShown] = useState(value)
  const prev = useRef(value)
  useEffect(() => {
    const c = animate(prev.current, value, { duration: 0.7, ease: 'easeOut', onUpdate: (v) => setShown(Math.round(v)) })
    prev.current = value
    return () => c.stop()
  }, [value])
  return <>{format(shown)}</>
}

export const formatClock = (mins: number) => {
  const h = Math.floor(mins / 60) % 24
  const m = Math.floor(mins % 60)
  return `${((h + 11) % 12) + 1}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`
}

export function GameHud({
  dayLabel,
  clockMins,
  progress,
  money,
  panic,
  onPause,
}: {
  dayLabel: string
  clockMins: number
  progress: number
  money: number
  panic: number
  onPause: () => void
}) {
  const { settings, update } = useSettings()
  const [moneyFlash, setMoneyFlash] = useState(false)
  const prevMoney = useRef(money)
  useEffect(() => {
    const dropped = money < prevMoney.current
    prevMoney.current = money
    if (!dropped) return
    setMoneyFlash(true)
    const t = window.setTimeout(() => setMoneyFlash(false), 1200)
    return () => clearTimeout(t)
  }, [money])
  const hot = panic >= 75
  return (
    <header className="relative z-30 border-b border-white/10 bg-black/70 px-3 py-2 backdrop-blur sm:px-5">
      <div className="mx-auto flex max-w-6xl items-center gap-3 sm:gap-5">
        <div className="min-w-0 flex-1 sm:w-56 sm:flex-none">
          <div className="label truncate">{dayLabel}</div>
          <div className="flex items-center gap-1.5 font-mono text-lg tabular-nums text-white sm:text-xl" aria-label={`Time ${formatClock(clockMins)}`}>
            <Clock size={15} className="text-cyan" />
            {formatClock(clockMins)}
          </div>
          <div className="mt-1 h-1 overflow-hidden rounded-full bg-white/10" aria-hidden>
            <div className="h-full rounded-full bg-cyan" style={{ width: `${progress * 100}%` }} />
          </div>
        </div>

        <div className={`rounded-lg border px-2.5 py-1 transition-colors sm:px-3 ${moneyFlash ? 'border-alert bg-alert/20' : 'border-white/10 bg-black/40'}`} aria-label={`Savings ₹${money}`}>
          <div className="label flex items-center gap-1 !text-[0.6rem]">
            <IndianRupee size={11} /> Savings
          </div>
          <div className={`font-mono text-base tabular-nums sm:text-xl ${money < 8000 ? 'text-alert' : 'text-safe'}`}>
            <AnimatedNumber value={money} format={(n) => `₹${n.toLocaleString('en-IN')}`} />
          </div>
          <div className="mt-0.5 h-1 w-20 overflow-hidden rounded-full bg-white/10 sm:w-28">
            <div className="h-full rounded-full bg-safe transition-all" style={{ width: `${Math.min(100, (money / PLAYER.startMoney) * 100)}%` }} />
          </div>
        </div>

        <div className={`hidden flex-1 rounded-lg border px-3 py-1 sm:block ${hot ? 'border-alert/70 bg-alert/10' : 'border-white/10 bg-black/40'}`}>
          <PanicBar panic={panic} />
        </div>

        <div className="flex gap-1.5">
          <IconButton label={settings.muted ? 'Unmute (M)' : 'Mute (M)'} active={settings.muted} onClick={() => update({ muted: !settings.muted })}>
            {settings.muted ? <VolumeX size={19} /> : <Volume2 size={19} />}
          </IconButton>
          <IconButton label="Pause (Esc)" onClick={onPause}>
            <Pause size={19} />
          </IconButton>
        </div>
      </div>
      <div className={`mx-auto mt-2 max-w-6xl rounded-lg border px-3 py-1 sm:hidden ${hot ? 'border-alert/70 bg-alert/10' : 'border-white/10 bg-black/40'}`}>
        <PanicBar panic={panic} />
      </div>
    </header>
  )
}

export function PanicBar({ panic }: { panic: number }) {
  const hot = panic >= 75
  const color = panic < 45 ? '#36e2ff' : panic < 75 ? '#ffb547' : '#ff2e4d'
  return (
    <div role="meter" aria-label="Panic" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(panic)}>
      <div className="flex items-center justify-between">
        <span className={`label flex items-center gap-1 !text-[0.6rem] ${hot ? '!text-alert' : ''}`}>
          <Activity size={11} /> Panic {hot && <span className="blink">· hold space to breathe</span>}
        </span>
        <span className="font-mono text-xs tabular-nums text-white/70">{Math.round(panic)}</span>
      </div>
      <div className="mt-1 h-2.5 overflow-hidden rounded-full bg-white/10">
        <div className="h-full rounded-full transition-[width] duration-100" style={{ width: `${panic}%`, background: color, boxShadow: hot ? `0 0 14px ${color}` : 'none' }} />
      </div>
    </div>
  )
}
