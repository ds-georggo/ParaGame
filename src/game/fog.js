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

    // High-resolution smooth radial-gradient fog canvases (1120x800) for crisp shroud edges
    this.mapW = 1120
    this.mapH = 800
    this.scaleX = this.mapW / WORLD_WIDTH
    this.scaleY = this.mapH / WORLD_HEIGHT

    this.canvas = typeof document !== 'undefined' ? document.createElement('canvas') : null
    this.exploredCanvas = typeof document !== 'undefined' ? document.createElement('canvas') : null
    if (this.canvas && this.exploredCanvas) {
      this.canvas.width = this.mapW
      this.canvas.height = this.mapH
      this.ctx = this.canvas.getContext('2d')

      this.exploredCanvas.width = this.mapW
      this.exploredCanvas.height = this.mapH
      this.exploredCtx = this.exploredCanvas.getContext('2d')
      this._fillUnexplored()
    }
  }

  _fillUnexplored() {
    if (!this.exploredCtx) return
    this.exploredCtx.globalCompositeOperation = 'source-over'
    this.exploredCtx.fillStyle = 'rgba(18, 21, 14, 0.94)'
    this.exploredCtx.fillRect(0, 0, this.mapW, this.mapH)
  }

  reset() {
    this.grid.fill(FOG_UNEXPLORED)
    this._fillUnexplored()
  }

  restoreExploration(cells) {
    if (cells.length !== this.grid.length) throw new Error('Incompatible fog map size')
    this.reset()
    const w = this.mapW / this.cols
    const h = this.mapH / this.rows
    for (let i = 0; i < cells.length; i++) {
      if (cells[i] === '0') continue
      this.grid[i] = FOG_EXPLORED
      this.exploredCtx?.clearRect((i % this.cols) * w, Math.floor(i / this.cols) * h, w, h)
    }
  }

  update(engine, viewerFactionId) {
    const { grid } = this

    // Demote previously visible cells to explored
    for (let i = 0; i < grid.length; i++) {
      if (grid[i] === FOG_VISIBLE) grid[i] = FOG_EXPLORED
    }

    const visionSources = []

    for (const camp of engine.camps) {
      if (camp.ownerId === viewerFactionId) {
        this._revealCircle(camp.x, camp.y, CAMP_VISION_RADIUS)
        visionSources.push({ x: camp.x, y: camp.y, r: CAMP_VISION_RADIUS })
      }
    }

    for (const b of engine.buildings || []) {
      if (b.factionId === viewerFactionId) {
        const spec = BUILDING_TYPES[b.type]
        const r = spec?.visionRadius || 340
        this._revealCircle(b.x, b.y, r)
        visionSources.push({ x: b.x, y: b.y, r })
      }
    }

    for (const unit of engine.units) {
      if (unit.factionId === viewerFactionId) {
        const spec = UNIT_TYPES[unit.type]
        const r = spec?.visionRadius || 300
        this._revealCircle(unit.x, unit.y, r)
        visionSources.push({ x: unit.x, y: unit.y, r })
      }
    }

    // Paint smooth radial-gradient Fog of War onto offscreen canvas
    if (this.ctx && this.exploredCtx) {
      const { ctx, exploredCtx, mapW, mapH, scaleX, scaleY } = this

      // 1. Permanently carve smooth radial circles out of the unexplored shroud
      exploredCtx.globalCompositeOperation = 'destination-out'
      for (const s of visionSources) {
        const cx = s.x * scaleX
        const cy = s.y * scaleY
        const rr = s.r * scaleX
        const g = exploredCtx.createRadialGradient(cx, cy, rr * 0.52, cx, cy, rr * 1.14)
        g.addColorStop(0, 'rgba(0,0,0,1)')
        g.addColorStop(0.6, 'rgba(0,0,0,0.72)')
        g.addColorStop(1, 'rgba(0,0,0,0)')
        exploredCtx.fillStyle = g
        exploredCtx.beginPath()
        exploredCtx.arc(cx, cy, rr * 1.14, 0, Math.PI * 2)
        exploredCtx.fill()
      }
      exploredCtx.globalCompositeOperation = 'source-over'

      // 2. Render per-frame dimmed shroud for explored-but-unseen areas
      ctx.globalCompositeOperation = 'source-over'
      ctx.clearRect(0, 0, mapW, mapH)
      ctx.fillStyle = 'rgba(22, 26, 17, 0.48)'
      ctx.fillRect(0, 0, mapW, mapH)

      // 3. Carve silky radial active vision circles out of the dimmed shroud
      ctx.globalCompositeOperation = 'destination-out'
      for (const s of visionSources) {
        const cx = s.x * scaleX
        const cy = s.y * scaleY
        const rr = s.r * scaleX
        const g = ctx.createRadialGradient(cx, cy, rr * 0.55, cx, cy, rr * 1.04)
        g.addColorStop(0, 'rgba(0,0,0,1)')
        g.addColorStop(1, 'rgba(0,0,0,0)')
        ctx.fillStyle = g
        ctx.beginPath()
        ctx.arc(cx, cy, rr * 1.04, 0, Math.PI * 2)
        ctx.fill()
      }

      // 4. Composite unexplored mist over the dimmed layer
      ctx.globalCompositeOperation = 'source-over'
      ctx.drawImage(this.exploredCanvas, 0, 0)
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
