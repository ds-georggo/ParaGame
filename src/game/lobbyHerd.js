import { SPECIMENS } from './specimens.js'

const GAP = 14
const routes = {
  forager: [18, 8, .53, .9],
  raptor: [29, 10, .43, 2.4],
  triceratops: [21, 8, -.34, 1.3],
  trex: [29, 9, .29, 3.8],
  pteranodon: [100, 19, .23, .6],
}

// Reserve the whole swept footprint, not just the current centre. Two animals
// cannot enter each other's space even at opposite ends of their gait cycles.
export function lobbyHerdTracks() {
  const tracks = []
  for (const [types, side] of [[['triceratops', 'trex'], -1], [['forager', 'raptor'], 1]]) {
    const halfWidth = types.map((type) => SPECIMENS[type].radius + routes[type][0])
    const depth = Math.max(...types.map((type) => SPECIMENS[type].radius + routes[type][1]))
    let left = -(halfWidth[0] + halfWidth[1] + GAP / 2)
    types.forEach((type, i) => {
      tracks.push({ type, cx: left + halfWidth[i], cz: side * (depth + GAP / 2) })
      left += halfWidth[i] * 2 + GAP
    })
  }
  const ceiling = Math.max(...tracks.map(({ type }) => SPECIMENS[type].height))
  tracks.push({ type: 'pteranodon', cx: 0, cz: -86, flightY: ceiling + GAP + SPECIMENS.pteranodon.height / 2 })
  return tracks.map((track) => {
    const [rx, rz, frequency, phase] = routes[track.type]
    return { ...track, rx, rz, frequency, phase }
  })
}

export function lobbyPose({ cx, cz, rx, rz, frequency, phase }, time) {
  const a = frequency * time + phase
  const vx = rx * frequency * Math.cos(a), vz = -rz * frequency * Math.sin(a)
  return { x: cx + rx * Math.sin(a), z: cz + rz * Math.cos(a), vx, vz, angle: Math.atan2(vz, vx) }
}
