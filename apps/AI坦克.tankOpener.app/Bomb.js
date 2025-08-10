export default class Bomb {
  constructor(id, ownerTankId, x, y, direction, speed = 2, range = 10) {
    this.id = id
    this.ownerTankId = ownerTankId
    this.x = x
    this.y = y
    this.direction = direction
    this.speed = speed
    this.range = range
    this.distanceTraveled = 0
    this.isExploded = false
  }
  toJson() {
    return {
      id: this.id,
      ownerTankId: this.ownerTankId,
      x: this.x,
      y: this.y,
      direction: this.direction,
      speed: this.speed,
      range: this.range,
      distanceTraveled: this.distanceTraveled,
      isExploded: this.isExploded,
    }
  }
  static fromJson(json) {
    const bomb = new Bomb(
      json.id,
      json.ownerTankId,
      json.x,
      json.y,
      json.direction,
      json.speed,
      json.range,
    )
    bomb.distanceTraveled = json.distanceTraveled
    bomb.isExploded = json.isExploded
    return bomb
  }
}
