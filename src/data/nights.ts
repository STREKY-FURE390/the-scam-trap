/*
 * The story: five nights, each with its own weather and four missions.
 * A mission is a list of things to do in the city, in order.
 */
export type StepKind =
  | 'goto'
  | 'cut'
  | 'camera'
  | 'clone'
  | 'breach'
  | 'skimmer'
  | 'poster'
  | 'power'
  | 'board'
  | 'signal'
  | 'collect'
  | 'tail'
  | 'chase'
  | 'lift'
  | 'drop'
  | 'escape'

export interface Step {
  do: StepKind
  /** Shown on screen while the step is active. */
  text: string
  count?: number
  ring?: string
  /** A named place: see placeAt() in world/places.ts. */
  at?: string
  /** Where the person being followed starts. */
  from?: string
  /** Time limit. */
  seconds?: number
  /** Ring guards out looking for you during this step. */
  guards?: number
}

export interface Mission {
  title: string
  brief: string
  steps: Step[]
}

export type MoodId = 'dusk' | 'monsoon' | 'smog' | 'storm' | 'dawn' | 'night'

export interface Night {
  title: string
  /** One line about the look of the night. */
  weather: string
  story: string
  mood: MoodId
  /** Rings that go down tonight. */
  rings: string[]
  /** Road crossing where the night begins: a car is parked there. */
  start: [number, number]
  /** How often scam calls come in, against the normal rate. */
  calm: number
  missions: Mission[]
}

