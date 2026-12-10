export function DinoIcon({ type, color = '#00f5ff', size = 28 }) {
  if (type === 'raptor') {
    return (
      <svg width={size} height={size} viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <path
          d="M31 15L24 10L18 12L12 10L3 16L3 19L12 22L19 20L25 21L31 15Z"
          fill="#111820"
          stroke={color}
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path d="M21 15L7 17.5L21 18.5Z" fill={color} />
        <circle cx="25" cy="14.2" r="1.4" fill="#ffffff" />
      </svg>
    )
  }

  if (type === 'trike') {
    return (
      <svg width={size} height={size} viewBox="0 0 36 36" fill="none" aria-hidden="true">
        <ellipse cx="14" cy="18" rx="10" ry="8" fill="#111820" stroke={color} strokeWidth="2" />
        <path
          d="M21 10C26 11 28 14 28 18C28 22 26 25 21 26L20 18L21 10Z"
          fill="#1a2230"
          stroke={color}
          strokeWidth="2"
          strokeLinejoin="round"
        />
        <path
          d="M25 13L33 11M25 23L33 25M27 18L32 18"
          stroke="#ffffff"
          strokeWidth="2"
          strokeLinecap="round"
        />
        <rect x="9" y="15" width="8" height="6" rx="2" fill={color} />
      </svg>
    )
  }

  return (
    <svg width={size} height={size} viewBox="0 0 36 36" fill="none" aria-hidden="true">
      <path
        d="M33 14L26 8L19 10L12 8L2 16L2 20L12 28L19 26L27 27L33 21L27 18L33 14Z"
        fill="#111820"
        stroke={color}
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <circle cx="11" cy="18" r="1.8" fill={color} />
      <circle cx="16.5" cy="18" r="1.8" fill={color} />
      <circle cx="25.5" cy="13.5" r="1.5" fill="#ffffff" />
    </svg>
  )
}
