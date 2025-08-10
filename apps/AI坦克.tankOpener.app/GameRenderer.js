const CELL_SIZE = 20
import { TILE_TYPE } from './constants.js'

export default class GameRenderer {
  constructor(canvas, gameState, localeService, appManager) {
    this.cellSize = CELL_SIZE
    this.canvas = canvas
    this.ctx = canvas.getContext('2d')
    this.gameState = gameState
    this.localeService = localeService
    this.appManager = appManager
    this.canvas.width = this.gameState.gridSize * this.cellSize
    this.canvas.height = this.gameState.gridSize * this.cellSize
    this.animationFrameId = null
  }
  startRendering() {
    if (!this.animationFrameId) {
      const animate = () => {
        this.render()
        this.animationFrameId = requestAnimationFrame(animate)
      }
      this.animationFrameId = requestAnimationFrame(animate)
    }
  }
  stopRendering() {
    if (this.animationFrameId) {
      cancelAnimationFrame(this.animationFrameId)
      this.animationFrameId = null
    }
  }
  render() {
    const ctx = this.ctx
    const gs = this.gameState
    ctx.clearRect(0, 0, this.canvas.width, this.canvas.height)
    for (let x = 0; x < gs.gridSize; x++) {
      for (let y = 0; y < gs.gridSize; y++) {
        let color
        switch (gs.battlefield[x][y]) {
          case TILE_TYPE.LAND:
            color = '--terrain-land'
            break
          case TILE_TYPE.WATER:
            color = '--terrain-water'
            break
          case TILE_TYPE.FOREST:
            color = '--terrain-forest'
            break
          default:
            color = 'gray'
            break
        }
        ctx.fillStyle = getComputedStyle(
          document.documentElement,
        ).getPropertyValue(color)
        ctx.fillRect(
          x * this.cellSize,
          y * this.cellSize,
          this.cellSize,
          this.cellSize,
        )
      }
    }
    ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(
      '--fog-color',
    )
    for (const fog of gs.fogs) {
      ctx.fillRect(
        fog.x * this.cellSize,
        fog.y * this.cellSize,
        this.cellSize,
        this.cellSize,
      )
    }
    ctx.fillStyle = getComputedStyle(document.documentElement).getPropertyValue(
      '--bomb-color',
    )
    for (const bomb of gs.bombs) {
      if (!bomb.isExploded) {
        ctx.beginPath()
        ctx.arc(
          (bomb.x + 0.5) * this.cellSize,
          (bomb.y + 0.5) * this.cellSize,
          this.cellSize / 4,
          0,
          Math.PI * 2,
        )
        ctx.fill()
      }
    }
    for (const tank of gs.tanks) {
      if (!tank.isAlive) continue
      ctx.fillStyle = tank.fg
      ctx.save()
      ctx.translate(
        (tank.x + 0.5) * this.cellSize,
        (tank.y + 0.5) * this.cellSize,
      )
      ctx.rotate((tank.direction * Math.PI) / 180)
      ctx.fillRect(
        -this.cellSize / 2,
        -this.cellSize / 2,
        this.cellSize,
        this.cellSize,
      )
      ctx.fillStyle =  tank.bg
      ctx.beginPath()
      ctx.arc(0, 0, this.cellSize / 3, 0, Math.PI * 2)
      ctx.fill()
      ctx.fillRect(-2, -this.cellSize / 2, 4, this.cellSize / 2)
      ctx.restore()

      ctx.fillStyle = '#1e2226'
      ctx.fillRect(
        tank.x * this.cellSize,
        tank.y * this.cellSize - 5,
        this.cellSize * (tank.health / 100),
        3,
      )
      ctx.strokeStyle = 'white'
      ctx.strokeRect(
        tank.x * this.cellSize,
        tank.y * this.cellSize - 5,
        this.cellSize,
        3,
      )

      // Highlight if user-controlled or camera-focused
      if (
        tank.id === this.appManager.userControlledTankId ||
        tank.id === this.appManager.cameraTankId
      ) {
        ctx.strokeStyle = 'yellow'
        ctx.lineWidth = 2
        ctx.strokeRect(
          tank.x * this.cellSize,
          tank.y * this.cellSize,
          this.cellSize,
          this.cellSize,
        )
      }
    }
  }
}
