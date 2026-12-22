import type { Difficulty } from '../game/types'
import { JOBS } from '../world/story'
import { NIGHTS, RANKS, rankOf } from './nights'
import type { WorldState } from '../world/rules'

export const DIFFICULTIES: Record<Difficulty, { label: string; /** What it means in the story. */ story: string; /** What it means in the open city. */ desc: string }> = {
  rookie: { label: 'Rookie', story: 'Longer calls, small circuits, slower guards and more time on every clock.', desc: 'Take down 3 rings. Victims stay on the line longer, hacks are small, and one lead is enough to find a hideout.' },
  detective: { label: 'Detective', story: 'Calls come faster, circuits are bigger and the guards can nearly keep up with you.', desc: 'Take down 4 rings. You need two leads to find each hideout, and the calls come faster.' },
  cybercop: { label: 'Cyber Cop', story: 'Short timers, fast guards, and the city can only lose ₹4 lakh.', desc: 'Take down 5 rings. Constant calls, short timers, and the city can only lose ₹4 lakh.' },
}

/** Rings taken down tonight: later nights begin with earlier rings already shut. */
export const ringsTonight = (w: WorldState) => w.busted.length - (w.mode === 'story' ? NIGHTS.slice(0, w.night).flatMap((n) => n.rings).length : 0)

export const ACHIEVEMENTS: { id: string; title: string; desc: string; test: (w: WorldState) => boolean }[] = [
  { id: 'first_cut', title: 'Line Cut', desc: 'Cut a scam call before the money moves.', test: (w) => w.callsCut >= 1 },
  { id: 'five_cuts', title: 'Not Tonight', desc: 'Cut 5 scam calls in one night.', test: (w) => w.callsCut >= 5 },
  { id: 'cloned', title: 'Got Your Number', desc: 'Clone a scam caller’s phone.', test: (w) => w.hackedCallers.length >= 1 },
  { id: 'eyes', title: 'Eyes Everywhere', desc: 'Hack 5 street cameras in one night.', test: (w) => w.hackedCams.length >= 5 },
  { id: 'ring_down', title: 'Lights Out', desc: 'Take a scam ring offline.', test: (w) => ringsTonight(w) >= 1 },
  { id: 'city_safe', title: 'City Safe', desc: 'Win a night in any difficulty.', test: (w) => w.over === 'win' },
  { id: 'spotless', title: 'Not One Rupee', desc: 'Win without the city losing any money.', test: (w) => w.over === 'win' && w.stolen === 0 },
  { id: 'cybercop', title: 'Cyber Cop', desc: 'Win on Cyber Cop.', test: (w) => w.over === 'win' && w.difficulty === 'cybercop' },
  { id: 'first_night', title: 'Blue Form', desc: 'Finish the first night of the story.', test: (w) => w.over === 'win' && w.mode === 'story' && w.night === 0 },
  { id: 'story', title: 'First Light', desc: 'Finish the last night and stop the Manager.', test: (w) => w.over === 'win' && w.mode === 'story' && w.night === NIGHTS.length - 1 },
  { id: 'side_job', title: 'On the Side', desc: 'Finish any side job.', test: (w) => JOBS.some((j) => w[j.id].length >= j.total) },
  { id: 'all_jobs', title: 'City Keeper', desc: 'Finish every side job in one night.', test: (w) => JOBS.every((j) => w[j.id].length >= j.total) },
  { id: 'commander', title: 'Commander', desc: 'Reach the top rank.', test: (w) => rankOf(w.baseXp + w.xp) === RANKS.length - 1 },
  { id: 'untouched', title: 'Ghost', desc: 'Finish a night with guards in it without being caught.', test: (w) => w.over === 'win' && w.mode === 'story' && w.caught === 0 && NIGHTS[w.night].missions.some((m) => m.steps.some((q) => q.guards)) },
]
