# THE SCAM TRAP: "One Click Can Cost Everything."

A 3D open-world hacking game that runs in the browser, built for LARPATHON (Dec 22, 2026).

**The real problem:** scam calls reach my family and me every week: fake KYC desks, "bank fraud" officers, "digital arrest" police, parcel fees, UPI collect requests. We can only block the number, and the same people simply call the next person.

**The game:** you are Arjun, on foot in a rainy city at night, with a phone that can get inside theirs. Scam calls are happening around you in real time. Reach the victim before the money moves, cut the call, trace the callers, find their hideouts and take whole scam rings offline before the city loses too much.

**Play it:** https://streky-fure390.github.io/the-scam-trap/

## How the mechanics map to real life

| In the game | The real problem |
|---|---|
| **A red beam and a countdown** over someone on a call | Scams work by rushing you. The money is gone in under a minute unless somebody interrupts. |
| **Cutting the call** saves the money | Hanging up beats every phone scam. |
| **Several calls at once, across the city** | You can't save everyone one call at a time. |
| **Street cameras and scanning passers-by** | Scammers look like anyone else. You need evidence, not a guess. |
| **Leads** from cut calls and cloned phones | Reporting (1930, cybercrime.gov.in) is what lets police connect cases. |
| **Breaching a hideout** stops that ring for the night | Taking down the call centre protects more people than blocking one number. |
| **City losses bar** | Every ignored call is somebody's savings. |

## How to play

1. Hack **street cameras** on corner poles. They put nearby scam callers on your map.
2. Walk up to a **caller** (orange marker) and clone their phone for a lead.
3. When a **red beam** appears, someone is being scammed. Run or drive there and cut the call.
4. Enough leads reveal a ring's **hideout** (cyan beam). Breach the server at the door.
5. Take down 3, 4 or 5 rings (by difficulty) before the city's losses hit the limit.

Hacking is a timed circuit puzzle: rotate the nodes to run a signal from you to them.

| Keyboard and mouse | Touch |
|---|---|
| WASD move, Shift run, mouse or ←/→ look | Left stick moves, drag to look |
| F hack, E get in or out of a car, Space handbrake | Hack and Drive buttons |
| Tab map, Esc pause, M mute | Buttons at the top right |

The city is a 6 x 6 block grid with 64 citizens, 16 scam callers, 8 fictional scam rings, traffic and 7 cars you can drive. The game saves as you play.

## Run it

You need Node.js 20.19 or newer.

```
npm install
npm run dev        # open the URL it prints
npm run build      # static build in dist/ (any static host works)
npm test           # rules, city layout and puzzle tests
```

## Where things live

| What | File |
|---|---|
| Rules: victims, leads, rings, win and lose (pure functions) | `src/world/rules.ts` |
| City layout: blocks, roads, cameras, hideouts, people | `src/world/city.ts` |
| 3D engine: rendering, walking, driving, camera, crowd, traffic | `src/world/engine.ts` |
| Buildings, streets, wet-road reflections, trees, signs | `src/world/scenery.ts` |
| People: faces, clothes, walking and phone poses | `src/world/head.ts`, `src/world/figure.ts` |
| Cars and auto-rickshaws | `src/world/cars.ts` |
| In-game screen: HUD, map, controls, touch pad | `src/screens/OpenCity.tsx` |
| Hacking puzzle | `src/game/circuit.ts`, `src/components/BreachPuzzle.tsx` |
| Scam rings | `src/data/rings.ts` |
| Tests | `src/world/world.test.ts`, `src/game/circuit.test.ts` |
| Sound (Web Audio, no files) | `src/audio/sound.ts` |

Built with React, TypeScript, Vite, Tailwind, Three.js, GSAP, Framer Motion and Lucide. No backend. The city and characters are generated in code, with no 3D model files. If it runs slowly, set Graphics to Low in Settings; Auto adjusts itself.

## Safety

Every bank, ring and person is fictional. Nothing in the game takes personal details or sends data anywhere, and the hacking is a puzzle, not a real technique. The reporting info (1930 helpline, cybercrime.gov.in) is real and shown for education.
