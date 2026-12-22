/*
 * The scam networks behind the messages. Every ring, person and place here
 * is fictional. Blocking a scam with at least one clue gives a lead on its
 * ring; tracing it at night takes the ring offline for the rest of the run.
 */
export interface Ring {
  id: string
  name: string
  codename: string
  district: string
  /** Position on the night map, 0–100 in both axes. */
  x: number
  y: number
  method: string
  profile: string[]
  takedown: string
  /** Feed templates this ring sends. */
  templates: string[]
}

export const RINGS: Ring[] = [
  {
    id: 'kyc',
    name: 'The KYC Desk',
    codename: 'BLUE FORM',
    district: 'Rail Junction',
    x: 22,
    y: 30,
    method: 'Fake bank KYC texts, OTP “forward it to cancel” chats, fake reward links',
    profile: ['12 callers working from a rented office above a phone shop', 'Bulk-SMS gateway rented by the hour', 'Copies the bank’s SMS wording word for word'],
    takedown: 'Gateway account frozen. 2,300 queued KYC texts never sent.',
    templates: ['s-kyc', 's-otp-forward', 'l-rewards'],
  },
  {
    id: 'callcentre',
    name: 'The Fraud Department',
    codename: 'COLD LINE',
    district: 'Tech Corridor',
    x: 70,
    y: 22,
    method: '“Bank fraud department” calls asking you to read out an OTP',
    profile: ['Night-shift call centre with 40 seats', 'Scripts tuned to sound urgent and official', 'Numbers recycled every 48 hours'],
    takedown: 'Call centre raided. 40 handsets seized.',
    templates: ['c-fake-bank'],
  },
  {
    id: 'arrest',
    name: 'The Uniform Studio',
    codename: 'FAKE BADGE',
    district: 'Mill Quarter',
    x: 48,
    y: 68,
    method: '“Digital arrest” video calls from fake police officers',
    profile: ['A rented room dressed as a police station', 'Uniforms bought online, a printed backdrop', 'Victims kept on video for hours so they can’t check'],
    takedown: 'Studio found. The “police station” was a curtain and a desk.',
    templates: ['c-digital-arrest'],
  },
  {
    id: 'upi',
    name: 'The Collect Crew',
    codename: 'REVERSE FLOW',
    district: 'Old Market',
    x: 30,
    y: 72,
    method: 'UPI collect requests posing as payments, fake refunds, forged payment screenshots',
    profile: ['Answers marketplace ads within minutes', 'Dozens of disposable PayNow handles', 'Screenshot editor templates for every app'],
    takedown: '63 mule accounts frozen. Refund requests bounce.',
    templates: ['u-buyer-collect', 'u-fake-refund', 's-screenshot'],
  },
  {
    id: 'parcel',
    name: 'The Parcel Phishers',
    codename: 'LAST MILE',
    district: 'Airport Road',
    x: 84,
    y: 55,
    method: 'Fake delivery fees and too-good-to-be-true sale links',
    profile: ['Look-alike shop domains registered in bulk', 'Card details resold within the hour', 'Ads targeted at people who just ordered something'],
    takedown: '41 look-alike domains taken down.',
    templates: ['s-parcel', 'l-sale'],
  },
  {
    id: 'prize',
    name: 'The Lucky Draw',
    codename: 'GOLD TICKET',
    district: 'Lakeside',
    x: 60,
    y: 45,
    method: 'Lottery and prize “processing fee” scams, aimed at parents too',
    profile: ['Buys leaked phone lists by the lakh', 'Targets older numbers first', 'Asks for “tax” before the “prize”'],
    takedown: 'Number list seized. 1.2 lakh numbers flagged to telecoms.',
    templates: ['s-lottery', 'a-lottery'],
  },
  {
    id: 'family',
    name: 'The Family Callers',
    codename: 'SOFT TARGET',
    district: 'Hill View',
    x: 12,
    y: 55,
    method: 'Fake power-cut notices and “your son had an accident” calls to parents',
    profile: ['Scripts written for worried parents', 'Tells them not to call their children', 'Pays out through borrowed bank accounts'],
    takedown: 'Ring exposed. Their scripts are now in the cyber cell’s warning bulletin.',
    templates: ['a-power', 'a-accident'],
  },
  {
    id: 'misc',
    name: 'The Side Hustle',
    codename: 'EASY MONEY',
    district: 'Tech Corridor',
    x: 88,
    y: 82,
    method: 'Task-job, instant loan and SIM-swap scams',
    profile: ['Runs fake HR accounts with foreign numbers', 'Upfront “fees” for jobs and loans', 'Takes over SIMs to receive OTPs'],
    takedown: 'Fake HR and loan accounts banned. SIM-swap requests now flagged.',
    templates: ['s-job', 'c-loan', 's-sim'],
  },
]

export const RING_OF: Record<string, Ring> = Object.fromEntries(RINGS.flatMap((r) => r.templates.map((t) => [t, r])))
