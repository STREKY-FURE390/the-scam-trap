import { NIGHTS } from '../data/nights'
import { newWorld, type WorldState } from '../world/rules'
import type { Difficulty } from './types'

/** A night in progress. */
export interface CitySave {
  world: WorldState
  x: number
  z: number
  savedAt: number
}

const KEYS = { save: 'scamtrap.city.v1', settings: 'scamtrap.settings.v1', achievements: 'scamtrap.achievements.v3', profile: 'scamtrap.profile.v1' }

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
  if (!s?.world || s.world.over) return null
  // Saves from before the story began have no missions in them: they carry on as open nights.
  const world = { ...newWorld(s.world.difficulty), ...s.world }
  return world.mode === 'story' && !(NIGHTS[world.night] && world.story) ? null : { ...s, world }
}

/** What stays with the player between nights. */
export interface Profile {
  xp: number
  /** Best result of each finished night, by its number. */
  nights: Record<number, { grade: string; difficulty: Difficulty }>
  allOpen: boolean
}
const NEW_PROFILE: Profile = { xp: 0, nights: {}, allOpen: false }
export const loadProfile = (): Profile => ({ ...NEW_PROFILE, ...(read<Partial<Profile>>(KEYS.profile) ?? {}) })
export const writeProfile = (p: Profile) => write(KEYS.profile, p)
/** A night opens once the one before it is finished. */
export const isOpen = (p: Profile, night: number) => p.allOpen || night === 0 || !!p.nights[night - 1]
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
