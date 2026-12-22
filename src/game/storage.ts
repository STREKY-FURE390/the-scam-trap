import type { WorldState } from '../world/rules'

/** A night in progress. */
export interface CitySave {
  world: WorldState
  x: number
  z: number
  savedAt: number
}

const KEYS = { save: 'scamtrap.city.v1', settings: 'scamtrap.settings.v1', achievements: 'scamtrap.achievements.v3' }

export interface Settings {
  volume: number
  muted: boolean
  ambience: boolean
  captions: boolean
  reducedMotion: 'system' | 'on' | 'off'
  textSize: 'normal' | 'large' | 'xl'
  graphics: 'auto' | 'high' | 'low'
}
export const DEFAULT_SETTINGS: Settings = {
  volume: 0.7,
  muted: false,
  ambience: true,
  captions: true,
  reducedMotion: 'system',
  textSize: 'normal',
  graphics: 'auto',
}

function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key)
    return raw ? (JSON.parse(raw) as T) : null
  } catch {
    return null
  }
}
function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value))
  } catch {
    /* storage full or blocked: game keeps working without saving */
  }
}

export const loadSave = (): CitySave | null => {
  const s = read<CitySave>(KEYS.save)
  return s?.world && !s.world.over ? s : null
}
export const writeSave = (s: CitySave) => write(KEYS.save, s)
export const clearSave = () => {
  try {
    localStorage.removeItem(KEYS.save)
  } catch {
    /* ignore */
  }
}

export const loadSettings = (): Settings => ({ ...DEFAULT_SETTINGS, ...(read<Partial<Settings>>(KEYS.settings) ?? {}) })
export const writeSettings = (s: Settings) => write(KEYS.settings, s)

export const loadAchievements = (): string[] => read<string[]>(KEYS.achievements) ?? []
export const writeAchievements = (a: string[]) => write(KEYS.achievements, a)
