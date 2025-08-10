import { TILE_TYPE, DIRECTION, DIRECTION_VECTORS } from './constants.js'
import Bomb from './Bomb.js'
import BattlefieldGenerator from './BattlefieldGenerator.js'
import generateWorker from './generateWorker.js'
export default class GameEngine {
  constructor(gameState, localeService, logger, appManager) {
    this.gameState = gameState
    this.gridSize = this.gameState.gridSize
    this.localeService = localeService
    this.logger = logger
    this.appManager = appManager
    this.workers = {}
    this.workerRequests = {}
    this.gameLoopInterval = null
    this.running = false
  }
  async start() {
    if (this.running) return
    this.running = true
    this.gameState.isGameOver = false
    this.gameState.winnerTeam = null
    this.logger.log(this.localeService.get('log_game_start'))
    this.gameState.tanks = []
    this.gameState.nextTankId = 1
    const teamTanks = []
    for (const teamName in this.gameState.teams) {
      this.gameState.teams[teamName].tankIds = []
      teamTanks.push({ name: teamName, numTanks: 20 })
    }
    this.gameState.addTanks(teamTanks)
    this.gameState.battlefield = BattlefieldGenerator.generateRandomBattlefield(
      this.gameState.gridSize,
    )
    this.gameState.fogs = BattlefieldGenerator.generateRandomFogs(
      this.gameState.gridSize,
      this.gameState.battlefield,
    )
    this.initWorkers()
    this.gameLoopInterval = setInterval(() => this.gameTick(), 200)
  }
  stop() {
    if (!this.running) return
    this.running = false
    clearInterval(this.gameLoopInterval)
    this.gameLoopInterval = null
    this.terminateWorkers()
    this.logger.log(this.localeService.get('log_game_stop'))
  }
  initWorkers() {
    this.terminateWorkers()
    for (const teamName in this.gameState.teams) {
      const team = this.gameState.teams[teamName]
      if (!team.script) continue
      const workerCode = generateWorker({ teamScript: team.script })
      const workerBlob = new Blob([workerCode], {
        type: 'application/javascript',
      })
      const workerURL = URL.createObjectURL(workerBlob)
      const worker = new Worker(workerURL)
      worker.id = teamName
      this.workers[teamName] = worker
      this.workerRequests[teamName] = []
      worker.onmessage = (e) => {
        if (e.data.type === 'REQUESTS') {
          this.workerRequests[teamName] = e.data.requests
        } else if (e.data.type === 'LOG') {
          this.logger.log(`[${teamName} Script] ${e.data.message}`)
        } else if (e.data.type === 'ERROR') {
          this.logger.error(
            this.localeService.get('log_team_script_error', {
              teamName,
              error: e.data.error,
            }),
          )
          this.stop()
        }
      }
      worker.onerror = (e) => {
        this.logger.error(`[Worker ${teamName}] Error: ${e.message}`)
        this.stop()
      }
      worker.postMessage({
        type: 'INIT',
        teamName: teamName,
        myTankIds: team.tankIds,
        parameter: team.parameter,
      })
    }
  }
  terminateWorkers() {
    for (const teamName in this.workers) {
      this.workers[teamName].terminate()
      URL.revokeObjectURL(this.workers[teamName].url)
    }
    this.workers = {}
    this.workerRequests = {}
  }
  gameTick() {
    if (!this.running || this.gameState.isGameOver) {
      this.stop()
      return
    }
    this.gameState.tick++
    const currentTick = this.gameState.tick

    let userTankProcessed = false
    if (this.appManager.userControlledTankId !== null) {
      const userTank = this.gameState.tanks.find(
        (t) => t.id === this.appManager.userControlledTankId,
      )
      if (userTank && userTank.isAlive) {
        // User input keys are processed to generate a single action for the tank.
        // If there are multiple actions in userTankActions, only the first is taken.
        if (this.appManager.userTankActions.length > 0) {
          this.processTankActions(
            userTank,
            this.appManager.userTankActions[0],
            currentTick,
          )
          this.appManager.userTankActions = [] // Clear actions after processing
        }
        userTankProcessed = true
      } else {
        this.appManager.releaseUserControl()
      }
    }

    const processedTankIds = new Set()
    if (userTankProcessed && this.appManager.userControlledTankId !== null) {
      processedTankIds.add(this.appManager.userControlledTankId)
    }

    for (const teamName in this.workers) {
      const worker = this.workers[teamName]
      const teamTankIds = this.gameState.teams[teamName]
        ? this.gameState.teams[teamName].tankIds
        : []
      const teamTanks = this.gameState.tanks.filter(
        (t) => teamTankIds.includes(t.id) && t.isAlive,
      )
      if (teamTanks.length === 0) {
        worker.postMessage({
          type: 'UPDATE_STATE',
          state: {
            myTanks: [],
            visibleTerrain: [],
            visibleFogs: [],
            visibleTanks: [],
          },
        })
        continue
      }
      let visibleCells = new Set()
      const VISIBILITY_RANGE = 7
      for (const tank of teamTanks) {
        for (let dx = -VISIBILITY_RANGE; dx <= VISIBILITY_RANGE; dx++) {
          for (let dy = -VISIBILITY_RANGE; dy <= VISIBILITY_RANGE; dy++) {
            const nx = tank.x + dx
            const ny = tank.y + dy
            if (
              nx >= 0 &&
              nx < this.gameState.gridSize &&
              ny >= 0 &&
              ny < this.gameState.gridSize
            ) {
              const isFogged = this.gameState.fogs.some(
                (f) => f.x === nx && f.y === ny,
              )
              if (!isFogged) {
                visibleCells.add(`${nx},${ny}`)
              }
            }
          }
        }
      }
      const visibleTerrain = Array(this.gameState.gridSize)
        .fill(null)
        .map(() => Array(this.gameState.gridSize).fill(null))
      const visibleFogs = []
      const visibleOtherTanks = []
      for (let x = 0; x < this.gameState.gridSize; x++) {
        for (let y = 0; y < this.gameState.gridSize; y++) {
          if (visibleCells.has(`${x},${y}`)) {
            visibleTerrain[x][y] = this.gameState.battlefield[x][y]
          }
          if (
            this.gameState.fogs.some((f) => f.x === x && f.y === y) &&
            visibleCells.has(`${x},${y}`)
          ) {
            visibleFogs.push({ x, y })
          }
        }
      }
      for (const otherTank of this.gameState.tanks) {
        if (!otherTank.isAlive) continue
        if (teamTankIds.includes(otherTank.id)) continue
        if (visibleCells.has(`${otherTank.x},${otherTank.y}`)) {
          visibleOtherTanks.push({
            id: otherTank.id,
            teamName: otherTank.teamName,
            x: otherTank.x,
            y: otherTank.y,
            direction: otherTank.direction,
          })
        }
      }
      worker.postMessage({
        type: 'UPDATE_STATE',
        state: {
          myTanks: teamTanks.map((t) => t.toJson()),
          visibleTerrain: visibleTerrain,
          visibleFogs: visibleFogs,
          visibleTanks: visibleOtherTanks,
        },
      })
    }

    for (const teamName in this.workerRequests) {
      const requests = this.workerRequests[teamName]
      const teamTanks = this.gameState.tanks.filter(
        (t) =>
          this.gameState.teams[teamName].tankIds.includes(t.id) && t.isAlive,
      )
      const tankActionsMap = new Map()
      for (const req of requests) {
        if (!tankActionsMap.has(req.tankId)) {
          tankActionsMap.set(req.tankId, req)
        }
      }
      for (const request of tankActionsMap.values()) {
        const tank = teamTanks.find((t) => t.id === request.tankId)
        if (!tank || !tank.isAlive || processedTankIds.has(tank.id)) continue
        processedTankIds.add(tank.id)
        this.processTankActions(tank, request, currentTick)
      }
    }
    this.gameState.bombs = this.gameState.bombs.filter((bomb) => {
      if (bomb.isExploded) return false
      const { dx, dy } = DIRECTION_VECTORS[bomb.direction]
      let hit = false
      for (let i = 0; i < bomb.speed; i++) {
        const nextBombX = bomb.x + dx
        const nextBombY = bomb.y + dy
        if (
          nextBombX < 0 ||
          nextBombX >= this.gameState.gridSize ||
          nextBombY < 0 ||
          nextBombY >= this.gameState.gridSize
        ) {
          bomb.isExploded = true
          this.logger.log(
            this.localeService.get('log_bomb_exploded', {
              x: Math.round(bomb.x),
              y: Math.round(bomb.y),
            }),
          )
          hit = true
          break
        }
        const terrainAtNext =
          this.gameState.battlefield[Math.round(nextBombX)][
            Math.round(nextBombY)
          ]
        if (
          terrainAtNext === TILE_TYPE.WATER ||
          terrainAtNext === TILE_TYPE.FOREST
        ) {
          bomb.isExploded = true
          this.logger.log(
            this.localeService.get('log_bomb_exploded', {
              x: Math.round(bomb.x),
              y: Math.round(bomb.y),
            }),
          )
          hit = true
          break
        }
        bomb.x = nextBombX
        bomb.y = nextBombY
        bomb.distanceTraveled++
        for (const tank of this.gameState.tanks) {
          if (
            tank.isAlive &&
            tank.id !== bomb.ownerTankId &&
            tank.x === Math.round(bomb.x) &&
            tank.y === Math.round(bomb.y)
          ) {
            tank.health -= 25
            this.logger.log(
              this.localeService.get('log_tank_hit', { tankId: tank.id }),
            )
            if (tank.health <= 0) {
              tank.isAlive = false
              this.logger.log(
                this.localeService.get('log_tank_destroyed', {
                  tankId: tank.id,
                }),
              )
            }
            bomb.isExploded = true
            this.logger.log(
              this.localeService.get('log_bomb_exploded', {
                x: Math.round(bomb.x),
                y: Math.round(bomb.y),
              }),
            )
            hit = true
            break
          }
        }
        if (hit) break
        if (bomb.distanceTraveled >= bomb.range) {
          bomb.isExploded = true
          this.logger.log(
            this.localeService.get('log_bomb_exploded', {
              x: Math.round(bomb.x),
              y: Math.round(bomb.y),
            }),
          )
          hit = true
          break
        }
      }
      return !bomb.isExploded
    })
    this.checkGameOver()
  }
  isValidMove(x, y) {
    if (
      x < 1 ||
      x >= this.gameState.gridSize - 1 ||
      y < 1 ||
      y >= this.gameState.gridSize - 1
    ) {
      return false
    }
    const terrain = this.gameState.battlefield[x][y]
    return terrain !== TILE_TYPE.WATER
  }
  processTankActions(tank, request, currentTick) {
    if (tank.oil <= 0 && request.action !== 'STOP') {
      this.logger.log(`[${tank.teamName} Tank ${tank.id}] No oil for action.`)
      return
    }

    // To prevent rapid actions, ensure at least some ticks have passed since last action
    const ACTION_COOLDOWN = 1 // Example: 1 tick cooldown between actions
    if (
      currentTick - tank.lastActionTick < ACTION_COOLDOWN &&
      request.action !== 'STOP'
    ) {
      return
    }

    switch (request.action) {
      case 'MOVE_FORWARD':
        const { dx, dy } = DIRECTION_VECTORS[tank.direction]
        const newX = tank.x + dx
        const newY = tank.y + dy
        if (this.isValidMove(newX, newY)) {
          tank.x = newX
          tank.y = newY
          tank.oil--
          tank.isMoving = true
          tank.lastActionTick = currentTick
        } else {
          tank.isMoving = false
        }
        break
      case 'STOP':
        tank.isMoving = false
        break
      case 'TURN':
        tank.direction = request.value
        tank.oil--
        tank.lastActionTick = currentTick
        break
      case 'SHOOT':
        if (tank.bombs > 0) {
          this.gameState.bombs.push(
            new Bomb(
              this.gameState.nextBombId++,
              tank.id,
              tank.x,
              tank.y,
              tank.direction,
            ),
          )
          tank.bombs--
          this.logger.log(`[${tank.teamName} Tank ${tank.id}] Fired a bomb!`)
          tank.lastActionTick = currentTick
        }
        break
    }
  }
  checkGameOver() {
    const liveTeams = new Set()
    for (const tank of this.gameState.tanks) {
      if (tank.isAlive) {
        liveTeams.add(tank.teamName)
      }
    }
    if (liveTeams.size <= 1) {
      this.gameState.isGameOver = true
      if (liveTeams.size === 1) {
        this.gameState.winnerTeam = [...liveTeams][0]
        this.logger.log(
          this.localeService.get('status_game_over') +
            ' ' +
            this.localeService.get('status_winner_team') +
            ': ' +
            this.gameState.winnerTeam,
        )
      } else {
        this.gameState.winnerTeam = null
        this.logger.log(this.localeService.get('status_game_over') + ' (Draw)')
      }
      this.stop()
    }
  }
}
