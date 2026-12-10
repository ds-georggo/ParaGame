const INK = '#2b1f12'
const BODY = '#5d7438'

export function DinoIcon({ type, color = '#2563eb', size = 28 }) {
  const common = { width: size, height: size, viewBox: '0 0 36 36', fill: 'none', 'aria-hidden': true }

  if (type === 'forager') {
    return (
      <svg {...common}>
        <path d="M6 20L14 18L22 17L29 15L31 18L23 22L14 24L6 23Z" fill={BODY} stroke={INK} strokeWidth="1.8" strokeLinejoin="round" />
        <circle cx="29" cy="16.5" r="1.2" fill="#fef08a" />
        <rect x="14" y="17" width="5" height="6" rx="1.5" fill={color} />
      </svg>
    )
  }

  if (type === 'raptor') {
    return (
      <svg {...common}>
        <path d="M32 15L24 10L18 12L12 10L3 16L3 19L12 22L19 20L25 21L32 15Z" fill={BODY} stroke={INK} strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M21 15L8 17.5L21 18.5Z" fill={color} />
        <circle cx="26" cy="14.2" r="1.3" fill="#fef08a" />
      </svg>
    )
  }

  if (type === 'triceratops' || type === 'trike') {
    return (
      <svg {...common}>
        <ellipse cx="14" cy="18" rx="10" ry="8" fill="#7b6f5c" stroke={INK} strokeWidth="1.8" />
        <path d="M21 9C26 10 28 14 28 18C28 22 26 26 21 27L20 18L21 9Z" fill="#665b49" stroke={INK} strokeWidth="1.8" strokeLinejoin="round" />
        <path d="M26 13L34 10M26 23L34 26M28 18L33 18" stroke="#fbf6e4" strokeWidth="2" strokeLinecap="round" />
        <rect x="8" y="14" width="9" height="8" rx="2" fill={color} />
      </svg>
    )
  }

  if (type === 'pteranodon') {
    return (
      <svg {...common}>
        <path d="M18 18L4 7L10 18L4 29Z" fill="#8c6943" stroke={INK} strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M18 18L32 7L26 18L32 29Z" fill="#8c6943" stroke={INK} strokeWidth="1.6" strokeLinejoin="round" opacity="0.0" />
        <path d="M34 18L18 14L10 18L18 22Z" fill="#b48a5a" stroke={INK} strokeWidth="1.6" strokeLinejoin="round" />
        <path d="M18 18L12 9L16 18L12 27Z" fill={color} opacity="0.85" />
      </svg>
    )
  }

  if (type === 'enclosure') {
    return (
      <svg {...common}>
        <circle cx="18" cy="18" r="14" fill="#8b6f47" stroke={INK} strokeWidth="1.8" />
        <circle cx="18" cy="18" r="10" fill="#5e733b" />
        <rect x="13" y="13" width="10" height="10" fill={color} stroke={INK} strokeWidth="1.2" />
      </svg>
    )
  }

  if (type === 'roost') {
    return (
      <svg {...common}>
        <circle cx="18" cy="18" r="14" fill="#756f63" stroke={INK} strokeWidth="1.8" />
        <circle cx="18" cy="18" r="9" fill="#9c8359" />
        <path d="M9 14L18 8L27 14M10 24L18 18L26 24" stroke={color} strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    )
  }

  if (type === 'arena') {
    return (
      <svg {...common}>
        <circle cx="18" cy="18" r="15" fill="#6f6a5f" stroke={INK} strokeWidth="1.8" />
        <circle cx="18" cy="18" r="10" fill="#a68754" />
        <circle cx="18" cy="18" r="13" stroke={color} strokeWidth="2.4" />
      </svg>
    )
  }

  if (type === 'nest') {
    return (
      <svg {...common}>
        <circle cx="18" cy="18" r="15" fill="#70512e" stroke={INK} strokeWidth="1.8" />
        <circle cx="18" cy="18" r="10" fill="#4f4a2a" />
        <ellipse cx="14" cy="16" rx="4" ry="5.5" fill="#f1e4bd" stroke={INK} strokeWidth="1" />
        <ellipse cx="22" cy="17" rx="4" ry="5.5" fill="#f1e4bd" stroke={INK} strokeWidth="1" />
        <ellipse cx="18" cy="23" rx="4.5" ry="5.5" fill="#f1e4bd" stroke={INK} strokeWidth="1" />
        <circle cx="30" cy="8" r="3.5" fill={color} stroke={INK} strokeWidth="1" />
      </svg>
    )
  }

  // trex
  return (
    <svg {...common}>
      <path d="M33 14L26 8L19 10L12 8L2 16L2 20L12 28L19 26L27 27L33 21L27 18L33 14Z" fill="#657340" stroke={INK} strokeWidth="1.8" strokeLinejoin="round" />
      <rect x="9" y="14" width="10" height="8" rx="2.5" fill={color} />
      <circle cx="26" cy="13.5" r="1.5" fill="#fef08a" />
    </svg>
  )
}
