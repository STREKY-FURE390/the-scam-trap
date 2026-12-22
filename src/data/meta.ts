import type { Difficulty } from '../game/types'
import type { WorldState } from '../world/rules'

export const DIFFICULTIES: Record<Difficulty, { label: string; tag: string; desc: string }> = {
  rookie: { label: 'Rookie', tag: 'Learn the streets', desc: 'Take down 3 rings. Victims stay on the line longer, hacks are small, and one lead is enough to find a hideout.' },
  detective: { label: 'Detective', tag: 'A normal night', desc: 'Take down 4 rings. You need two leads to find each hideout, and the calls come faster.' },
  cybercop: { label: 'Cyber Cop', tag: 'A bad night', desc: 'Take down 5 rings. Constant calls, short timers, and the city can only lose ₹4 lakh.' },
}

export const ACHIEVEMENTS: { id: string; title: string; desc: string; test: (w: WorldState) => boolean }[] = [
  { id: 'first_cut', title: 'Line Cut', desc: 'Cut a scam call before the money moves.', test: (w) => w.callsCut >= 1 },
  { id: 'five_cuts', title: 'Not Tonight', desc: 'Cut 5 scam calls in one night.', test: (w) => w.callsCut >= 5 },
  { id: 'cloned', title: 'Got Your Number', desc: 'Clone a scam caller’s phone.', test: (w) => w.hackedCallers.length >= 1 },
  { id: 'eyes', title: 'Eyes Everywhere', desc: 'Hack 5 street cameras in one night.', test: (w) => w.hackedCams.length >= 5 },
  { id: 'ring_down', title: 'Lights Out', desc: 'Take a scam ring offline.', test: (w) => w.busted.length >= 1 },
  { id: 'city_safe', title: 'City Safe', desc: 'Win a night in any difficulty.', test: (w) => w.over === 'win' },
  { id: 'spotless', title: 'Not One Rupee', desc: 'Win without the city losing any money.', test: (w) => w.over === 'win' && w.stolen === 0 },
  { id: 'cybercop', title: 'Cyber Cop', desc: 'Win on Cyber Cop.', test: (w) => w.over === 'win' && w.difficulty === 'cybercop' },
]
