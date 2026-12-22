/*
 * The scam networks operating in the city. Every ring, person and place is
 * fictional; each one uses a scam that is common in real life.
 */
export interface Ring {
  id: string
  name: string
  codename: string
  district: string
  method: string
  profile: string[]
  takedown: string
  /** What a victim in the open city hears on the call. */
  pitch: string
  /** Money at risk on one call, in rupees. */
  amount: [number, number]
  /** The real-life rule that beats this scam. */
  lesson: string
}

export const RINGS: Ring[] = [
  {
    id: 'kyc',
    name: 'The KYC Desk',
    codename: 'BLUE FORM',
    district: 'Rail Junction',
    method: 'Fake bank KYC texts, OTP “forward it to cancel” chats, fake reward links',
    profile: ['12 callers working from a rented office above a phone shop', 'Bulk-SMS gateway rented by the hour', 'Copies the bank’s SMS wording word for word'],
    takedown: 'Gateway account frozen. 2,300 queued KYC texts never sent.',
    pitch: '“Your bank KYC expires tonight. Read me the OTP to keep the account open.”',
    amount: [18000, 60000],
    lesson: 'Banks never ask for an OTP or KYC update over a call or SMS link.',
  },
  {
    id: 'callcentre',
    name: 'The Fraud Department',
    codename: 'COLD LINE',
    district: 'Tech Corridor',
    method: '“Bank fraud department” calls asking you to read out an OTP',
    profile: ['Night-shift call centre with 40 seats', 'Scripts tuned to sound urgent and official', 'Numbers recycled every 48 hours'],
    takedown: 'Call centre raided. 40 handsets seized.',
    pitch: '“This is the KNB fraud department. Someone is using your card. Confirm the OTP to block it.”',
    amount: [30000, 90000],
    lesson: 'Hang up and call the number printed on your card. A real bank never asks for an OTP.',
  },
  {
    id: 'arrest',
    name: 'The Uniform Studio',
    codename: 'FAKE BADGE',
    district: 'Mill Quarter',
    method: '“Digital arrest” video calls from fake police officers',
    profile: ['A rented room dressed as a police station', 'Uniforms bought online, a printed backdrop', 'Victims kept on video for hours so they can’t check'],
    takedown: 'Studio found. The “police station” was a curtain and a desk.',
    pitch: '“This is the cyber police. A parcel in your name had drugs. Stay on video and transfer bail now.”',
    amount: [90000, 250000],
    lesson: 'Police never arrest anyone over a video call or ask for money to ‘clear’ a case.',
  },
  {
    id: 'upi',
    name: 'The Collect Crew',
    codename: 'REVERSE FLOW',
    district: 'Old Market',
    method: 'UPI collect requests posing as payments, fake refunds, forged payment screenshots',
    profile: ['Answers marketplace ads within minutes', 'Dozens of disposable PayNow handles', 'Screenshot editor templates for every app'],
    takedown: '63 mule accounts frozen. Refund requests bounce.',
    pitch: '“I sent ₹8,999 for your phone. Just approve the request on PayNow to receive it.”',
    amount: [8000, 30000],
    lesson: 'You never enter a UPI PIN to receive money. A ‘collect request’ takes money out.',
  },
  {
    id: 'parcel',
    name: 'The Parcel Phishers',
    codename: 'LAST MILE',
    district: 'Airport Road',
    method: 'Fake delivery fees and too-good-to-be-true sale links',
    profile: ['Look-alike shop domains registered in bulk', 'Card details resold within the hour', 'Ads targeted at people who just ordered something'],
    takedown: '41 look-alike domains taken down.',
    pitch: '“Your parcel is stuck at customs. Pay ₹49 on this link and enter your card to release it.”',
    amount: [12000, 45000],
    lesson: 'Couriers don’t collect fees through random links. Track parcels only in the official app.',
  },
  {
    id: 'prize',
    name: 'The Lucky Draw',
    codename: 'GOLD TICKET',
    district: 'Lakeside',
    method: 'Lottery and prize “processing fee” scams, aimed at parents too',
    profile: ['Buys leaked phone lists by the lakh', 'Targets older numbers first', 'Asks for “tax” before the “prize”'],
    takedown: 'Number list seized. 1.2 lakh numbers flagged to telecoms.',
    pitch: '“Congratulations, you won 25 lakh! Pay the processing tax first and we release the prize.”',
    amount: [20000, 80000],
    lesson: 'If you never entered a draw, you didn’t win one. Real prizes never charge a fee.',
  },
  {
    id: 'family',
    name: 'The Family Callers',
    codename: 'SOFT TARGET',
    district: 'Hill View',
    method: 'Fake power-cut notices and “your son had an accident” calls to parents',
    profile: ['Scripts written for worried parents', 'Tells them not to call their children', 'Pays out through borrowed bank accounts'],
    takedown: 'Ring exposed. Their scripts are now in the cyber cell’s warning bulletin.',
    pitch: '“Aunty, your son had an accident. Don’t call him, he’s in surgery. Send money to this account.”',
    amount: [60000, 200000],
    lesson: 'Hang up and call your family member directly. Scammers rush you so you won’t check.',
  },
  {
    id: 'misc',
    name: 'The Side Hustle',
    codename: 'EASY MONEY',
    district: 'Tech Corridor',
    method: 'Task-job, instant loan and SIM-swap scams',
    profile: ['Runs fake HR accounts with foreign numbers', 'Upfront “fees” for jobs and loans', 'Takes over SIMs to receive OTPs'],
    takedown: 'Fake HR and loan accounts banned. SIM-swap requests now flagged.',
    pitch: '“Work from home, ₹3,000 a day for liking videos. Pay the ₹5,000 joining fee to start.”',
    amount: [10000, 50000],
    lesson: 'Real jobs never ask you to pay to start. Fee-first jobs and loans are scams.',
  },
]
