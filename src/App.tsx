import { AnimatePresence, motion } from 'framer-motion'
import { Award } from 'lucide-react'
import { Suspense, lazy, useCallback, useEffect, useRef, useState } from 'react'
import { Toasts, type Toast } from './components/ui'
import { ACHIEVEMENTS } from './data/meta'
import { clearSave, loadAchievements, loadProfile, loadSave, writeAchievements, writeProfile, type CitySave, type Profile } from './game/storage'
import type { Difficulty } from './game/types'
import { CityEnd } from './screens/CityScreens'
import { Intro } from './screens/Intro'
import { OPEN_CITY, Opening } from './screens/Opening'
import { CreditsModal, HowToModal, PauseModal, SettingsModal } from './screens/Overlays'
import { useSettings } from './settings'
import { cityReport, newWorld, type WorldState } from './world/rules'
import { newNight } from './world/story'

// The 3D city loads only when needed, so the menu stays fast.
const loadCity = () => import('./screens/OpenCity')
const OpenCity = lazy(loadCity)

type Screen = 'menu' | 'intro' | 'city' | 'end'
type Overlay = null | 'settings' | 'howto' | 'credits' | 'pause'

export default function App() {
  const [screen, setScreen] = useState<Screen>('menu')
  /** Where the opening screen starts: the title, or one of the nights. */
  const [stop, setStop] = useState<number | null>(null)
  /** The night being played, and where to stand if it came from a save. */
  const [play, setPlay] = useState<{ run: number; world: WorldState; at: { x: number; z: number } | null } | null>(null)
  const [profile, setProfile] = useState<Profile>(loadProfile)
  const profileNow = useRef(profile)
  const [result, setResult] = useState<WorldState | null>(null)
  const [save, setSave] = useState<CitySave | null>(loadSave)
  const [overlay, setOverlay] = useState<Overlay>(null)
  const [returnTo, setReturnTo] = useState<Overlay>(null)
  const [achievements, setAchievements] = useState<string[]>(loadAchievements)
  const [toasts, setToasts] = useState<Toast[]>([])
  const toastId = useRef(0)
  const { settings, update } = useSettings()

  const toast = useCallback((t: Omit<Toast, 'id'>) => {
    const id = ++toastId.current
    setToasts((ts) => [...ts, { ...t, id }])
    window.setTimeout(() => setToasts((ts) => ts.filter((x) => x.id !== id)), 4200)
  }, [])

  const earned = useRef(achievements)
  const checkAchievements = useCallback(
    (w: WorldState) => {
      const fresh = ACHIEVEMENTS.filter((a) => !earned.current.includes(a.id) && a.test(w))
      if (!fresh.length) return
      earned.current = [...earned.current, ...fresh.map((a) => a.id)]
      setAchievements(earned.current)
      writeAchievements(earned.current)
      fresh.forEach((a) => toast({ title: `Achievement: ${a.title}`, body: a.desc, tone: 'amber', icon: <Award size={20} /> }))
    },
    [toast],
  )

  const saveProfile = useCallback((p: Profile) => {
    profileNow.current = p
    setProfile(p)
    writeProfile(p)
  }, [])
  /** XP counts as soon as it is earned, even if the night is lost. */
  const onProgress = useCallback(
    (w: WorldState) => {
      checkAchievements(w)
      const xp = w.baseXp + w.xp
      if (xp > profileNow.current.xp) saveProfile({ ...profileNow.current, xp })
    },
    [checkAchievements, saveProfile],
  )

  const openOverlay = (o: Overlay, from: Overlay = null) => {
    setReturnTo(from)
    setOverlay(o)
  }
  const closeOverlay = () => {
    setOverlay(returnTo)
    setReturnTo(null)
  }

  const enterCity = (world: WorldState, at: { x: number; z: number } | null) => {
    setPlay((p) => ({ run: (p?.run ?? 0) + 1, world, at }))
    setOverlay(null)
  }
  const startNight = (n: number, d: Difficulty) => {
    clearSave()
    setSave(null)
    const xp = profileNow.current.xp
    const seed = Math.floor(Math.random() * 1e9)
    enterCity(n === OPEN_CITY ? { ...newWorld(d, seed), baseXp: xp } : newNight(d, n, seed, xp), null)
    void loadCity()
    // The film belongs to the first night, the first time round.
    setScreen(n === 0 && screen === 'menu' && !profileNow.current.nights[0] ? 'intro' : 'city')
  }
  const continueGame = () => {
    const s = loadSave()
    if (!s) return
    enterCity(s.world, { x: s.x, z: s.z })
    setScreen('city')
  }
  const toOpening = (n: number | null) => {
    setSave(loadSave())
    setOverlay(null)
    setStop(n)
    setScreen('menu')
  }
  const quitToMenu = () => toOpening(null)
  const pause = useCallback(() => setOverlay((o) => o ?? 'pause'), [])
  const onEnd = useCallback(
    (w: WorldState) => {
      clearSave()
      setSave(null)
      onProgress(w)
      if (w.over === 'win' && w.mode === 'story') {
        const p = profileNow.current
        const grade = cityReport(w).grade
        const old = p.nights[w.night]
        const rank = (g: string) => 'SABCD'.indexOf(g)
        if (!old || rank(grade) < rank(old.grade)) saveProfile({ ...p, nights: { ...p.nights, [w.night]: { grade, difficulty: w.difficulty } } })
      }
      setResult(w)
      setScreen('end')
    },
    [onProgress, saveProfile],
  )

  // Esc pauses the intro (the city handles its own keys); M mutes.
  useEffect(() => {
    const fn = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLSelectElement) return
      if (e.key === 'Escape' && screen === 'intro' && !overlay) setOverlay('pause')
      if ((e.key === 'm' || e.key === 'M') && !e.ctrlKey && !e.metaKey) update({ muted: !settings.muted })
    }
    window.addEventListener('keydown', fn)
    return () => window.removeEventListener('keydown', fn)
  })

  const paused = overlay !== null

  return (
    <div className="grain relative min-h-dvh">
      {(screen === 'intro' || screen === 'end') && <div className="vignette" />}
      <AnimatePresence mode="wait">
        <motion.div key={screen === 'city' ? `city-${play?.run}` : screen} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.5 }}>
          {screen === 'menu' && (
            <Opening
              profile={profile}
              save={save}
              achievements={achievements}
              first={stop}
              onPlay={startNight}
              onContinue={continueGame}
              onHowTo={() => openOverlay('howto')}
              onSettings={() => openOverlay('settings')}
              onCredits={() => openOverlay('credits')}
            />
          )}
          {screen === 'intro' && <Intro paused={paused} onDone={() => setScreen('city')} />}
          {screen === 'city' && play && (
            <Suspense fallback={<p className="grid min-h-dvh place-items-center font-display text-3xl tracking-wide text-white/70">Building the city…</p>}>
              <OpenCity key={play.run} world={play.world} resume={play.at} paused={paused} onPause={pause} onProgress={onProgress} onEnd={onEnd} />
            </Suspense>
          )}
          {screen === 'end' && result && <CityEnd world={result} earned={achievements} profile={profile} onPlay={(n) => startNight(n, result.difficulty)} onNights={() => toOpening(result.mode === 'story' ? result.night : OPEN_CITY)} onMenu={quitToMenu} />}
        </motion.div>
      </AnimatePresence>

      <SettingsModal
        open={overlay === 'settings'}
        onClose={closeOverlay}
        allOpen={profile.allOpen}
        onAllOpen={(allOpen) => saveProfile({ ...profileNow.current, allOpen })}
        onResetAll={() => {
          clearSave()
          writeAchievements([])
          earned.current = []
          setAchievements([])
          setSave(null)
          saveProfile({ xp: 0, nights: {}, allOpen: false })
          toast({ title: 'All progress erased', tone: 'alert' })
        }}
      />
      <HowToModal open={overlay === 'howto'} onClose={closeOverlay} />
      <CreditsModal open={overlay === 'credits'} onClose={closeOverlay} />
      <PauseModal
        open={overlay === 'pause'}
        onResume={() => setOverlay(null)}
        onSettings={() => openOverlay('settings', 'pause')}
        onHowTo={() => openOverlay('howto', 'pause')}
        onRestart={() => play && startNight(play.world.mode === 'story' ? play.world.night : OPEN_CITY, play.world.difficulty)}
        onQuit={quitToMenu}
      />
      <Toasts toasts={toasts} bottom={screen === 'city'} />
    </div>
  )
}
