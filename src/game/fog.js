import {
  BUILDING_TYPES,
  CAMP_VISION_RADIUS,
  UNIT_TYPES,
  WORLD_HEIGHT,
  WORLD_WIDTH,
} from './constants.js'

export const FOG_UNEXPLORED = 0
export const FOG_EXPLORED = 1
export const FOG_VISIBLE = 2

export class FogOfWar {
  constructor(cols = 140, rows = 100) {
    this.cols = cols
    this.rows = rows
    this.cellW = WORLD_WIDTH / cols
    this.cellH = WORLD_HEIGHT / rows
    this.grid = new Uint8Array(cols * rows)

    // Offscreen low-res fog bitmap upscaled smoothly onto main canvas & minimap
    this.canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null
    if (this.canvas) {
      this.canvas.width = cols
      this.canvas.height = rows
      this.ctx = this.canvas.getContext('2d')
      this.imageData = this.ctx.createImageData(cols, rows)
    }
  }

  reset() {
    this.grid.fill(FOG_UNEXPLORED)
  }

  update(engine, viewerFactionId) {
    const { cols, rows, grid } = this

    // Demote previously visible tiles to explored shroud
    for (let i = 0; i < grid.length; i++) {
      if (grid[i] === FOG_VISIBLE) grid[i] = FOG_EXPLORED
    }

    // Reveal vision circles around owned camps
    for (const camp of engine.camps) {
      if (camp.ownerId === viewerFactionId) {
        this._revealCircle(camp.x, camp.y, CAMP_VISION_RADIUS)
      }
    }

    // Reveal vision circles around owned tech buildings
    for (const b of engine.buildings || []) {
      if (b.factionId === viewerFactionId) {
        const spec = BUILDING_TYPES[b.type]
        this._revealCircle(b.x, b.y, spec?.visionRadius || 340)
      }
    }

    // Reveal vision circles around player's dinosaurs (Pteranodon has extra-large scouting vision!)
    for (const unit of engine.units) {
      if (unit.factionId === viewerFactionId) {
        const spec = UNIT_TYPES[unit.type]
        this._revealCircle(unit.x, unit.y, spec?.visionRadius || 300)
      }
    }

    // Paint fog bitmap (Unexplored = deep warm shadow, Explored = translucent dusk shroud, Visible = clear)
    if (this.ctx && this.imageData) {
      const data = this.imageData.data
      for (let i = 0; i < grid.length; i++) {
        const off = i * 4
        const state = grid[i]
        if (state === FOG_VISIBLE) {
          data[off] = 0
          data[off + 1] = 0
          data[off + 2] = 0
          data[off + 3] = 0
        } else if (state === FOG_EXPLORED) {
          data[off] = 24
          data[off + 1] = 26
          data[off + 2] = 18
          data[off + 3] = 122
        } else {
          data[off] = 19
          data[off + 1] = 22
          data[off + 2] = 16
          data[off + 3] = 238
        }
      }
      this.ctx.putImageData(this.imageData, 0, 0)
    }
  }

  _revealCircle(wx, wy, radius) {
    const { cols, rows, cellW, cellH, grid } = this
    const minC = Math.max(0, Math.floor((wx - radius) / cellW))
    const maxC = Math.min(cols - 1, Math.ceil((wx + radius) / cellW))
    const minR = Math.max(0, Math.floor((wy - radius) / cellH))
    const maxR = Math.min(rows - 1, Math.ceil((wy + radius) / cellH))
    const rSq = radius * radius

    for (let r = minR; r <= maxR; r++) {
      const cy = (r + 0.5) * cellH
      const dy = cy - wy
      const dySq = dy * dy
      const rowOff = r * cols
      for (let c = minC; c <= maxC; c++) {
        const cx = (c + 0.5) * cellW
        const dx = cx - wx
        if (dx * dx + dySq <= rSq) {
          grid[rowOff + c] = FOG_VISIBLE
        }
      }
    }
  }

  getStateAt(wx, wy) {
    const c = Math.max(0, Math.min(this.cols - 1, Math.floor(wx / this.cellW)))
    const r = Math.max(0, Math.min(this.rows - 1, Math.floor(wy / this.cellH)))
    return this.grid[r * this.cols + c]
  }

  isVisible(wx, wy) {
    return this.getStateAt(wx, wy) === FOG_VISIBLE
  }

  isExplored(wx, wy) {
    return this.getStateAt(wx, wy) >= FOG_EXPLORED
  }
}
