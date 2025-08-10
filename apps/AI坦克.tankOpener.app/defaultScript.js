// 红色队伍控制脚本
// 可用的API:
// tank.moveForward()
// tank.stop()
// tank.turn(direction) // 'N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'
// tank.shoot()
// game.getTankState(tankId)
// game.getVisibleMap() // returns { terrain: [...], fogs: [...], visibleTanks: [...] }
// game.log(message)
// game.params // Access team-specific parameters, e.g., game.params.randomWalk

// 获取当前队伍所有坦克
const myTanks = game.getTankState()
const randomWalkChance = game.params.randomWalk || 0.2 // Use parameter with default

for (const tank of myTanks) {
  if (!tank.isAlive) continue

  // 尝试随机移动
  if (Math.random() < randomWalkChance) {
    const directions = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW']
    const randomDir = directions[Math.floor(Math.random() * directions.length)]
    tank.turn(randomDir)
    continue
  } else if (Math.random() < 0.6) {
    tank.moveForward()
    continue
  } else if (Math.random() < 0.2) {
    tank.stop()
    continue
  }

  // 尝试射击
  const visibleMap = game.getVisibleMap()
  const visibleEnemies = visibleMap.visibleTanks.filter(
    (t) => t.teamName !== tank.teamName,
  )
  if (visibleEnemies.length > 0 && Math.random() < 0.3) {
    const target = visibleEnemies[0]
    const dx = target.x - tank.x
    const dy = target.y - tank.y

    let targetDirection
    if (dx === 0 && dy < 0) targetDirection = 'N'
    else if (dx > 0 && dy < 0) targetDirection = 'NE'
    else if (dx > 0 && dy === 0) targetDirection = 'E'
    else if (dx > 0 && dy > 0) targetDirection = 'SE'
    else if (dx === 0 && dy > 0) targetDirection = 'S'
    else if (dx < 0 && dy > 0) targetDirection = 'SW'
    else if (dx < 0 && dy === 0) targetDirection = 'W'
    else if (dx < 0 && dy < 0) targetDirection = 'NW'
    if (targetDirection) {
      if (tank.direction !== DIRECTION[targetDirection]) {
        tank.turn(targetDirection)
        continue
      }
      if (tank.bombs > 0) {
        tank.shoot()
      }
    }
  }
}
