import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'
import { MotionConfig } from 'framer-motion'
import { sound } from './audio/sound'
import { loadSettings, writeSettings, type Settings } from './game/storage'

interface Ctx {
  settings: Settings
  update: (patch: Partial<Settings>) => void
  reduced: boolean
}
const SettingsCtx = createContext<Ctx | null>(null)

export function SettingsProvider({ children }: { children: ReactNode }) {
  const [settings, setSettings] = useState<Settings>(loadSettings)
  const [systemReduced, setSystemReduced] = useState(() => window.matchMedia('(prefers-reduced-motion: reduce)').matches)

  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const fn = () => setSystemReduced(mq.matches)
    mq.addEventListener('change', fn)
    return () => mq.removeEventListener('change', fn)
  }, [])

  const reduced = settings.reducedMotion === 'on' || (settings.reducedMotion === 'system' && systemReduced)

  useEffect(() => {
    writeSettings(settings)
    sound.setVolume(settings.volume, settings.muted)
    sound.setAmbience(settings.ambience && !settings.muted)
    const html = document.documentElement
    html.classList.toggle('text-large', settings.textSize === 'large')
    html.classList.toggle('text-xl', settings.textSize === 'xl')
    html.classList.toggle('reduce-motion', reduced)
  }, [settings, reduced])

  // Unlock audio on the first real user gesture (no autoplay before interaction).
  useEffect(() => {
    const unlock = () => sound.unlock()
    window.addEventListener('pointerdown', unlock)
    window.addEventListener('keydown', unlock)
    return () => {
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('keydown', unlock)
    }
  }, [])

  const value = useMemo<Ctx>(
    () => ({ settings, reduced, update: (patch) => setSettings((s) => ({ ...s, ...patch })) }),
    [settings, reduced],
  )
  return (
    <SettingsCtx.Provider value={value}>
      <MotionConfig reducedMotion={reduced ? 'always' : 'never'}>{children}</MotionConfig>
    </SettingsCtx.Provider>
  )
}

export function useSettings() {
  const c = useContext(SettingsCtx)
  if (!c) throw new Error('useSettings outside provider')
  return c
}