export const NIGHTS: Night[] = [
  {
    title: 'Blue Form',
    weather: 'Dusk, just after rain',
    story: 'A fake KYC desk above a phone shop is texting half the city. Find the office and shut it.',
    mood: 'dusk',
    rings: ['kyc'],
    start: [3, 3],
    calm: 1.7,
    missions: [
      {
        title: 'Wrong number',
        brief: 'Somebody close by is about to read an OTP to a stranger.',
        steps: [{ do: 'cut', text: 'Reach the red beam, aim at the person on the phone and cut the call' }],
      },
      {
        title: 'Eyes on the street',
        brief: 'The callers stand out in the open. The street cameras can see them.',
        steps: [
          { do: 'camera', count: 2, text: 'Hack 2 street cameras' },
          { do: 'clone', ring: 'kyc', count: 1, text: 'Find a KYC Desk caller and clone their phone' },
        ],
      },
      {
        title: 'Peel and stick',
        brief: 'The ring glued its own QR codes over the ones shops use. Every payment goes to them.',
        steps: [{ do: 'poster', count: 3, text: 'Peel fake QR stickers off 3 shop walls' }],
      },
      {
        title: 'The office upstairs',
        brief: 'The cloned phone gave up the address.',
        steps: [
          { do: 'goto', at: 'door:kyc', text: 'Get to the KYC Desk office' },
          { do: 'breach', ring: 'kyc', text: 'Breach the KYC Desk server' },
        ],
      },
    ],
  },
  {
    title: 'Last Mile',
    weather: 'Monsoon rain',
    story: 'Stolen cards travel by courier. Follow one and he will lead you to the parcel ring.',
    mood: 'monsoon',
    rings: ['parcel'],
    start: [1, 2],
    calm: 1.6,
    missions: [
      {
        title: 'Skimmed',
        brief: 'Card readers have been clipped over the slots of four cash machines.',
        steps: [{ do: 'skimmer', count: 4, seconds: 210, text: 'Pull skimmers off 4 cash machines before they are collected' }],
      },
      {
        title: 'The courier',
        brief: 'He picks the skimmers up every night. Stay back and he will never know.',
        steps: [
          { do: 'goto', at: 'corner:2,2', text: 'Get to the pick-up corner' },
          { do: 'tail', from: 'corner:2,2', at: 'door:parcel', text: 'Follow the courier. Not too close, not too far' },
        ],
      },
      {
        title: 'Runner',
        brief: 'Somebody warned them. The card database is leaving by car.',
        steps: [
          { do: 'chase', text: 'Take a car, stay on the runner and jam the engine' },
          { do: 'collect', at: 'runner', count: 1, text: 'Take the laptop from the stopped car' },
        ],
      },
      {
        title: 'Return to sender',
        brief: 'The laptop opens their door. Two guards are outside.',
        steps: [{ do: 'breach', ring: 'parcel', guards: 2, text: 'Breach the parcel ring’s server. Keep away from the guards' }],
      },
    ],
  },
  {
    title: 'Fake Badge',
    weather: 'Smog, almost no wind',
    story: 'Men in rented uniforms keep people on video for hours and call it an arrest.',
    mood: 'smog',
    rings: ['arrest'],
    start: [4, 4],
    calm: 1.5,
    missions: [
      {
        title: 'Six hours on video',
        brief: 'Mrs Rao was told to transfer her savings as bail. Her bank can still stop it if she gets there.',
        steps: [
          { do: 'lift', at: 'corner:1,4', text: 'Drive to Mrs Rao and stop beside her' },
          { do: 'drop', at: 'bank:3', seconds: 100, text: 'Get Mrs Rao to the bank before the transfer clears' },
        ],
      },
      {
        title: 'Lights out',
        brief: 'The studio needs power for its cameras. The street boxes feed it.',
        steps: [{ do: 'power', count: 3, seconds: 240, text: 'Trip 3 street power boxes' }],
      },
      {
        title: 'The uniform studio',
        brief: 'The police station is a curtain and a desk. The guards are real.',
        steps: [{ do: 'breach', ring: 'arrest', guards: 3, text: 'Get past the guards and breach the studio server' }],
      },
      {
        title: 'Walk away',
        brief: 'They know your face now.',
        steps: [{ do: 'escape', guards: 3, text: 'Lose the guards' }],
      },
    ],
  },
  {
    title: 'Cold Line',
    weather: 'Thunderstorm',
    story: 'Forty seats, one script. The call centre and the crew that cashes out for it share a phone line.',
    mood: 'storm',
    rings: ['callcentre', 'upi'],
    start: [2, 5],
    calm: 1.4,
    missions: [
      {
        title: 'SIM farm',
        brief: 'They dump their SIM cards every 48 hours. Those cards are evidence.',
        steps: [{ do: 'collect', count: 6, seconds: 230, text: 'Pick up 6 dumped SIM boxes before the rain ruins them' }],
      },
      {
        title: 'Red lights',
        brief: 'A money van is crossing town. You own the signals tonight.',
        steps: [
          { do: 'signal', count: 2, text: 'Hack 2 traffic signals to turn them red' },
          { do: 'chase', text: 'Stop the money van. Red signals slow it down' },
          { do: 'collect', at: 'runner', count: 1, text: 'Take the cash ledger from the van' },
        ],
      },
      {
        title: 'Forty seats',
        brief: 'Two of their callers are on the street, and each one carries a key to the door.',
        steps: [
          { do: 'clone', ring: 'callcentre', count: 2, text: 'Clone both Fraud Department callers’ phones' },
          { do: 'breach', ring: 'callcentre', guards: 3, text: 'Breach the call centre’s server' },
        ],
      },
      {
        title: 'Reverse flow',
        brief: 'The man with the mule accounts is walking home.',
        steps: [
          { do: 'goto', at: 'corner:2,3', text: 'Get to the corner where he was seen' },
          { do: 'tail', from: 'corner:2,3', at: 'door:upi', text: 'Follow him home without being seen' },
          { do: 'breach', ring: 'upi', text: 'Breach the Collect Crew’s server' },
        ],
      },
    ],
  },
  {
    title: 'First Light',
    weather: 'Just before dawn',
    story: 'Three rings are left and one man runs them. They call him the Manager. He leaves town at sunrise.',
    mood: 'dawn',
    rings: ['prize', 'misc', 'family'],
    start: [3, 3],
    calm: 1.3,
    missions: [
      {
        title: 'Tell everyone',
        brief: 'A scam only works on someone who has not heard of it.',
        steps: [{ do: 'board', count: 4, text: 'Put a scam warning on 4 billboards' }],
      },
      {
        title: 'All at once',
        brief: 'He is calling everybody tonight.',
        steps: [{ do: 'cut', count: 3, text: 'Cut 3 scam calls' }],
      },
      {
        title: 'Two doors',
        brief: 'Hit them quickly, or the second ring will hear about the first.',
        steps: [
          { do: 'breach', ring: 'prize', guards: 2, seconds: 240, text: 'Breach the Lucky Draw' },
          { do: 'breach', ring: 'misc', guards: 3, seconds: 240, text: 'Breach the Side Hustle' },
        ],
      },
      {
        title: 'The Manager',
        brief: 'Close his last office. Then do not let him leave.',
        steps: [
          { do: 'breach', ring: 'family', guards: 3, text: 'Breach the Family Callers’ server' },
          { do: 'chase', text: 'Stop the Manager’s car' },
          { do: 'collect', at: 'runner', count: 1, text: 'Take his ledger' },
          { do: 'goto', at: 'station', text: 'Hand the ledger to the Cyber Cell at the metro station' },
        ],
      },
    ],
  },
]

export const MISSION_COUNT = NIGHTS.reduce((n, x) => n + x.missions.length, 0)

/* ───────── Ranks ───────── */

export interface Rank {
  title: string
  xp: number
  perk: string
}

export const RANKS: Rank[] = [
  { title: 'Volunteer', xp: 0, perk: 'Four bars of phone battery for street hacks' },
  { title: 'Spotter', xp: 200, perk: 'Hack from 25% further away' },
  { title: 'Field Tech', xp: 480, perk: '6 more seconds in every hack' },
  { title: 'Runner', xp: 850, perk: 'Run 15% faster' },
  { title: 'Investigator', xp: 1300, perk: 'Six bars of battery' },
  { title: 'Senior Investigator', xp: 1900, perk: 'Cameras see 40% further' },
  { title: 'Lead', xp: 2600, perk: 'Smaller circuits to solve' },
  { title: 'Commander', xp: 3500, perk: 'Victims stay on the line 25% longer' },
]

export const rankOf = (xp: number) => RANKS.reduce((n, r, i) => (xp >= r.xp ? i : n), 0)
