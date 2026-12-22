import type { RunState } from './types'

const KEYS = { save: 'scamtrap.save.v2', settings: 'scamtrap.settings.v1', achievements: 'scamtrap.achievements.v2' }

export interface Settings {
  volume: number
  muted: boolean
  ambience: boolean
  captions: boolean
  reducedMotion: 'system' | 'on' | 'off'
  textSize: 'normal' | 'large' | 'xl'
}
export const DEFAULT_SETTINGS: Settings = {
  volume: 0.7,
  muted: false,
  ambience: true,
  captions: true,
  reducedMotion: 'system',
  textSize: 'normal',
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

export const loadSave = (): RunState | null => {
  const s = read<RunState>(KEYS.save)
  return s && s.version === 2 && !s.finished ? s : null
}
export const writeSave = (s: RunState) => write(KEYS.save, s)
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
