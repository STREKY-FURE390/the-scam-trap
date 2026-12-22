# THE SCAM TRAP: "One Click Can Cost Everything."

A real-time phone survival game, built for LARPATHON (Dec 22, 2026).

**The real problem:** every day my phone mixes real messages (bank OTPs, salary alerts, my boss, my mum) with scams built to look exactly like them: fake KYC texts, "bank fraud department" calls, UPI collect requests, phishing links, and forwards from parents who believe them. The danger isn't that the scams are clever. It's that they arrive in a rush, while you're busy, and panic makes you tap.

**The game:** you hold Arjun's phone for three days. Cards arrive in real time, each with a timer. You have to keep life running (pay rent, answer Amma, sell your cycle) and keep the scammers out, while a panic meter climbs.

## How the mechanics map to real life

| Game element | The real problem | How you handle it |
|---|---|---|
| **Live feed + timers** | Messages, calls and payment requests pile up while you're busy. | Triage: drag right (→) to trust, left (←) to block & report. |
| **Panic meter** | Urgent threats ("BLOCKED TODAY", "digital arrest") make you act without thinking. Above 60 the screen blurs, above 80 it shakes, and at 100 your thumb taps the most urgent card for you. | **Hold Space to breathe.** Panic drops, but the phone keeps going. Slowing down is the skill. |
| **Clues** | Look-alike domains, personal numbers and "pay to receive" are hidden in plain sight. | Open a card and tap suspicious words (or 1–9) to find red flags. |
| **Verify** | You can always call the official number, but it costs time. | Press V: the card's timer freezes for a few seconds while the rest of the phone keeps buzzing. |
| **To-dos** | Blocking everything breaks your life too: missed OTPs, an ignored mum. | Real messages complete tasks. Over-blocking fails them (the "Fortress" ending). |
| **Calls** | Scam callers talk fast and won't let you think. | Calls take over the screen. Answer a scammer and panic climbs every second until you hang up. |
| **Amma's forwards** | Parents get targeted and forward things asking "is this true?" | Reply before her timer runs out, or she pays the scammer. |
| **Night Ops** | Reporting (1930 / cybercrime.gov.in) is what lets police trace scam networks. Most people block and never report. | Every scam you report *with a clue* becomes a lead. At night you pick a ring on a city map, read its profile, and breach its server in a timed circuit-routing hack. A ring you take down stops sending scams for the rest of the run. |

Three days: **Salary Day** (SMS), **The Calls** (calls and UPI), **Family Day** (Amma's forwards and phishing links), each followed by a **Night Ops** hacking phase against 8 fictional scam rings. There are 3 difficulty levels, 6 endings, S–F grades and 11 achievements, and progress saves after each day.

## Run it

You need Node.js 18 or newer.

```
npm install
npm run dev        # open the URL it prints
npm run build      # static build in dist/ (any static host works)
npm test           # rules tests + simulated players for balance
```

**Live demo:** https://streky-fure390.github.io/the-scam-trap/

**Controls:** ←/→ block/trust · ↑/↓ select · Enter open · 1–9 mark clues · V verify · hold Space breathe · M mute · Esc pause. Night Ops: click a node (or arrows + Space) to rotate it. On touch screens, drag cards left/right, tap to open, and hold the Breathe button.

## Where things live

| What | File |
|---|---|
| Every message, call, clue and day script | `src/data/feed.ts` |
| Difficulty, endings, achievements | `src/data/meta.ts` |
| Real-time rules (pure functions) | `src/game/sim.ts` |
| Scam rings and their profiles | `src/data/rings.ts` |
| Breach puzzle (circuit routing) | `src/game/circuit.ts` |
| Night Ops map + hack UI | `src/screens/NightOps.tsx` |
| Rule tests + balance simulation | `src/game/sim.test.ts`, `src/game/balance.test.ts` |
| Phone UI (cards, inspect sheet, call screen) | `src/components/Phone.tsx` |
| Game screen and loop | `src/screens/PhoneGame.tsx` |
| Sound (Web Audio, no files) | `src/audio/sound.ts` |

## Safety

Every bank, app, person, number and website is fictional: Kaveri National Bank, BazaarHub, PayNow, SwiftKart, Airwave, Namma Power, ShowTime. Nothing in the game takes real input or sends data anywhere. The reporting info (1930 helpline, cybercrime.gov.in) is real and shown for education.
