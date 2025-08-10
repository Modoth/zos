export default class Tank {
  constructor(
    id,
    { teamName, bg, fg },
    x,
    y,
    direction,
    health = 100,
    oil = 1000,
    bombs = 5000,
  ) {
    this.id = id
    this.teamName = teamName
    this.bg = bg
    this.fg = fg
    this.x = x
    this.y = y
    this.direction = direction
    this.health = health
    this.oil = oil
    this.bombs = bombs
    this.isMoving = false
    this.isAlive = true
    this.lastActionTick = 0
  }
  toJson() {
    return {
      id: this.id,
      teamName: this.teamName,
      x: this.x,
      y: this.y,
      direction: this.direction,
      health: this.health,
      oil: this.oil,
      bombs: this.bombs,
      isMoving: this.isMoving,
      isAlive: this.isAlive,
    }
  }
  static fromJson(json) {
    const tank = new Tank(
      json.id,
      json.teamName,
      json.x,
      json.y,
      json.direction,
      json.health,
      json.oil,
      json.bombs,
    )
    tank.isMoving = json.isMoving
    tank.isAlive = json.isAlive
    return tank
  }
}
