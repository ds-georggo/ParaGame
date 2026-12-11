const INK = '#32281d'
const BONE = '#f6e8c5'

// Side-profile field marks keep the worker's pack, the frill and the wing span distinct at HUD size.
const marks = {
  forager: <>
    <path fill="#9aa666" d="M2 25q9 1 17-6 7-6 13-1l4-7q1-3 5-2l5 3-2 2-6 1-3 9-8 2-2 7h-5l3-3-1-5-5 1-5 5H8l5-6Z" />
    <path fill="#d9a061" d="m18 13 6-2 5 3-2 8-7 1-4-4Z" />
    <path stroke="currentColor" strokeWidth="2.6" d="m21 13 4 9" />
    <circle cx="40" cy="11.5" r="1" fill={INK} stroke="none" />
  </>,
  raptor: <>
    <path fill="#b68e59" d="M2 13q9 6 18 2l9 1 7-9 5-2-2 4 7 2-1 3-6 1-6 9-7 1-1 5 6 3-1 2-11-3 2-8-4 3-5 7H7l6-9 2-5Q6 21 2 13Z" />
    <path fill="none" d="m32 21 4 3 5-1m-4-11 5-1" />
    <path fill="currentColor" d="m19 15 7-1 4 4-6 4-6-2Z" />
  </>,
  triceratops: <>
    <path fill="#aa8c70" d="M2 23l8-6q4-6 18-3l5 3 5 1 6 6-5 2-4-1-2 8h-5l1-8-7 1-2 7h-5v-8l-5-1Z" />
    <path fill="#c3925e" d="m26 17-1-6 5 1 2-5 3 5 4-1-2 9-5 4Z" />
    <path fill={BONE} d="m34 16 11-7-8 11Zm6 5 7-3-5 6Z" />
    <path fill="currentColor" d="m12 16 8-2 4 2-2 5-8 2Z" />
    <circle cx="37.5" cy="21" r="1" fill={INK} stroke="none" />
  </>,
  pteranodon: <>
    <path fill="#cc975f" d="m3 5 14 7 6 8 3-3-1-6 6 5 13-1-11 5-5 2-11 13-2-9-9 2 10-10Z" />
    <path fill="#e1b77a" d="m3 5 16 10 4 5-6-2Zm24 17-10 13 3-11Z" />
    <path fill="none" stroke="currentColor" strokeWidth="2.5" d="m12 13 7 5m2 6-3 4" />
  </>,
  trex: <>
    <path fill="#859261" d="M2 13q9 7 16 2l7-1 5-8 6-2 10 3v7l-4 1 3 2-3 3-9-3-4 6-3 1-1 6 6 3-1 2-12-2 2-9-4-1-3 8-5 1 1-4 3-8Q4 19 2 13Z" />
    <path fill={BONE} d="m34 13 11-1-2 3-2-1-2 2-2-2-2 1Z" />
    <path fill="currentColor" d="m17 16 9-3 2 4-5 5-7-2Z" />
    <path stroke={INK} strokeWidth="2" d="m34 8 4 1m-9 13 5 2" />
  </>,
  nest: <>
    <path fill="#916c42" d="M3 23q18-17 42-1l-4 9q-17 9-34-1Z" />
    <g fill={BONE}><ellipse cx="16" cy="18" rx="5" ry="8" transform="rotate(-18 16 18)" /><ellipse cx="29" cy="16" rx="5.5" ry="8.5" /><ellipse cx="24" cy="21" rx="5" ry="7" /></g>
    <path fill="#b08146" d="M3 22q20 8 42-1l-4 9q-18 10-34-1Z" />
    <path fill="none" stroke="#f1d59d" d="m8 25 21 6m-15-1 23-5" />
    <path stroke={INK} d="M38 22V4" /><path fill="currentColor" d="m38 4 9 2-4 5-5-1Z" />
  </>,
  enclosure: <>
    <path fill="#a2a568" d="m3 21 17-9 25 7-16 13Z" />
    <path stroke="#745236" strokeWidth="3" d="M5 22V13m0 4 15-7 23 7m-23-3V7m23 15V13M6 22l22 8 15-9m-15 9v-9" />
    <path fill="currentColor" d="m12 18 10 3-1 5-9-3Z" />
  </>,
  roost: <>
    <path fill="#a09980" d="m5 31 8-5 5-14 8-5 8 7 2 11 8 6-16 4Z" />
    <path fill="#d7be94" d="m12 29 9-15 6-5-3 16Z" />
    <path fill="#8c643e" d="m11 10 25-2-4 7-17 1Z" />
    <path fill="currentColor" d="M32 9V2l11 3-7 4Z" />
  </>,
  arena: <>
    <path fill="#867569" d="m3 24 6-11 13-3 15 2 8 10-6 8-15 4-15-3Z" />
    <ellipse cx="24" cy="22" rx="13" ry="6" fill="#b46044" />
    <path d="M9 24Q7 9 16 9m2 19Q15 9 25 7m6 22q-5-15 4-19" fill="none" stroke={BONE} strokeWidth="3" />
    <path stroke="currentColor" strokeWidth="2.5" d="m32 29 7-3" />
  </>,
}

export function DinoIcon({ type, color = '#2563eb', size = 28 }) {
  return (
    <svg width={size} height={size} viewBox="0 0 48 38" fill="none" color={color}
      stroke={INK} strokeWidth="1.45" strokeLinejoin="round" strokeLinecap="round" aria-hidden="true">
      {marks[type === 'trike' ? 'triceratops' : type]}
    </svg>
  )
}

const orders = {
  attack_move: <path d="m4 24 13-14-2-3 12-4-4 12-3-2L7 27ZM15 25l8-8" />,
  stop: <path d="M7 16v-5q1-3 3 0v5-9q1-3 4 0v8-11q2-3 4 0v11-8q2-3 4 0v11l3-4q3-2 3 1l-5 10-5 3-7-2-6-7q-2-4 2-3Z" />,
  hold: <path d="m16 3 10 4-1 10q-2 6-9 11-7-5-9-11L6 7Zm0 5v15m-4-9 4-5 4 5" />,
  rally: <path d="m7 28 3-24m0 2q6-5 12 0l6-1-4 8q-5 3-9-1l-6 2m-5 14h10" />,
}

export function OrderMark({ type }) {
  return <svg width="25" height="25" viewBox="0 0 32 32" fill="none" stroke="currentColor"
    strokeWidth="2.15" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{orders[type]}</svg>
}
