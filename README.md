# THE SCAM TRAP: "One Click Can Cost Everything."

A 3D open-world hacking game that runs in the browser, built for LARPATHON (Dec 22, 2026).

**The real problem:** scam calls reach my family and me every week: fake KYC desks, "bank fraud" officers, "digital arrest" police, parcel fees, UPI collect requests. We can only block the number, and the same people simply call the next person.

**The game:** you are Arjun, on foot in a city at night, with a phone that can get inside theirs. Over five nights you hunt eight scam rings: cut scam calls before the money moves, pull skimmers off cash machines, tail couriers, chase runners by car, slip past guards and breach hideouts, before the city loses too much.

**Play it:** https://the-scam-trap.vercel.app (backup: https://streky-fure390.github.io/the-scam-trap/)

## How the mechanics map to real life

| In the game | The real problem |
|---|---|
| **A red beam and a countdown** over someone on a call | Scams work by rushing you. The money is gone in under a minute unless somebody interrupts. |
| **Cutting the call** saves the money | Hanging up beats every phone scam. |
| **Several calls at once, across the city** | You can't save everyone one call at a time. |
| **Street cameras and scanning passers-by** | Scammers look like anyone else. You need evidence, not a guess. |
| **Leads** from cut calls and cloned phones | Reporting (1930, cybercrime.gov.in) is what lets police connect cases. |
| **Breaching a hideout** stops that ring for the night | Taking down the call centre protects more people than blocking one number. |
| **Skimmers and fake QR stickers** on real-looking cash machines and shop walls | Some scams never phone you. Check the card slot, and check the name before you pay a QR code. |
| **Driving Mrs Rao to her bank** before a timer ends | "Digital arrest" victims are kept on video for hours. A bank can still stop a transfer if it hears in time. |
| **Warnings on billboards and to passers-by** | A scam only works on someone who has not heard of it. |
| **City losses bar** | Every ignored call is somebody's savings. |

## What is in it

**Five nights, 20 missions**

| Night | Weather | You will |
|---|---|---|
| 1. Blue Form | Dusk | Cut a call, hack cameras, clone a phone, peel fake QR codes, breach the KYC desk |
| 2. Last Mile | Monsoon | Pull skimmers against the clock, tail a courier on foot, chase a runner by car |
| 3. Fake Badge | Smog | Drive a victim to her bank in time, black out a street, get past guards and escape |
| 4. Cold Line | Thunderstorm | Collect dumped SIM boxes, hack traffic signals, raid a call centre |
| 5. First Light | Dawn | Hack billboards, close two hideouts back to back, stop the Manager's car before his train |

Finishing a night opens the next one, and **Open city** is always there for free play. Three difficulty levels change the timers, guards and loss limit.

**Things to use in the street:** people, callers, cameras, cash machines, QR codes, billboards, traffic signals, power boxes, parked-car alarms, tea stalls, street dogs, guards' earpieces. The bigger hacks use phone battery, which charges by itself and faster with a cup of tea.

**Six side jobs** (73 things to find or do) and **eight ranks**. Each rank adds a perk, and ranks carry over between nights.

## How to play

1. The panel at the top left says what to do. The orange marker and the line on the map show where.
2. Point at something and press **F** to use it. Big hacks open a timed circuit: rotate the nodes to run a signal from you to them.
3. A **red beam** means someone is being scammed right now. Run or drive there and cut the call.
4. **Tailing:** hang back, and stand still or step behind a wall when he looks round. **Chasing:** stay close until the engine jams. **Guards:** jam an earpiece, set off a car alarm or cut the lights. If they catch you, only that mission starts again.

| Keyboard and mouse | Touch |
|---|---|
| WASD move, Shift run, mouse or ←/→ look | Left stick moves, drag to look |
| F use, E get in or out of a car, Space handbrake | Action and Drive buttons |
| Tab map and side jobs, Esc pause, M mute | Buttons at the top right |

The city is a 6 x 6 block grid with 64 citizens, 16 scam callers, 8 fictional scam rings, traffic and 7 cars you can drive. The game saves as you play.

## Run it

You need Node.js 20.19 or newer.

```
npm install
npm run dev        # open the URL it prints
npm run build      # static build in dist/ (any static host works)
npm test           # rules, story, city layout and puzzle tests
```

## Where things live

| What | File |
|---|---|
| Rules: victims, leads, rings, win and lose (pure functions) | `src/world/rules.ts` |
| Story, side jobs, battery and ranks (pure functions) | `src/world/story.ts`, `src/data/nights.ts` |
| City layout: blocks, roads, cameras, hideouts, people | `src/world/city.ts`, `src/world/places.ts` |
| 3D engine: rendering, walking, driving, camera, crowd, traffic | `src/world/engine.ts` |
| Couriers, runners and guards | `src/world/cast.ts` |
| Buildings, streets, wet-road reflections, trees, signs | `src/world/scenery.ts` |
| Metro, cash machines, stalls, billboards, scooters, dogs | `src/world/props.ts` |
| Weather and light for each night | `src/world/moods.ts` |
| People: faces, clothes, walking and phone poses | `src/world/head.ts`, `src/world/figure.ts` |
| Cars and auto-rickshaws | `src/world/cars.ts` |
| Opening screen and its city painting | `src/screens/Opening.tsx`, `src/components/CityMap.tsx` |
| In-game screen: HUD, map, controls, touch pad | `src/screens/OpenCity.tsx` |
| Hacking puzzle | `src/game/circuit.ts`, `src/components/BreachPuzzle.tsx` |
| Scam rings | `src/data/rings.ts` |
| Tests | `src/world/world.test.ts`, `src/world/story.test.ts`, `src/game/circuit.test.ts` |
| Sound (Web Audio, no files) | `src/audio/sound.ts` |

Built with React, TypeScript, Vite, Tailwind, Three.js, GSAP, Framer Motion and Lucide. No backend. The city and characters are generated in code, with no 3D model files. If it runs slowly, set Graphics to Low in Settings; Auto adjusts itself.

## Safety

Every bank, ring and person is fictional. Nothing in the game takes personal details or sends data anywhere, and the hacking is a puzzle, not a real technique. The reporting info (1930 helpline, cybercrime.gov.in) is real and shown for education.
