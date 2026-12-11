// Visual measurements in rendered field units, including animated tails, horns and wings.
// These parade envelopes are deliberately larger than the simulation's combat radii.
export const PTERANODON_ALTITUDE = 58
export const UNIT_VISUAL_SCALE = 1.25
export const SPECIMENS = {
  forager:    { plate: 'Reedrunner', file: 'reed-compy',   clips: ['Idle', 'Scurry', 'Forage'], radius: 34, height: 31 },
  raptor:     { plate: 'Ochreplume', file: 'ochre-raptor', clips: ['Idle', 'Run', 'Bite'],      radius: 55, height: 42 },
  triceratops: { plate: 'Copperfrill', file: 'copper-trike', clips: ['Idle', 'March', 'Charge'], radius: 57, height: 54 },
  pteranodon: { plate: 'Windcrest',  file: 'wind-ptera',   clips: ['Glide', 'Flap', 'Dive'],    radius: 64, height: 84 },
  trex:       { plate: 'Basaltjaw',  file: 'basalt-rex',   clips: ['Idle', 'Stride', 'Stomp'],  radius: 72, height: 65 },
}
